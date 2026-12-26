"""Converte data/raw no mapa de cada bairro: src/map/centro.json e src/map/bairros/*.json.

Coordenadas em metros: x = leste, y = norte, origem em ORIGIN.
Uso: python tools/build_map.py (todos os bairros; no dia a dia, use tools/mapa.py)

Os bairros vêm de tools/regioes.toml e as correções feitas à mão, de tools/correcoes.toml, entram depois, em
cut_map.py. Um bairro nunca lê o arquivo de outro: só depende dos dados abertos e dos contornos de cima da lista.
"""
import json
import math
import statistics
import zlib
from collections import Counter
from functools import lru_cache

import numpy as np
import shapely
import shapely.affinity
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box, shape
from shapely.ops import linemerge, unary_union
from shapely.strtree import STRtree

from correcoes import landmark_heights, read_fixes
from passagens import doors, grounded, plans
from regioes import ROOT, MapError, read_regions, run, save

ORIGIN = (-48.55, -27.6)
KX = 111320 * math.cos(math.radians(27.6))
KY = 110800
FLOOR = 3.2
STREET = "Rua Conselheiro Mafra"
MARKET, CUSTOMS = "Mercado Público Aldírio Simões", "Casa da Alfândega"
CATHEDRAL, PALACE, FIG = "Catedral Metropolitana", "Palácio Cruz e Sousa", "Velha Figueira"
THEATRE = "Teatro Álvaro de Carvalho"
LANDMARKS = (MARKET, CUSTOMS, CATHEDRAL, PALACE, THEATRE)
LAGOON = "Lagoa da Conceição"
REGIONS, GROUND = read_regions()
CORE = REGIONS[0].parts["nucleo"]
# Tudo o que é desenhado em detalhe.
AREA = unary_union([part for region in REGIONS for part in region.parts.values()])
SHORE, SEASIDE = GROUND["aterro"], unary_union([GROUND["orla"], GROUND["orla_lagoa"]])
VACANT = GROUND.get("vazio", Polygon())
# Ponte Hercílio Luz: só o encontro (ABUTMENT em src/deck.ts) encosta no chão; embaixo dela não se constrói nada.
BRIDGE = LineString([(-1964.5, 598.5), (-1167.2, 767.9)])
RAMP = LineString([BRIDGE.interpolate(BRIDGE.length - 4), BRIDGE.interpolate(BRIDGE.length)]).buffer(4.8, cap_style="flat")
CANOPIES = ("TICEN - Plataforma", "Terminal Urbano Cidade")  # coberturas abertas, não prédios
PIER = "Trapiche da Beira Mar"
SQUARE, LARGO = "Praça XV de Novembro", "Largo São João Paulo II"
# Transepto: x ao longo da fachada, y para os fundos, a partir do meio da frente. O dado aberto
# só traz o braço leste; o oeste existe (visto de cima) e é tratado como simétrico.
CATHEDRAL_FRONT, TRANSEPT = ((47.1, 377.3), (68.5, 367.7)), (16.9, 14.1, 27.3)
# Desenho do piso do largo, aproximado: dois círculos ligados por faixas.
ROSETTES, BANDS = [(57, 357), (97, 340)], [(28, 373.5), (57, 357), (97, 340), (120, 330)]
WIDTHS = {"motorway": 14, "trunk": 14, "primary": 13, "secondary": 9, "tertiary": 8, "residential": 7,
          "living_street": 7, "pedestrian": 9, "service": 4.5, "unclassified": 7}
# Nomes que aparecem no mapa, além dos marcos: os dos dados e como todo mundo chama.
PLACES = {
    "Parque da Luz": "Parque da Luz", "Praça da França": "Praça da França", "Praça Hercílio Luz": "Praça Hercílio Luz",
    "Armazém Rita Maria": "Armazém Rita Maria", "Museu de Armas Major Lara Ribas": "Museu de Armas",
    "Receita Federal": "Receita Federal", "Colégio Catarinense": "Colégio Catarinense", "Igreja de Santo Antônio": "Igreja de Santo Antônio",
    "Lira Tênis Clube": "Lira Tênis Clube",
    "Praça Getúlio Vargas": "Praça Getúlio Vargas", "Praça Olívio Amorim": "Praça Olívio Amorim",
    "Instituto Estadual de Educação": "Instituto Estadual de Educação", "Instituto Federal de Santa Catarina": "IFSC",
    "Capela do Divino Espírito Santo": "Capela do Divino", "Tribunal de Contas": "Tribunal de Contas",
    "Quartel do Comando Geral da Polícia Militar": "Quartel da PM", "Clube Doze": "Clube Doze",
    "Instituto Histórico e Geográfico": "Instituto Histórico", "Antiga Rodoviária de Florianópolis": "Antiga Rodoviária",
    "Igreja Nossa Senhora do Rosário": "Igreja do Rosário",
    "Capela de Nossa Senhora da Conceição da Lagoa": "Igreja N. Sra. da Conceição", "Praça Bento Silvério": "Praça Bento Silvério",
    "Terminal Lagoa da Conceição": "Terminal da Lagoa", "Mirante da Lagoa da Conceição": "Mirante do Morro da Lagoa",
    "Centro Cultural Bento Silvério": "Centro Cultural Bento Silvério", "Terminal Lacustre Professora Ruth Bastos de Oliveira": "Terminal Lacustre",
    # Beira-Mar Norte, Trindade, UFSC e Santa Mônica.
    "Centro Integrado de Cultura Professor Henrique da Silva Fontes": "CIC", "Praça Governador Celso Ramos": "Praça Celso Ramos",
    "Casa d'Agronômica": "Casa d'Agronômica", "Terminal de Integração da Trindade (TITRI)": "Terminal da Trindade",
    "Praça Santos Dumont": "Praça Santos Dumont", "Praça da Cidadania": "Praça da Cidadania", "Reitoria I": "Reitoria da UFSC",
    "Biblioteca Universitária": "Biblioteca Universitária", "Restaurante universitário": "RU",
    "Centro de Cultura e Eventos": "Centro de Cultura e Eventos", "Santíssima Trindade": "Igreja da Trindade",
    "Hospital Universitário Polydoro Ernani de São Thiago": "Hospital Universitário", "Colégio de Aplicação": "Colégio de Aplicação",
    "Bosque do CFH": "Bosque do CFH", "Villa Romana Shopping": "Villa Romana", "Universidade do Estado de Santa Catarina": "UDESC",
}


def project(geometry):
    return shapely.transform(
        geometry, lambda c: (c - ORIGIN) * (KX, KY))


