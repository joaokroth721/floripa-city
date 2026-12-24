"""Testes das ferramentas do mapa. Uso: python -m unittest discover tools

Usam cidades de mentira; os que conferem o mapa do jogo só leem. Os que geram bairro precisam de data/raw.
"""
import copy
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from shapely.geometry import Point, Polygon, box
from shapely.ops import unary_union

sys.path.insert(0, str(Path(__file__).resolve().parent))
import correcoes
import cut_map
import mapa
import regioes
from regioes import MapError


def square(x, y, w=10, d=10):
    return [[[float(a), float(b)] for a, b in ((x, y), (x + w, y), (x + w, y + d), (x, y + d))]]


def town(x0=0, x1=480, buildings=(), trees=(), roads=None):
    """Bairro de mentira, de x0 a x1, com uma rua que o atravessa e passa por dois quadrados."""
    city = {name: [] for name in (*cut_map.LAYERS, *cut_map.SPOTS, "beds", "canopies", "coast", "pier", "route", "places", "streets")}
    return city | {
        "area": square(x0, 0, x1 - x0, 240), "limit": square(x0, 0, x1 - x0, 240)[0], "bounds": [x0, 0, x1, 240], "fig": [1, 1],
        "orla": {"lamps": [], "benches": [[50.0, 50.0, 1.57]], "palms": []}, "trees": [list(t) for t in trees],
        "roads": roads or [square(x0, 100, x1 - x0, 8)],
        "buildings": [{"id": i, "p": square(*at), "h": 7.0, "k": 0} for i, at in buildings]}


TOWN = town(buildings=(("a", (20, 20)), ("b", (60, 20)), ("c", (300, 20)), ("d", (230, 150))), trees=((100.0, 50.0), (300.0, 60.0)))
TOWN["buildings"].append({"p": square(140, 20), "h": 9.0, "k": 0, "n": "Marco"})


def fixes(text):
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "correcoes.toml"
        path.write_text(text)
        return correcoes.read_fixes(path)


def fixed(text, *cities):
    return correcoes.apply_fixes(list(cities) or [TOWN], fixes(text))[0]


def area(city, name):
    return unary_union([Polygon(r[0], r[1:]) for r in city[name]]).area


class Relief(unittest.TestCase):
    def test_a_ladeira_respeita_o_limite_sem_mexer_no_que_e_fixo(self):
        import numpy as np
        from build_relief import settle
        height = np.zeros((9, 12))
        height[:, 6:] = 9
        fixed = np.zeros(height.shape, bool)
        fixed[:, 0] = True
        limits = np.full((9, 11), 1.0), np.full((8, 12), 1.0)
        settle(height, limits, fixed, [], street=1.0)
        self.assertLess(np.abs(np.diff(height, axis=1)).max(), 1.02)
        self.assertEqual(height[:, 0].tolist(), [0] * 9)
        self.assertGreater(height[4, 11], 5)


