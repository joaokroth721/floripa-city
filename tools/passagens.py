"""Passagens por cima e por baixo do chão: src/map/passagens.json, a partir de tools/passagens.toml.

Uso: python tools/passagens.py (depois de build_relief.py; tools/mapa.py já o chama)

Aqui se faz toda a conta: seções transversais com altura, muros, guarda-corpos e pilares. O jogo só lê, em pedaços:
cut_map.py reparte cada passagem pelos quadrados da cidade.
"""
import json
import math
import tomllib

import numpy as np
import shapely
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import substring, unary_union

from regioes import MAP, ROOT, MapError, run, save, tile_of

FILE = ROOT / "tools" / "passagens.toml"
OUTPUT = MAP / "passagens.json"
STEP = 5        # metros entre seções
EASE = 14       # metros de concordância entre rampa e trecho plano
ROOM = 2.6      # altura livre a partir da qual se passa por baixo
RAIL = 0.95     # guarda-corpo
CLEAR, ROOF = 5.2, 0.6  # altura livre de um túnel e a laje por cima dela; CLEAR é o de src/passages.ts
FLUSH = 0.3     # diferença de nível que dispensa muro
OPEN, CUT, TUNNEL, STAIRS = 1, 2, 4, 8  # marcas de cada trecho, as mesmas de src/passages.ts
KEYS = {"id", "via", "nome", "tipo", "largura", "calcada", "altura", "rampa", "encontro", "perfil", "acima", "de", "ate", "suspensa",
        "degraus", "acesso", "emenda", "corte", "tunel", "apoio", "fim", "espessura", "guarda", "estimada", "nota"}


def read(path=FILE):
    data = tomllib.loads(path.read_text())
    seen = set()
    for entry in data.get("passagem", []):
        where = f"{path.name}, passagem {entry.get('id', '?')}"
        if unknown := entry.keys() - KEYS:
            raise MapError(f"{where}: não conheço {', '.join(sorted(unknown))}")
        if missing := {"id", "via", "tipo", "largura"} - entry.keys():
            raise MapError(f"{where}: falta {', '.join(sorted(missing))}")
        if ("altura" in entry) == ("perfil" in entry):
            raise MapError(f"{where}: use altura ou perfil, um dos dois")
        if entry["tipo"] not in ("carro", "pe") or entry["id"] in seen:
            raise MapError(f"{where}: tipo tem de ser carro ou pe, e o id não pode se repetir")
        seen.add(entry["id"])
    return data


def doors():
    """Caminhos até a entrada de passagens que ficam na borda: por eles também se anda."""
    return unary_union([LineString(e["acesso"]).buffer(5) for e in read().get("passagem", []) if "acesso" in e])


def matches(props, via):
    """O id do segmento, ou o do caminho no OpenStreetMap (w123)."""
    return props["id"].startswith(via) or any((s.get("record_id") or "").split("@")[0] == via for s in props["sources"])


def flagged(props, name, length):
    """Trechos, em metros, com a marca is_bridge ou is_tunnel."""
    return [[v * length for v in rule.get("between") or (0, 1)] for rule in props.get("road_flags") or [] if name in rule["values"]]


