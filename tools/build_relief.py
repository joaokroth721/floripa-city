"""Relevo do jogo: src/map/relevo.json, lido só por src/relief.ts.

Uso: python tools/build_relief.py (depois de build_network.py e build_opening.py, e antes de passagens.py; tools/mapa.py já o chama)

Fonte: Copernicus DEM GLO-30 (30 m, AWS). Na comparação com os Terrain Tiles (SRTM), a orla sai em 1 a 2 m,
como é de verdade, em vez de 5 m. É um modelo de superfície: inclui parte dos prédios e das copas.
Aproximado, à mão ou por filtro:
- percentil baixo e suavização, para tirar prédios e copas: some detalhe com menos de uns 60 m;
- nível 0 do jogo = 2 m reais; orla, aterros, Mercado e Alfândega ficam em 0;
- ANCHORS corrige onde as copas enganam o modelo (Praça XV) e as cabeceiras da ponte;
- a inclinação é limitada, para as ruas serem dirigíveis: ladeiras reais de mais de 12% ficam mais suaves.
O geoportal da prefeitura, que tem curvas de nível detalhadas, não respondeu.
"""
import json
import math
import struct
import urllib.request
import zlib

import numpy as np
import shapely
from shapely.geometry import LineString, MultiLineString, Point, Polygon
from shapely.ops import unary_union

from build_map import CUSTOMS, GROUND, KX, KY, MARKET, ORIGIN, PALACE, SEASIDE, SHORE, THEATRE, cathedral_steps, load
import build_opening
from cut_map import finished
from passagens import plans
from regioes import MAP, run, save

SOURCE = "https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_S28_00_W049_00_DEM/Copernicus_DSM_COG_10_S28_00_W049_00_DEM.tif"
CELL, COARSE = 20, 40  # metros; CELL divide os quadrados de 240 m de src/tiles.ts e COARSE é múltiplo de CELL
LEVEL = 2  # altitude real do nível 0 do jogo
# Subida máxima por eixo: até 12% na diagonal nas ruas e calçadões, 20% nos acessos e caminhos; fora deles, barranco.
STREET, LANE, HILL = 0.085, 0.14, 0.5
MARGIN = 160
# x, y, raio e altura no jogo: a copa fechada da Praça XV e do jardim do Palácio esconde o chão do modelo.
ANCHORS = [(40, 195, 60, 1.6), (18, 269, 45, 3.6), (45, 345, 45, 7.6), (-15, 325, 40, 6.4), (60, 420, 45, 10.5),
           (-2000, 604, 70, 29.8)]
HEAD_ISLAND, HEAD_MAINLAND = 19.5, 30.0  # cabeceiras: o tabuleiro fica a 30 m e, no continente, a rua chega nele no mesmo nível
FLAT = 14  # folga plana em volta da orla, dos aterros e do começo do percurso


