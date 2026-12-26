"""Põe por regra os objetos que o dado aberto não traz: placas com o nome das ruas, semáforos, postes com fiação, lixeiras
de casa, orelhões e bicicletários. É chamado por cut_map.py, já com os prédios e as árvores corrigidos à mão.

Cada posição depende só do que há em volta dela: mexer em um bairro não muda os objetos de outro. Os nomes são os do catálogo,
em src/objetos/catalogo.ts, e cada um pode ser tirado, mudado ou acrescentado com [[objeto]] em tools/correcoes.toml.
"""
import math

import shapely
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import linemerge, unary_union

OLD_TOWN = 330      # metros em volta da figueira onde a fiação é enterrada, como na Felipe Schmidt
SPACING = 32        # entre postes
PASSAGE = 0.95      # o que sobra para passar entre o objeto e a parede
# Bicicletas do jogo: x, y e quantas; igual a STANDS em src/bikes.ts.
STANDS = ((-658, 1427.4, 3), (-398, 1472, 2), (40, 274, 2), (-236, 307.5, 2))
CURB = 0.5          # do meio-fio ao meio do objeto
# Prefixos de vias que não são rua de calçada: viaduto, ponte, rodovia.
APART = ("Elevado", "Ponte", "Rodovia")


def luck(x, y):
    """Sorteio que só depende do lugar; o mesmo hash de src/buildings.ts."""
    return abs(math.floor(x * 73.13 + y * 191.7 + 0.5))


def heading(dx, dy):
    """Rumo em radianos, do norte para o leste."""
    return round(math.atan2(dx, dy), 2)


def lines_of(shape):
    if shape.geom_type == "LineString":
        return [shape] if shape.length else []
    return [g for part in getattr(shape, "geoms", []) for g in lines_of(part)]


def deck(passage):
    """O chão que uma passagem ocupa: as beiradas esquerda e direita de cada corte."""
    rows = passage["s"]
    return unary_union([shapely.MultiPoint([a[:2], a[2:4], b[:2], b[2:4]]).convex_hull for a, b in zip(rows, rows[1:])])