class Corrections(unittest.TestCase):
    def found(self, city, i):
        return next(b for b in city["buildings"] if b.get("id") == i)

    def test_muda_so_o_predio_pedido_e_nao_mexe_no_original(self):
        before = copy.deepcopy(TOWN)
        city = fixed('[[predio]]\nid = "a"\nandares = 3\ncor = "#a8c6e0"\ntelhado = "telha"\njanelas = ["arco"]\nterreo = ["portaArco", "vitrine"]\nsem_loja = true\n'
                     '[[predio]]\nponto = [65, 25]\naltura = 12.5\nandares = 3\n')
        a, b = self.found(city, "a"), self.found(city, "b")
        self.assertEqual((a["h"], a["s"]), (10.2, 1))
        self.assertEqual(a["x"], {"cor": 0xA8C6E0, "telhado": "telha", "janelas": ["arco", "arco"], "terreo": ["portaArco", "vitrine"]})
        self.assertEqual((b["h"], b["x"]), (12.5, {"andares": 3}))
        self.assertEqual(self.found(city, "c"), self.found(TOWN, "c"))
        self.assertEqual(TOWN, before)

    def test_sem_correcao_nada_muda(self):
        self.assertEqual(fixed(""), TOWN)

    def test_marco_so_aceita_altura(self):
        self.assertEqual(fixed('[[predio]]\nmarco = "Marco"\naltura = 8')["buildings"][-1]["h"], 8.0)
        with self.assertRaisesRegex(MapError, "só a altura"):
            fixed('[[predio]]\nmarco = "Marco"\nremover = true')
        with self.assertRaisesRegex(MapError, 'é um marco; use marco = "Marco"'):
            fixed('[[predio]]\nponto = [145, 25]\nandares = 1')

    def test_remove_e_acrescenta_predio(self):
        city = fixed('[[predio]]\nid = "a"\nremover = true\n[[novo_predio]]\ncontorno = [[20, 20], [20, 34], [32, 34], [32, 20]]\nandares = 2\ncor = "#ffffff"\n'
                     '[[novo_predio]]\nponto = [400, 50]\nlargura = 20\nfundo = 10\nrumo = 90\naltura = 6')
        self.assertNotIn("a", [b.get("id") for b in city["buildings"]])
        first, second = city["buildings"][-2:]
        self.assertTrue(Polygon(first["p"][0]).exterior.is_ccw)
        self.assertEqual((first["h"], first["x"]["cor"]), (7.0, 0xFFFFFF))
        # Frente para leste: a largura corre de sul a norte.
        self.assertEqual(Polygon(second["p"][0]).bounds, (395, 40, 405, 60))

    def test_correcoes_do_mesmo_predio_somam_e_vale_a_de_baixo(self):
        city = fixed('[[predio]]\nid = "a"\naltura = 12\nandares = 3\ncor = "#111111"\ntelhado = "laje"\n[[predio]]\nponto = [25, 25]\nandares = 5\ncor = "#222222"\n'
                     '[[predio]]\nmarco = "Marco"\naltura = 8\n[[predio]]\nmarco = "Marco"\naltura = 11')
        a = self.found(city, "a")
        self.assertEqual((a["h"], a["x"]), (16.6, {"cor": 0x222222, "telhado": "laje"}))
        self.assertEqual(city["buildings"][-1]["h"], 11.0)

    def test_corrige_e_tira_um_predio_acrescentado(self):
        new = '[[novo_predio]]\nponto = [400, 50]\nlargura = 20\nfundo = 10\naltura = 6\n'
        self.assertEqual(fixed(new + '[[predio]]\nponto = [401, 50]\ncor = "#000001"\nandares = 2')["buildings"][-1]["x"], {"cor": 1})
        self.assertEqual(fixed(new + '[[predio]]\nponto = [401, 50]\nremover = true'), TOWN)
        # Tirado, refeito, tirado de novo e refeito: o que sobra é o último.
        gone = '[[predio]]\nponto = [401, 50]\nremover = true\n'
        city = fixed(new + gone + new.replace("= 6", "= 9") + '[[predio]]\nponto = [400, 51]\ncor = "#000002"')
        self.assertEqual([(b["h"], b["x"]) for b in city["buildings"][len(TOWN["buildings"]):]], [(9.0, {"cor": 2})])
        with self.assertRaisesRegex(MapError, "por cima de prédio"):
            fixed(new + new)

    def test_arvores_postes_e_bancos(self):
        city = fixed('[[arvore]]\nem = [100.5, 50]\npara = [110, 55]\n[[arvore]]\nem = [300, 60]\nremover = true\n[[arvore]]\nacrescentar = [200, 60]\ntipo = "alta"\n'
                     '[[poste]]\nacrescentar = [205, 60]\n[[poste]]\nacrescentar = [210, 60]\ntipo = "orla"\nrumo = 180\n[[banco]]\nem = [50, 51]\npara = [52, 50]')
        self.assertEqual((city["trees"], city["shade"], city["globes"]), ([[110.0, 55.0]], [[200.0, 60.0]], [[205.0, 60.0]]))
        self.assertEqual(city["orla"], {"lamps": [[210.0, 60.0, 3.14]], "benches": [[52.0, 50.0, 1.57]], "palms": []})

    def test_erros_dizem_todos_os_alvos_que_faltam(self):
        with self.assertRaises(MapError) as e:
            fixed('[[predio]]\nid = "zz"\naltura = 5\n[[predio]]\nponto = [45, 25]\naltura = 5\n[[arvore]]\nem = [110, 50]\nremover = true')
        text = str(e.exception)
        for part in ("3 problema", "nº 1 (id zz)", "não há prédio com esse id", "a 15.0 m", "não achei nada a até 2 m", "a 10.0 m, em [100.0, 50.0]"):
            self.assertIn(part, text)

    def test_erros_de_escrita_e_de_lugar(self):
        for text, expected in {
            '[[predio]]\nid = "a"\naltrua = 5': "não conheço o campo altrua",
            '[[predio]]\nid = "a"\ncor = "azul"': "cor deve ser",
            '[[predio]]\nid = "a"\ntelhado = "zinco"': "telhado deve ser um de",
            '[[predio]]\nid = "a"\njanelas = ["arcos"]': "janelas deve ser",
            '[[predio]]\nid = "a"': "não diz o que mudar",
            '[[predio]]\naltura = 5': "diga qual é o prédio",
            '[[predio]]\nid = "a"\nremover = true\n[[predio]]\nponto = [25, 25]\naltura = 6': "já foi removido por [[predio]] nº 1",
            '[[predio]]\nid = "a"\nremover = true\n[[predio]]\nid = "a"\naltura = 6': "já foi removido por [[predio]] nº 1",
            '[[predios]]\nid = "a"': "seção [[predios]] desconhecida",
            '[[predio]\nid = "a"': "correcoes.toml",
            '[[novo_predio]]\nponto = [65, 25]\nlargura = 9\nfundo = 9\naltura = 6': "por cima de prédio que já existe",
            '[[novo_predio]]\nponto = [900, 25]\nlargura = 9\nfundo = 9\naltura = 6': "fora dos bairros",
            '[[novo_predio]]\ncontorno = [[0, 0], [9, 9], [9, 0], [0, 9]]\naltura = 6': "as linhas se cruzam",
            '[[arvore]]\nacrescentar = [25, 25]': "dentro de um prédio",
            '[[arvore]]\nem = [100, 50]': "use para ou remover",
            '[[banco]]\nacrescentar = [100, 50]\ntipo = "praça"': "tipo deve ser um de: orla",
        }.items():
            with self.subTest(text), self.assertRaises(MapError) as e:
                fixed(text)
            self.assertIn(expected, str(e.exception))

    def test_vaos_sao_os_do_jogo(self):
        source = (regioes.ROOT / "src" / "facades.ts").read_text()
        names = source[source.index("BAYS = [") + 8:source.index("] as const")]
        self.assertEqual(tuple(n.strip().strip("'") for n in names.split(",") if n.strip()), correcoes.BAYS)