def surface():
    """Pedaço do Copernicus em volta da cidade: função altitude(x, y). O arquivo é um GeoTIFF em blocos, lido aos pedaços."""
    def fetch(start, size):
        request = urllib.request.Request(SOURCE, headers={"Range": f"bytes={start}-{start + size - 1}"})
        return urllib.request.urlopen(request, timeout=60).read()

    head = fetch(0, 65536)
    sizes, tags = {3: (2, "H"), 4: (4, "I"), 12: (8, "d")}, {}
    at = struct.unpack("<I", head[4:8])[0]
    for i in range(struct.unpack("<H", head[at:at + 2])[0]):
        entry = at + 2 + i * 12
        tag, kind, count = struct.unpack("<HHI", head[entry:entry + 8])
        if kind in sizes:
            size, code = sizes[kind]
            start = entry + 8 if size * count <= 4 else struct.unpack("<I", head[entry + 8:entry + 12])[0]
            tags[tag] = struct.unpack(f"<{count}{code}", head[start:start + size * count])
    width, side, step = tags[256][0], tags[322][0], tags[33550][0]
    west, north = tags[33922][3], tags[33922][4]
    across, blocks = -(-width // side), {}

    def block(i, j):
        if (i, j) not in blocks:
            k = j * across + i
            raw = np.frombuffer(zlib.decompress(fetch(tags[324][k], tags[325][k])), np.uint8).reshape(side, side * 4)
            # Predictor 3: diferenças entre bytes, com os quatro bytes de cada número em faixas separadas.
            planes = np.cumsum(raw, axis=1, dtype=np.uint8).reshape(side, 4, side)
            blocks[i, j] = np.frombuffer(planes.transpose(0, 2, 1).tobytes(), ">f4").reshape(side, side).astype(float)
        return blocks[i, j]

    def pixel(i, j):
        out = np.empty(i.shape)
        for a, b in {(int(a), int(b)) for a, b in zip((i // side).ravel(), (j // side).ravel())}:
            here = (i // side == a) & (j // side == b)
            out[here] = block(a, b)[j[here] % side, i[here] % side]
        return out

    def altitude(x, y):
        u, v = (np.asarray(x) / KX + ORIGIN[0] - west) / step, (north - np.asarray(y) / KY - ORIGIN[1]) / step
        i, j = np.floor(u).astype(int), np.floor(v).astype(int)
        a, b = u - i, v - j
        return (pixel(i, j) * (1 - a) + pixel(i + 1, j) * a) * (1 - b) + (pixel(i, j + 1) * (1 - a) + pixel(i + 1, j + 1) * a) * b

    return altitude


def blur(grid, sigma):
    reach = int(3 * sigma) + 1
    weight = np.exp(-0.5 * (np.arange(-reach, reach + 1) / sigma) ** 2)
    weight /= weight.sum()
    padded = np.pad(grid, reach, mode="edge")
    for axis in (0, 1):
        padded = np.apply_along_axis(lambda line: np.convolve(line, weight, "valid"), axis, padded)
    return padded


def touched(shape, xs, ys):
    """Nós das células tocadas pela forma: com todos eles na mesma altura, a forma inteira fica plana."""
    x0, y0 = xs[0, 0], ys[0, 0]
    out = np.zeros(xs.shape, bool)
    shapely.prepare(shape)
    a, b, c, d = shape.bounds
    for i in range(max(0, int((a - x0) // CELL)), min(xs.shape[1] - 2, int((c - x0) // CELL)) + 1):
        for j in range(max(0, int((b - y0) // CELL)), min(xs.shape[0] - 2, int((d - y0) // CELL)) + 1):
            if shape.intersects(shapely.box(x0 + i * CELL, y0 + j * CELL, x0 + (i + 1) * CELL, y0 + (j + 1) * CELL)):
                out[j:j + 2, i:i + 2] = True
    return out


def settle(height, limits, fixed, plateaus, passes=3000, street=STREET * CELL):
    """Reparte o excesso entre vizinhos até nenhuma rua passar do limite street. fixed: nós que não se mexem.

    Quase todo o terreno se ajeita nas primeiras voltas; depois delas só se refaz a conta em volta do que ainda se mexe."""
    flat, free, wide = height.ravel(), (~fixed).ravel().astype(float), height.shape[1]
    number = np.arange(flat.size).reshape(height.shape)
    # Quatro grupos de pares, dois por eixo, alternados: cada nó entra em um só por vez.
    groups = []
    for axis, limit in ((1, limits[0]), (0, limits[1])):
        for start in (0, 1):
            low = [slice(None), slice(None)]
            low[axis] = slice(start, height.shape[axis] - 1, 2)
            low = number[tuple(low)].ravel()
            cap = limit[tuple(slice(start, None, 2) if k == axis else slice(None) for k in (0, 1))].ravel()
            able = free[low] + free[low + (1 if axis else wide)] > 0
            groups.append((low[able], low[able] + (1 if axis else wide), cap[able]))
    whole, before, worst = groups, flat.copy(), 0
    for turn in range(passes):
        if turn % 40 == 39:
            moved = np.abs(flat - before).reshape(height.shape)
            # Onde os limites se contradizem o excesso não acaba: quando nada mais se mexe, está pronto.
            if moved.max() < 0.0008 and groups is whole:
                break
            before = flat.copy()
            # A cada tantas voltas tudo é conferido outra vez.
            if turn % 400 == 399 or moved.max() < 0.0008:
                groups = whole
            else:
                live = moved > 1e-5
                for _ in range(3):
                    grown = live.copy()
                    grown[1:] |= live[:-1]; grown[:-1] |= live[1:]; grown[:, 1:] |= live[:, :-1]; grown[:, :-1] |= live[:, 1:]
                    live = grown
                live = live.ravel()
                groups = [(low[k], high[k], cap[k]) for low, high, cap in whole for k in [live[low] | live[high]]]
        worst = 0
        for low, high, cap in groups:
            gap = flat[high] - flat[low]
            excess = np.sign(gap) * np.maximum(np.abs(gap) - cap, 0)
            fa, fb = free[low], free[high]
            share = excess / np.maximum(fa + fb, 1)
            flat[low] += share * fa
            flat[high] -= share * fb
            worst = max(worst, float(np.abs(excess[cap <= street + 1e-9]).max(initial=0)))
        for nodes in plateaus:
            height[nodes] = height[nodes].mean()
        if worst < 0.004 and groups is whole:
            break
        if worst < 0.004:
            groups = whole
    height[:] = flat.reshape(height.shape)
    return worst


def main():
    read = lambda name: json.loads((MAP / f"{name}.json").read_text())
    cities, far, net = finished()[0], read("abertura"), read("malha")
    # A Ponte Hercílio Luz também está na malha, mas não segura o terreno.
    deck = lambda e: e.get("h") and None not in e["h"] and LineString(e["p"]).length > 700
    net = {name: [e for e in edges if not deck(e)] for name, edges in net.items()}
    # Os bairros juntos: o relevo é um só, então não abre degrau na divisa entre eles.
    city = {name: [v for c in cities for v in c[name]] for name in ("coast", "pier", "sand", "canopies", "roads", "streets", "buildings")}
    x0, y0, x1, y1 = far["region"]
    xs, ys = np.meshgrid(np.arange(x0, x1 + 1, CELL), np.arange(y0, y1 + 1, CELL))

    altitude = surface()
    around = [(a, b) for a in range(-40, 41, 10) for b in range(-40, 41, 10) if math.hypot(a, b) <= 42]
    height = np.percentile([altitude(xs + a, ys + b) for a, b in around], 30, axis=0) - LEVEL
    height = np.clip(blur(height, 1.3), 0, None)
    # Nas dunas não há prédio nem copa para tirar: valem as cristas do modelo, só um pouco alisadas.
    bare = unary_union([shapely.make_valid(g) for _, p, g in load("land") if p["class"] == "sand" and g.area > 100000]).buffer(-15)
    shapely.prepare(bare)
    height = np.where(shapely.contains_xy(bare, xs, ys), np.clip(blur(altitude(xs, ys), 0.6) - LEVEL, 0, None), height)
    for x, y, reach, level in ANCHORS:
        pull = np.exp(-0.5 * (np.hypot(xs - x, ys - y) / reach) ** 2 * 2)
        height += (level - height) * np.clip(pull * 1.15, 0, 1)
    mainland, island = far["bend"][0], far["bridge"][1]

    # Água de verdade, pelo contorno: a imagem do solo é grossa demais para a beira das ruas.
    water = build_opening.waters(shapely.box(x0, y0, x1, y1))
    shapely.prepare(water)
    ocean = shapely.contains_xy(water, xs, ys)

    whole = lambda ring: shapely.make_valid(Polygon(ring))
    area = unary_union([whole(c["area"][0]) for c in cities])
    buildings = {b["n"]: Polygon(b["p"][0]) for b in city["buildings"] if b.get("n")}
    coast = MultiLineString(city["coast"])
    low = unary_union([coast.buffer(1), LineString(cities[0]["route"]).buffer(FLAT), buildings[MARKET].buffer(FLAT), buildings[CUSTOMS].buffer(FLAT),
                       *[whole(p[0]) for p in city["pier"]], *[whole(p[0]).intersection(coast.buffer(45)) for p in city["sand"]], *[whole(c["p"][0]) for c in city["canopies"]],
                       # A pista da Beira-Mar que passa por baixo da ponte.
                       *[LineString(r["p"]).buffer(8) for r in net["roads"] if r["v"] > 12 and Point(island).distance(LineString(r["p"])) < 250],
                       SHORE.intersection(area), SEASIDE.intersection(area)])
    flat = np.zeros(xs.shape, bool)
    for part in getattr(low, "geoms", [low]):
        flat |= touched(part, xs, ys)
    head = touched(Point(island).buffer(7), xs, ys)
    other = touched(Point(mainland).buffer(1), xs, ys)
    fixed = ocean | (flat & ~head)
    height[fixed] = 0
    height[head] = HEAD_ISLAND
    height[other] = HEAD_MAINLAND
    fixed |= head | other
    lines = lambda lists, wide: unary_union([LineString(l).buffer(wide) for l in lists if len(l) > 1])
    # Rua que corre por um barranco e tem perfil próprio (tools/passagens.toml): o terreno a acompanha onde pode.
    # Onde não pode, junto da cabeceira e da avenida lá embaixo, ela segue em corte ou com muro de arrimo.
    supported = [plan for plan in plans() if plan.entry.get("apoio")]
    own = lambda road, plan: LineString(road).intersection(plan.line.buffer(3)).length > 20
    # Tabuleiro de ponte sobre a água não segura o terreno: só as pontas dela tocam o chão.
    spans = unary_union([plan.strip(wide=6) for plan in plans() if "perfil" in plan.entry and plan.entry["tipo"] == "carro" and not plan.entry.get("corte")])
    clear = lambda road: [list(part.coords) for part in shapely.get_parts(LineString(road).difference(spans)) if part.length > 1]
    rest = [part for r in net["roads"] if not any(own(r["p"], plan) for plan in supported) for part in clear(r["p"])]
    for plan in supported:
        # Só os nós rentes à rua, e nunca os que seguram outra: ladeira vizinha não paga por esta.
        others = lines(rest, 4)
        near = touched(plan.support(plan.width), xs, ys) & ~fixed & ~touched(others, xs, ys) & (shapely.distance(shapely.points(xs, ys), plan.line) < 13)
        for j, i in np.argwhere(near):
            height[j, i] = plan.wanted(plan.line.project(Point(xs[j, i], ys[j, i])))
        fixed |= near

    cells = shapely.box(xs[:-1, :-1], ys[:-1, :-1], xs[1:, 1:], ys[1:, 1:])

    def crossed(shapes):
        """Células tocadas por alguma destas formas."""
        out = np.zeros(cells.size, bool)
        out[shapely.STRtree(shapes).query(cells.ravel(), "intersects")[0]] = True
        return out.reshape(cells.shape)

    wide = lambda lists, by: [LineString(l).buffer(by) for l in lists if len(l) > 1]
    # Ruas com trânsito e todas as que têm nome, calçadões inclusive. A Almirante Lamego corta o barranco da ponte: ali não.
    away = np.hypot(xs[:-1, :-1] + CELL / 2 - island[0], ys[:-1, :-1] + CELL / 2 - island[1])
    street = crossed(wide(rest, 4))
    # Rua que entra num túnel não alisa o morro por cima dele.
    under = unary_union([plan.strip(*pair, 24) for plan in plans() for pair in plan.entry.get("tunel", [])])
    above = lambda l: [list(part.coords) for part in shapely.get_parts(LineString(l).difference(under)) if part.length > 1] if len(l) > 1 else []
    street |= crossed(wide([part for s in city["streets"] for l in s["l"] for part in above(l)], 4)) & (away > 130)
    asphalt = crossed([shapely.make_valid(Polygon(p[0], p[1:])) for p in city["roads"]]) | crossed(wide([p["p"] for p in net["paths"]], 1))
    steep = np.where(street, STREET, np.where(asphalt, LANE, HILL)) * CELL
    # Na serra a estrada fica no limite por centenas de metros: a folga é para o arredondamento da grade.
    steep[street & (xs[:-1, :-1] > 4900)] = (STREET - 0.0025) * CELL
    # O barranco entre a cabeceira e a avenida que passa embaixo dela.
    steep[(away < 90) & ~street] = CELL * 1.1
    # No continente é igual: a ponte passa por cima da Beira-Mar Continental a 60 m da cabeceira.
    beyond = np.hypot(xs[:-1, :-1] + CELL / 2 - mainland[0], ys[:-1, :-1] + CELL / 2 - mainland[1])
    steep[(beyond < 50) & (xs[:-1, :-1] >= mainland[0] - CELL)] = CELL * 1.5
    steep[(beyond >= 50) & (beyond < 100) & ~street] = CELL * 1.1
    padded = np.pad(steep, 1, constant_values=HILL * CELL)
    limits = np.minimum(padded[:-1, 1:-1], padded[1:, 1:-1]), np.minimum(padded[1:-1, :-1], padded[1:-1, 1:])
    # Os marcos ficam nivelados: o pé da escadaria da Catedral, o Palácio e o Teatro.
    plateaus = [touched(shape, xs, ys) for shape in (cathedral_steps(), buildings[PALACE], buildings[THEATRE], *shapely.get_parts(GROUND["plano"]))]
    worst = settle(height, limits, fixed, plateaus)
    if worst > 1:
        for axis, limit in ((1, limits[0]), (0, limits[1])):
            over = np.abs(np.diff(height, axis=axis)) - limit
            over[limit > STREET * CELL + 1e-9] = 0
            for j, i in list(zip(*np.unravel_index(np.argsort(-over, axis=None)[:4], over.shape))):
                if over[j, i] > 1:
                    print(f"  íngreme demais em ({xs[j, i]:.0f}, {ys[j, i]:.0f}): {over[j, i]:.1f} m além do limite")

    # Grade fina só em volta da área jogável; o resto, um nó a cada dois. Na divisa a fina repete a reta da outra.
    west, south, east, north = (pick(c["bounds"][i] for c in cities) for i, pick in enumerate((min, min, max, max)))
    down = lambda v, o: o + max(0, math.floor((v - MARGIN - o) / COARSE)) * COARSE  # sem passar da borda da área toda
    above = lambda v, o: o + math.ceil((v + MARGIN - o) / COARSE) * COARSE
    a, b, c, d = down(west, x0), down(south, y0), above(east, x0), above(north, y0)
    fine = height[(b - y0) // CELL:(d - y0) // CELL + 1, (a - x0) // CELL:(c - x0) // CELL + 1].copy()
    for edge in (fine[0], fine[-1], fine[:, 0], fine[:, -1]):
        edge[1::2] = (edge[:-1:2] + edge[2::2]) / 2
    # Longe das ruas basta um nó a cada 40 m: os do meio ficam exatamente no plano dos outros, e o jogo desenha a célula grande.
    ys_, xs_ = np.arange(b, d + 1, CELL), np.arange(a, c + 1, CELL)
    close = area.buffer(140)
    shapely.prepare(close)
    big = shapely.box(*(v.ravel() for v in (lambda x, y: (x, y, x + COARSE, y + COARSE))(*np.meshgrid(xs_[:-1:2], ys_[:-1:2]))))
    loose = ~shapely.intersects(close, big).reshape(len(ys_) // 2, len(xs_) // 2)
    even = np.round(fine[::2, ::2] * 5) / 5  # em passos de 20 cm, para a média ser exata em decímetros
    corner = np.zeros(even.shape, bool)
    corner[:-1, :-1] |= loose; corner[1:, :-1] |= loose; corner[:-1, 1:] |= loose; corner[1:, 1:] |= loose
    fine[::2, ::2] = np.where(corner, even, fine[::2, ::2])
    for j, i in np.argwhere(loose):
        q = fine[2 * j:2 * j + 3, 2 * i:2 * i + 3]
        q[0, 1], q[2, 1], q[1, 0], q[1, 2] = (q[0, 0] + q[0, 2]) / 2, (q[2, 0] + q[2, 2]) / 2, (q[0, 0] + q[2, 0]) / 2, (q[0, 2] + q[2, 2]) / 2
        q[1, 1] = (q[0, 2] + q[2, 0]) / 2  # na diagonal em que o jogo dobra a célula
    rows = lambda grid: [[round(float(v) * 10) for v in line] for line in grid]
    result = {"fino": {"cell": CELL, "x": a, "y": b, "h": rows(fine)},
              "longe": {"cell": COARSE, "x": x0, "y": y0, "h": rows(height[::2, ::2])}}
    target = MAP / "relevo.json"
    save(target, result)
    print(f"grade de {fine.shape[1]} x {fine.shape[0]} nós, até {fine.max():.1f} m, rua até {worst:.3f} m além do limite por passo, {target.stat().st_size // 1024} KB")


if __name__ == "__main__":
    run(main)
