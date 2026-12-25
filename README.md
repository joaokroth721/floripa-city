# Floripa City (nome provisório)

Jogo de mundo aberto em Florianópolis, no navegador. O plano e as fases estão em [docs/PLANO.md](docs/PLANO.md).

```bash
npm install
npm run dev        # jogar localmente
npm test           # colisão e rota
npm run build      # gera dist/index.html, um arquivo só, que abre direto do disco e não busca nada na rede
npm run build:partes # opção: gera dist-partes/, com os dados em arquivos que a página baixa quando precisa
npm run test:e2e   # todos os roteiros do navegador (precisa dos dois builds e do Playwright)
```

O que se publica é `dist/index.html`. `dist-partes/` pede um servidor que entregue `dados/` ao lado da página; os nomes levam um resumo do conteúdo,
então ao trocar de versão deixe os arquivos da anterior no ar por um tempo: quem estava jogando ainda pode pedir algum deles.

## Mapa

```bash
pip install -r tools/requirements.txt          # Python 3.11 ou mais novo
python tools/mapa.py                           # tudo; baixa os dados abertos se faltarem
python tools/mapa.py --bairro centro           # só um bairro, ou uma parte dele (--listar mostra os nomes)
python tools/mapa.py --quadras -2_5,-1_5       # só estes quadrados de 240 m
python tools/mapa.py --correcoes               # só aplica as correções à mão, em poucos segundos e sem baixar nada
python tools/mapa.py --procurar -300,250       # que prédio, árvore ou poste há em um ponto (--gps: latitude,longitude)
python -m unittest discover tools              # testes das ferramentas
```

- Bairros: `tools/regioes.toml`. Cada um gera o próprio arquivo e não mexe no dos outros.
- Cor, altura, fachada, prédios, árvores, postes e bancos corrigidos à mão: `tools/correcoes.toml`. O próprio arquivo explica cada campo, e nenhum comando muda o que já está escrito; o editor do jogo só acrescenta no fim.
- Fachadas levantadas pelas fotos de rua: `tools/fachadas.toml`, um prédio por linha. `correcoes.toml` vale por cima.
- Viadutos, passarelas, escadas, rua em corte e túneis: `tools/passagens.toml`, com as alturas estimadas. Pede `data/raw` baixado.
- Só são gravados os arquivos que mudaram; a lista sai no fim.

- Placas, semáforos, postes de fiação, lixeiras de casa, orelhões e bicicletários são postos por regra em `tools/objetos.py`, sempre que os quadrados são cortados.

### Corrigir a cidade de dentro do jogo

Não precisa programar. Serve para prédio (cor, andares, altura, telhado, janelas, térreo, loja, marquise, detalhes com volume, remover, prédio novo), árvore, poste e banco.
Nos cinco marcos, só a altura muda.

1. Abra o jogo com `#editor` no fim do endereço e entre na rua. No site publicado, entre na rua e aperte **Ctrl + Alt + E**; no celular, vá em Pausa, Controles, e toque cinco vezes no título "Controles".
2. Ande até o lugar. Arraste para olhar em volta e clique (ou toque) no que quer corrigir. O painel mostra o que é; a cena muda na hora.
3. Para pôr algo novo, escolha em "Acrescentar" e clique no chão. "Desfazer" volta atrás, e tudo fica guardado como rascunho naquele navegador.
4. Terminou? "Copiar" copia o texto das correções. Cole no fim de `tools/correcoes.toml`, ou mande para quem cuida do mapa, e rode `python tools/mapa.py --correcoes`.
5. Com `npm run dev` no próprio computador há também o botão **Gravar**: ele confere, escreve no arquivo, refaz o mapa e volta ao mesmo lugar.

As correções só valem para todos depois de gravadas, com o mapa refeito e uma nova versão publicada.
As peças que o jogo põe sozinho no começo do percurso (vasos, lixeiras e alguns postes e bancos) não estão no mapa e não dão para corrigir.

As etapas também rodam separadas, nesta ordem: `fetch_overture.py`, `build_map.py`, `build_network.py`, `build_opening.py`, `build_relief.py`, `passagens.py`, `build_network.py` de novo (leva as alturas) e `cut_map.py`.

Dados do mapa: © colaboradores do OpenStreetMap e Overture Maps Foundation (ODbL), Google Open Buildings e Microsoft. Relevo: Copernicus DEM (© DLR e.V. 2010-2014 e © Airbus Defence and Space GmbH 2014-2018, fornecido pelo programa Copernicus da União Europeia e da ESA); horizonte: Terrain Tiles (Mapzen/AWS).