class Plan:
    """O que se sabe de uma passagem antes de conhecer o terreno: traçado, extensão e perfil pedido."""

    def __init__(self, entry, name, props, line):
        self.entry, self.id, self.props = entry, entry["id"], props
        self.name = entry.get("nome") or name
        self.line = LineString([c[:2] for c in line.coords])
        self.width, length = entry["largura"], self.line.length
        spans = flagged(props, "is_bridge", length)
        self.hung = entry.get("suspensa") or (spans[0] if spans else [0, 0])
        # Viaduto nas duas pontas de um túnel: suspensa = [[a, b], [c, d]].
        self.hangs = self.hung if isinstance(self.hung[0], list) else [self.hung]
        if "altura" in entry:
            slope, start = entry.get("rampa", 0.06), entry.get("encontro", 3.2)
            a, b = self.hung
            run_ = start / slope
            self.trapeze = (max(0.0, a - run_), min(length, b + run_), slope, entry["altura"])
            self.ease = min(EASE, 3.0 if entry["altura"] < 2 else EASE)
            ends = self.trapeze[0] - self.ease / 2, self.trapeze[1] + self.ease / 2
        else:
            self.trapeze, self.ease = None, 6.0
            ends = entry["perfil"][0][0], entry["perfil"][-1][0]
        self.start, self.end = max(0.0, entry.get("de", ends[0])), min(length, entry.get("ate", ends[1]))
        if self.end - self.start < 1:
            raise MapError(f"passagem {self.id}: a extensão ficou vazia")
        a, b = entry.get("fim", (-1, -1))
        self.stops = (a if a >= 0 else None, b if b >= 0 else None)

    def strip(self, a=None, b=None, wide=None):
        """A área que a passagem ocupa vista de cima."""
        piece = substring(self.line, self.start if a is None else a, self.end if b is None else b)
        return piece.buffer((wide or self.width) / 2, cap_style="flat", join_style="mitre", mitre_limit=2)

    def support(self, wide):
        """A faixa em que o terreno acompanha a rua: a extensão inteira do perfil, mesmo onde não há muro."""
        return self.strip(self.entry["perfil"][0][0], self.entry["perfil"][-1][0], wide)

    def reach(self):
        """Por onde se anda e passa o trânsito, mesmo fora da área desenhada: até um pouco depois do fim."""
        a, b = self.stops
        return self.strip(self.start if a is None else max(self.start, a - 8), self.end if b is None else min(self.end, b + 8), 2)

    def wanted(self, s):
        """Altura pedida: sobre o chão, ou no nível do jogo."""
        if self.trapeze:
            a, b, slope, top = self.trapeze
            raw = lambda v: max(0.0, min(top, (v - a) * slope, (b - v) * slope))
        else:
            stations, levels = zip(*self.entry["perfil"])
            raw = lambda v: float(np.interp(v, stations, levels))
        if any(a - 0.01 <= s <= b + 0.01 for a, b in self.entry.get("degraus", [])):
            return raw(s)
        return float(np.mean([raw(s + d) for d in np.linspace(-self.ease / 2, self.ease / 2, 15)]))


def plans(entries=None):
    """As passagens do arquivo, com o traçado do dado aberto. Reclama de ponte ou túnel que ninguém decidiu."""
    from build_map import AREA, load
    data = entries or read()
    found, known = [], [v for e in data.get("ignorar", []) for v in e["via"]]
    roads = [(n, p, g) for n, p, g in load("segment") if p["subtype"] == "road"]
    if not any("road_flags" in p for _, p, _ in roads):
        raise MapError("data/raw/segment.geojson foi baixado sem as marcas de ponte e túnel: rode python tools/fetch_overture.py segment")
    for entry in data.get("passagem", []):
        hit = [(n, p, g) for n, p, g in roads if matches(p, entry["via"])]
        if len(hit) != 1:
            raise MapError(f"passagem {entry['id']}: {len(hit)} segmentos com o id {entry['via']} no dado aberto")
        known.append(entry["via"])
        found.append(Plan(entry, *hit[0]))
    for n, p, g in roads:
        flags = {v for rule in p.get("road_flags") or [] for v in rule["values"]}
        if flags & {"is_bridge", "is_tunnel"} and g.intersects(AREA) and not any(matches(p, v) for v in known):
            raise MapError(f"{n or p['class']} ({p['id'][:8]}) é ponte ou túnel no dado aberto e não está em {FILE.name}: "
                           "acrescente em [[passagem]] ou, com o motivo, em [[ignorar]]")
    return found


def grounded(plan):
    """O que sobra da via no chão: sem o trecho em que ela sobe. Rua em corte continua inteira; quem abre o chão é cut_map."""
    if plan.entry.get("corte"):
        return [plan.line]
    parts = [substring(plan.line, 0, plan.start + 2), substring(plan.line, plan.end - 2, plan.line.length)]
    return [p for p in parts if p.geom_type == "LineString" and p.length > 0.5]


