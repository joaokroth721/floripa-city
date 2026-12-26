"""Baixa os dados abertos de Florianópolis, do Estreito à Lagoa (Overture Maps) para data/raw.

Uso: pip install -r tools/requirements.txt && python tools/fetch_overture.py [tipo ...]
"""
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pyarrow.compute as pc
import pyarrow.fs as fs
import pyarrow.parquet as pq
import shapely

RELEASE = "2026-12-16.0"
BBOX = (-48.600, -27.645, -48.420, -27.560)  # oeste, sul, leste, norte: do Estreito à Praia Mole e à Joaquina
RAW = Path(__file__).resolve().parent.parent / "data" / "raw"
COMMON = ["id", "bbox", "geometry", "names", "subtype", "class", "sources"]
TYPES = {
    "building": ("buildings", COMMON + ["height", "num_floors"]),
    "segment": ("transportation", COMMON + ["access_restrictions", "road_flags", "level_rules", "subclass", "width_rules"]),
    "land": ("base", COMMON),
    "land_use": ("base", COMMON),
    "water": ("base", COMMON),
    "infrastructure": ("base", COMMON),
}


def filesystem():
    proxy = os.environ.get("HTTPS_PROXY")
    extra = {"proxy_options": proxy} if proxy else {}
    return fs.S3FileSystem(anonymous=True, region="us-west-2", **extra)


def read_file(s3, path, columns):
    west, south, east, north = BBOX
    parquet = pq.ParquetFile(s3.open_input_file(path))
    meta = parquet.metadata
    index = {meta.schema.column(i).path: i for i in range(meta.num_columns)}
    rows = []
    for group in range(meta.num_row_groups):
        stats = {k: meta.row_group(group).column(index["bbox." + k]).statistics
                 for k in ("xmin", "xmax", "ymin", "ymax")}
        if (stats["xmin"].min > east or stats["xmax"].max < west
                or stats["ymin"].min > north or stats["ymax"].max < south):
            continue
        wanted = [c for c in columns if c in parquet.schema_arrow.names]
        table = parquet.read_row_group(group, columns=wanted)
        box = table["bbox"].combine_chunks()
        mask = pc.and_(
            pc.and_(pc.less_equal(box.field("xmin"), east), pc.greater_equal(box.field("xmax"), west)),
            pc.and_(pc.less_equal(box.field("ymin"), north), pc.greater_equal(box.field("ymax"), south)))
        rows += table.filter(mask).to_pylist()
    return rows


def fetch(kind):
    theme, columns = TYPES[kind]
    s3 = filesystem()
    folder = f"overturemaps-us-west-2/release/{RELEASE}/theme={theme}/type={kind}"
    paths = [f.path for f in s3.get_file_info(fs.FileSelector(folder)) if f.path.endswith(".parquet")]
    with ThreadPoolExecutor(24) as pool:
        rows = [r for part in pool.map(lambda p: read_file(s3, p, columns), paths) for r in part]
    features = []
    for row in sorted(rows, key=lambda r: r["id"]):
        geometry = json.loads(shapely.to_geojson(shapely.from_wkb(row.pop("geometry"))))
        row.pop("bbox")
        features.append({"type": "Feature", "geometry": geometry, "properties": row})
    RAW.mkdir(parents=True, exist_ok=True)
    (RAW / f"{kind}.geojson").write_text(
        json.dumps({"type": "FeatureCollection", "features": features}, default=str))
    print(kind, len(features), flush=True)


if __name__ == "__main__":
    for name in sys.argv[1:] or TYPES:
        fetch(name)