class Survey(unittest.TestCase):
    def test_correcao_a_mao_vale_por_cima_do_levantamento_campo_a_campo(self):
        surveyed = fixed('[[predio]]\nid = "b"\ncor = "#0000ff"\nmarquise = true')
        b = next(b for b in fixed('[[predio]]\nid = "b"\ncor = "#ff0000"', surveyed)["buildings"] if b.get("id") == "b")
        self.assertEqual(b["x"], {"cor": 0xff0000, "marquise": True})

    def test_elementos_toldo_e_cor_da_marquise(self):
        b = next(b for b in fixed('[[predio]]\nid = "b"\nelementos = ["curva", "arcos"]\ntoldo = "#00ff00"\ncor_marquise = "#0000ff"')["buildings"] if b.get("id") == "b")
        self.assertEqual(b["x"], {"toldo": 0x00ff00, "laje": 0x0000ff, "elementos": ["curva", "arcos"]})
        with self.assertRaises(MapError):
            fixed('[[predio]]\nid = "b"\nelementos = ["chafariz"]')

    def test_elementos_sao_os_do_jogo(self):
        line = next(v for v in (regioes.ROOT / "src" / "types.ts").read_text().splitlines() if "type Elemento" in v)
        self.assertEqual(tuple(v.strip().strip("'") for v in line.split("=")[1].split("|")), correcoes.PARTS)

    def test_levantamento_por_foto_e_valido_e_nao_repete_predio(self):
        entries = correcoes.read_fixes(correcoes.SURVEY)["predio"]
        targets = [e.get("id") or tuple(e["ponto"]) for e in entries]
        self.assertGreater(len(targets), 400)
        self.assertEqual(len(targets), len(set(targets)))