class Terrain:
    """A mesma conta de height, em src/relief.ts."""

    def __init__(self, data=None):
        data = data or json.loads((MAP / "relevo.json").read_text())
        self.grids = [(g["cell"], g["x"], g["y"], np.array(g["h"]) / 10) for g in (data["fino"], data["longe"])]

    def at(self, x, y):
        for k, (cell, x0, y0, h) in enumerate(self.grids):
            rows, cols = h.shape
            u, v = (x - x0) / cell, (y - y0) / cell
            if k == 0 and not (0 <= u < cols - 1 and 0 <= v < rows - 1):
                continue
            u, v = min(cols - 1.0001, max(0, u)), min(rows - 1.0001, max(0, v))
            i, j = int(u), int(v)
            a, b = u - i, v - j
            if a + b <= 1:
                return h[j, i] + (h[j, i + 1] - h[j, i]) * a + (h[j + 1, i] - h[j, i]) * b
            return h[j + 1, i + 1] + (h[j + 1, i] - h[j + 1, i + 1]) * (1 - a) + (h[j, i + 1] - h[j + 1, i + 1]) * (1 - b)


def smooth(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def prepare(items, land):
    ready = []
    for plan in items:
        ready.append(Passage(plan, land, ready))
    return ready


class Passage:
    """Uma passagem pronta: seções [esquerda x, y, direita x, y, altura], do começo ao fim da via."""

    def __init__(self, plan, land, others=()):
        self.plan, entry = plan, plan.entry
        a, b, line = plan.start, plan.end, plan.line
        corners = [line.project(Point(c)) for c in line.coords]
        stations = set(np.linspace(a, b, max(2, math.ceil((b - a) / STEP) + 1)))
        stations |= {s for s in [*(v for pair in plan.hangs for v in pair), *(v for pair in entry.get("degraus", []) + entry.get("tunel", []) for v in pair), *(v for v in plan.stops if v)] if a < s < b}
        # Perto das bocas de um túnel as seções são curtas: é por elas que o morro se abre.
        for m, way in [(m, way) for pair in entry.get("tunel", []) for m, way in zip(pair, (1, -1))]:
            stations |= {m + way * 2.5 * k for k in range(1, 28)}
        stations = sorted(stations)
        # Vértice do traçado muito perto de uma seção: ela se muda para lá, em vez de nascer uma lasca.
        for c in corners:
            if a + 1 < c < b - 1:
                k = min(range(len(stations)), key=lambda i: abs(stations[i] - c))
                if 0 < k < len(stations) - 1 and abs(stations[k] - c) < STEP / 2:
                    stations[k] = c
                else:
                    stations.append(c)
                    stations.sort()
        kept = [stations[0]]
        for s in stations[1:]:
            if s - kept[-1] > 0.4:
                kept.append(s)
        kept[-1] = b
        self.stations = kept
        self.centers = [line.interpolate(s).coords[0] for s in kept]
        # A ponta sai do chão ou, se cair em outra passagem já feita, do piso dela.
        floor = lambda p: next((z for z in (o.inside(*p) for o in others) if z is not None), land.at(*p)) if entry.get("corte") else land.at(*p)
        ends = [floor(self.centers[0]), floor(self.centers[-1])]
        relative = "altura" in entry or entry.get("acima")
        self.z = []
        for s, c in zip(kept, self.centers):
            z = plan.wanted(s) + (ends[0] + (ends[1] - ends[0]) * (s - a) / (b - a) if relative else 0)
            # Nas pontas a passagem começa exatamente no nível do chão.
            if not relative:
                for end, there in ((a, ends[0]), (b, ends[1])):
                    z += (there - plan.wanted(end)) * (1 - smooth(abs(s - end) / entry.get("emenda", 14)))
            self.z.append(float(z))
        self.z[0], self.z[-1] = map(float, ends)
        self.sections = [self.section(i) for i in range(len(kept))]

    def section(self, i):
        p, half = self.centers, self.plan.width / 2
        def way(a, b):
            n = math.dist(a, b)
            return (b[0] - a[0]) / n, (b[1] - a[1]) / n
        u = way(p[i - 1], p[i]) if i else way(p[0], p[1])
        v = way(p[i], p[i + 1]) if i < len(p) - 1 else u
        n = math.hypot(u[0] + v[0], u[1] + v[1])
        t = (u[0] + v[0]) / n, (u[1] + v[1]) / n
        wide = half / max(0.6, t[0] * u[0] + t[1] * u[1])
        x, y = p[i]
        return [x - t[1] * wide, y + t[0] * wide, x + t[1] * wide, y - t[0] * wide]

    def inside(self, x, y):
        """Altura neste ponto, ou None fora da passagem."""
        for i in range(len(self.sections) - 1):
            a, b = self.sections[i], self.sections[i + 1]
            quad = [(a[0], a[1]), (b[0], b[1]), (b[2], b[3]), (a[2], a[3])]
            if all((q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]) <= 1e-6 for p, q in zip(quad, quad[1:] + quad[:1])):
                away = lambda s: abs((s[2] - s[0]) * (y - s[1]) - (s[3] - s[1]) * (x - s[0])) / math.hypot(s[2] - s[0], s[3] - s[1])
                d, e = away(a), away(b)
                return self.z[i] + (self.z[i + 1] - self.z[i]) * d / (d + e or 1)
        return None

    def height(self, s):
        """Altura a s metros do começo da via, ou None onde ela está no chão."""
        if s < self.stations[0] - 0.05 or s > self.stations[-1] + 0.05:
            return None
        return float(np.interp(s, self.stations, self.z))

    def exposed(self, i, land):
        """Boca de túnel: aqui o morro passa pelo meio do vão, ou só cobre parte da laje, e tem de se abrir."""
        ground = [land.at(a[0] + (a[2] - a[0]) * t, a[1] + (a[3] - a[1]) * t) - z for a, z in zip(self.sections[i:i + 2], self.z[i:i + 2]) for t in (0, 0.25, 0.5, 0.75, 1)]
        return max(ground) > -0.4 and min(ground) < CLEAR + ROOF + 0.1

    def flags(self, land):
        out = []
        entry = self.plan.entry
        within = lambda s, spans: any(a - 0.01 <= s <= b + 0.01 for a, b in spans)
        for i in range(len(self.stations) - 1):
            s = (self.stations[i] + self.stations[i + 1]) / 2
            f = STAIRS if within(s, entry.get("degraus", [])) else 0
            if within(s, entry.get("tunel", [])):
                f |= TUNNEL
                if self.exposed(i, land):
                    f |= CUT
            elif within(s, [h for h in self.plan.hangs if h[1] > h[0]]):
                f |= OPEN
            elif entry.get("corte"):
                f |= CUT
            out.append(f)
        return out


