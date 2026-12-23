"""Gera o cenário distante da abertura: src/map/abertura.json e src/map/solo.webp.

Uso: python tools/build_opening.py (depois de fetch_overture.py)
"""
import io
import json
import math
import statistics
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import shapely
from PIL import Image, ImageDraw, ImageFilter
from shapely.geometry import LineString, Point, box
from shapely.ops import linemerge, unary_union
from shapely.strtree import STRtree

from build_map import AREA, FLOOR, KX, KY, ORIGIN, ROOT, WIDTHS, load, polygons

REGION = (-3200, -1300, 2200, 2100)  # x0, y0, x1, y1 em metros
CELL = 40
PIXEL = 2
BRIDGE = "Ponte Hercílio Luz"
DECKS = ("Ponte Governador Pedro Ivo Campos", "Ponte Governador Colombo Machado Salles")
HEAD = 28  # altitude do terreno nas pontas da ponte
EYE = (-1400, 900)
TILES = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"


class Elevation:
    """Altitude em metros a partir dos Terrain Tiles (AWS)."""

    def __init__(self, zoom, x0, y0, x1, y1):
        self.zoom = zoom
        ax, ay = self.pixel(x0, y1)
        bx, by = self.pixel(x1, y0)
        self.tx, self.ty = int(ax // 256), int(ay // 256)
        keys = [(i, j) for i in range(self.tx, int(bx // 256) + 1) for j in range(self.ty, int(by // 256) + 1)]
        self.data = np.zeros(((int(by // 256) - self.ty + 1) * 256, (int(bx // 256) - self.tx + 1) * 256))
        with ThreadPoolExecutor(12) as pool:
            for (i, j), tile in zip(keys, pool.map(self.tile, keys)):
                self.data[(j - self.ty) * 256:(j - self.ty + 1) * 256, (i - self.tx) * 256:(i - self.tx + 1) * 256] = tile

    def tile(self, key):
        url = TILES.format(z=self.zoom, x=key[0], y=key[1])
        rgb = np.asarray(Image.open(io.BytesIO(urllib.request.urlopen(url, timeout=30).read())).convert("RGB"), float)
        return np.clip(rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256 - 32768, 0, 2000)

    def pixel(self, x, y):
        lon, lat = np.asarray(x) / KX + ORIGIN[0], np.asarray(y) / KY + ORIGIN[1]
        n = 2 ** self.zoom * 256
        return (lon + 180) / 360 * n, (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * n

    def at(self, x, y):
        px, py = self.pixel(x, y)
        return self.data[np.clip(py - self.ty * 256, 0, self.data.shape[0] - 1).astype(int),
                         np.clip(px - self.tx * 256, 0, self.data.shape[1] - 1).astype(int)]


def build_terrain(water, heads):
    x0, y0, x1, y1 = REGION
    xs, ys = np.meshgrid(np.arange(x0, x1 + 1, CELL), np.arange(y0, y1 + 1, CELL))
    # O modelo inclui a altura dos prédios: a média local e o desconto tiram parte disso.
    source = Elevation(14, *REGION)
    samples = [source.at(xs + dx, ys + dy) for dx in range(-60, 61, 30) for dy in range(-60, 61, 30)]
    height = np.clip(np.percentile(samples, 35, axis=0) - 5, 0, None)
    # A área jogável ainda é plana; a transição é gradual.
    far = shapely.distance(shapely.points(xs, ys), AREA)
    height *= np.clip((far - 45) / 240, 0, 1)
    # Na cabeceira do continente o relevo grosseiro fica abaixo do tabuleiro: aterra até ele (aproximação).
    # Na ilha, a ponte desce em rampa até a rua, que é plana.
    for hx, hy in heads[:1]:
        height = np.maximum(height, HEAD - 0.17 * np.hypot(xs - hx, ys - hy))
    shapely.prepare(water)
    height[shapely.contains_xy(water, xs, ys)] = 0
    height[height < 1] = 0
    return np.round(height).astype(int)


def terrain_at(grid, x, y):
    i, j = (x - REGION[0]) / CELL, (y - REGION[1]) / CELL
    a, b = int(i), int(j)
    if not (0 <= a < grid.shape[1] - 1 and 0 <= b < grid.shape[0] - 1):
        return 0
    u, v = i - a, j - b
    return float((grid[b, a] * (1 - u) + grid[b, a + 1] * u) * (1 - v)
                 + (grid[b + 1, a] * (1 - u) + grid[b + 1, a + 1] * u) * v)


def build_boxes(grid, axis):
    near = AREA
    # Só o que a câmera chega a ver: a cabeceira continental e a península do Centro.
    seen = unary_union([LineString([(-2150, 600), (-1700, 700)]).buffer(900), box(-1250, -300, 700, 1700)])
    area = box(*REGION).intersection(seen)
    found = []
    for _, props, geometry in load("building"):
        if not geometry.intersects(area) or geometry.intersects(near) or geometry.distance(axis) < 16:
            continue
        height = props["height"] or (props["num_floors"] and props["num_floors"] * FLOOR + 0.6)
        for part in polygons(shapely.make_valid(geometry), 70):
            found.append((part, height))
    known = [f for f in found if f[1]]
    tree = STRtree([f[0] for f in known])
    rows, taken = [], STRtree([f[0] for f in found])
    for index, (part, height) in enumerate(found):
        center = part.centroid
        # Descarta o mesmo prédio desenhado por outra fonte.
        if any(i < index and found[i][0].contains(center) for i in taken.query(center)):
            continue
        if not height:
            around = [known[i][1] for i in tree.query(part.buffer(60), "intersects")]
            typical = 4 if part.area < 150 else 7 if part.area < 350 else 10
            height = min(statistics.median_low(around), part.area / 12 + 3) if around else typical
        a, b, c = [np.array(p) for p in shapely.oriented_envelope(part).exterior.coords[:3]]
        w, d = np.linalg.norm(b - a), np.linalg.norm(c - b)
        shrink = math.sqrt(part.area / (w * d))
        angle = math.degrees(math.atan2(*(b - a)[::-1])) % 180
        rows += [round(center.x), round(center.y), round(w * shrink), round(d * shrink), round(angle),
                 round(height), int(terrain_at(grid, center.x, center.y))]
    return rows


def build_ground(water):
    x0, y0, x1, y1 = REGION
    size = round((x1 - x0) / PIXEL), round((y1 - y0) / PIXEL)
    region = box(*REGION)
    image = Image.new("RGB", (size[0] * 2, size[1] * 2), "#bfb4a5")
    draw = ImageDraw.Draw(image)
    pixels = lambda ring: [((x - x0) / PIXEL * 2, (y1 - y) / PIXEL * 2) for x, y, *_ in ring]

    def fill(canvas, geometry, color, hole):
        for polygon in polygons(geometry, 20):
            canvas.polygon(pixels(polygon.exterior.coords), fill=color)
            for inner in polygon.interiors:
                canvas.polygon(pixels(inner.coords), fill=hole)

    paint = {"wood": "#5f7f47", "scrub": "#71894f", "grassland": "#8aa65c", "beach": "#e6d3a8", "sand": "#e6d3a8"}
    for kind in ("land", "land_use"):
        for _, props, geometry in load(kind):
            color = paint.get(props["class"]) or ("#8aa65c" if props["class"] in ("grass", "park", "garden") else None)
            if color and geometry.geom_type.endswith("Polygon"):
                fill(draw, shapely.make_valid(geometry).intersection(region), color, "#bfb4a5")
    for name, props, line in load("segment"):
        width = {**WIDTHS, "motorway": 14}.get(props["class"])
        if props["subtype"] != "road" or not width or "Ponte" in name or not line.intersects(region):
            continue
        draw.line(pixels(line.coords), fill="#d8c8a8" if props["class"] == "pedestrian" else "#6f6c6f",
                  width=round(width / PIXEL * 2), joint="curve")
    alpha = Image.new("L", image.size, 255)
    fill(ImageDraw.Draw(alpha), water, 0, 255)
    image.putalpha(alpha)
    target = ROOT / "src" / "map" / "solo.webp"
    image.resize(size, Image.LANCZOS).save(target, quality=72, method=6, exact=False)
    return target.stat().st_size


def build_horizon():
    """Ângulo de elevação dos morros, por direção, vistos da ponte: perto e longe."""
    source = Elevation(10, EYE[0] - 45000, EYE[1] - 45000, EYE[0] + 45000, EYE[1] + 45000)
    layers = []
    for start, stop in ((3500, 12000), (12000, 45000)):
        distance = np.arange(start, stop, 120)
        layer = []
        for step in range(240):
            angle = math.radians(step * 1.5)
            ground = source.at(EYE[0] + np.sin(angle) * distance, EYE[1] + np.cos(angle) * distance)
            layer.append(round(max(0.0, float(np.max((ground - 10) / distance))), 4))
        layers.append(layer)
    return layers


def bridge_axis(path):
    """Eixo reto do vão, prolongado para oeste, e a curva do viaduto do continente (bend)."""
    turn, end = path[-3], path[-1]
    length = sum(math.dist(p, q) for p, q in zip(path, path[1:]))
    reach = math.dist(turn, end)
    start = [round(end[i] - (end[i] - turn[i]) / reach * length, 1) for i in (0, 1)]
    return {"bridge": [start, end], "bend": path[:-2]}


def main():
    lines = {name: [] for name in (BRIDGE, *DECKS)}
    for name, props, line in load("segment"):
        if name in lines and props["class"] in ("secondary", "motorway"):
            lines[name].append(line)
    west_first = lambda coords: sorted(([round(p[0], 1), round(p[1], 1)] for p in coords))
    axis = max(lines[BRIDGE], key=lambda l: l.length)
    decks = [max(getattr(m, "geoms", [m]), key=lambda l: l.length)
             for m in (linemerge(unary_union(lines[n])) if len(lines[n]) > 1 else lines[n][0] for n in DECKS)]
    region = box(*REGION)
    water = unary_union([shapely.make_valid(g).intersection(region) for _, p, g in load("water")
                         if g.geom_type.endswith("Polygon") and p["class"] == "ocean"])
    grid = build_terrain(water, sorted((axis.coords[0], axis.coords[-1])))
    boxes = build_boxes(grid, axis)
    size = build_ground(water)
    result = {
        **bridge_axis(west_first(axis.coords)),
        "decks": [west_first(d.simplify(1).coords) for d in decks],
        "region": REGION, "cell": CELL, "terrain": grid.ravel().tolist(),
        "boxes": boxes, "horizon": build_horizon(),
    }
    target = ROOT / "src" / "map" / "abertura.json"
    target.write_text(json.dumps(result, separators=(",", ":")))
    ends = [round(terrain_at(grid, *p)) for p in (axis.coords[0], axis.coords[-1])]
    print(f"{len(boxes) // 7} prédios distantes, relevo até {grid.max()} m, cabeceiras a {ends} m, "
          f"{target.stat().st_size // 1024} KB + textura {size // 1024} KB, ponte {result['bridge']}")


if __name__ == "__main__":
    main()