class Kits(unittest.TestCase):
    TEXT = """
[[bairro]]
nome = "um"
kit = "orla"
[[bairro.parte]]
nome = "a"
centro = [0, 0]
raio = 9
[[bairro.parte]]
nome = "b"
kit = "residencial"
centro = [9, 0]
raio = 9
[[fachada]]
kit = "centro-moderno"
ruas = ["Rua A"]
ate = 10
[terreno]
aterro = [[0, 0], [1, 0], [1, 1]]
"""

    def rules(self, text):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "regioes.toml"
            path.write_text(text)
            return regioes.read_kits(path)

    def test_rua_vem_antes_do_bairro_e_a_parte_antes_do_kit_dele(self):
        rules = self.rules(self.TEXT)
        self.assertEqual([regioes.KITS[r[0]] for r in rules], ["centro-moderno", "orla", "residencial"])
        zones = cut_map.kits_of([{"streets": [{"n": "Rua A", "l": [[[0, 0], [100, 0]]]}]}], rules)
        self.assertTrue(Polygon(zones[0]["rings"][0]).contains(box(0, -8, 100, 8)))
        with self.assertRaisesRegex(MapError, "não há rua com o nome Rua A"):
            cut_map.kits_of([{"streets": []}], rules)

    def test_enganos(self):
        for old, new, expected in (('"orla"', '"orl"', "não conheço o kit de fachada orl"), ('ruas = ["Rua A"]\n', "", "diga onde vale")):
            with self.assertRaisesRegex(MapError, expected):
                self.rules(self.TEXT.replace(old, new))


class Cutting(unittest.TestCase):
    def test_correcao_chega_a_versao_completa_e_a_leve_no_quadrado_certo(self):
        plain, corrected = cut_map.cut([TOWN]), cut_map.cut([fixed('[[predio]]\nid = "b"\ncor = "#0000ff"')])
        self.assertEqual(plain[0]["1_0"], corrected[0]["1_0"])
        self.assertEqual(corrected[0]["0_0"]["buildings"][1]["x"], {"cor": 255})
        self.assertEqual(corrected[1]["0_0"]["looks"], {"1": {"cor": 255}})
        self.assertEqual(corrected[1]["0_0"]["boxes"], plain[1]["0_0"]["boxes"])
        self.assertNotIn("looks", plain[1]["0_0"])
        self.assertNotIn("id", json.dumps(corrected))

    def test_troca_so_o_quadrado_pedido(self):
        new = town(buildings=(("a", (20, 20)), ("novo", (320, 20)), ("e", (100, 150))), trees=((101.0, 50.0), (333.0, 60.0)),
                   roads=[square(0, 100, 480, 12)])
        result, left = cut_map.splice(TOWN, new, ["1_0"])
        (before, _), (after, _), (goal, _) = (cut_map.cut([c]) for c in (TOWN, result, new))
        self.assertTrue(cut_map.same(before["0_0"], after["0_0"]))
        for name in ("roads", "trees", "buildings"):
            self.assertEqual(cut_map.essence(after["1_0"][name], name), cut_map.essence(goal["1_0"][name], name), name)
        self.assertAlmostEqual(area(result, "roads"), 240 * 8 + 240 * 12)
        self.assertEqual(left, [])
        self.assertEqual(cut_map.splice(TOWN, copy.deepcopy(TOWN), ["0_0", "1_0"])[0], TOWN)

    def test_divisa_de_bairros_no_meio_do_quadrado_nao_deixa_fresta(self):
        tiles, _ = cut_map.cut([town(0, 300), town(300.2, 480)])
        self.assertEqual(len(tiles["1_0"]["roads"]), 1)
        self.assertAlmostEqual(area(tiles["1_0"], "roads"), 240 * 8, delta=0.5)
        self.assertEqual(tiles["0_0"]["roads"], cut_map.cut([town(0, 300)])[0]["0_0"]["roads"])

    def test_inicio_do_contorno_e_ordem_nao_contam_como_mudanca(self):
        a = cut_map.cut([TOWN])[0]["0_0"]
        b = copy.deepcopy(a)
        b["roads"][0][0] = b["roads"][0][0][2:] + b["roads"][0][0][:2]
        b["trees"].reverse()
        self.assertTrue(cut_map.same(a, b))
        b["roads"][0][0][0][1] += 0.01
        self.assertFalse(cut_map.same(a, b))