def bridge():
    """Cabeceira da Ponte Hercílio Luz, que tem medidas próprias em src/deck.ts: eixo, meia largura e altura."""
    from build_map import BRIDGE
    head, tail = np.array(BRIDGE.coords[1]), np.array(BRIDGE.coords[0])
    way = (tail - head) / np.linalg.norm(tail - head)

    def over(x, y, landing):
        d = np.array([x, y]) - head
        left, side = float(d @ way), float(d[0] * way[1] - d[1] * way[0])
        return landing + (30 - landing) * min(1, left / 240) if left > 0 and abs(side) < 5.4 else None

    return over, tuple(map(float, head))


def barriers(passage, others, land, over):
    """Muros e guarda-corpos: [x, y, pé, topo, x, y, pé, topo, tipo]. tipo: 0 mureta, 1 grade, 2 muro de arrimo."""
    out, entry, thick = [], passage.plan.entry, passage.plan.entry.get("espessura", 1.0)
    kind = 1 if entry.get("guarda") == "grade" else 0
    flags = passage.flags(land)
    for i, flag in enumerate(flags):
        a, b = passage.sections[i], passage.sections[i + 1]
        za, zb = passage.z[i], passage.z[i + 1]
        for side in (0, 2):
            p, q = np.array(a[side:side + 2]), np.array(b[side:side + 2])
            length = float(np.linalg.norm(q - p))
            if length < 0.3:
                continue
            out_ = np.array([-(q - p)[1], (q - p)[0]]) / length * (1 if side == 0 else -1)
            pieces = max(1, math.ceil(length / 1.5))
            run_ = []
            for k in range(pieces):
                t0, t1 = k / pieces, (k + 1) / pieces
                m = p + (q - p) * (t0 + t1) / 2
                z = za + (zb - za) * (t0 + t1) / 2
                beyond = m + out_ * 0.5
                run_.append((t0, t1, wall_at(m, beyond, z, flag, others, land, over, thick, kind)))
            # Junta os pedaços iguais em um só.
            k = 0
            while k < len(run_):
                j = k
                while j + 1 < len(run_) and (run_[j + 1][2] is None) == (run_[k][2] is None) and (run_[k][2] is None or run_[j + 1][2][2] == run_[k][2][2] and run_[j + 1][2][3] == run_[k][2][3]):
                    j += 1
                if run_[k][2] is not None:
                    t0, t1 = run_[k][0], run_[j][1]
                    ends = []
                    for t in (t0, t1):
                        m, z = p + (q - p) * t, za + (zb - za) * t
                        ends.append((m, *wall_at(m, m + out_ * 0.5, z, flag, others, land, over, thick, kind, run_[k][2])[:2]))
                    inset = -out_ * 0.12
                    row = []
                    for m, low, high in ends:
                        m = m + inset
                        row += [round(float(m[0]), 2), round(float(m[1]), 2), round(float(low), 2) + 0.0, round(float(high), 2) + 0.0]  # sem -0.0
                    out.append(row + [run_[k][2][2]])
                k = j + 1
    return out