@lru_cache(None)
def load(kind):
    path = ROOT / "data" / "raw" / f"{kind}.geojson"
    if not path.exists():
        raise MapError(f"falta {path.relative_to(ROOT)}: rode python tools/fetch_overture.py")
    features = json.loads(path.read_text())["features"]
    found = [((f["properties"].get("names") or {}).get("primary") or "", f["properties"], project(shape(f["geometry"])))
             for f in features]
    if kind != "segment":
        return found
    out = []
    single, major = GROUND["pista_simples"], ("motorway", "trunk", "primary")
    for name, props, line in found:
        # Rodovia no dado, mas de uma faixa por sentido: fica com a largura e a velocidade de uma secundária.
        if props["class"] in major and line.intersects(single):
            props = {**props, "class": "secondary"}
        if props["class"] not in ("motorway", "trunk", "primary", "secondary", "cycleway") and "Ponte" not in name and line.intersects(GROUND["sem_rua"]):
            out += [(name, {**props, "id": f"{props['id']}/{i}"}, part) for i, part in enumerate(shapely.get_parts(line.difference(GROUND["sem_rua"]))) if part.length > 5]
        else:
            out.append((name, props, line))
    return out


def polygons(geometry, min_area=1.0):
    if geometry.is_empty:
        return []
    parts = getattr(geometry, "geoms", [geometry])
    out = []
    for part in parts:
        if isinstance(part, MultiPolygon):
            out += polygons(part, min_area)
        elif isinstance(part, Polygon) and part.area >= min_area:
            out.append(shapely.geometry.polygon.orient(part))
    return out


def luck(i, j, salt):
    """Sorteio de 0 a 1 que só depende do lugar."""
    return zlib.crc32(f"{i} {j} {salt}".encode()) / 2 ** 32


def grid(shape, step, mix, old):
    """Pontos espalhados pela área, um por casa de step metros, fora do centro da casa por até mix[4] - 1 metros."""
    if shape.is_empty:
        return
    west, south, east, north = shape.bounds
    a, b, c, d, spread = mix
    if old:  # a grade começa na borda da área: se ela crescer, muda tudo de lugar
        for i in range(int((east - west) / step)):
            for j in range(int((north - south) / step)):
                yield Point(west + i * step + (i * a + j * b) % spread, south + j * step + (i * c + j * d) % spread)
        return
    for i in range(math.floor(west / step), math.floor(east / step) + 1):
        for j in range(math.floor(south / step), math.floor(north / step) + 1):
            yield Point(i * step + luck(i, j, "x") * (spread - 1), j * step + luck(i, j, "y") * (spread - 1))


def salt(name, props):
    """Água no nível 0, que não é chão: o mar e a Lagoa da Conceição, que se abre para ele (no dado, um lago)."""
    return props["class"] == "ocean" or name == LAGOON


def sea(bounds):
    return unary_union([shapely.make_valid(g).intersection(box(*bounds)) for n, p, g in load("water")
                        if salt(n, p) and g.geom_type.endswith("Polygon")])


def seaside(area):
    """A orla deste lado da ilha: a da lagoa só entra na conta de quem está nela, e o Centro sai sempre igual."""
    return GROUND["orla_lagoa"] if area.intersects(GROUND["orla_lagoa"]) else GROUND["orla"]


def wild(large=False):
    """Mato e capim dentro da cidade; as matas grandes do morro ficam de fora, menos onde o bairro é de quintais e mata."""
    return [shapely.make_valid(g) for _, p, g in load("land") if p["class"] in ("wood", "scrub", "grassland")
            and g.geom_type.endswith("Polygon") and (large or g.area < 60000)]


def marsh(area):
    """Mangue: ali não se inventa prédio, e o chão é mato com árvores baixas."""
    return unary_union([shapely.make_valid(g).intersection(area) for _, p, g in load("land") if p["class"] == "wetland" and g.intersects(area)])


def ring(coords):
    return [[round(x, 2), round(y, 2)] for x, y, *_ in list(coords)[:-1]]


def encode(polygon):
    return [ring(polygon.exterior.coords)] + [ring(h.coords) for h in polygon.interiors]


def market_walls(outline):
    """O Mercado sem o vão central (16,8 m), sem as bocas das pontas (14,4 m, com um pilar no meio) e sem os corredores
    das alas, com as passagens para o vão e para a rua. As medidas de dentro são as de src/market.ts."""
    a, b, c, d = [np.array(p) for p in shapely.oriented_envelope(outline).exterior.coords[:4]]
    if np.linalg.norm(b - a) < np.linalg.norm(c - b):
        a, b, c = b, c, d
    middle, along, across = (a + c) / 2, b - a, c - b
    length, width = np.linalg.norm(along), np.linalg.norm(across)
    ux, uz = along / length, across / width
    block = lambda x0, x1, z0, z1: Polygon([middle + ux * x + uz * z for x, z in ((x0, z0), (x1, z0), (x1, z1), (x0, z1))])
    half, side = length / 2, width / 2
    court, gates = block(9.5 - half, half - 9.5, -8.4, 8.4), block(-half - 2, half + 2, -7.2, 7.2)
    # Pilar rente à fachada, no meio de cada boca.
    pillars = [block(x, x + 0.9, -0.45, 0.45) for x in (-half, half - 0.9)]
    wall, hall, gap, door, mid = 0.5, 2.5, 1.5, 1.1, (8.4 + side) / 2
    inside = []
    for s in (-1, 1):
        inside += [block(wall - half, half - wall, s * mid - hall, s * mid + hall), block(-half - 1, half + 1, s * mid - door, s * mid + door)]
        for x in (-14.1, 14.1):
            inside += [block(x - gap, x + gap, *sorted((s * (8.4 + wall), s * (side - wall)))), block(x - door, x + door, *sorted((s * 8, s * (side + 1))))]
    solid = Polygon(outline.exterior).difference(unary_union([court, gates, *inside])).union(unary_union(pillars))
    return [encode(p) for p in polygons(solid, 0.3)]


def cathedral_walls(outline):
    """A Catedral sem o alpendre, a porta e o vão de dentro. As medidas são as de src/cathedral.ts: meia largura e de
    quantos a quantos metros para dentro da fachada."""
    (ax, ay), (bx, by) = CATHEDRAL_FRONT
    n = math.dist((ax, ay), (bx, by))
    ux, uy, mx, my = (bx - ax) / n, (by - ay) / n, (ax + bx) / 2, (ay + by) / 2
    room = lambda half, near, far: Polygon([(mx + ux * i - uy * j, my + uy * i + ux * j) for i, j in ((-half, near), (half, near), (half, far), (-half, far))])
    inside = [room(*r) for r in ((5.7, -1, 2.4), (1.3, 2.3, 4.1), (5.3, 4, 8.9), (10, 8.85, 28.5), (16.3, 14.7, 26.7), (3.6, 28.4, 29.5), (4, 29.4, 37.6))]
    return [encode(p) for p in polygons(Polygon(outline.exterior).difference(unary_union(inside)), 0.3)]


INSTITUTIONS = {"school", "kindergarten", "university", "college", "hospital", "military", "religious"}


