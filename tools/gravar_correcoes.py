"""Acrescenta correções no fim de tools/correcoes.toml, depois de conferir se o arquivo inteiro continua valendo.

Uso: python tools/gravar_correcoes.py < novas.toml      (--conferir: só confere o arquivo como está)
É o que o botão Gravar do editor do jogo chama. O que já existe no arquivo não muda, nem os comentários.
"""
import datetime
import os
import sys
import tempfile
from pathlib import Path

from correcoes import FILE, apply_fixes, read_fixes
from cut_map import read_city
from regioes import MapError, read_regions


def check(path):
    fixes = read_fixes(path)
    apply_fixes([read_city(r) for r in read_regions()[0]], fixes)
    return sum(map(len, fixes.values()))


def append(news, path=FILE):
    """Grava só se tudo valer. Devolve quantas correções entraram."""
    if not news.strip():
        raise MapError("não há correção para gravar")
    old = path.read_text(encoding="utf-8")
    text = f"{old}{'' if old.endswith(chr(10)) else chr(10)}\n# Editor do jogo, {datetime.date.today():%d/%m/%Y}\n{news.strip()}\n"
    before = check(path)
    handle, name = tempfile.mkstemp(dir=path.parent, prefix="correcoes-", suffix=".tmp")
    try:
        with os.fdopen(handle, "w", encoding="utf-8") as f:
            f.write(text)
        added = check(Path(name)) - before
        if added < 1:
            raise MapError("não há correção para gravar")
        os.chmod(name, path.stat().st_mode & 0o777)
        os.replace(name, path)
    finally:
        Path(name).unlink(missing_ok=True)
    return added


if __name__ == "__main__":
    try:
        if sys.argv[1:] == ["--conferir"]:
            print(f"{check(FILE)} correções, todas valem.")
        else:
            print(f"{append(sys.stdin.buffer.read().decode('utf-8'))} correções gravadas em tools/correcoes.toml.")
    except (MapError, OSError, UnicodeDecodeError) as e:
        sys.exit(f"Erro: {e}")
