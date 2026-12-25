"""Aplica tools/correcoes.toml sobre o mapa gerado. Nunca grava: devolve cópias corrigidas."""
import math
import re
import tomllib

import shapely
from shapely.geometry import LineString, Point, Polygon

from regioes import ROOT, MapError, tile_of

FILE = ROOT / "tools" / "correcoes.toml"
SURVEY = ROOT / "tools" / "fachadas.toml"  # levantamento por foto; vem antes, e correcoes.toml vale por cima
FLOOR = 3.2
REACH = 2  # metros: até onde se procura a árvore, o poste ou o banco indicado
ROOFS = ("telha", "platibanda", "laje")
# Os mesmos de BAYS em src/facades.ts.
BAYS = ("liso", "portaArco", "portaReta", "enrolar", "vitrine", "lojaModerna", "guilhotina", "veneziana", "arco", "sacada",
        "deco", "aluminio", "persiana", "faixa", "aco", "portaria", "garagem", "moldura", "esquadria", "janelinha", "varanda",
        "varandaVidro", "cortina", "brise",
        "padaria", "cafe", "tecidos", "armarinho", "livros", "sapatos", "flores", "otica")
# Os mesmos de Elemento em src/types.ts.
PARTS = ("curva", "pilotis", "balanco", "arcos", "cunhais", "balaustrada", "aletas", "torre")
LOOK = {"altura", "andares", "cor", "telhado", "janelas", "terreo", "sem_loja", "marquise", "elementos", "toldo", "cor_marquise"}
# Onde cada tipo fica no mapa. O primeiro é o padrão; os da orla têm rumo.
KINDS = {"arvore": {"comum": "trees", "alta": "shade", "imperial": "royal", "palmeira": "palms"},
         "poste": {"globo": "globes", "orla": "lamps"}, "banco": {"orla": "benches"},
         # Qualquer objeto do catálogo do jogo (src/objetos/catalogo.ts) que não tenha lista própria.
         "objeto": {name: name for name in ("placa", "semaforo", "posteFiacao", "lixeiraCasa", "orelhao", "bicicletario", "banco", "vaso", "lixeira", "banca")}}
KEYS = {"predio": {"id", "ponto", "marco", "remover", "nota"} | LOOK,
        "novo_predio": {"contorno", "ponto", "largura", "fundo", "rumo", "nota"} | LOOK,
        **{kind: {"em", "para", "remover", "acrescentar", "tipo", "rumo", "nota"} | ({"ruas"} if kind == "objeto" else set()) for kind in KINDS}}


def number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def spot(value):
    return isinstance(value, list) and len(value) == 2 and all(map(number, value))


def paint(value):
    return isinstance(value, str) and re.fullmatch("#[0-9a-fA-F]{6}", value)


def bays(value):
    return isinstance(value, list) and len(value) in (1, 2) and all(v in BAYS for v in value)


CHECKS = {
    "id": (lambda v: isinstance(v, str), "texto"), "marco": (lambda v: isinstance(v, str), "texto"),
    "nota": (lambda v: isinstance(v, str), "texto"), "tipo": (lambda v: isinstance(v, str), "texto"),
    "altura": (lambda v: number(v) and 1 <= v <= 300, "metros, de 1 a 300"),
    "andares": (lambda v: isinstance(v, int) and not isinstance(v, bool) and 1 <= v <= 90, "número inteiro, de 1 a 90"),
    **{k: (paint, 'no formato "#a8c6e0"') for k in ("cor", "toldo", "cor_marquise")},
    "elementos": (lambda v: isinstance(v, list) and all(p in PARTS for p in v), "lista de: " + ", ".join(PARTS)),
    "telhado": (lambda v: v in ROOFS, "um de: " + ", ".join(ROOFS)),
    "janelas": (bays, "um ou dois vãos de: " + ", ".join(BAYS)), "terreo": (bays, "um ou dois vãos de: " + ", ".join(BAYS)),
    "sem_loja": (lambda v: isinstance(v, bool), "true ou false"), "marquise": (lambda v: isinstance(v, bool), "true ou false"), "remover": (lambda v: v is True, "true"),
    "rumo": (number, "graus"), "largura": (lambda v: number(v) and v > 0, "metros"), "fundo": (lambda v: number(v) and v > 0, "metros"),
    "ruas": (lambda v: isinstance(v, list) and len(v) in (1, 2) and all(isinstance(n, str) and n for n in v), "um ou dois nomes"),
    "contorno": (lambda v: isinstance(v, list) and len(v) > 2 and all(map(spot, v)), "lista de três ou mais pontos [x, y]"),
    **{k: (spot, "[x, y] em metros") for k in ("ponto", "em", "para", "acrescentar")},
}


