"""Corta o mapa em quadrados: src/map/base.json, src/map/longe.json e src/map/quadras/*.json.

Uso: python tools/cut_map.py (depois de build_map.py). Junta os bairros, aplica tools/fachadas.toml, depois tools/correcoes.toml, e só grava os
quadrados em que algo mudou.

base    o que o jogo precisa sempre: limites, percurso, nomes de rua, marcos e coberturas.
longe   uma caixa por prédio e as árvores, por quadrado: a versão leve, vista de longe e no voo.
kits    onde vale cada kit de fachada (src/kits.ts), do que vale primeiro ao último.
origem  que prédios são inventados; só o editor do jogo usa.
quadras o conteúdo completo de cada quadrado, no mesmo formato do mapa inteiro. Só é lido perto de quem joga.
"""
import json
import math

import shapely
from shapely import affinity
from shapely.ops import nearest_points
from shapely.geometry import LineString, MultiPolygon, Polygon, box
from shapely.geometry.polygon import orient

import passagens
from correcoes import SURVEY, apply_fixes, middle, read_fixes
from objetos import furnish, string
from regioes import MAP, SIZE, MapError, cell_of, changed, read_kits, read_regions, run, save, tile_of

WIRED, LIT = 25, 16  # metros de um poste com fio, ou de um do mapa, até outro; como em src/postes.ts
LAYERS = ("water", "green", "parking", "sand", "roads", "paved", "cobble", "blocks", "largo", "mosaic", "cycle")
SPOTS = ("bays", "zebras", "stops", "buses", "taxis", "tents", "trees", "royal", "globes", "shade")


def ring(coords):
    points = [[round(x, 2) + 0.0, round(y, 2) + 0.0] for x, y in coords][:-1]  # sem -0.0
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


def empty():
    return {name: [] for name in ("area", *LAYERS, *SPOTS, "beds", "canopies", "buildings", "rim")} | {
        "orla": {"lamps": [], "benches": [], "palms": []}}


def slices(rings, cell=None):
    """Os pedaços de um polígono em cada quadrado, ou só em um deles."""
    shape = shapely.make_valid(Polygon(rings[0], rings[1:]))
    if cell:
        return [(cell, list(polygons(shape.intersection(cell_of(cell)))))]
    west, south, east, north = shape.bounds
    keys = [f"{i}_{j}" for i in range(math.floor(west / SIZE), math.floor(east / SIZE) + 1)
            for j in range(math.floor(south / SIZE), math.floor(north / SIZE) + 1)]
    shapely.prepare(shape)
    return [(k, list(polygons(shape.intersection(cell_of(k))))) for k in keys if shape.intersects(cell_of(k))]


def mend(pieces, key):
    """Une o mesmo piso de dois bairros no quadrado da divisa, para não sobrar meio-fio nem fresta entre eles."""
    shapes = [Polygon(p[0], p[1:]).buffer(0) for p in pieces]
    whole = shapely.unary_union(shapes).buffer(0.2, join_style="mitre").buffer(-0.2, join_style="mitre")
    return list(polygons(whole.intersection(cell_of(key))))


def thinned(line, flags, slack=0.6):
    """Eixo de uma passagem visto de longe: trechos retos seguidos, com a mesma marca, viram um só."""
    points, marks, at = line[:1], [], 0  # um quadrado pode ter só os pilares dela
    while at < len(line) - 1:
        end = at + 1
        while end < len(line) - 1 and flags[end] == flags[at]:
            a, b = line[at], line[end + 1]
            far = max(math.dist(p, [u + (v - u) * k / (end + 1 - at) for u, v in zip(a, b)]) for k, p in enumerate(line[at + 1:end + 1], 1))
            if far > (0.1 if flags[at] & passagens.TUNNEL else slack):
                break
            end += 1
        points.append(line[end])
        marks.append(flags[at])
        at = end
    return points, marks