def cathedral_steps():
    """Escadaria em leque, com as medidas de src/stairs.ts."""
    (ax, ay), (bx, by) = CATHEDRAL_FRONT
    n = math.dist((ax, ay), (bx, by))
    ux, uy, mx, my = (bx - ax) / n, (by - ay) / n, (ax + bx) / 2, (ay + by) / 2
    fan = LineString([(mx - ux, my - uy), (mx + ux, my + uy)]).buffer(10.6)
    front = Polygon([(mx + ux * i + uy * j, my + uy * i - ux * j) for i, j in ((-14, 0), (14, 0), (14, 14), (-14, 14))])
    return fan.intersection(front)


def transept():
    (ax, ay), (bx, by) = CATHEDRAL_FRONT
    width, (reach, near, far) = math.dist((ax, ay), (bx, by)), TRANSEPT
    ux, uy = (bx - ax) / width, (by - ay) / width
    return Polygon([((ax + bx) / 2 + ux * i - uy * j, (ay + by) / 2 + uy * i + ux * j)
                    for i, j in ((-reach, near), (reach, near), (reach, far), (-reach, far))])


def palace_garden():
    """Jardim do Palácio: os canteiros do mapa e o terreno entre eles e o prédio."""
    palace = next(shapely.make_valid(g) for n, _, g in load("building") if n == PALACE)
    beds = [g for _, p, g in load("land_use") if p["class"] == "garden" and g.distance(palace) < 15]
    return unary_union([palace, *beds]).convex_hull


def mosaic(ground):
    line, circles = LineString(BANDS), [Point(c) for c in ROSETTES]
    bands = line.buffer(1.9, cap_style="flat").difference(line.buffer(1.3)).union(line.buffer(0.25))
    bands = bands.difference(unary_union([c.buffer(4.9) for c in circles]))
    rings = [c.buffer(r).difference(c.buffer(r - w)) for c in circles for r, w in ((4.9, 0.5), (3.5, 0.5))]
    return unary_union([bands, *rings, *[c.buffer(1.6) for c in circles]]).intersection(ground)


def build_buildings(area):
    items, checked = [], landmark_heights(read_fixes())
    for name, props, geometry in load("building"):
        if not geometry.intersects(area) or geometry.intersects(BRIDGE.buffer(9)):
            continue
        if name == CATHEDRAL:
            geometry = geometry.union(transept())
        height = checked.get(name) or props["height"]
        if not height and props["num_floors"]:
            height = props["num_floors"] * FLOOR + 0.6
        for part in polygons(shapely.make_valid(geometry).simplify(0.25), 12):
            items.append({"id": props.get("id"), "name": name, "height": height, "geom": part,
                          "known": bool(props["height"] or props["num_floors"])})
    # Fontes diferentes às vezes desenham o mesmo prédio: fica o de altura conhecida.
    items.sort(key=lambda b: (not b["name"], not b["known"], -b["geom"].area))
    kept, taken = [], []
    for item in items:
        near = [g for g in taken if g.intersects(item["geom"])]
        if near:
            rest = item["geom"].difference(unary_union(near))
            if rest.area < 0.6 * item["geom"].area:
                continue
            parts = polygons(rest, 12)
            if not parts:
                continue
            item["geom"] = max(parts, key=lambda p: p.area)
        kept.append(item)
        taken.append(item["geom"])
    known = [b for b in kept if b["known"]]
    tree = STRtree([b["geom"] for b in known])
    parks = unary_union([shapely.make_valid(g) for _, p, g in load("land_use") if p["subtype"] == "park" and g.intersects(area)])
    for item in kept:
        if item["height"]:
            continue
        # Quiosques de praça e do aterro são baixos, não acompanham os prédios em volta.
        if parks.contains(item["geom"].centroid) or (SHORE.contains(item["geom"].centroid) and item["geom"].area < 400) or GROUND["bares"].contains(item["geom"].centroid):
            item["height"] = 3.8
            continue
        around = [known[i]["height"] for r in (45, 110) for i in tree.query(item["geom"].buffer(r), "intersects")]
        guess = statistics.median_low(around) if around else 2 * FLOOR + 0.6
        item["height"] = min(guess, 3 * FLOOR + 0.6) if item["geom"].area < 120 else guess
    kept.sort(key=lambda b: (b["geom"].centroid.x, b["geom"].centroid.y))
    return kept


OPEN = {"park", "pedestrian", "plaza", "pitch", "recreation_ground", "garden", "playground", "school", "kindergarten",
        "university", "parking", "bus_station", "platform", "motorcycle_parking",
        "college", "hospital", "military", "religious", "residential", "track", "dog_park", "flowerbed", "grass"}


def infill(area, buildings, lots_seed=5, slim=3):
    """Inventa prédios onde a quadra tem frente para a rua e os dados não trazem nada.

    São preenchimento: seguem a rua mais próxima e a altura da vizinhança, não prédios reais.
    """
    solid, seafront = unary_union([b["geom"] for b in buildings]), seaside(area)
    spare, fronts = [SHORE, seafront, BRIDGE.buffer(14)], []
    for name, props, line in load("segment"):
        if props["subtype"] != "road" or not line.intersects(area):
            continue
        kind = props["class"]
        width = WIDTHS.get(kind, 2)
        # Calçada de 2,4 m nas ruas; no calçadão, a fachada fica logo depois do piso.
        spare.append(line.buffer(width / 2 + (1.2 if kind == "pedestrian" else 2.4 if kind in WIDTHS and kind != "service" else 0.8)))
        if kind in WIDTHS and kind != "service":
            fronts.append(line)
    for kind in ("land_use", "infrastructure"):
        spare += [shapely.make_valid(g) for _, p, g in load(kind)
                  if (p["class"] in OPEN or p["subtype"] == "park") and g.geom_type.endswith("Polygon") and g.intersects(area)]
    spare += [g for g in wild() if g.intersects(area)] + [marsh(area), VACANT]
    spare += [g.buffer(1.8) for _, p, g in load("land") if p["class"] == "tree" and g.within(area)]
    # Em volta (e no vão) dos marcos não se inventa nada.
    spare += [Polygon(b["geom"].exterior).buffer(10) for b in buildings if b["name"] in LANDMARKS]
    yard = palace_garden()
    # A oeste do jardim há prédios de verdade: a folga maior é só para os fundos.
    spare += [yard.buffer(3), yard.buffer(18).intersection(box(-47, 300, 20, 400))]
    free = area.buffer(-6).difference(unary_union(spare + [solid.buffer(0.02)]))
    free = free.buffer(-1.6, join_style="mitre").buffer(1.6, join_style="mitre").intersection(free)

    if not fronts:
        return []
    tree, known = STRtree(fronts), [b for b in buildings if b["known"]]
    near = STRtree([b["geom"] for b in known])
    made = []
    for block in polygons(free, 40):
        center = block.representative_point()
        street = fronts[tree.nearest(center)]
        at = street.project(center)
        a, b = street.interpolate(max(0, at - 5)), street.interpolate(min(street.length, at + 5))
        angle = math.degrees(math.atan2(b.y - a.y, b.x - a.x))
        flat = shapely.affinity.rotate(block, -angle, origin=center)
        x0, y0, x1, y1 = flat.bounds
        # Fora do Centro histórico os lotes são maiores.
        wide, deep = (9.5, 15) if center.y < 640 else (17, 22)
        columns = max(1, round((x1 - x0) / wide))
        rows = max(1, round((y1 - y0) / deep))
        for i in range(columns):
            for j in range(rows):
                cell = box(x0 + (x1 - x0) * i / columns, y0 + (y1 - y0) * j / rows,
                           x0 + (x1 - x0) * (i + 1) / columns, y0 + (y1 - y0) * (j + 1) / rows)
                for lot in polygons(cell.intersection(flat), 28):
                    lot = shapely.affinity.rotate(lot, angle, origin=center).simplify(0.2)
                    # Só importa o que se vê da rua; lascas finas ficam de fora.
                    if lot.geom_type != "Polygon" or lot.buffer(-slim / 2).is_empty or street_gap(lot, fronts, tree) > 24:
                        continue
                    around = [known[k]["height"] for k in near.query(lot.buffer(45), "intersects")]
                    typical = statistics.median_low(around) if around else 2 * FLOOR + 0.6
                    step = (round(lot.centroid.x * 7 + lot.centroid.y * 13) + lots_seed) % 3 - 1
                    height = max(1, min(4, round(typical / FLOOR) + step)) * FLOOR + 0.6
                    made.append({"name": "", "height": height, "geom": shapely.geometry.polygon.orient(lot), "known": False, "made": True})
    return made