def fail(errors):
    if errors:
        raise MapError(f"{len(errors)} problema(s) nas correções; nada foi aplicado:\n  - " + "\n  - ".join(errors))


def label(kind, order, entry):
    target = next((f"{k} {entry[k]}" for k in ("id", "marco", "ponto", "em", "acrescentar", "contorno") if k in entry), "sem alvo")
    return f"[[{kind}]] nº {order} ({target})"


def read_fixes(path=FILE):
    """As correções do arquivo, já conferidas no que dá para conferir sem o mapa."""
    if not path.exists():
        return {}
    try:
        data = tomllib.loads(path.read_text())
    except tomllib.TOMLDecodeError as e:
        raise MapError(f"{path.name}: {e}") from None
    errors = []
    for kind, entries in data.items():
        if kind not in KEYS or not isinstance(entries, list):
            errors.append(f"seção [[{kind}]] desconhecida; use " + ", ".join(f"[[{k}]]" for k in KEYS))
            continue
        for order, entry in enumerate(entries, 1):
            where = label(kind, order, entry)
            before = len(errors)
            for key, value in entry.items():
                if key not in KEYS[kind]:
                    errors.append(f"{where}: não conheço o campo {key}; use {', '.join(sorted(KEYS[kind]))}")
                elif not CHECKS[key][0](value):
                    errors.append(f"{where}: {key} deve ser {CHECKS[key][1]}")
            if len(errors) == before:
                problem = shape_of_entry(kind, entry)
                if problem:
                    errors.append(f"{where}: {problem}")
    fail(errors)
    return data


def shape_of_entry(kind, entry):
    """O que falta ou sobra em uma correção."""
    has = entry.keys()
    if kind == "predio":
        if len(has & {"id", "ponto", "marco"}) != 1:
            return "diga qual é o prédio com id, ponto ou marco (só um deles)"
        if not has & (LOOK | {"remover"}):
            return "não diz o que mudar"
        if "remover" in has and has & LOOK:
            return "remover não combina com outras mudanças"
        if "marco" in has and has & (LOOK | {"remover"}) != {"altura"}:
            return "nos marcos só a altura pode mudar: o desenho deles é do jogo"
    elif kind == "novo_predio":
        if ("contorno" in has) == bool(has & {"ponto", "largura", "fundo", "rumo"}):
            return "use contorno, ou então ponto, largura e fundo"
        if "contorno" not in has and not {"ponto", "largura", "fundo"} <= has:
            return "o retângulo precisa de ponto, largura e fundo"
        if not has & {"altura", "andares"}:
            return "falta altura ou andares"
    else:
        if ("em" in has) == ("acrescentar" in has):
            return "use em (com para ou remover) ou acrescentar"
        if "em" in has and ("para" in has) == ("remover" in has):
            return "com em, use para ou remover"
        if "acrescentar" in has and has & {"para", "remover"}:
            return "acrescentar não combina com para nem remover"
        if "tipo" in has and "em" in has:
            return "tipo só vale com acrescentar"
        if kind == "objeto" and "acrescentar" in has and "tipo" not in has:
            return f"falta o tipo: {', '.join(KINDS[kind])}"
        if ("ruas" in has) != (entry.get("tipo") == "placa"):
            return "ruas = [...] vai com acrescentar e tipo = \"placa\", e a placa precisa dele"
        if entry.get("tipo", next(iter(KINDS[kind]))) not in KINDS[kind]:
            return f"tipo deve ser um de: {', '.join(KINDS[kind])}"
    return None