def cut(cities, passages=()):
    """O conteúdo de cada quadrado e a versão leve dele."""
    tiles, far = {}, {}
    trench = passagens.trenches(passages)
    shapely.prepare(trench)
    tile = lambda k: tiles.setdefault(k, empty())
    for name in ("area", *LAYERS):
        owners = {}
        for n, city in enumerate(cities):
            for rings in ([city["area"]] if name == "area" else city[name]):
                for k, found in slices(rings):
                    if found:
                        tile(k)[name] += found
                        owners.setdefault(k, set()).add(n)
        for k, several in owners.items():
            if len(several) > 1:
                tiles[k][name] = mend(tiles[k][name], k)
        # Rua em corte: o chão dali sai de todas as camadas; o piso dela vem com a passagem.
        for k in [k for k in tiles if tiles[k][name] and trench.intersects(cell_of(k))]:
            tiles[k][name] = [p for rings in tiles[k][name] for p in (
                polygons(shapely.make_valid(Polygon(rings[0], rings[1:])).difference(trench)) if trench.intersects(Polygon(rings[0])) else [rings])]

    common = []
    for city in cities:
        for name in SPOTS:
            for spot in city[name]:
                tile(tile_of(*spot[:2]))[name].append(spot)
        for name, spots in city["orla"].items():
            for spot in spots:
                tile(tile_of(*spot[:2]))["orla"][name].append(spot)
        for name, spots in city.get("objetos", {}).items():
            for spot in spots:
                tile(tile_of(*spot[:2])).setdefault("objetos", {}).setdefault(name, []).append(spot)
        for bed in city["beds"]:
            tile(tile_of(*middle(bed[0])))["beds"].append(bed)
        for canopy in city["canopies"]:
            tile(tile_of(*middle(canopy["p"][0])))["canopies"].append(canopy)
        common += [{k: v for k, v in b.items() if k != "id"} for b in city["buildings"] if not b.get("n")]

    homes = [tile_of(*middle(b["p"][0])) for b in common]
    boxes = [Polygon(b["p"][0]).envelope for b in common]
    near = shapely.STRtree(boxes)
    blank = lambda k: far.setdefault(k, {"boxes": [], "trees": []})
    for n, (building, home) in enumerate(zip(common, homes)):
        tile(home)["buildings"].append(building)
        simple = seen(building)
        if simple and "x" in building:  # aparência pedida à mão, pela ordem da caixa
            blank(home).setdefault("looks", {})[str(len(blank(home)["boxes"]) // 8)] = building["x"]
        blank(home)["boxes"] += simple
        # Vizinho de parede que mora em outro quadrado: decide onde não há janela.
        for m in near.query(boxes[n].buffer(0.7)):
            if homes[m] != home:
                tile(home)["rim"].append({"p": common[m]["p"][:1], "h": common[m]["h"]})
    for name in ("trees", "shade", "royal"):  # na ordem dos quadrados, que juntam os bairros por espécie
        for city in cities:
            for x, y in city[name]:
                blank(tile_of(x, y))["trees"] += [round(x), round(y)]
    # Cada quadrado sabe dos postes com luz logo depois da divisa, para não pôr outro ao lado (src/postes.ts).
    for city in cities:
        for spots, reach in ((city.get("objetos", {}).get("posteFiacao", []), WIRED), (city["globes"] + city["orla"]["lamps"], LIT)):
            for x, y, *_ in spots:
                for k in {tile_of(x + i, y + j) for i in (-reach, 0, reach) for j in (-reach, 0, reach)} - {tile_of(x, y)}:
                    if k in tiles:
                        tiles[k].setdefault("nearby", []).append([x, y, reach])
    for k, found in passagens.pieces(passages).items():
        tile(k)["passages"] = found
        blank(k)["decks"] = [[p["w"], p["t"], *thinned([[round((a + c) / 2, 1), round((b + d) / 2, 1), z] for a, b, c, d, z in p["s"]], p["f"]), p["piers"]] for p in found]
    for data in tiles.values():
        data["rim"] = list({json.dumps(r): r for r in data["rim"]}.values())
    return tiles, far


def grounds(cities, regions):
    """Terra firme do mapa: a principal, da maior para a menor as que só se alcançam por ponte (ilha = true)."""
    lands = []
    for apart in (False, True):
        whole = shapely.unary_union([Polygon(c["area"][0], c["area"][1:]).buffer(0) for c, r in zip(cities, regions) if r.apart == apart])
        whole = whole.buffer(0.4, join_style="mitre").buffer(-0.4, join_style="mitre")
        parts = sorted((Polygon(rings[0], rings[1:]) for rings in polygons(whole)), key=lambda p: -p.area)
        parts = [p for n, p in enumerate(parts) if n == 0 or p.area > 500]
        if not apart and len(parts) > 1:
            raise MapError("há bairro que não encosta em nenhum outro: ninguém chegaria lá; reveja o contorno em tools/regioes.toml")
        lands += parts
    return lands


def tied(lands):
    """Um contorno só para terras separadas pela água, costuradas por um fio de 10 cm: é fino demais para alguém andar nele."""
    whole = lands[0]
    for land in lands[1:]:
        a, b = nearest_points(whole, land)
        way = LineString([a, b])
        whole = shapely.unary_union([whole, land, affinity.scale(way, 1 + 4 / way.length, 1 + 4 / way.length).buffer(0.05, cap_style="flat")])
    if whole.geom_type != "Polygon":
        raise MapError("não consegui juntar as terras do mapa em um contorno só")
    return whole


def wild_land(regions):
    """A ilha e o continente em volta do que é desenhado, em linhas grossas. Sem data/raw, fica o que já estava no disco."""
    if not (MAP.parent.parent / "data" / "raw" / "water.geojson").exists():
        return json.loads((MAP / "base.json").read_text()).get("wild", [])
    from build_opening import waters  # só aqui, como reach
    frame = box(*shapely.unary_union([r.shape for r in regions]).bounds).buffer(700, join_style="mitre")
    return [[[[round(x), round(y)] for x, y in r] for r in rings] for rings in polygons(frame.difference(waters(frame)).simplify(7)) if Polygon(rings[0]).area > 3000]


def keyhole(shape):
    """Um contorno só para uma área com buracos: entra em cada buraco e volta pela mesma linha, sem largura nenhuma."""
    points = [tuple(p[:2]) for p in shape.exterior.coords[:-1]]
    for hole in sorted((h for h in shape.interiors if Polygon(h).area > 60), key=lambda h: h.distance(shape.exterior)):
        inner = [tuple(p[:2]) for p in hole.coords[:-1]]
        i, j = min(((i, j) for i in range(len(points)) for j in range(len(inner))), key=lambda k: math.dist(points[k[0]], inner[k[1]]))
        points = points[:i + 1] + inner[j:] + inner[:j + 1] + points[i:]
    return points


def base_of(cities, regions):
    """O que o jogo precisa sempre. O percurso e o que é único vêm do Centro, o primeiro da lista."""
    first = cities[0]
    base = {k: first[k] for k in ("area", "limit", "coast", "pier", "route", "fig", "streets", "places", "canopies", "bays", "buses", "taxis", "tents")}
    if len(cities) > 1:
        from build_map import reachable  # só aqui: build_map traz junto muito mais
        for k in ("coast", "canopies", "bays", "buses", "taxis", "tents"):
            base[k] = [v for city in cities for v in city[k]]
        lands = grounds(cities, regions)
        drawn = shapely.unary_union([r.shape for r in regions])
        base["area"] = next(polygons(tied(lands)))
        # O limite passa pelos trapiches, que só estão em data/raw; correção à mão não o muda.
        kept = MAP / "base.json"
        if (MAP.parent.parent / "data" / "raw" / "water.geojson").exists() or not kept.exists():
            base["limit"] = [[round(x, 2), round(y, 2)] for x, y in keyhole(orient(tied([reachable(land, drawn) for land in lands])))]
        else:
            base["limit"] = json.loads(kept.read_text())["limit"]
        streets, places = {}, {}
        for city in cities:
            for s in city["streets"]:
                streets.setdefault(s["n"], []).extend(s["l"])
            for place in city["places"]:
                places.setdefault(place["n"], place)
        base["streets"] = [{"n": n, "l": l} for n, l in sorted(streets.items())]
        base["places"] = [p for _, p in sorted(places.items())]
        # Contorno grosso de cada bairro, só para dizer o nome dele onde não há rua por perto.
        base["zones"] = [{"n": r.title, "r": [[round(x), round(y)] for x, y in Polygon(c["area"][0]).simplify(4).exterior.coords[:-1]]} for c, r in zip(cities, regions)]
        base["wild"] = wild_land(regions)
    # Bordas em metros inteiros e pares: o mapa da tela, a 1,5 ponto por metro, não mostra emenda entre quadrados.
    even = lambda v, up: (math.ceil if up else math.floor)(v / 2) * 2
    bounds = [pick(c["bounds"][i] for c in cities) for i, pick in enumerate((min, min, max, max))]
    return base | {"bounds": [even(v, i > 1) for i, v in enumerate(bounds)],
                   "buildings": [{k: v for k, v in b.items() if k != "id"} for c in cities for b in c["buildings"] if b.get("n")]}


def kits_of(cities, rules):
    """Contornos dos kits de fachada, na ordem em que valem. O de uma rua é a faixa em volta dela."""
    streets = {}
    for city in cities:
        for street in city["streets"]:
            streets.setdefault(street["n"], []).extend(LineString(line) for line in street["l"] if len(line) > 1)
    zones = []
    for kit, shape, names, reach in rules:
        lost = [n for n in names if n not in streets]
        if lost:
            raise MapError(f"[[fachada]]: não há rua com o nome {', '.join(lost)} no mapa")
        if names:
            shape = shapely.unary_union([line for n in names for line in streets[n]]).buffer(reach)
        zones += [{"kit": kit, "rings": [[[round(x), round(y)] for x, y in r] for r in rings]} for rings in polygons(shape.simplify(1.5))]
    return zones


def invented(cities):
    """Prédios sem dado aberto, por quadrado, para o editor do jogo dizer o que é preenchimento."""
    found = {}
    for city in cities:
        for b in city["buildings"]:
            if not b.get("n") and "id" not in b:
                x, y = b["p"][0][0]  # o mesmo código de src/editor/modelo.ts
                found.setdefault(tile_of(*middle(b["p"][0])), []).append(abs(math.floor(x * 731.3 + y * 1917.7 + 0.5)))
    return {k: sorted(v) for k, v in sorted(found.items())}


def plain(points):
    """Contorno sem depender do ponto em que começa nem de vértices sobrando na linha do corte."""
    on = lambda a, b, c: any(a[i] == b[i] == c[i] and a[i] % SIZE == 0 for i in (0, 1))
    points = [p for i, p in enumerate(points) if not on(points[i - 1], p, points[(i + 1) % len(points)])]
    start = min(range(len(points)), key=lambda i: points[i], default=0)
    return points[start:] + points[:start]


def essence(value, name=""):
    """Para comparar dois quadrados pelo que desenham: ordem das listas e início dos contornos não contam."""
    if name in ("orla", "objetos"):
        return {k: sorted(v) for k, v in value.items()}
    if name in ("area", *LAYERS):
        value = [[plain(rings[0]), *sorted(map(plain, rings[1:]))] for rings in value]
    return sorted(value, key=json.dumps)


def same(a, b):
    return a.keys() == b.keys() and all(a[k] == b[k] or essence(a[k], k) == essence(b[k], k) for k in a)


def splice(old, new, keys):
    """O bairro old com o conteúdo dos quadrados keys trazido de new; o resto fica como está."""
    old = json.loads(json.dumps(old))
    new = json.loads(json.dumps(new))
    left = [k for k in ("area", "limit", "coast", "pier", "route", "fig", "streets", "places") if old[k] != new[k]]
    for key in keys:
        for name in LAYERS:
            pieces = [[p for rings in city[name] for _, found in slices(rings, key) for p in found] for city in (old, new)]
            if essence(pieces[0], name) == essence(pieces[1], name):
                continue
            cell, keep, touched = cell_of(key), [], []
            for rings in old[name]:
                shape = shapely.make_valid(Polygon(rings[0], rings[1:]))
                if shape.intersects(cell):
                    touched.append(shape)
                else:
                    keep.append(rings)
            whole = shapely.unary_union([s.difference(cell) for s in touched] + [Polygon(p[0], p[1:]).buffer(0) for p in pieces[1]])
            old[name] = keep + list(polygons(whole))
        lists = [(name, lambda v: v[:2]) for name in SPOTS] + [
            ("beds", lambda v: middle(v[0])), ("canopies", lambda v: middle(v["p"][0])), ("buildings", lambda v: middle(v["p"][0]))]
        for before, after, name, place in [(old, new, *v) for v in lists] + [(old["orla"], new["orla"], k, lambda v: v[:2]) for k in old["orla"]]:
            home = lambda v: tile_of(*place(v)) == key
            ours, theirs = [v for v in before[name] if home(v)], [v for v in after[name] if home(v)]
            if sorted(ours, key=json.dumps) != sorted(theirs, key=json.dumps):
                before[name] = [v for v in before[name] if not home(v)] + theirs
    return old, left


def read_city(region):
    if not region.path.exists():
        raise MapError(f"o bairro {region.name} está em tools/regioes.toml mas ainda não foi gerado: python tools/mapa.py --bairro {region.name}")
    return json.loads(region.path.read_text())


def surveyed():
    """Os bairros com as fachadas levantadas por foto, antes das correções à mão."""
    regions = read_regions()[0]
    return apply_fixes([read_city(r) for r in regions], read_fixes(SURVEY)), regions


def finished():
    """Os bairros como o jogo os vê: com as correções aplicadas e os objetos por regra, que também aceitam correção."""
    cities, regions = surveyed()
    fixes, crossings = read_fixes(), passagens.finished()
    objects = {"objeto": fixes.pop("objeto", [])}
    cities = apply_fixes(cities, fixes)
    ready = []
    for n, city in enumerate(cities):  # cada bairro vê os prédios de todos e os postes de quem veio antes
        ready.append(furnish(city, crossings, cities[:n] + cities[n + 1:], ready))
    cities = ready
    return [string(c, crossings) for c in apply_fixes(cities, objects)], regions


def main():
    cities, regions = finished()
    tiles, far = cut(cities, passagens.finished())
    base = base_of(cities, regions)
    folder = MAP / "quadras"
    for path in folder.glob("*.json"):
        if path.stem not in tiles:
            path.unlink()
            changed.append(path)
    for k, data in tiles.items():
        path = folder / f"{k}.json"
        if not path.exists() or not same(json.loads(path.read_text()), json.loads(json.dumps(data))):
            save(path, data)
    save(MAP / "base.json", base)
    save(MAP / "longe.json", far)
    save(MAP / "kits.json", kits_of(cities, read_kits()))
    save(MAP / "origem.json", invented(cities))
    sizes = sorted((folder / f"{k}.json").stat().st_size for k in tiles)
    print(f"{len(tiles)} quadrados de {SIZE} m, {sum(sizes) // 1024} KB (maior {sizes[-1] // 1024} KB), "
          f"base {(MAP / 'base.json').stat().st_size // 1024} KB, longe {(MAP / 'longe.json').stat().st_size // 1024} KB")


if __name__ == "__main__":
    run(main)
