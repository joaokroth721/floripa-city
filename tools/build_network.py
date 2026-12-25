"""Malha por onde andam carros e pessoas: src/map/malha.json.

Uso: python tools/build_network.py (depois de build_map.py). Vale para todos os bairros, já com as correções à mão.
"""
from collections import Counter, defaultdict

from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union

from build_map import AREA, CORE, RAMP, WIDTHS, cathedral_steps, load
from cut_map import finished
from passagens import Terrain, lift, plans, prepare
from regioes import MAP, run, save

DRIVE = {"trunk": 13, "primary": 11, "secondary": 9, "tertiary": 8, "residential": 6.5, "unclassified": 6.5}  # largura
SPEED = {"trunk": 14, "primary": 12, "secondary": 9, "tertiary": 8, "residential": 6, "unclassified": 6}  # m/s
WALK = {"pedestrian", "footway", "living_street"}


def denied(props, heading):
    """Só conta a proibição que vale para carros."""
    for rule in props.get("access_restrictions") or []:
        when = rule.get("when") or {}
        modes = when.get("mode")
        if rule["access_type"] == "denied" and when.get("heading") == heading and (not modes or "motor_vehicle" in modes):
            return True
    return False


def network(classes, area, keep, above):
    """Trechos entre cruzamentos. Só há cruzamento onde as vias dividem um vértice: viaduto não conta.

    above: passagens que saem da área desenhada; o trecho de fora é cortado, em vez de sumir."""
    lines = []
    for name, props, line in load("segment"):
        if props["subtype"] != "road" or props["class"] not in classes or not line.intersects(area) or "Ponte" in name:
            continue
        if keep == "drive" and denied(props, None):
            continue
        lines.append((props, [(round(x, 1), round(y, 1)) for x, y, *_ in line.coords]))
    uses = Counter(p for _, points in lines for p in set(points))
    edges = []
    for props, points in lines:
        start = 0
        for i in range(1, len(points)):
            if i < len(points) - 1 and uses[points[i]] < 2:
                continue
            piece = points[start:i + 1]
            start = i
            whole = LineString(piece)
            if whole.length <= 0.5:
                continue
            if area.contains(whole):
                edges.append((props, piece))
            elif keep == "drive" or props["id"] in above:
                # Avenida que sai do mapa: fica a parte de dentro.
                cut = whole.intersection(area)
                edges += [(props, [(round(x, 1), round(y, 1)) for x, y in part.coords])
                          for part in getattr(cut, "geoms", [cut]) if part.geom_type == "LineString" and part.length > 25]
    return edges


def main():
    passages = plans()
    above = {p.props["id"]: p.id for p in passages}
    # Os elevados seguem um pouco além da área desenhada, até onde se pode ir neles.
    area = unary_union([AREA.buffer(-5), *[p.reach() for p in passages if any(p.stops)]])
    cities, _ = finished()
    walls = [Polygon(r[0], r[1:]).buffer(0) for c in cities for b in c["buildings"] for r in b.get("c", [b["p"]])]
    solid = unary_union(walls + [RAMP, cathedral_steps()] + [Point(x, y).buffer(1.6) for c in cities for x, y, _ in c["tents"]])

    nodes, index = [], {}
    # Quem corre por uma passagem leva a altura dela, posta no fim por lift.
    mark = lambda props: {"q": above[props["id"]]} if props["id"] in above else {}

    def node(p):
        if p not in index:
            index[p] = len(nodes)
            nodes.append(p)
        return index[p]

    roads, paths = [], []
    for props, points in network(DRIVE, area, "drive", above):
        kind = props["class"]
        forward, backward = not denied(props, "forward"), not denied(props, "backward")
        # Mão única anda no meio; mão dupla, à direita do eixo.
        both = forward and backward
        # Avenida larga de mão única tem duas faixas.
        offsets = [DRIVE[kind] / 4] if both else [-2.7, 2.7] if DRIVE[kind] >= 11 else [0]
        line = LineString(points)
        for offset in offsets:
            lanes = [line.parallel_offset(offset, side) for side in ("left", "right")] if offset else [line]
            if all(lane.is_empty or lane.distance(solid) >= 1.15 for lane in lanes):
                roads.append({"a": node(points[0]), "b": node(points[-1]), "p": points, "v": SPEED[kind],
                              "o": offset, "f": int(forward), "r": int(backward), **mark(props)})
    walkable = solid.buffer(0.45)
    for props, points in network(WALK, area, "walk", above):
        if not LineString(points).intersects(walkable):
            paths.append({"a": node(points[0]), "b": node(points[-1]), "p": points,
                          "w": {"pedestrian": 3, "living_street": 2.2}.get(props["class"], 0.8), **mark(props)})

    # Fora do calçadão, as pessoas andam pelas calçadas dos dois lados da rua.
    for props, points in network({"residential", "tertiary", "secondary", "primary"}, area, "drive", above):
        line = LineString(points)
        if line.length < 18 or (line.centroid.y < 600 and CORE.contains(line.centroid)):
            continue
        for side in ("left", "right"):
            walkway = line.parallel_offset(WIDTHS[props["class"]] / 2 + 1.2, side)
            if walkway.geom_type != "LineString" or walkway.length < 15 or walkway.intersects(walkable):
                continue
            coords = [(round(x, 1), round(y, 1)) for x, y in walkway.simplify(0.2).coords]
            paths.append({"a": node(coords[0]), "b": node(coords[-1]), "p": coords, "w": 0.6, **mark(props)})

    # Ficam os conjuntos ligados de bom tamanho: ninguém nasce ilhado em um pedacinho.
    links = defaultdict(list)
    for e in paths:
        links[e["a"]].append(e["b"])
        links[e["b"]].append(e["a"])
    size = defaultdict(float)
    for e in paths:
        size[e["a"]] += LineString(e["p"]).length
    best, seen = set(), set()
    for origin in links:
        if origin in seen:
            continue
        group, stack = set(), [origin]
        while stack:
            n = stack.pop()
            if n not in group:
                group.add(n)
                stack += links[n]
        seen |= group
        if sum(size[n] for n in group) > 15:
            best |= group
    paths = [e for e in paths if e["a"] in best]
    target, land = MAP / "malha.json", Terrain()
    save(target, lift({"roads": roads, "paths": paths}, prepare(passages, land)))
    km = lambda edges: sum(LineString(e["p"]).length for e in edges) / 1000
    print(f"{len(roads)} trechos de rua ({km(roads):.1f} km), {len(paths)} caminhos ({km(paths):.1f} km), {target.stat().st_size // 1024} KB")


if __name__ == "__main__":
    run(main)
