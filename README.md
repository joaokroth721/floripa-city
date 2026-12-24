# Floripa City (nome provisório)

Jogo de mundo aberto em Florianópolis, no navegador. O plano e as fases estão em [docs/PLANO.md](docs/PLANO.md).

```bash
npm install
npm run dev        # jogar localmente
npm test           # colisão e rota
npm run build      # gera dist/index.html, um arquivo só
npm run test:e2e   # joga o percurso e a abertura no navegador (precisa do build e do Playwright)
```

Para refazer o mapa a partir dos dados abertos:

```bash
pip install -r tools/requirements.txt
python tools/fetch_overture.py
python tools/build_map.py
python tools/build_network.py
python tools/build_opening.py
python tools/build_relief.py
```

Dados do mapa: © colaboradores do OpenStreetMap e Overture Maps Foundation (ODbL), Google Open Buildings e Microsoft. Relevo: Copernicus DEM (© DLR e.V. 2010-2014 e © Airbus Defence and Space GmbH 2014-2018, fornecido pelo programa Copernicus da União Europeia e da ESA); horizonte: Terrain Tiles (Mapzen/AWS).