class Ground:
    """O que há no chão de um bairro: onde se pode pôr um objeto sem atrapalhar ninguém."""

    def __init__(self, city, passages=(), others=(), ready=()):
        poly = lambda rings: Polygon(rings[0], rings[1:]).buffer(0)
        whole = lambda *names: unary_union([poly(r) for n in names for r in city[n]])
        self.city = city
        self.area = poly(city["area"]).buffer(-3)
        self.roads = whole("roads")
        self.houses = [poly(b["p"]) for b in city["buildings"]]
        self.near = shapely.STRtree(self.houses)
        # Na divisa contam também os prédios, as ruas e os postes dos outros bairros.
        close = self.area.buffer(20).envelope
        beyond = lambda rows: [s for s in rows if s.intersects(close)]
        self.walls = unary_union(self.houses + beyond(poly(b["p"]) for c in others for b in c["buildings"]))
        if others:
            self.roads = unary_union([self.roads, *(s.intersection(close) for c in others for s in beyond(poly(r) for r in c["roads"]))])
        zebras = []
        for x, y, a, width in city["zebras"]:
            fx, fy, rx, ry = math.sin(a), math.cos(a), math.cos(a), -math.sin(a)
            half = width / 2 + 2.6  # vai até a calçada dos dois lados
            zebras.append(Polygon([(x + fx * i * 2.2 + rx * j * half, y + fy * i * 2.2 + ry * j * half) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]))
        spots = [Point(p[:2]).buffer(r) for name, r in (("trees", 1), ("shade", 1.6), ("royal", 1), ("globes", 1), ("tents", 2.6), ("taxis", 2.6), ("stops", 2.9), ("buses", 6))
                 for p in city[name]] + [Point(p[:2]).buffer(1.2) for spots in city["orla"].values() for p in spots]
        spots += [Point(x, y).buffer(n * 0.5 + 1.5) for x, y, n in STANDS]
        spots += beyond(Point(p[:2]).buffer(13 if name == "posteFiacao" else 3) for c in ready for name, posts in c["objetos"].items() if name != "fios" for p in posts)
        spots += beyond(Point(p[:2]).buffer(7) for c in others for p in c["globes"] + c["orla"]["lamps"])
        # Viaduto, rampa, túnel e escada, com folga para os pilares e os muros.
        spots += [deck(p).buffer(1.6) for p in passages]
        route = [LineString(city["route"]).buffer(8)] if len(city["route"]) > 1 else []
        # Fora do asfalto também não se tapa ciclovia, estacionamento, água, areia, escadaria nem a passagem das faixas.
        self.taken = unary_union([whole("parking", "water", "sand", "cycle", "beds", "pier", "largo"), *zebras, *spots, *route,
                                  *[poly(c["p"]).buffer(1) for c in city["canopies"]], Point(city["fig"]).buffer(9),
                                  *[poly(b["p"]).buffer(5) for b in city["buildings"] if b.get("n")]])
        for shape in (self.area, self.roads, self.walls, self.taken):
            shapely.prepare(shape)
        self.edge = self.roads.boundary
        # O meio-fio em pedacinhos, para achar depressa o que está perto.
        self.pieces = [LineString(pair) for line in lines_of(self.edge) for pair in zip(line.coords, line.coords[1:])]
        self.edges = shapely.STRtree(self.pieces)
        self.put = {}
        lines = {s["n"]: [LineString(l) for l in s["l"] if len(l) > 1] for s in city["streets"]}
        self.streets = {n: unary_union(l) for n, l in lines.items() if l and not n.startswith(APART)}

    def free(self, p, r, gap=PASSAGE):
        """Cabe um objeto de raio r neste ponto, sobrando gap até a parede?"""
        x, y = p.x, p.y
        cells = [(i, j) for i in range(int(x // 8) - 1, int(x // 8) + 2) for j in range(int(y // 8) - 1, int(y // 8) + 2)]
        if any(math.dist((x, y), q) < r + s + 1.1 for c in cells for *q, s in self.put.get(c, ())):
            return False
        return (shapely.contains_xy(self.area, x, y) and not shapely.dwithin(self.roads, p, r + 0.08)
                and not shapely.dwithin(self.taken, p, r) and not shapely.dwithin(self.walls, p, r + gap))

    def take(self, p, r):
        self.put.setdefault((int(p.x // 8), int(p.y // 8)), []).append((p.x, p.y, r))

    def curb(self, x, y, nx, ny, far=13):
        """Do meio da rua para o lado (nx, ny): distância até onde o asfalto acaba. None se ali não é rua, ou é larga demais."""
        if not shapely.contains_xy(self.roads, x, y):
            return None
        ray = LineString([(x, y), (x + nx * far, y + ny * far)])
        found = [ray.intersection(self.pieces[k]) for k in self.edges.query(ray, "intersects")]
        return min((math.dist((x, y), g.coords[0]) for g in found if g.geom_type in ("Point", "LineString") and not g.is_empty), default=None)


def along(line, at):
    """Ponto e direção de uma linha a at metros do começo."""
    p, a, b = line.interpolate(at), line.interpolate(max(0, at - 1.5)), line.interpolate(min(line.length, at + 1.5))
    length = math.dist((a.x, a.y), (b.x, b.y)) or 1
    return p.x, p.y, (b.x - a.x) / length, (b.y - a.y) / length


def crossings(ground):
    """Esquinas: ponto, as duas ruas e a direção de cada uma."""
    names = sorted(ground.streets)
    shapes = [ground.streets[n] for n in names]
    tree, found = shapely.STRtree(shapes), []
    for i, shape in enumerate(shapes):
        for j in sorted(tree.query(shape.buffer(2), "intersects")):
            if j <= i:
                continue
            # As linhas vêm em metros inteiros: podem não se tocar por um triz.
            touch = shape.buffer(1.5).intersection(shapes[j].buffer(1.5))
            for part in getattr(touch, "geoms", [touch]):
                c = part.centroid
                if part.is_empty or not ground.roads.contains(c) or any(math.dist((c.x, c.y), f[0]) < 25 and {names[i], names[j]} == set(f[1]) for f in found):
                    continue
                ways = []
                for s in (shape, shapes[j]):
                    line = min(lines_of(s), key=lambda l: l.distance(c))
                    ways.append(along(line, line.project(c))[2:])
                found.append(((c.x, c.y), (names[i], names[j]), ways))
    return found


def signs(ground, corners):
    """Uma placa por esquina, na calçada mais próxima do cruzamento."""
    out = []
    for (x, y), names, ways in corners:
        best, disc = None, Point(x, y).buffer(13)
        for line in (l for k in sorted(ground.edges.query(disc, "intersects")) for l in lines_of(ground.pieces[k].intersection(disc))):
            for k in range(int(line.length / 0.7) + 1):
                px, py, dx, dy = along(line, k * 0.7)
                for side in (-1, 1):
                    p = Point(px - dy * side * CURB, py + dx * side * CURB)
                    d = math.dist((x, y), (p.x, p.y))
                    if (best is None or d < best[0]) and ground.free(p, 0.12):
                        best = d, p
        if best:
            p = best[1]
            ground.take(p, 0.6)
            # As duas lâminas são perpendiculares: a de cima segue a primeira rua.
            out.append([round(p.x, 1), round(p.y, 1), heading(*ways[0]), *names])
    return out


def lights(ground, corners):
    """Semáforo na faixa de pedestres de avenida ou rua larga, junto de uma esquina: um, ou dois onde há avenida."""
    out, count = [], {}
    for x, y, a, width in ground.city["zebras"]:
        near = min(((math.dist((x, y), c[0]), i) for i, c in enumerate(corners)), default=(99, 0))
        if width < 9 or near[0] > 18 or count.get(near[1], 0) >= (2 if width >= 13 else 1):
            continue
        fx, fy = math.sin(a), math.cos(a)
        rx, ry = fy, -fx
        for back in (3.1, 3.6, -3.1, 4.4):
            cx, cy = x - fx * back, y - fy * back
            reach = ground.curb(cx, cy, rx, ry)
            if reach is None:
                continue
            p = Point(cx + rx * (reach + CURB), cy + ry * (reach + CURB))
            if ground.free(p, 0.15):
                ground.take(p, 0.3)
                out.append([round(p.x, 1), round(p.y, 1), round(a, 2)])
                count[near[1]] = count.get(near[1], 0) + 1
                break
    return out


def residential(ground):
    """Trechos de rua com fio no poste: fora das avenidas, dos calçadões e do centro histórico."""
    old = Point(ground.city["fig"]).buffer(OLD_TOWN)
    for name in sorted(ground.streets):
        if name.startswith(("Avenida", "Calçadão", "Largo", "Praça")):
            continue
        shape = ground.streets[name].difference(old)
        if shape.is_empty:
            continue
        merged = linemerge(lines_of(shape)) if shape.geom_type != "LineString" else shape
        for line in sorted(lines_of(merged), key=lambda l: l.coords[0]):
            if line.length > 30:
                yield name, line


def poles(ground):
    """Postes de concreto de um lado da rua, com a frente para o asfalto; run diz quais são seguidos."""
    out, runs = [], []
    for name, line in residential(ground):
        # O lado da rua que aceita mais postes; no empate, o do sorteio.
        tries = []
        for side in (-1, 1):
            n, row = max(1, round(line.length / SPACING)), []
            for k in range(n):
                best = None
                for shift in (0, 3, -3, 6, -6, 9, -9):
                    at = (k + 0.5) * line.length / n + shift
                    if not 0 < at < line.length:
                        continue
                    x, y, dx, dy = along(line, at)
                    nx, ny = -dy * side, dx * side
                    reach = ground.curb(x, y, nx, ny)
                    if reach is None:
                        continue
                    p = Point(x + nx * (reach + CURB), y + ny * (reach + CURB))
                    if ground.free(p, 0.17, 0.75) and all(math.dist((p.x, p.y), q[:2]) > 17 for q in (*out, *filter(None, row))):
                        best = [round(p.x, 1), round(p.y, 1), heading(-nx, -ny)]
                        break
                row.append(best)
            tries.append((sum(p is not None for p in row), luck(*line.coords[0]) % 2 == (side > 0), side, row))
        _, _, side, row = max(tries, key=lambda t: t[:2])
        run = []
        for pole in [*row, None]:
            if pole:
                ground.take(Point(pole[:2]), 0.35)
                out.append(pole)
                run.append(pole)
            else:
                runs.append(run)
                run = []
    return out


def wires(posts, buildings, passages=()):
    """Fios entre postes vizinhos do mesmo lado da mesma rua, a partir dos postes como ficaram depois das correções.

    Quem está do outro lado olha para o lado oposto. O fio sai com a rua à direita, como o desenho espera.
    """
    out, linked = [], set()
    walls = shapely.STRtree([Polygon(b["p"][0]).buffer(0) for b in buildings] + [deck(p) for p in passages])
    for i, (x, y, a) in enumerate(posts):
        # Vizinho para a frente: com a rua à direita de quem anda, o rumo de quem anda é o da rua menos 90 graus.
        fx, fy = math.sin(a - math.pi / 2), math.cos(a - math.pi / 2)
        best = None
        for j, (u, v, b) in enumerate(posts):
            dx, dy = u - x, v - y
            d = math.hypot(dx, dy)
            if j == i or d > 52 or math.cos(a - b) < 0.6 or dx * fx + dy * fy < d * 0.8:
                continue
            if best is None or d < best[0]:
                best = d, j
        if best is None or (i, best[1]) in linked:
            continue
        u, v, _ = posts[best[1]]
        span = LineString([(x, y), (u, v)])
        if len(walls.query(span, "dwithin", 0.7)):
            continue
        linked.add((i, best[1]))
        out.append([x, y, u, v])
    return out


def bins(ground):
    """Lixeiras de casa junto do muro ou da parede, nos dois lados das ruas residenciais."""
    out = []
    for name, line in residential(ground):
        for side in (-1, 1):
            at = 14 + luck(*line.coords[0]) % 9
            while at < line.length - 8:
                x, y, dx, dy = along(line, at)
                nx, ny = -dy * side, dx * side
                reach = ground.curb(x, y, nx, ny)
                step = 7
                if reach is not None:
                    ray = LineString([(x + nx * reach, y + ny * reach), (x + nx * (reach + 5), y + ny * (reach + 5))])
                    wall = min((Point(ray.coords[0]).distance(ray.intersection(ground.houses[k])) for k in ground.near.query(ray, "intersects")), default=None)
                    if wall and wall >= 2.1:
                        p = Point(x + nx * (reach + wall - 0.36), y + ny * (reach + wall - 0.36))
                        # Encostada na parede: a passagem fica do lado da rua.
                        if ground.free(p, 0.32, 0) and ground.roads.distance(p) > 1.5:
                            ground.take(p, 0.5)
                            out.append([round(p.x, 1), round(p.y, 1), heading(dx, dy)])
                            step = 75
                at += step
    return out


def phones(ground, corners):
    """Um orelhão ao lado de cada ponto de ônibus e em uma de cada sete esquinas."""
    out = []
    # Perto de cada ponto, para um lado e para o outro dele.
    for x, y, a in ground.city["stops"]:
        for k in (3.1, -3.1, 4, -4):
            p = Point(x + math.cos(a) * k - math.sin(a) * 0.5, y - math.sin(a) * k - math.cos(a) * 0.5)
            if ground.free(p, 0.5):
                ground.take(p, 0.6)
                out.append([round(p.x, 1), round(p.y, 1), round(a, 2)])
                break
    for (x, y), _, ways in corners:
        if luck(x, y) % 7 or any(math.dist((x, y), q[:2]) < 90 for q in out):
            continue
        dx, dy = ways[0]
        for at in (13, -13, 16, -16, 19, -19):
            cx, cy = x + dx * at, y + dy * at
            for side in (1, -1):
                nx, ny = -dy * side, dx * side
                reach = ground.curb(cx, cy, nx, ny)
                p = reach is not None and Point(cx + nx * (reach + 0.75), cy + ny * (reach + 0.75))
                if p and ground.free(p, 0.5):
                    ground.take(p, 0.6)
                    out.append([round(p.x, 1), round(p.y, 1), heading(nx, ny)])
                    break
            else:
                continue
            break
    return out


def racks(ground):
    """Bicicletários à beira da ciclovia, a cada 200 m mais ou menos, e um perto de cada terminal de ônibus."""
    out = []

    def seek(edge, near, gap):
        for k in range(int(edge.length / 9)):
            x, y, dx, dy = along(edge, k * 9)
            if any(math.dist((x, y), q[:2]) < near for q in out):
                continue
            for side in (1, -1):
                nx, ny = -dy * side, dx * side
                p = Point(x + nx * gap, y + ny * gap)
                if ground.free(p, 1.75, 1.2) and p.distance(edge) > gap - 0.2:
                    ground.take(p, 2)
                    out.append([round(p.x, 1), round(p.y, 1), heading(dx, dy)])
                    break

    for canopy in ground.city["canopies"]:
        ring = Polygon(canopy["p"][0]).exterior
        if not any(math.dist(ring.coords[0], q[:2]) < 120 for q in out):
            seek(ring, 120, 3)
    for rings in ground.city["cycle"]:
        seek(Polygon(rings[0]).exterior, 200, 2.1)
    return out


def furnish(city, passages=(), others=(), ready=()):
    """O bairro com os objetos por regra, em city["objetos"]."""
    ground = Ground(city, passages, others, ready)
    corners = crossings(ground)
    # A ordem é a de quem tem menos escolha de lugar.
    things = {"semaforo": lights(ground, corners), "placa": signs(ground, corners), "posteFiacao": poles(ground),
              "orelhao": phones(ground, corners), "bicicletario": racks(ground), "lixeiraCasa": bins(ground)}
    return {**city, "objetos": {name: sorted(spots) for name, spots in things.items() if spots}}


def string(city, passages=()):
    """Estende os fios, depois que os postes estão no lugar."""
    posts = city["objetos"].get("posteFiacao", [])
    if posts:
        city["objetos"]["fios"] = wires(posts, city["buildings"], passages)
    return city