class Regions(unittest.TestCase):
    def test_o_de_cima_fica_com_a_divisa(self):
        text = "\n".join(f'[[bairro]]\nnome = "{n}"\n[[bairro.parte]]\nnome = "{n}1"\ncontorno = [[{x}, 0], [{x + 100}, 0], [{x + 100}, 100], [{x}, 100]]'
                         for n, x in (("um", 0), ("dois", 80))) + "\n[terreno]\naterro = [[0, 0], [1, 0], [1, 1]]"
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "regioes.toml"
            path.write_text(text)
            (one, two), _ = regioes.read_regions(path)
            self.assertEqual((one.own.area, two.own.area), (10000, 8000))
            path.write_text(text.replace('"dois"', '"um"'))
            with self.assertRaisesRegex(MapError, "nome repetido"):
                regioes.read_regions(path)

    def test_nomes_quadrados_e_enganos(self):
        regions, _ = regioes.read_regions()
        self.assertEqual(mapa.targets(regions, "centro", None), {"centro": None})
        self.assertIn("-3_6", mapa.targets(regions, "beira-mar", None)["centro"])
        self.assertEqual(mapa.targets(regions, "beira-mar,centro", None), {"centro": None})
        chosen = mapa.options(["--quadras", "-2_5,-1_5"])
        self.assertEqual(mapa.targets(regions, None, chosen.quadras), {"centro": ["-2_5", "-1_5"]})
        for names, keys in (("bocaiuva-que-nao-existe", None), (None, "99_99"), (None, "2,5")):
            with self.assertRaises(MapError):
                mapa.targets(regions, names, keys)

    def test_grava_so_o_que_mudou(self):
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(regioes, "changed", []):
            path = Path(folder) / "x" / "a.json"
            self.assertTrue(regioes.save(path, {"a": 1}))
            self.assertFalse(regioes.save(path, {"a": 1}))
            self.assertTrue(regioes.save(path, {"a": 2}))


class CurrentMap(unittest.TestCase):
    def test_o_mapa_do_jogo_esta_em_dia_com_os_bairros_e_as_correcoes(self):
        cities, regions = cut_map.finished()
        tiles, far = json.loads(json.dumps(cut_map.cut(cities)))
        disk = {p.stem: json.loads(p.read_text()) for p in (regioes.MAP / "quadras").glob("*.json")}
        self.assertEqual(disk.keys(), tiles.keys())
        for key, data in tiles.items():
            self.assertTrue(cut_map.same(disk[key], data), f"{key}: rode python tools/mapa.py --correcoes")
        self.assertEqual(json.loads((regioes.MAP / "longe.json").read_text()), far)
        self.assertEqual(json.loads((regioes.MAP / "base.json").read_text()), json.loads(json.dumps(cut_map.base_of(cities, regions))))
        self.assertEqual(json.loads((regioes.MAP / "origem.json").read_text()), cut_map.invented(cities))
        self.assertEqual(json.loads((regioes.MAP / "kits.json").read_text()), json.loads(json.dumps(cut_map.kits_of(cities, regioes.read_kits()))))
        for name in ("trees", "shade", "royal", "globes", "buildings"):
            self.assertEqual(sum(len(t[name]) for t in tiles.values()), sum(not isinstance(v, dict) or not v.get("n") for c in cities for v in c[name]), name)


@unittest.skipUnless(mapa.has_data(), "precisa de data/raw (python tools/fetch_overture.py)")
class Generation(unittest.TestCase):
    """Um bairro que não existe no jogo, gerado só na memória."""

    @classmethod
    def setUpClass(cls):
        import build_map
        centre = build_map.REGIONS[0]
        make = lambda east: build_map.build(regioes.Region("teste", "Teste", False, {"teste": box(150, 1100, east, 1450)}, centre.shape))
        cls.centre, cls.small, cls.large = centre, make(420), make(560)

    def test_nao_invade_o_vizinho(self):
        ground = self.centre.shape.buffer(-0.5)
        for name in ("trees", "zebras", "bays"):
            self.assertFalse([s for s in self.small[name] if ground.contains(Point(s[:2]))], name)
        self.assertFalse([b for b in self.small["buildings"] if ground.intersects(Polygon(b["p"][0]))])
        self.assertGreater(len(self.small["buildings"]), 50)
        old = cut_map.read_city(self.centre)
        before, after = cut_map.cut([old])[0], cut_map.cut([old, self.small])[0]
        away = self.small["area"][0]
        for key, data in before.items():
            if regioes.cell_of(key).distance(Polygon(away)) > 20:
                self.assertTrue(cut_map.same(data, after[key]), key)

    def test_enfeites_dependem_so_do_lugar(self):
        # O bairro cresceu 140 m para leste: o que está longe da borda antiga fica onde estava.
        inside = lambda city: sorted(t for t in city["trees"] if t[0] < 300)
        self.assertGreater(len(inside(self.small)), 5)
        self.assertEqual(inside(self.small), inside(self.large))


if __name__ == "__main__":
    unittest.main()