def wall_at(m, beyond, z, flag, others, land, over, thick, kind, like=None):
    """Pé, topo, tipo e se é tampado neste ponto da borda, ou None se ali se passa livre. like: obriga a ser do mesmo tipo."""
    ground = land.at(*beyond)
    if flag & TUNNEL:
        # Na boca, a parede segura o morro dos dois lados e serve de guarda-corpo para quem está em cima dele.
        return (min(ground, z) - 0.4 if flag & CUT or ground < z else z - 0.3), max(z + CLEAR + ROOF, ground + RAIL if flag & CUT else 0), 2, 0
    for other in others:
        # Rua em corte que encontra outra no mesmo nível: fica aberto. Elevados lado a lado têm cada um a sua mureta.
        there = other.inside(*beyond) if like is None and flag & CUT and other.plan.entry.get("corte") else None
        if there is not None and abs(there - z) < 0.7:
            return None
    roof = over(*m)
    if flag & CUT and ground > z + (FLUSH if like is None else -9) and (like is None or like[2] == 2):
        cap = ground + RAIL
        covered = roof is not None and roof - 0.9 < cap
        if like is not None:
            covered = bool(like[3])
        return z - 0.3, max(z + 0.2, min(ground, roof - 0.9) if covered and roof is not None else ground if covered else cap), 2, int(covered)
    if not flag & OPEN:
        if like is None and abs(z - ground) < FLUSH:
            return None
        return min(ground, z) - 0.4, z + RAIL, kind if kind else 0, 0
    if z - ground < ROOM:
        return min(ground, z) - 0.4 if thick > 0.6 else z - thick, z + RAIL, kind, 0
    return z - thick, z + RAIL, kind, 0


def gates(passage, land):
    """Testeiras de um túnel: a da boca, por cima do vão, e a de dentro do corte, que segura o morro acima da laje."""
    out, flags = [], passage.flags(land)
    for i in range(1, len(flags)):
        a, b = flags[i - 1], flags[i]
        x, y, u, v = passage.sections[i]
        z = passage.z[i]
        if bool(a & TUNNEL) != bool(b & TUNNEL):
            top = z + CLEAR + 1.8
        elif a & b & TUNNEL and (a ^ b) & CUT:
            top = max(land.at(x + (u - x) * t, y + (v - y) * t) for t in (0, 0.25, 0.5, 0.75, 1)) + RAIL
            if top < z + CLEAR + ROOF:  # o corte começa com o morro ainda abaixo da laje: nada a segurar
                continue
        else:
            continue
        out.append([round(x, 2), round(y, 2), round(z + CLEAR, 2), round(top, 2), round(u, 2), round(v, 2), round(z + CLEAR, 2), round(top, 2), 2])
    return out


