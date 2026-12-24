# Floripa City (nome provisório)

Jogo de mundo aberto em Florianópolis, no navegador. O plano e as fases estão em [docs/PLANO.md](docs/PLANO.md).

```bash
npm install
npm run dev        # jogar localmente
npm test           # colisão e rota
npm run build      # gera dist/: a página e, em dist/dados, o que ela baixa quando precisa
npm run build:unico # gera dist-unico/index.html, um arquivo só, que abre direto do disco
npm run test:e2e   # todos os roteiros do navegador (precisa dos dois builds e do Playwright)
```

`dist/` pede um servidor, ainda que simples (`npx vite preview`): aberto direto do disco, o navegador não deixa a página ler os arquivos ao lado.

Para publicar, envie `dist/index.html` como `index.html` e cada `dist/dados/ARQUIVO` como `dados/ARQUIVO`. Os nomes levam um resumo do conteúdo, então
só muda de nome o que mudou. Deixe os arquivos da versão anterior no ar até a publicação seguinte: quem estava jogando ainda pode pedir algum deles.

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
