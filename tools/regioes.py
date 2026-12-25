"""Lê tools/regioes.toml e diz de quem é cada pedaço do chão. Também grava os arquivos do mapa, só quando mudam."""
import json
import math
import sys
import tomllib
from dataclasses import dataclass
from pathlib import Path

import shapely
from shapely.geometry import Point, Polygon, box
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent
MAP = ROOT / "src" / "map"
SIZE = 240  # lado do quadrado em metros; igual a SIZE em src/tiles.ts
# Kits de fachada, na mesma ordem de KITS em src/kits.ts. Kit novo entra no fim.
KITS = ("centro-antigo", "geral", "centro-moderno", "orla", "residencial")
changed = []  # arquivos gravados ou apagados nesta execução


class MapError(Exception):
    """Erro de quem usa a ferramenta: a mensagem basta, sem rastro de código."""


@dataclass
class Region:
    name: str
    title: str
    old: bool  # sorteio antigo, do Centro
    parts: dict  # nome -> polígono
    before: object  # o que já é dos bairros de cima
    apart: bool = False  # ilha = true: só se chega por ponte
    garden: bool = False  # quintal = true: nada de prédio inventado; o que sobra é jardim e mata
    slim: float = 3  # lote_minimo: largura, em metros, do menor prédio inventado

    @property
    def shape(self):
        return unary_union(list(self.parts.values()))

    @property
    def own(self):
        return self.shape.difference(self.before) if not self.before.is_empty else self.shape

    @property
    def path(self):
        return MAP / "centro.json" if self.old else MAP / "bairros" / f"{self.name}.json"


def outline(points, where):
    shape = Polygon(points) if len(points) > 2 else Polygon()
    if shape.is_empty or not shape.is_valid:
        raise MapError(f"{where}: contorno inválido (as linhas se cruzam ou faltam pontos)")
    return shape


def read_kits(path=ROOT / "tools" / "regioes.toml"):
    """Onde vale cada kit de fachada, na ordem em que vale: regras [[fachada]], depois o kit de cada parte de bairro.
    Cada item é (número do kit, contorno ou None, ruas, metros até a rua)."""
    data, rules = tomllib.loads(path.read_text()), []

    def number(name, where):
        if name not in KITS:
            raise MapError(f"{path.name}, {where}: não conheço o kit de fachada {name}; use {', '.join(KITS)}")
        return KITS.index(name)

    for order, rule in enumerate(data.get("fachada", []), 1):
        where = f"[[fachada]] nº {order}"
        kit = number(rule.get("kit"), where)
        if "ruas" in rule:
            rules.append((kit, None, rule["ruas"], rule.get("ate", 35)))
        elif "raio" in rule or "contorno" in rule:
            rules.append((kit, Point(rule["centro"]).buffer(rule["raio"]) if "raio" in rule else outline(rule["contorno"], where), (), 0))
        else:
            raise MapError(f"{path.name}, {where}: diga onde vale, com ruas, contorno ou centro e raio")
    regions, _ = read_regions(path)
    for entry, region in zip(data["bairro"], regions):
        for part in entry["parte"]:
            name = part.get("kit", entry.get("kit"))
            if name:
                rules.append((number(name, f"parte {part['nome']}"), region.parts[part["nome"]], (), 0))
    return rules


def read_regions(path=ROOT / "tools" / "regioes.toml"):
    try:
        data = tomllib.loads(path.read_text())
    except tomllib.TOMLDecodeError as e:
        raise MapError(f"{path.name}: {e}") from None
    regions, before, names = [], Polygon(), set()
    for entry in data["bairro"]:
        parts = {}
        for part in entry["parte"]:
            where = f"{path.name}, bairro {entry['nome']}, parte {part['nome']}"
            parts[part["nome"]] = Point(part["centro"]).buffer(part["raio"]) if "raio" in part else outline(part["contorno"], where)
        repeated = names & {entry["nome"], *parts} or len(parts) < len(entry["parte"])
        if repeated:
            raise MapError(f"{path.name}: nome repetido em {entry['nome']}: {repeated}")
        names |= {entry["nome"], *parts}
        region = Region(entry["nome"], entry.get("titulo", entry["nome"]), entry.get("sorteio") == "antigo", parts, before, entry.get("ilha", False), entry.get("quintal", False), entry.get("lote_minimo", 3))
        regions.append(region)
        before = unary_union([before, region.shape]) if not before.is_empty else region.shape
    return regions, {name: Polygon(ring) if not isinstance(ring[0][0], list) else unary_union([Polygon(r) for r in ring])
                     for name, ring in data["terreno"].items()}


def tile_of(x, y):
    return f"{math.floor(x / SIZE)}_{math.floor(y / SIZE)}"


def cell_of(key):
    i, j = map(int, key.split("_"))
    return box(i * SIZE, j * SIZE, (i + 1) * SIZE, (j + 1) * SIZE)


def tiles_in(shape):
    """Quadrados em que a área entra de verdade, não só encosta."""
    west, south, east, north = shape.bounds
    keys = [f"{i}_{j}" for i in range(math.floor(west / SIZE), math.floor(east / SIZE) + 1)
            for j in range(math.floor(south / SIZE), math.floor(north / SIZE) + 1)]
    shapely.prepare(shape)
    return [k for k in keys if cell_of(k).intersection(shape).area > 1]


def save(path, content):
    """Grava só se for diferente do que já está lá. Aceita dados (viram JSON) ou bytes."""
    if not isinstance(content, bytes):
        content = json.dumps(content, ensure_ascii=False, separators=(",", ":")).encode()
    if path.exists() and path.read_bytes() == content:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)
    changed.append(path)
    return True


def report():
    """Diz o que mudou no disco."""
    if not changed:
        print("Nenhum arquivo mudou.")
    for path in sorted(set(changed)):
        name = path.relative_to(ROOT) if path.is_relative_to(ROOT) else path
        print(f"  gravado {name}" if path.exists() else f"  apagado {name}")


def run(main):
    """Roda um comando e diz o que mudou; erro de uso sai como uma frase. main devolve False se era só consulta."""
    try:
        if main() is not False:
            report()
    except MapError as e:
        if changed:
            report()
        sys.exit(f"Erro: {e}")