def landmark_heights(fixes):
    return {e["marco"]: e["altura"] for e in fixes.get("predio", []) if "marco" in e}


def dressed(building, entry):
    """Cópia do prédio com a aparência pedida."""
    b, look = dict(building), dict(building.get("x", {}))
    if "altura" in entry or "andares" in entry:
        look.pop("andares", None)  # a altura e os andares valem juntos: os de uma correção anterior saem
        b["h"] = round(float(entry.get("altura", entry.get("andares", 0) * FLOOR + 0.6)), 1)
    if "andares" in entry and "altura" in entry:
        look["andares"] = entry["andares"]
    for key, name in (("cor", "cor"), ("toldo", "toldo"), ("cor_marquise", "laje")):
        if key in entry:
            look[name] = int(entry[key][1:], 16)
    if "elementos" in entry:
        look["elementos"] = list(entry["elementos"])
    if "telhado" in entry:
        look["telhado"] = entry["telhado"]
    for key in ("janelas", "terreo"):
        if key in entry:
            look[key] = [entry[key][0], entry[key][-1]]
    if "marquise" in entry:
        look["marquise"] = entry["marquise"]
    if entry.get("sem_loja"):
        b["s"] = 1
    elif "sem_loja" in entry:
        b.pop("s", None)
    return {**b, "x": look} if look else b


def footprint(entry):
    if "contorno" in entry:
        return Polygon(entry["contorno"])
    (x, y), a = entry["ponto"], math.radians(entry.get("rumo", 0))
    w, d = entry["largura"] / 2, entry["fundo"] / 2
    # A frente fica do lado para onde aponta o rumo; a largura corre atravessada a ele.
    return Polygon([(x + i * w * math.cos(a) + j * d * math.sin(a), y - i * w * math.sin(a) + j * d * math.cos(a))
                    for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))])


def spots_of(city, name):
    if name in city["orla"]:
        return city["orla"][name]
    return city[name] if name in city else city.setdefault("objetos", {}).setdefault(name, [])


class Buildings:
    """Busca de prédios por id, marco ou ponto em vários bairros."""

    def __init__(self, cities):
        self.all = [(n, i, b) for n, city in enumerate(cities) for i, b in enumerate(city["buildings"])]
        self.shapes = [shapely.make_valid(Polygon(b["p"][0], b["p"][1:])) for *_, b in self.all]
        self.tree = shapely.STRtree(self.shapes)

    def at(self, x, y, gone=()):
        """O menor prédio que contém o ponto, sem contar os de gone."""
        found = [k for k in self.tree.query(Point(x, y), "intersects") if k not in gone]
        return min(found, key=lambda k: self.shapes[k].area, default=None)

    def near(self, x, y):
        k = self.tree.nearest(Point(x, y))
        return (None, math.inf) if k is None else (k, self.shapes[k].distance(Point(x, y)))

    def find(self, entry, gone=()):
        """Índices dos prédios da correção, ou o motivo de não achar. gone: os que outra correção já tirou."""
        if "ponto" in entry:
            k = self.at(*entry["ponto"], gone)
            if k is not None:
                return [k], None
            k, gap = self.near(*entry["ponto"])
            tip = "" if k is None else f"; o mais próximo está a {gap:.1f} m, em {inner(self.shapes[k])}"
            return [], f"não há prédio neste ponto{tip}"
        field = {"id": "id", "marco": "n"}["id" if "id" in entry else "marco"]
        found = [k for k, (*_, b) in enumerate(self.all) if b.get(field) == entry.get("id", entry.get("marco"))]
        if found:
            return found, None
        if "marco" in entry:
            return [], "não há marco com esse nome; use " + ", ".join(sorted(b["n"] for *_, b in self.all if b.get("n")))
        return [], "não há prédio com esse id no mapa; confira com --procurar"