def piers(passage, land, busy):
    """Pilares: [x, y, rumo do eixo, ao longo, de través, pé, topo]. Posição estimada, sempre fora das pistas de baixo."""
    plan, entry = passage.plan, passage.plan.entry
    if len(plan.hangs) > 1:
        return [p for hang in plan.hangs for p in row(passage, land, busy, *hang)]
    return row(passage, land, busy, *plan.hung)


def row(passage, land, busy, a, b):
    plan, entry = passage.plan, passage.plan.entry
    thick, out = entry.get("espessura", 1.0), []
    if b - a < 10:
        return out
    size, gap = ((1.2, 2.2), 26) if plan.width > 5 else ((0.5, 0.5), 15)
    count = max(1, round((b - a) / gap))
    for k in range(1, count):
        for shift in (0, 2, -2, 4, -4, 6, -6, 8, -8, 10, -10):
            s = a + (b - a) * k / count + shift
            z = passage.height(s)
            if z is None:
                continue
            p, q = plan.line.interpolate(s - 0.5), plan.line.interpolate(s + 0.5)
            x, y = (p.x + q.x) / 2, (p.y + q.y) / 2
            ground = land.at(x, y)
            if z - ground < ROOM or busy.distance(Point(x, y)) < max(size) / 2 + 0.6:
                continue
            out.append([round(x, 2), round(y, 2), round(math.atan2(q.y - p.y, q.x - p.x), 3), *size, round(ground - 1, 2), round(z - thick, 2)])
            break
    return out


def build(items, land):
    from build_map import WIDTHS, load
    ready = prepare(items, land)
    inside, head = bridge()
    landing = land.at(*head)
    # A pista e, nas avenidas, a calçada dela.
    lanes = [(p["id"], g.buffer(WIDTHS.get(p["class"], 2.4) / 2 + (2 if p["class"] in ("primary", "secondary") else 0))) for _, p, g in load("segment")
             if p["subtype"] == "road" and any(g.distance(i.line) < 5 for i in items)]
    result = []
    for passage in ready:
        plan, entry = passage.plan, passage.plan.entry
        others = [p for p in ready if p is not passage]
        # A alça que passa por baixo dela mesma também é pista: onde a própria via está no chão não se põe pilar.
        busy = unary_union([shape for i, shape in lanes if i != plan.props["id"]] + [part.buffer(plan.width / 2) for part in grounded(plan)])
        flags = passage.flags(land)
        data = {
            "id": plan.id, "n": plan.name, "k": entry["tipo"], "w": plan.width,
            "s": [[round(v, 2) for v in (*section, z)] for section, z in zip(passage.sections, passage.z)], "f": flags,
            "walls": barriers(passage, others, land, lambda x, y: inside(x, y, landing)) + gates(passage, land), "piers": piers(passage, land, busy),
            "t": entry.get("espessura", 1.0),
        }
        if entry.get("calcada"):
            data["c"] = entry["calcada"]
        stops = []
        for at, way in zip(plan.stops, (-1, 1)):
            if at is not None:
                p, q = plan.line.interpolate(at - 0.5), plan.line.interpolate(at + 0.5)
                n = math.dist((p.x, p.y), (q.x, q.y))
                stops.append([round((p.x + q.x) / 2, 2), round((p.y + q.y) / 2, 2), round((q.x - p.x) / n * way, 4), round((q.y - p.y) / n * way, 4)])
        if stops:
            data["end"] = stops
        if entry.get("estimada", True):
            data["e"] = 1
        steps = [abs(b - a) / max(0.1, s1 - s0) for (a, b, s0, s1, f) in zip(passage.z, passage.z[1:], passage.stations, passage.stations[1:], flags) if not f & STAIRS]
        print(f"  {plan.id}: {plan.end - plan.start:.0f} m, de {min(passage.z):.1f} a {max(passage.z):.1f} m, rampa até {100 * max(steps, default=0):.1f}%, "
              f"{len(data['walls'])} muros, {len(data['piers'])} pilares" + (" (altura estimada)" if data.get("e") else ""))
        result.append(data)
    return ready, result


