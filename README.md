# Floripa City (nome provisório)

Jogo de mundo aberto em Florianópolis, no navegador. O plano e as fases estão em [docs/PLANO.md](docs/PLANO.md).

```bash
npm install
npm run dev        # jogar localmente
npm test           # colisão e rota
npm run build      # gera dist/index.html, um arquivo só
npm run textos     # confere os textos e grava folha-de-textos.md, com todas as frases em uma página
npm run test:e2e   # joga o percurso e a abertura no navegador (precisa do build e do Playwright)
```

## Textos

Tudo o que aparece ao jogador está em `textos/`, um arquivo por assunto, na ordem em que se joga. Para mudar uma fala:

1. Ache a frase: `npm run textos` grava `folha-de-textos.md`, com todas elas e o arquivo e a linha de cada uma. No GitHub, a busca também serve.
2. Abra o arquivo, por exemplo `textos/70-entregas.toml`, e mude só o que está entre aspas. Dentro da frase, use “estas” aspas.
3. Deixe `{metros}`, `{tempo}` e parecidos com o mesmo nome: o jogo põe o valor ali.
4. Salve. Se houver erro de digitação, `npm run textos` (ou o teste no GitHub) diz o arquivo e a linha.

Os nomes dos lugares ficam em `src/places/fichas.ts`.

Texto novo, para quem programa:

1. Ponha a frase no assunto certo, com um comentário em cima dizendo onde aparece (`# Quem fala: ...` nas falas). Assunto novo é um arquivo novo, como `45-mochila.toml`; as chaves passam a começar por `mochila.`.
2. No código, `texto('mochila.vazia')`; para uma lista, `falas('pedestres.bom_dia')`. No `index.html`, `{{mochila.vazia}}`. A chave vai sempre escrita inteira.
3. Valor no meio da frase: explique no comentário do bloco, `# {moedas}: quantas há`, e passe `texto('mochila.saldo', { moedas })`. Vale para todas as chaves do bloco, até a linha em branco.
4. Quantidade: `{ um = "{moedas} moeda", outros = "{moedas} moedas" }`, e `nenhum`, se zero tiver frase própria. Frase inteira em cada forma, nunca colada aos pedaços.
5. `npm test` acusa texto escrito direto no código (com arquivo e linha), chave faltando e texto sem uso. `src/textos/gerado.ts` é refeito por `dev`, `build`, `test` e `textos` e não vai para o git.

## Mapa

```bash
pip install -r tools/requirements.txt          # Python 3.11 ou mais novo
python tools/mapa.py                           # tudo; baixa os dados abertos se faltarem
python tools/mapa.py --bairro centro           # só um bairro, ou uma parte dele (--listar mostra os nomes)
python tools/mapa.py --quadras -2_5,-1_5       # só estes quadrados de 240 m
python tools/mapa.py --correcoes               # só aplica as correções à mão, em 1 segundo e sem baixar nada
python tools/mapa.py --procurar -300,250       # que prédio, árvore ou poste há em um ponto (--gps: latitude,longitude)
python -m unittest discover tools              # testes das ferramentas
```

- Bairros: `tools/regioes.toml`. Cada um gera o próprio arquivo e não mexe no dos outros.
- Cor, altura, fachada, prédios, árvores, postes e bancos corrigidos à mão: `tools/correcoes.toml`. O próprio arquivo explica cada campo, e nenhum comando grava nele.
- Só são gravados os arquivos que mudaram; a lista sai no fim.

As etapas também rodam separadas, nesta ordem: `fetch_overture.py`, `build_map.py`, `cut_map.py`, `build_network.py`, `build_opening.py`, `build_relief.py`.

Dados do mapa: © colaboradores do OpenStreetMap e Overture Maps Foundation (ODbL), Google Open Buildings e Microsoft. Relevo: Copernicus DEM (© DLR e.V. 2010-2014 e © Airbus Defence and Space GmbH 2014-2018, fornecido pelo programa Copernicus da União Europeia e da ESA); horizonte: Terrain Tiles (Mapzen/AWS).