def inner(shape):
    p = shape.representative_point()
    return [round(p.x, 1), round(p.y, 1)]


def apply_fixes(cities, fixes):
    """Cópias dos bairros com as correções. Se alguma não achar o alvo, nenhuma vale e o erro diz todas.

    Duas correções do mesmo prédio somam: onde as duas dizem o mesmo campo, vale a de baixo. É assim que o editor do jogo
    acrescenta sem mexer no que já está escrito.
    """
    if not any(fixes.values()):
        return cities
    errors, search = [], Buildings(cities)
    ground = [shapely.make_valid(Polygon(c["area"][0], c["area"][1:])) for c in cities]
    home = lambda x, y: next((n for n, g in enumerate(ground) if g.intersects(Point(x, y))), None)
    changes, gone = {}, {}  # (bairro, índice) -> prédio novo, ou None para tirar; e quem tirou
    later = []  # correções por ponto que não são de prédio do mapa: talvez de um [[novo_predio]]
    for order, entry in enumerate(fixes.get("predio", []), 1):
        where = label("predio", order, entry)
        found, problem = search.find(entry, gone)
        if "ponto" in entry and problem:
            old = search.at(*entry["ponto"])
            later.append((where, entry, problem if old is None else f"o prédio deste ponto já foi removido por {gone[old]}"))
            continue
        if problem:
            errors.append(f"{where}: {problem}")
        for k in found:
            n, i, building = search.all[k]
            if building.get("n") and "marco" not in entry:
                errors.append(f"{where}: é um marco; use marco = \"{building['n']}\"")
            elif k in gone:
                errors.append(f"{where}: o prédio já foi removido por {gone[k]}")
            elif entry.get("remover"):
                changes[n, i], gone[k] = None, where
            else:
                changes[n, i] = dressed(changes.get((n, i), building), entry)
    result = [{**c, "buildings": [b for i, b in ((i, changes.get((n, i), b)) for i, b in enumerate(c["buildings"])) if b is not None],
               "orla": {k: list(v) for k, v in c["orla"].items()},
               **({"objetos": {k: list(v) for k, v in c["objetos"].items()}} if "objetos" in c else {}),
               **{name: list(c[name]) for kind in KINDS.values() for name in kind.values() if name in c}}
              for n, c in enumerate(cities)]

    search, new = Buildings(result), {}  # new: contorno dos que já foram acrescentados aqui
    routes = [LineString(c["route"]) for c in cities if len(c["route"]) > 1]
    for order, entry in enumerate(fixes.get("novo_predio", []), 1):
        where, shape = label("novo_predio", order, entry), footprint(entry)
        if not shape.is_valid or shape.area < 4:
            errors.append(f"{where}: contorno inválido (as linhas se cruzam) ou menor que 4 m²")
            continue
        shape = shapely.geometry.polygon.orient(shape)
        n = home(shape.centroid.x, shape.centroid.y)
        clash = [k for k in search.tree.query(shape, "intersects") if search.shapes[k].intersection(shape).area > 1]
        clash = [search.shapes[k] for k in clash] + [s for s in new.values() if s.intersection(shape).area > 1]
        if n is None:
            errors.append(f"{where}: fica fora dos bairros desenhados")
        elif clash:
            errors.append(f"{where}: fica por cima de prédio que já existe, em {inner(clash[0])}; remova-o antes com [[predio]]")
        elif any(r.distance(shape) < 0.6 for r in routes):
            errors.append(f"{where}: fecha o percurso do começo do jogo")
        else:
            points = [[round(x, 2), round(y, 2)] for x, y in shape.exterior.coords[:-1]]
            building, removed = dressed({"p": [points], "h": 0, "k": 0}, entry), False
            # As correções de baixo que caem neste prédio, na ordem, até a que o tira.
            for item in [v for v in later if shape.intersects(Point(v[1]["ponto"]))]:
                later.remove(item)
                removed = item[1].get("remover", False)
                if removed:
                    break
                building = dressed(building, item[1])
            if not removed:
                result[n]["buildings"].append(building)
                new[where] = shape
    errors += [f"{where}: {problem}" for where, _, problem in later]
    search = Buildings(result)

    for kind, names in KINDS.items():
        for order, entry in enumerate(fixes.get(kind, []), 1):
            where = label(kind, order, entry)
            target = entry.get("para", entry.get("acrescentar"))
            if target:
                if home(*target) is None:
                    errors.append(f"{where}: {target} fica fora dos bairros desenhados")
                    continue
                k = search.at(*target)
                if k is not None:
                    errors.append(f"{where}: {target} fica dentro de um prédio")
                    continue
            turn = [round(math.radians(entry["rumo"]), 2)] if "rumo" in entry else None
            if "acrescentar" in entry:
                name = names[entry.get("tipo", next(iter(names)))]
                tail = (turn or [0]) if kind == "objeto" or name in ("palms", "lamps", "benches") else []
                tail += entry.get("ruas", [])
                spots_of(result[home(*target)], name).append([round(float(v), 1) for v in target] + tail)
                continue
            gap, spots, at = min(((math.dist(s[:2], entry["em"]), spots, i) for c in result for name in names.values()
                                  for spots in [spots_of(c, name)] for i, s in enumerate(spots)), key=lambda v: v[0], default=(math.inf, [], 0))
            if gap > REACH:
                tip = "" if gap == math.inf else f"; o mais próximo está a {gap:.1f} m, em {spots[at][:2]}"
                errors.append(f"{where}: não achei nada a até {REACH} m deste ponto{tip}")
            elif target:
                old = spots[at]
                spots[at] = [round(float(v), 1) for v in target] + ([*turn, *old[3:]] if turn and len(old) > 2 else old[2:])
            else:
                spots.pop(at)
    fail(errors)
    for city in result:
        if "objetos" in city:
            city["objetos"] = {name: spots for name, spots in city["objetos"].items() if spots}
    return result