def trenches(data):
    """O chão que deixa de existir: a rua em corte e o começo aberto de um túnel. As pontas ficam por cima do piso, sem fresta."""
    out = []
    for passage in data:
        for i, flag in enumerate(passage["f"]):
            if flag & CUT and 0 < i < len(passage["f"]) - 1:
                a, b = passage["s"][i], passage["s"][i + 1]
                out.append(Polygon([a[0:2], b[0:2], b[2:4], a[2:4]]).buffer(0.01))
    return unary_union(out) if out else Polygon()


def pieces(data):
    """Cada passagem repartida pelos quadrados onde cai o meio de cada trecho."""
    tiles = {}
    for passage in data:
        same = {k: v for k, v in passage.items() if k not in ("s", "f", "walls", "piers", "end")}
        homes = [tile_of(sum(a[0:4:2] + b[0:4:2]) / 4, sum(a[1:4:2] + b[1:4:2]) / 4) for a, b in zip(passage["s"], passage["s"][1:])]
        runs, start = {}, 0
        for i in range(1, len(homes) + 1):
            if i == len(homes) or homes[i] != homes[start]:
                runs.setdefault(homes[start], []).append((start, i))
                start = i
        for key, list_ in runs.items():
            for a, b in list_:
                # last: há continuação no quadrado vizinho, e a ponta não leva acabamento.
                tiles.setdefault(key, []).append({**same, "s": passage["s"][a:b + 1], "f": passage["f"][a:b],
                                                  "walls": [], "piers": [], **({"end": passage["end"]} if "end" in passage else {})})
        for name, spot in (("walls", lambda w: ((w[0] + w[4]) / 2, (w[1] + w[5]) / 2)), ("piers", lambda p: p[:2])):
            for item in passage[name]:
                key = tile_of(*spot(item))
                home = next((t for t in tiles.get(key, []) if t["id"] == passage["id"]), None)
                if home is None:
                    home = {**same, "s": [], "f": [], "walls": [], "piers": []}
                    tiles.setdefault(key, []).append(home)
                home[name].append(item)
    return tiles


def finished():
    """O que está gravado; vazio se ainda não foi gerado."""
    return json.loads(OUTPUT.read_text()) if OUTPUT.exists() else []


def lift(net, ready):
    """Põe na malha a altura de quem anda por uma passagem: um valor por ponto, ou null onde é o próprio chão."""
    by_id = {p.plan.id: p for p in ready}
    for edge in net["roads"] + net["paths"]:
        passage = by_id.get(edge.get("q"))
        edge.pop("h", None)
        if passage is None:
            edge.pop("q", None)
            continue
        line, axis = LineString(edge["p"]), passage.plan.line
        cuts = {line.project(Point(p)) for p in edge["p"]}
        inner = [line.project(axis.interpolate(s)) for s in passage.stations if line.distance(axis.interpolate(s)) < passage.plan.width]
        cuts |= {c for c in inner if 0.3 < c < line.length - 0.3}
        order = [c for i, c in enumerate(sorted(cuts))]
        points = [line.interpolate(c) for c in order]
        heights = [passage.height(axis.project(p)) for p in points]
        if all(h is None for h in heights):
            edge.pop("q", None)
            continue
        kept = [i for i in range(len(points)) if i in (0, len(points) - 1) or order[i] - order[i - 1] > 0.25]
        edge["p"] = [[round(points[i].x, 1), round(points[i].y, 1)] for i in kept]
        edge["h"] = [None if heights[i] is None else round(heights[i], 2) for i in kept]
        edge.pop("q", None)
    return net


def main():
    land = Terrain()
    ready, result = build(plans(), land)
    save(OUTPUT, result)
    print(f"{len(result)} passagens, {OUTPUT.stat().st_size // 1024} KB")
    return ready


if __name__ == "__main__":
    run(lambda: main() and None)