def paved_road(lines):
    """Asfalto com pontas retas: só arredonda onde duas ruas se encontram."""
    ends = Counter()
    for line, _ in lines:
        for p in (line.coords[0], line.coords[-1]):
            ends[(round(p[0], 1), round(p[1], 1))] += 1
        for p in line.coords[1:-1]:
            ends[(round(p[0], 1), round(p[1], 1))] += 2
    parts = []
    for line, width in lines:
        parts.append(line.buffer(width / 2, cap_style="flat", join_style="round"))
        parts += [Point(p).buffer(width / 2) for p in (line.coords[0], line.coords[-1]) if ends[(round(p[0], 1), round(p[1], 1))] > 1]
    return unary_union(parts)


def parking_bays(lots, avoid):
    """Vagas em pares de fileiras com corredor de manobra. Devolve [x, y, direção, ocupada]."""
    bays = []
    for lot in polygons(lots, 200):
        inner = lot.buffer(-0.8).difference(avoid)
        if inner.is_empty:
            continue
        a, b, c = [np.array(p) for p in shapely.oriented_envelope(lot).exterior.coords[:3]]
        if np.linalg.norm(b - a) < np.linalg.norm(c - b):
            a, b, c = b, c, b + (c - b) - (b - a)
        long, deep = np.linalg.norm(b - a), np.linalg.norm(c - b)
        u, v = (b - a) / long, (c - b) / deep
        heading = math.atan2(v[0], v[1])
        shapely.prepare(inner)
        row, side = 3.0, 0
        while row < deep - 2:
            for k in range(int((long - 2) / 2.6)):
                spot = a + u * (2.3 + k * 2.6) + v * row
                corners = [spot + u * i * 1.25 + v * j * 2.5 for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
                # Um canteiro com árvore a cada 9 vagas.
                if k % 10 == 9 or not inner.contains(Polygon(corners)):
                    continue
                full = (round(spot[0] * 3) * 7 + round(spot[1] * 5) * 13) % 100 < 58
                bays.append([round(spot[0], 1), round(spot[1], 1), round(heading + (math.pi if side else 0), 2), int(full)])
            # Duas fileiras encostadas, depois 6,5 m de corredor.
            row += 5.1 if side else 11.6
            side = 1 - side
    return bays


def street_gap(lot, fronts, tree):
    return lot.distance(fronts[tree.nearest(lot)])


def city(area, garden=False, slim=3):
    buildings = build_buildings(area)
    return buildings if garden else buildings + infill(area, buildings, slim=slim)


@lru_cache(None)
def jetties():
    """Trapiches da Lagoa da Conceição, por onde se anda: os mesmos de src/lagoa.ts, um pouco mais estreitos e entrando em terra."""
    lagoon, out = next(shapely.make_valid(g) for n, _, g in load("water") if n == LAGOON), []
    shapely.prepare(lagoon)
    for _, props, g in load("infrastructure"):
        if props["class"] != "pier" or not g.geom_type.endswith("Polygon") or not lagoon.intersects(g):
            continue
        a, b, c, d = shapely.oriented_envelope(g).exterior.coords[:4]
        if math.dist(a, b) < math.dist(b, c):
            a, b, c, d = b, c, d, a
        long, wide = math.dist(a, b), max(1.2, min(3, math.dist(b, c)))
        if 4 < long < 60:
            way, half = ((b[0] - a[0]) / long, (b[1] - a[1]) / long), long / 2
            line = LineString([(g.centroid.x - way[0] * half, g.centroid.y - way[1] * half), (g.centroid.x + way[0] * half, g.centroid.y + way[1] * half)])
            # A ponta de terra avança até encontrar o chão firme.
            if lagoon.boundary.distance(Point(line.coords[0])) > lagoon.boundary.distance(Point(line.coords[1])):
                line = line.reverse()
                way = (-way[0], -way[1])
            x, y = line.coords[0]
            out.append(LineString([(x - way[0] * 4, y - way[1] * 4), line.coords[1]]).buffer(wide / 2 - 0.3, cap_style="flat"))
    return unary_union(out)


def reachable(area, regions):
    inside = area.buffer(-1.2)
    if area.distance(jetties()) < 5:
        inside = inside.union(jetties())
    return max(polygons(inside.intersection(regions.buffer(-32).union(doors())).simplify(0.3)), key=lambda p: p.area)


def reach(area, regions):
    """Até onde se anda: um pouco antes da água e da borda do que é desenhado, e por cima dos trapiches da lagoa."""
    return ring(reachable(area, regions).exterior.coords)


def main_street(mafra, buildings):
    """O percurso do começo do jogo e os prédios que o fecham, que não deveriam existir."""
    route_line = linemerge(unary_union(mafra))
    marks = {b["name"]: b["geom"] for b in buildings if b["name"] in (MARKET, CUSTOMS)}
    ends = sorted((route_line.project(marks[n].centroid) for n in (MARKET, CUSTOMS)))
    # Começa um pouco antes do Mercado e termina em frente à Alfândega.
    direction = 1 if route_line.project(marks[CUSTOMS].centroid) > route_line.project(marks[MARKET].centroid) else -1
    start = route_line.project(marks[MARKET].centroid) - direction * 75
    goal = route_line.project(marks[CUSTOMS].centroid)
    steps = max(2, round(abs(goal - start) / 6))
    route = [route_line.interpolate(start + (goal - start) * i / steps) for i in range(steps + 1)]
    corridor = LineString(route)
    blocked = [b["name"] or "?" for b in buildings if b["geom"].distance(corridor) < 0.6]
    return route, blocked


def furniture(area, solid, roads, paved, largo, parking, square, fig, mafra):
    """Mobiliário do Centro visto nas fotos: tendas, táxis, palmeiras-imperiais e postes de globo. Posições aproximadas."""
    # O caminho do jogador pela Conselheiro Mafra fica livre.
    busy_ = unary_union([solid.buffer(1.4), unary_union(mafra).buffer(3), roads.buffer(0.6), cathedral_steps().buffer(1.5), fig.buffer(3)])

    def along(line, step, start=0):
        for k in range(int((line.length - start) // step)):
            a, b = line.interpolate(start + k * step), line.interpolate(start + k * step + 0.5)
            yield a, math.atan2(b.x - a.x, b.y - a.y)

    tents = []
    for row in (LineString([(67, 337.6), (88, 325)]), LineString([(-221, 305), (-226, 313)]), LineString([(-330, 284), (-300, 267)])):
        for spot, angle in along(row, 3.7):
            if paved.union(largo).contains(spot.buffer(1.4)) and not busy_.intersects(spot.buffer(1.5)):
                tents.append([round(spot.x, 1), round(spot.y, 1), round(angle, 2)])
    fontes = LineString([(-160, 179), (-181, 192), (-210, 211), (-235, 226), (-255, 238), (-334, 285)])
    taxis = [[round(p.x, 1), round(p.y, 1), round(a, 2)] for p, a in along(fontes.parallel_offset(5.6, "right"), 5.6, 14)][:7]
    south = LineString([(-487, 333), (-459, 322), (-414, 303), (-380, 287), (-268, 225), (-215, 195), (-169, 161), (-137, 123)])
    royal = [p for p, _ in along(south.parallel_offset(10.5, "right"), 9)] + [p for p, _ in along(south.parallel_offset(17, "right"), 9, 4)]
    royal = [[round(p.x, 1), round(p.y, 1)] for p in royal if area.contains(p) and solid.distance(p) > 2 and roads.distance(p) > 1.2 and parking.distance(p) > 0.8]
    # Praça XV: postes de globo ao lado dos caminhos.
    globes = []
    for edge in polygons(paved.intersection(square.buffer(-1)).buffer(0.7), 5):
        for spot, _ in along(edge.exterior, 15):
            if square.contains(spot) and not busy_.contains(spot) and not paved.contains(spot) and all(math.dist((spot.x, spot.y), g) > 11 for g in globes):
                globes.append([round(spot.x, 1), round(spot.y, 1)])
    return tents, taxis, royal, globes


def build(region):
    """O mapa de um bairro, sem as correções feitas à mão."""
    old = region.old
    west, south, east, north = region.shape.bounds
    ocean = sea((-1500, -400, 700, 2300) if old else (west - 400, south - 400, east + 400, north + 400))
    pier = unary_union([shapely.make_valid(g) for n, _, g in load("infrastructure") if old and n == PIER and g.area > 1])
    # O contorno do mapa é cerca de 2 m mais largo que o deque.
    pier = pier.buffer(-1.3, join_style="mitre")
    parts = sorted(polygons(region.own.difference(ocean).union(pier.buffer(1))), key=lambda p: -p.area)
    if not parts or (not old and len(parts) > 1 and parts[1].area > 500):
        raise MapError(f"bairro {region.name}: {'não sobra terra firme' if not parts else 'ficou em pedaços separados'} "
                       "depois de tirar o mar e os bairros de cima; reveja o contorno ou divida em dois bairros")
    area = parts[0]
    seafront = seaside(area)
    everything = city(area, region.garden, region.slim)
    canopies = [b for b in everything if b["name"].startswith(CANOPIES)]
    buildings = [b for b in everything if b not in canopies]
    # Viadutos e passarelas: o que está desenhado embaixo deles sai do caminho.
    above = {p.props["id"]: p for p in plans() if p.line.distance(region.shape) < 3000}
    decks = unary_union([p.strip() for p in above.values()])
    shapely.prepare(decks)
    # Na rua refeita, o contorno de casa que o dado põe em cima da pista é aparado; as outras ficam inteiras.
    lane = unary_union([p.line.buffer(WIDTHS[p.props["class"]] / 2) for p in above.values() if p.entry.get("apoio")]
                       # Onde os muros vão até a beira da estrada, a casa que o dado põe na pista cortaria a rua ao meio.
                       + [g.buffer(WIDTHS[p["class"]] / 2 + 0.6) for _, p, g in load("segment") if region.garden and g.intersects(area)
                          and p["class"] in WIDTHS and p["class"] not in ("service", "pedestrian")]
                       # Nas ruas de trânsito, o contorno que invade a pista fecharia a passagem. No Centro, só o que fecha mesmo.
                       + [g.buffer(WIDTHS[p["class"]] * (0.32 if old else 0.5), cap_style="flat") for n, p, g in load("segment") if not region.garden and g.intersects(area)
                          and p["class"] in ("motorway", "trunk", "primary", "secondary", "tertiary") and "Ponte" not in n])
    for b in buildings:
        if lane.intersects(b["geom"]):
            b["geom"] = max(polygons(b["geom"].difference(lane), 0) or [Point(b["geom"].centroid).buffer(0.1)], key=lambda p: p.area)
    clear = unary_union([p.strip() for p in above.values() if not p.entry.get("corte")])
    blocked = [b for b in buildings if clear.intersects(b["geom"]) or b["geom"].area < 12 and lane.distance(b["geom"]) < 0.5]
    if blocked:
        print(f"Saíram {len(blocked)} prédios do caminho das passagens: {', '.join(b['name'] or 'sem nome' for b in blocked)}")
        buildings = [b for b in buildings if not any(b is o for o in blocked)]
    solid = unary_union([b["geom"] for b in buildings] + [RAMP])

    # Prédio na divisa é de quem está antes na lista, mas ocupa lugar nos dois.
    if not region.before.is_empty:
        shapely.prepare(region.before)
        canopies, buildings = ([b for b in group if not region.before.intersects(b["geom"])] for group in (canopies, buildings))

    major, minor, walk, streets, mafra = [], [], [], {}, []
    # Corredores internos de estacionamento fazem parte do pátio, não são rua.
    yards = unary_union([shapely.make_valid(g) for _, p, g in load("infrastructure") if p["class"] == "parking"
                         and g.geom_type.endswith("Polygon") and g.intersects(area)]).buffer(0.5)
    aisle = lambda props, line: props["class"] == "service" and line.intersection(yards).length > 0.6 * line.length
    for name, props, line in load("segment"):
        if props["subtype"] != "road" or not line.intersects(area):
            continue
        if name == STREET:
            mafra.append(line)
        width = WIDTHS.get(props["class"])
        # O tabuleiro da ponte é desenhado pelo jogo, não no chão.
        if not width or aisle(props, line) or line.within(BRIDGE.buffer(20)) and "Ponte" in name and line.length > 100:
            continue
        if props["class"] == "pedestrian":
            walk.append(line.buffer(width / 2, cap_style="round"))
        else:
            floor = grounded(above[props["id"]]) if props["id"] in above else [line]
            (major if props["class"] in ("motorway", "trunk", "primary", "secondary") else minor).extend((part, width) for part in floor)
        if name:
            # Nome pelo qual todo mundo conhece a avenida.
            name = name.replace("Avenida Jornalista Rubens de Arruda Ramos", "Avenida Beira-Mar Norte")
            streets.setdefault(name, []).append(line.intersection(area))
    # Rua pequena para na beira do calçadão; avenida passa por cima dele.
    big = paved_road(major)
    roads = paved_road(major + minor).difference(unary_union(walk).difference(big)).intersection(area).difference(solid)
    roads = unary_union([p for p in polygons(roads.buffer(-0.6, join_style="mitre").buffer(0.6, join_style="mitre"), 14)])
    # Retalho de rua ilhado entre calçadões vira calçadão.
    stranded = [p for p in polygons(roads) if p.area < 600 and p.distance(unary_union(walk)) < 0.5]
    roads = roads.difference(unary_union(stranded)) if stranded else roads
    walk += stranded
    # O calçadão chega até as fachadas e cobre também os largos.
    walk = [g.buffer(2.6) for g in walk]
    walk += [shapely.make_valid(g) for _, p, g in load("land_use") if p["class"] in ("pedestrian", "plaza")
             and g.geom_type.endswith("Polygon") and g.intersects(area)]
    parks = unary_union([shapely.make_valid(g) for _, p, g in load("land_use") if p["subtype"] == "park" and g.intersects(area)
                         and g.geom_type.endswith("Polygon")])
    alleys = [part.intersection(parks).buffer(1.5) for _, p, g in load("segment")
              if p["class"] in ("footway", "path") and g.intersects(parks) for part in (grounded(above[p["id"]]) if p["id"] in above else [g])]
    walk += alleys
    walk += [g.intersection(seafront).buffer(2) for _, p, g in load("segment")
             if p["class"] in ("footway", "path", "pedestrian") and g.intersects(seafront) and g.intersects(area)]
    paved = unary_union(walk).intersection(area).difference(solid).difference(roads)
    paved = paved.buffer(1.5, join_style="mitre").buffer(-1.5, join_style="mitre").difference(solid).difference(roads)
    parking = unary_union([shapely.make_valid(g) for _, p, g in load("infrastructure") if p["class"] in ("parking", "bus_station")
                           and g.geom_type.endswith("Polygon") and g.intersects(area)])
    terminal = unary_union([b["geom"] for b in everything if b["name"].startswith(CANOPIES)]).buffer(14)
    parking = parking.intersection(area).difference(unary_union([solid, roads, paved]))
    lots = parking.difference(terminal)

    green = [g for _, p, g in load("land_use") if (p["subtype"] in ("park", "horticulture") or p["class"] in ("grass", "pitch")) and g.intersects(area)
             and g.area < 60000 and g.geom_type.endswith("Polygon")]
    woods = [g.intersection(area) if region.garden else g for g in wild(region.garden) if g.intersects(area)]
    green += woods + [marsh(area), VACANT] + ([area] if region.garden else [])
    garden = palace_garden()
    green.append(garden)
    # O que sobra do aterro vira gramado.
    green += [SHORE, seafront]
    # Entre a rua e o gramado fica uma calçada de placas.
    kerb = unary_union([solid, roads.buffer(2), parking.buffer(0.5)])
    sand = unary_union([shapely.make_valid(g) for _, p, g in load("land") if p["class"] in ("beach", "sand") and g.geom_type.endswith("Polygon")])
    # Praia de lagoa não vem no dado: é a faixa de [terreno].areia rente à água.
    if area.intersects(GROUND["areia"]):
        sand = sand.union(GROUND["areia"].intersection(ocean.buffer(9)))
    if area.intersects(GROUND["praia"]):
        sand = sand.union(GROUND["praia"].intersection(ocean.buffer(60)))
    sand = sand.intersection(area).difference(unary_union([solid, roads, paved]))
    cycle = unary_union([g.buffer(1.3) for _, p, g in load("segment") if p["class"] == "cycleway" and g.intersects(area)])
    cycle = cycle.intersection(area).difference(unary_union([solid, roads, pier]))
    pier = pier.buffer(1.05, join_style="mitre").intersection(area)
    green = unary_union(green).intersection(area).difference(unary_union([kerb, paved]))
    water = unary_union([g for _, p, g in load("water") if g.geom_type.endswith("Polygon")]).intersection(area)
    # Lago com pontezinha não fica coberto de grama; a ilha é o que o caminho do meio cerca.
    ponds = Polygon()
    for pond in polygons(water):
        if decks.intersects(pond):
            paths = [g for _, p, g in load("segment") if p["subtype"] == "road" and g.is_ring and pond.contains(g)]
            ponds = ponds.union(pond.difference(unary_union([Polygon(g.coords) for g in paths])))
    green = green.difference(ponds)
    trees = [g for _, p, g in load("land") if p["class"] == "tree" and g.geom_type == "Point"
             and g.within(area) and g.distance(solid) > 1.2 and not roads.contains(g)]
    fig = next(g for n, _, g in load("land") if n == FIG)
    trees = [t for t in trees if t.distance(fig) > 1]
    # A Praça XV é um bosque de copas altas e fechadas: posições de preenchimento, fora dos caminhos.
    square = unary_union([shapely.make_valid(g) for n, _, g in load("land_use") if n == SQUARE])
    trees = [t for t in trees if not square.contains(t)]
    grove = square.buffer(-2.5).difference(unary_union([solid.buffer(2.5), paved.buffer(0.7), roads.buffer(2), fig.buffer(17)]))
    shade = []
    west, south, east, north = square.bounds
    for i in range(int((east - west) / 2.5) if old else 0):
        for j in range(int((north - south) / 2.5)):
            spot = Point(west + i * 2.5 + (i * 7 + j * 5) % 3 * 0.6, south + j * 2.5 + (i * 3 + j * 11) % 3 * 0.6)
            if grove.contains(spot) and all(spot.distance(t) > 8.5 for t in shade):
                shade.append(spot)
    # Praças arborizadas: os dados têm poucas árvores, o resto é preenchimento.
    lawn = parks.union(unary_union(woods)).difference(square).union(garden).intersection(area).difference(unary_union([solid.buffer(3), paved.buffer(1.2), roads.buffer(1.5), fig.buffer(15)]))
    if region.garden:
        lawn = lawn.difference(sand)
    shapely.prepare(lawn)
    for spot in grid(area, 9, (7, 5, 3, 11, 4), old):
        if lawn.contains(spot) and all(spot.distance(t) > 6 for t in trees):
            trees.append(spot)
    # Nos quintais, uma árvore aqui e outra ali.
    if region.garden:
        yard = green.difference(unary_union([lawn, sand, seafront, solid.buffer(3), roads.buffer(3.5)]))
        shapely.prepare(yard)
        trees += [spot for spot in grid(area, 15, (7, 5, 3, 11, 9), old) if yard.contains(spot)]

    swamp = marsh(area).difference(unary_union([solid.buffer(3), paved.buffer(1.2), roads.buffer(4), water.buffer(1)]))
    if not swamp.is_empty:
        shapely.prepare(swamp)
        trees += [spot for spot in grid(swamp, 13, (7, 5, 3, 11, 9), False) if swamp.contains(spot)]

    # A Hercílio Luz é arborizada: árvores no canteiro entre as duas pistas, de preenchimento.
    avenue = unary_union([g for n, p, g in load("segment") if n == "Avenida Hercílio Luz" and p["class"] in WIDTHS and g.intersects(area)])
    median = avenue.buffer(14).buffer(-13.5).intersection(area).difference(unary_union([solid.buffer(2), roads.buffer(1)]))
    for part in getattr(avenue, "geoms", [avenue]):
        for k in range(int(part.length // 5)):
            a, b = part.interpolate(k * 5), part.interpolate(k * 5 + 1)
            for side in (-1, 1):
                for off in (6, 7.5, 9):
                    spot = Point(a.x - (b.y - a.y) * off * side, a.y + (b.x - a.x) * off * side)
                    if median.contains(spot) and all(spot.distance(t) > 9 for t in trees):
                        trees.append(spot)

    places = {}
    for kind in ("building", "land_use"):
        for n, _, g in load(kind):
            if n in PLACES and area.contains(g.centroid) and g.area > 100:
                places[PLACES[n]] = [round(g.centroid.x), round(g.centroid.y)]
    for n, p, g in load("infrastructure"):  # mirante e terminal de barcos são só um ponto no dado
        if n in PLACES and p["class"] in ("viewpoint", "ferry_terminal") and area.contains(g):
            places[PLACES[n]] = [round(g.x), round(g.y)]

    trees = [t for t in trees if t.distance(BRIDGE) > 11 and t.distance(decks) > 2.5]

    if region.garden:
        open_ = unary_union([GROUND["plano"].buffer(3), GROUND["vista"]])
        trees = [t for t in trees if t.distance(open_) > 0]

    route, blocked = main_street(mafra, buildings) if old else ([], [])

    # Orla: postes e bancos ao longo da ciclovia, palmeiras no gramado, tudo de preenchimento.
    coast = area.boundary.intersection(ocean.buffer(0.6))
    if coast.geom_type == "GeometryCollection":  # onde a divisa só encosta na água sobra um ponto
        coast = shapely.multilinestrings([g for g in shapely.get_parts(shapely.get_parts(coast)) if g.geom_type == "LineString"])
    coast = [part.simplify(0.4) for part in shapely.get_parts(linemerge(coast) if coast.geom_type == "MultiLineString" else coast) if part.length > 2]
    clear = unary_union([solid.buffer(1), roads.buffer(0.8), pier.buffer(1)])
    beach = seafront.intersection(ocean.buffer(160))
    clear = clear.union(cycle).intersection(beach)
    busy = (clear, clear.union(paved.intersection(beach)))
    inner = area.intersection(beach).buffer(-1.5)
    for shape in (*busy, inner):
        shapely.prepare(shape)
    shore = ocean.simplify(2).intersection(beach.buffer(200))
    orla = {"lamps": [], "benches": [], "palms": []}
    for line in [g for _, p, g in load("segment") if p["class"] == "cycleway" and g.intersects(seafront) and g.length > 40]:
        for kind, step, off in (("lamps", 30, 2.4), ("benches", 47, 4.2)):
            for k in range(int(line.length // step)):
                a, b = line.interpolate(k * step + 5), line.interpolate(k * step + 6)
                n = math.hypot(b.x - a.x, b.y - a.y)
                side = (-(b.y - a.y) / n, (b.x - a.x) / n)
                # O lado positivo é sempre o do mar.
                if shore.distance(Point(a.x + side[0] * 5, a.y + side[1] * 5)) > shore.distance(a):
                    side = (-side[0], -side[1])
                spot = Point(a.x + side[0] * off, a.y + side[1] * off)
                if inner.contains(spot) and busy[kind == "palms"].distance(spot) > 0.3 and all(math.dist((spot.x, spot.y), o[:2]) > step * 0.6 for o in orla[kind]):
                    orla[kind].append([round(spot.x, 1), round(spot.y, 1), round(math.atan2(side[0], side[1]), 2)])

    lawns = inner.intersection(seafront).difference(busy[1].buffer(1.2))
    for spot in grid(lawns, 12, (5, 7, 3, 4, 5), old):
        if lawns.contains(spot) and all(spot.distance(t) > 5 for t in trees):
            orla["palms"].append([round(spot.x, 1), round(spot.y, 1), 0])

    # Escolas, hospitais, quartéis e igrejas não têm loja no térreo.
    grounds = unary_union([shapely.make_valid(g) for _, p, g in load("land_use") if p["class"] in INSTITUTIONS and g.geom_type.endswith("Polygon")])
    shapely.prepare(grounds)
    orla = {kind: [o for o in spots if Point(o[:2]).distance(BRIDGE) > 9 and decks.distance(Point(o[:2])) > 2] for kind, spots in orla.items()}
    lines = [(p, g) for _, p, g in load("segment") if p["subtype"] == "road" and g.intersects(area)]
    lanes = [(WIDTHS[p["class"]], g) for p, g in lines if p["class"] in WIDTHS and p["class"] != "pedestrian"]
    near_lane = STRtree([g for _, g in lanes])

    def beside(point):
        """Rua mais próxima: distância, largura, direção e ponto do eixo."""
        width, line = lanes[near_lane.nearest(point)]
        at = line.project(point)
        a, b = line.interpolate(max(0, at - 1)), line.interpolate(min(line.length, at + 1))
        return line.distance(point), width, math.atan2(b.x - a.x, b.y - a.y), line.interpolate(at)

    # Faixas de pedestres e pontos de ônibus nos lugares reais.
    zebras, stops = [], []
    for _, p, g in load("infrastructure"):
        if not lanes or g.geom_type != "Point" or not area.contains(g):
            continue
        gap, width, angle, axis = beside(g)
        if p["class"] == "crossing" and gap < 1.5 and width >= 6.5 and roads.contains(axis) and all(math.dist((axis.x, axis.y), z[:2]) > 5 for z in zebras):
            zebras.append([round(axis.x, 1), round(axis.y, 1), round(angle, 2), width])
        if p["class"] == "bus_stop" and gap < 14:
            n = math.hypot(g.x - axis.x, g.y - axis.y) or 1
            spot = Point(axis.x + (g.x - axis.x) / n * (width / 2 + 1.5), axis.y + (g.y - axis.y) / n * (width / 2 + 1.5))
            if solid.distance(spot) > 1.6 and roads.distance(spot) > 0.6 and all(math.dist((spot.x, spot.y), s[:2]) > 9 for s in stops):
                stops.append([round(spot.x, 1), round(spot.y, 1), round(math.atan2(axis.x - spot.x, axis.y - spot.y), 2)])

    walkways = unary_union([g.buffer(1.6 if p["class"] not in WIDTHS else WIDTHS[p["class"]] / 2 + 0.6) for p, g in lines if not aisle(p, g)])
    bays = parking_bays(lots, walkways.union(solid.buffer(1.2)))

    # Ônibus parados dos dois lados de cada plataforma.
    buses, asphalt = [], area.difference(unary_union([solid, unary_union([b["geom"] for b in canopies])])).buffer(-0.2)
    for b in canopies:
        ring_ = b["geom"].exterior
        for k in range(int(ring_.length // 15)):
            p, q = ring_.interpolate(k * 15), ring_.interpolate(k * 15 + 11)
            length = math.hypot(q.x - p.x, q.y - p.y)
            if length < 10.8 or (k * 7 + round(p.x)) % 5 > 2:
                continue
            nx, ny = (q.y - p.y) / length, -(q.x - p.x) / length
            x, y = (p.x + q.x) / 2 + nx * 1.7, (p.y + q.y) / 2 + ny * 1.7
            body = LineString([(p.x + nx * 1.7, p.y + ny * 1.7), (q.x + nx * 1.7, q.y + ny * 1.7)]).buffer(1.3, cap_style="flat")
            if asphalt.contains(body) and all(math.dist((x, y), o[:2]) > 12 for o in buses):
                buses.append([round(x, 1), round(y, 1), round(math.atan2(q.x - p.x, q.y - p.y), 2)])

    # Árvores no gramado do aterro e uma cortina na borda do mapa, onde o chão distante é borrado.
    ground = green.intersection(SHORE).buffer(-1.5).difference(walkways)
    shapely.prepare(ground)
    trees += [spot for spot in grid(SHORE.intersection(area), 17, (7, 11, 5, 3, 9), old) if ground.contains(spot)]
    # A cortina é só do Centro: em bairro novo, a borda muda quando chega o vizinho.
    rim = region.shape.buffer(-9).exterior
    for k in range(int(rim.length // 8) if old else 0):
        spot = rim.interpolate(k * 8)
        if spot.y < 420 and ground.contains(spot):
            trees.append(spot)
    largo = unary_union([shapely.make_valid(g) for n, _, g in load("land_use") if n == LARGO]).intersection(paved)
    # Pisos conferidos por foto: paralelepípedo em volta do Mercado e da Alfândega, blocos na orla e no resto do largo.
    customs_square = unary_union([shapely.make_valid(g) for n, _, g in load("land_use") if n == "Largo da Alfândega"])
    cobble = Polygon()
    if old:
        marks = {b["name"]: b["geom"] for b in buildings if b["name"] in (MARKET, CUSTOMS)}
        around = unary_union(list(marks.values())).convex_hull.buffer(13)
        court = Polygon(marks[MARKET].exterior).buffer(-0.5).difference(unary_union([Polygon(r[0]) for r in market_walls(marks[MARKET])]))
        cobble = paved.intersection(around).union(court)
    blocks = paved.intersection(seafront.union(customs_square)).difference(cobble)
    petit = paved.difference(unary_union([cobble, blocks]))
    tents, taxis, royal, globes = furniture(area, solid, roads, paved, largo, parking, square, fig, mafra) if old else ([], [], [], [])
    trees = [t for t in trees if all(math.dist((t.x, t.y), r) > 5 for r in royal) and t.distance(decks) > 2.5 and (ponds.is_empty or t.distance(ponds) > 0.6)]
    royal = [r for r in royal if decks.distance(Point(r)) > 2.5]
    beds = green.intersection(square)

    result = {
        "cobble": [encode(p) for p in polygons(cobble.simplify(0.15))], "blocks": [encode(p) for p in polygons(blocks.simplify(0.15))],
        "tents": tents, "taxis": taxis, "royal": royal, "globes": globes, "beds": [encode(p) for p in polygons(beds.simplify(0.25), 6)],
        "places": [{"n": n, "at": at} for n, at in sorted(places.items())],
        "parking": [encode(p) for p in polygons(parking.simplify(0.2), 10)], "bays": bays, "zebras": zebras, "stops": stops, "buses": buses,
        "canopies": [{"p": encode(b["geom"].simplify(0.4)), "h": 5.2} for b in canopies],
        "coast": [[[round(x, 1), round(y, 1)] for x, y in c.coords] for c in coast], "orla": orla,
        "bounds": [round(v, 1) for v in area.bounds], "area": encode(area.simplify(0.3)),
        "limit": reach(area, region.shape),
        "cycle": [encode(p) for p in polygons(cycle.simplify(0.15))], "sand": [encode(p) for p in polygons(sand.simplify(0.3), 15)],
        "pier": [encode(p) for p in polygons(pier.simplify(0.1))],
        "fig": [round(fig.x, 1), round(fig.y, 1)],
        "route": [[round(p.x, 2), round(p.y, 2)] for p in route],
        "buildings": [{**({"id": b["id"]} if b.get("id") else {}), "p": encode(b["geom"]), "h": round(b["height"], 1), "k": int(b["known"]), **({"s": 1} if grounds.contains(b["geom"].centroid) else {}),
                       **({"n": b["name"]} if b["name"] in LANDMARKS else {}),
                       **({"c": market_walls(b["geom"])} if b["name"] == MARKET else {}),
                       **({"c": cathedral_walls(b["geom"])} if b["name"] == CATHEDRAL else {})} for b in buildings],
        "roads": [encode(p) for p in polygons(roads.simplify(0.15))],
        "paved": [encode(p) for p in polygons(petit.simplify(0.15))],
        "green": [encode(p) for p in polygons(green.simplify(0.3), 15)],
        "water": [encode(p) for p in polygons(water.simplify(0.5), 15)],
        "trees": [[round(t.x, 1), round(t.y, 1)] for t in trees],
        "shade": [[round(t.x, 1), round(t.y, 1)] for t in shade],
        "largo": [encode(p) for p in polygons(largo.simplify(0.1))],
        "mosaic": [encode(p) for p in polygons(mosaic(largo).simplify(0.03), 0.3)],
        "streets": [{"n": n, "l": [[[round(x), round(y)] for x, y, *_ in part.coords]
                                   for g in lines for part in getattr(g, "geoms", [g]) if not part.is_empty]}
                    for n, lines in sorted(streets.items())],
    }
    print(f"{region.title}: {len(buildings)} prédios ({sum(b['known'] for b in buildings)} com altura conhecida, {sum('made' in b for b in buildings)} de preenchimento), "
          f"{len(bays)} vagas, {len(zebras)} faixas, {len(stops)} pontos, {len(buses)} ônibus parados, {len(trees)} árvores, "
          f"{len(result['green'])} áreas verdes, {len(result['water'])} de água"
          + (f", rota {LineString(route).length:.0f} m, bloqueios {blocked}" if route else ""))
    return result


def main():
    for region in REGIONS:
        save(region.path, build(region))


if __name__ == "__main__":
    run(main)