def describe(cities, x, y):
    """O que há neste ponto, no formato que o arquivo de correções aceita."""
    search = Buildings(cities)
    k, gap = search.at(x, y), 0
    if k is None:
        k, gap = search.near(x, y)
    lines = [f"Ponto [{x:.1f}, {y:.1f}], quadrado {tile_of(x, y)}"]
    if k is not None and gap < 60:
        b = search.all[k][2]
        lines.append(("Prédio aqui" if not gap else f"Prédio mais próximo, a {gap:.1f} m")
                     + f": {b['h']} m de altura, {search.shapes[k].area:.0f} m², quadrado {tile_of(*middle(b['p'][0]))}")
        origin = f'marco = "{b["n"]}"' if b.get("n") else f'id = "{b["id"]}"' if b.get("id") else f"ponto = {inner(search.shapes[k])}  # inventado: não tem id"
        lines += ["  [[predio]]", f"  {origin}"]
    for kind, names in KINDS.items():
        found = sorted((math.dist(s[:2], (x, y)), s[:2], tipo) for c in cities for tipo, name in names.items() for s in spots_of(c, name))
        lines += [f"{kind} ({tipo}) a {d:.1f} m: em = {at}" for d, at, tipo in found[:2] if d < 25]
    return "\n".join(lines)


def middle(ring):
    xs, ys = [p[0] for p in ring], [p[1] for p in ring]
    return (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
