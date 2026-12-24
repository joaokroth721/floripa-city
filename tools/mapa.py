"""Faz o mapa do jogo, inteiro ou em parte, e grava só os arquivos que mudaram.

  python tools/mapa.py                          tudo: baixa os dados se faltarem e gera todos os bairros
  python tools/mapa.py --bairro bocaiuva        só um bairro (ou uma parte, como beira-mar)
  python tools/mapa.py --quadras -2_5,-1_5      só estes quadrados de 240 m
  python tools/mapa.py --correcoes              só aplica tools/correcoes.toml; não precisa dos dados baixados
  python tools/mapa.py --procurar -300,250      diz que prédio, árvore ou poste há em um ponto
  python tools/mapa.py --listar                 bairros, partes e quadrados

Os bairros ficam em tools/regioes.toml e as correções feitas à mão, em tools/correcoes.toml.
"""
import argparse
import math
import re
import sys
import time

import shapely

import cut_map
from correcoes import describe
from regioes import ROOT, MapError, cell_of, read_regions, run, save, tiles_in

RAW = ("building", "segment", "land", "land_use", "water", "infrastructure")


def options(argv):
    # "--quadras -2_5" tem valor que começa com traço: junta com "=" para não parecer outra opção.
    argv = list(argv)
    for i in range(len(argv) - 1, 0, -1):
        if argv[i - 1] in ("--quadras", "--procurar"):
            argv[i - 1:i + 1] = [f"{argv[i - 1]}={argv[i]}"]
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--bairro", help="um ou mais nomes, separados por vírgula")
    parser.add_argument("--quadras", help="um ou mais quadrados, separados por vírgula")
    parser.add_argument("--correcoes", action="store_true", help="só aplica as correções feitas à mão")
    parser.add_argument("--procurar", metavar="X,Y", help="o que há neste ponto, em metros")
    parser.add_argument("--gps", action="store_true", help="com --procurar: o ponto é latitude,longitude")
    parser.add_argument("--listar", action="store_true")
    parser.add_argument("--sem-abertura", action="store_true", help="não refaz o cenário distante da abertura")
    chosen = parser.parse_args(argv)
    if sum(map(bool, (chosen.bairro, chosen.quadras, chosen.correcoes, chosen.procurar, chosen.listar))) > 1:
        parser.error("use uma opção por vez: --bairro, --quadras, --correcoes, --procurar ou --listar")
    return chosen


def targets(regions, names, keys):
    """O que gerar: {bairro: None para inteiro, ou a lista de quadrados}."""
    work = {}
    if names:
        for name in filter(None, (n.strip() for n in names.split(","))):
            whole = next((r for r in regions if r.name == name), None)
            part = next((r for r in regions if name in r.parts), None)
            if whole:
                work[whole.name] = None
            elif part:
                if work.setdefault(part.name, []) is not None:
                    work[part.name] += tiles_in(part.parts[name].difference(part.before))
            else:
                known = ", ".join(n for r in regions for n in (r.name, *r.parts))
                raise MapError(f"não conheço o bairro {name}. Há: {known}. Para acrescentar, descreva o contorno em tools/regioes.toml")
        return work
    for key in filter(None, (k.strip() for k in keys.split(","))):
        if not re.fullmatch(r"-?\d+_-?\d+", key):
            raise MapError(f"quadrado {key!r} inválido: o formato é coluna_linha, como -2_5")
        owners = [r for r in regions if r.own.intersection(cell_of(key)).area > 1]
        if not owners:
            raise MapError(f"o quadrado {key} não toca nenhum bairro; veja --listar")
        for region in owners:
            work.setdefault(region.name, []).append(key)
    return work


def has_data():
    return all((ROOT / "data" / "raw" / f"{kind}.geojson").exists() for kind in RAW)


def ensure_data():
    for kind in RAW:
        if not (ROOT / "data" / "raw" / f"{kind}.geojson").exists():
            import fetch_overture
            try:
                fetch_overture.fetch(kind)
            except OSError as e:
                raise MapError(f"não consegui baixar {kind} da versão {fetch_overture.RELEASE} da Overture: {e}") from None


def covered(region):
    """O bairro cabe no que foi baixado?"""
    import build_map
    import fetch_overture
    west, south, east, north = fetch_overture.BBOX
    corners = build_map.project(shapely.box(west, south, east, north))
    if not corners.contains(region.shape.buffer(100)):
        raise MapError(f"o bairro {region.name} passa do que é baixado: aumente BBOX em tools/fetch_overture.py e baixe de novo")


def generate(regions, work):
    import build_map
    for region in regions:
        if region.name not in work:
            continue
        keys = work[region.name]
        covered(region)
        city = build_map.build(region)
        if keys is not None:
            keys = sorted(set(keys))
            print(f"Troca só os quadrados {', '.join(keys)}")
            city, left = cut_map.splice(cut_map.read_city(region), city, keys)
            if left:
                print(f"Atenção: também mudou, fora dos quadrados pedidos, {', '.join(left)}. "
                      f"Isso só entra gerando o bairro inteiro: --bairro {region.name}")
        save(region.path, city)


def search(text, gps):
    try:
        a, b = (float(v) for v in text.split(","))
    except ValueError:
        raise MapError("--procurar espera dois números separados por vírgula, como -300,250") from None
    if gps:
        import build_map
        point = build_map.project(shapely.Point(b, a))
        a, b = point.x, point.y
    if not (math.isfinite(a) and math.isfinite(b)):
        raise MapError("--procurar espera dois números")
    print(describe(cut_map.finished()[0], a, b))


def main(argv=None):
    chosen, start = options(sys.argv[1:] if argv is None else argv), time.time()
    regions, _ = read_regions()
    if chosen.listar:
        for r in regions:
            print(f"{r.name}: {r.title}, {r.own.area / 1e4:.0f} hectares, {'gerado' if r.path.exists() else 'ainda não gerado'}")
            for name, part in r.parts.items():
                print(f"  {name}: {', '.join(tiles_in(part.difference(r.before)))}")
        return False
    if chosen.procurar:
        search(chosen.procurar, chosen.gps)
        return False
    if not chosen.correcoes:
        work = targets(regions, chosen.bairro, chosen.quadras) if chosen.bairro or chosen.quadras else {r.name: None for r in regions}
        ensure_data()
        generate(regions, work)
    if has_data():
        import build_network
        import passagens
        build_network.main()
        # O cenário distante só muda quando muda o que é desenhado em detalhe.
        if not chosen.correcoes and not chosen.sem_abertura and None in work.values():
            import build_opening
            build_opening.main()
        # As ruas, a orla e os marcos dizem onde o terreno precisa ser suave ou plano.
        if not chosen.correcoes:
            import build_relief
            try:
                build_relief.main()
            except OSError as e:
                raise MapError(f"o mapa saiu, mas não consegui baixar as altitudes: {e}. Repita só python tools/build_relief.py") from None
            # Com o terreno pronto, as passagens; a malha é refeita para levar a altura delas.
            passagens.main()
            build_network.main()
    else:
        print("Atenção: sem data/raw, a malha de carros e pedestres não foi refeita. Se a correção põe ou tira prédio, "
              "rode python tools/fetch_overture.py e repita.")
    cut_map.main()
    print(f"Pronto em {time.time() - start:.0f} s.")


if __name__ == "__main__":
    run(main)
