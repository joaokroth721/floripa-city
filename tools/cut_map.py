"""Corta o mapa em quadrados: src/map/base.json, src/map/longe.json e src/map/quadras/*.json.

Uso: python tools/cut_map.py (depois de build_map.py)

base    o que o jogo precisa sempre: limites, percurso, nomes de rua, marcos e coberturas.
longe   uma caixa por prédio e as árvores, por quadrado: a versão leve, vista de longe e no voo.
quadras o conteúdo completo de cada quadrado, no mesmo formato do mapa inteiro. Só é lido perto de quem joga.
"""
import json
import math
from pathlib import Path

import shapely
from shapely.geometry import MultiPolygon, Polygon, box
from shapely.geometry.polygon import orient

SIZE = 240  # metros; igual a SIZE em src/tiles.ts
MAP = Path(__file__).resolve().parent.parent / "src" / "map"
LAYERS = ("water", "green", "parking", "sand", "roads", "paved", "cobble", "blocks", "largo", "mosaic", "cycle")
SPOTS = ("bays", "zebras", "stops", "buses", "taxis", "tents", "trees", "royal", "globes", "shade")


def key(x, y):
    return f"{math.floor(x / SIZE)}_{math.floor(y / SIZE)}"


def middle(ring):
    xs, ys = [p[0] for p in ring], [p[1] for p in ring]
    return (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2


def ring(coords):
    points = [[round(x, 2), round(y, 2)] for x, y in coords][:-1]
    return [p for i, p in enumerate(points) if p != points[i - 1]]


def polygons(shape):
    parts = shape.geoms if hasattr(shape, "geoms") else [shape]
    for part in parts:
        if isinstance(part, MultiPolygon):
            yield from polygons(part)
        elif isinstance(part, Polygon) and part.area > 0.05:
            part = orient(part)
            rings = [r for r in (ring(c.coords) for c in (part.exterior, *part.interiors)) if len(r) > 2]
            if rings:
                yield rings


def seen(building):
    """Caixa vista de longe: x, y, largura, fundo, rumo, altura, sorteio da cor e se é um retângulo simples."""
    outline = building["p"][0]
    shape = shapely.make_valid(Polygon(outline))
    a, b, c = [(p[0], p[1]) for p in shapely.oriented_envelope(shape).exterior.coords[:3]]
    w, d = math.dist(a, b), math.dist(b, c)
    if w * d < 1:
        return []
    fill = shape.area / (w * d)
    shrink = math.sqrt(fill)
    x, y = shape.centroid.coords[0] if fill < 0.85 else ((a[0] + c[0]) / 2, (a[1] + c[1]) / 2)
    luck = abs(math.floor(outline[0][0] * 73.13 + outline[0][1] * 191.7 + 0.5))  # o mesmo hash de src/buildings.ts
    return [round(x, 1), round(y, 1), round(w * shrink, 1), round(d * shrink, 1),
            round(math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))) % 180, building["h"], luck,
            int(fill > 0.93 and len(building["p"]) == 1)]


def main():
    city = json.loads((MAP / "centro.json").read_text())
    tiles = {}
    empty = lambda: {name: [] for name in ("area", *LAYERS, *SPOTS, "beds", "canopies", "buildings", "rim")} | {
        "orla": {"lamps": [], "benches": [], "palms": []}}
    tile = lambda k: tiles.setdefault(k, empty())

    west, south, east, north = city["bounds"]
    cells = [(i, j, box(i * SIZE, j * SIZE, (i + 1) * SIZE, (j + 1) * SIZE))
             for i in range(math.floor(west / SIZE), math.floor(east / SIZE) + 1)
             for j in range(math.floor(south / SIZE), math.floor(north / SIZE) + 1)]
    tree = shapely.STRtree([c for *_, c in cells])
    for name in ("area", *LAYERS):
        for rings in ([city["area"]] if name == "area" else city[name]):
            shape = shapely.make_valid(Polygon(rings[0], rings[1:]))
            for n in tree.query(shape, "intersects"):
                i, j, cell = cells[n]
                found = list(polygons(shape.intersection(cell)))
                if found:
                    tile(f"{i}_{j}")[name] += found

    for name in SPOTS:
        for spot in city[name]:
            tile(key(*spot[:2]))[name].append(spot)
    for name, spots in city["orla"].items():
        for spot in spots:
            tile(key(*spot[:2]))["orla"][name].append(spot)
    for bed in city["beds"]:
        tile(key(*middle(bed[0])))["beds"].append(bed)
    for canopy in city["canopies"]:
        tile(key(*middle(canopy["p"][0])))["canopies"].append(canopy)

    common = [b for b in city["buildings"] if not b.get("n")]
    homes = [key(*middle(b["p"][0])) for b in common]
    boxes = [Polygon(b["p"][0]).envelope for b in common]
    near = shapely.STRtree(boxes)
    far = {}
    for n, (building, home) in enumerate(zip(common, homes)):
        tile(home)["buildings"].append(building)
        far.setdefault(home, {"boxes": [], "trees": []})["boxes"] += seen(building)
        # Vizinho de parede que mora em outro quadrado: decide onde não há janela.
        for m in near.query(boxes[n].buffer(0.7)):
            if homes[m] != home and common[m] not in tile(home)["rim"]:
                tile(home)["rim"].append({"p": common[m]["p"][:1], "h": common[m]["h"]})
    for x, y in city["trees"] + city["shade"] + city["royal"]:
        far.setdefault(key(x, y), {"boxes": [], "trees": []})["trees"] += [round(x), round(y)]

    target = MAP / "quadras"
    target.mkdir(exist_ok=True)
    for old in target.glob("*.json"):
        old.unlink()
    write = lambda path, data: path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False))
    for k, data in tiles.items():
        rim = {json.dumps(r): r for r in data["rim"]}
        write(target / f"{k}.json", data | {"rim": list(rim.values())})
    keep = ("area", "limit", "coast", "pier", "route", "fig", "streets", "places", "canopies", "bays", "buses", "taxis", "tents")
    # Bordas em metros inteiros e pares: o mapa da tela, a 1,5 ponto por metro, não mostra emenda entre quadrados.
    even = lambda v, up: (math.ceil if up else math.floor)(v / 2) * 2
    write(MAP / "base.json", {k: city[k] for k in keep} | {
        "bounds": [even(west, 0), even(south, 0), even(east, 1), even(north, 1)],
        "buildings": [b for b in city["buildings"] if b.get("n")]})
    write(MAP / "longe.json", far)
    sizes = sorted((target / f"{k}.json").stat().st_size for k in tiles)
    print(f"{len(tiles)} quadrados de {SIZE} m, {sum(sizes) // 1024} KB (maior {sizes[-1] // 1024} KB), "
          f"base {(MAP / 'base.json').stat().st_size // 1024} KB, longe {(MAP / 'longe.json').stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
