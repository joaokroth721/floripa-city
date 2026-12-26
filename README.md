# Floripa City (nome provisório)

Jogo de mundo aberto em Florianópolis, no navegador. O plano e as fases estão em [docs/PLANO.md](docs/PLANO.md).

```bash
npm install
npm run dev        # jogar localmente
npm test           # colisão e rota
npm run build      # gera dist/index.html, um arquivo só, que abre direto do disco e não busca nada na rede
npm run textos       # confere os textos e grava folha-de-textos.md, com todas as frases em uma página
npm run build:partes # opção: gera dist-partes/, com os dados em arquivos que a página baixa quando precisa
npm run test:e2e   # todos os roteiros do navegador (precisa dos dois builds e do Playwright)
```

O que se publica é `dist/index.html`. `dist-partes/` pede um servidor que entregue `dados/` ao lado da página; os nomes levam um resumo do conteúdo,
então ao trocar de versão deixe os arquivos da anterior no ar por um tempo: quem estava jogando ainda pode pedir algum deles.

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
4. Quantidade: `{ um = "{moedas} moeda", outros = "{moedas} moedas" }`, e `nenhum`, se zero tiver frase própria. Frase inteira em cada forma, nunca colada aos pedaços. Conversa entre várias pessoas: lista de `{ quem = "...", fala = "..." }`, lida com `conversa(...)`.
5. `npm test` acusa texto escrito direto no código (com arquivo e linha), chave faltando e texto sem uso. `src/textos/gerado.ts` é refeito por `dev`, `build`, `test` e `textos` e não vai para o git.

Frases que ainda não têm lugar no jogo cabem em um arquivo com a linha `# Ainda sem uso no jogo.` no começo: entram na conferência e na folha, mas não na página. A tela de carregamento roda antes do jogo e só pode usar `textos/15-carregando.toml`.

## Missões

Cada missão é um roteiro: um arquivo de dados em `src/missoes/`, executado por `src/missoes/motor.ts`. Para criar uma:

1. **Falas e objetivos:** um arquivo em `textos/`, como `71-recado.toml` (ver acima). As frases podem usar `{lugar}`, `{minutos}`, `{tempo}` e `{melhor}`; o jogo põe os valores.
2. **Pessoas:** quem ainda não existe ganha uma linha em `src/missoes/personagens.ts`, com nome, corpo, lugar e ponto de encontro. O ponto fica em `spots`, em `src/places/fichas.ts`. A mesma pessoa pode estar em várias missões.
   Coisas em que se mexe (porta, armário, caixote) ficam em `COISA`, no mesmo arquivo, com o texto do botão; se tiverem desenho, ele fica em `src/coisas.ts`. A missão lida com elas como com as pessoas.
3. **Itens e dinheiro:** item novo em `src/bag/itens.ts`, com `quest: true`, e `keep: true` se for lembrança, que fica depois da missão; valor em `src/bag/valores.ts`; o texto de um motivo novo, em `src/bag/ui.ts`.
4. **Roteiro:** copie `src/missoes/entregas.ts` com o nome do id, como `recado.ts`, e troque os passos. Os campos estão explicados em `src/missoes/roteiro.ts`. Cumprir o primeiro passo começa a missão; o último termina. Cada passo é uma destas coisas:
   - `com: 'nilo'`: conversar com alguém. Com o id de uma coisa, é mexer nela, e as falas podem faltar.
   - Carregar: `com: 'caixote1', pega: true` põe a coisa nas mãos; `larga: 'pilha1'`, em um passo depois, diz onde ela fica. Sem prazo: de mãos ocupadas só se anda, e só se faz o que o passo pede. O que uma pessoa entrega é `com: 'tenda', pega: 'bolo'`; o que ela recebe e guarda, `larga: true`.
   - Carga frágil: `batidas`, com `limite`, no passo de `larga`. Correr, pular e esbarrar em quem está parado conta um descuido; o objetivo mostra `{conta}` de `{total}`. No último, volta-se ao passo de `recomeca`, com as falas de `refaz`.
   - Em qualquer ordem: passos seguidos com o mesmo `grupo`. `apos: ['didi']` diz de quais deles um passo depende. O alvo na tela é o mais perto, e os outros aparecem menores no mapa.
   - Achar no chão: `com: 'pedra1', acha: true`. A coisa só aparece quando pode ser pega, com um brilho; o bicho que acompanha quem joga vai até ela e late. `procura: { place, meet, raio }` tira o alvo da tela perto dali.
   - `senta: 'banco'`: a conversa é com os dois sentados. `abre: true`: a coisa fica aberta daí em diante. `mostra: 'foto'`: a figura do item toma a tela, e a primeira fala é a legenda. `botao` troca o "Conversar". Exemplo de tudo isto: `src/missoes/chave.ts`.
   - `ate: { place, meet, raio }`: chegar perto de um ponto de `src/places/fichas.ts`. O alvo aparece no mapa e no chão; `aviso` é o que se lê ao chegar.
   - Seguir um bicho: `bicho: 'pirao'` no roteiro e, no passo de `ate`, `guia: [[x, y], ...]`, os pontos por onde ele passa. Ele corre na frente, espera, late para quem ficou longe, e o passo se cumpre quando os dois chegam. `faz` diz o que o bicho faz enquanto outro passo espera; `acompanha`, no roteiro, o deixa andando com quem joga depois. Exemplo: `src/missoes/pirao.ts`; `tests/pirao.test.ts` confere a folga do caminho.
   - `silencio: 25`: por esse tempo não há objetivo nem alvo na tela, e só se pode fazer o que o passo pede.
   - `telefone`: áudio ou ligação, sem ninguém na frente. `'toca'` começa sozinho; a chave de um texto é o botão que a pessoa aperta. Não há voz gravada, só a legenda.
   - `ate` com `carro: 'para'`: chegar dirigindo o carro do roteiro e parar no ponto; com `carro: 'passa'`, basta passar. As falas viram legenda. O tipo do carro, ou os tipos que servem, e os textos de quem está fora dele ficam em `carro`, no roteiro; `vaga` é onde ele espera enquanto alguém embarca. `embarca` são as pessoas que esperam ali e somem ao entrar.
   - Mudança de destino: dois passos seguidos, o primeiro com `carro: 'passa'` e um raio grande.
   - Prazo de um passo só: `relogio` no próprio passo. `batidas` conta as batidas do carro, cada uma com a sua fala, e pode ter `limite`. `recomeca` diz a que passo se volta quando um dos dois falha. `paga.porBatida` desconta do pagamento.
   - `corrida`, junto de `ate`, no último passo: chegar a pé antes de alguém. `caminho` são os pontos da largada à chegada, `ritmo`, a velocidade do adversário no começo e no fim (quem joga corre a 6,5 m/s), e `folga`, quanto se pode desviar para cada lado. Contagem, largada queimada, recorde e o botão de correr de novo já vêm prontos. O corpo do adversário precisa ser de homem adulto (`src/atleta.ts`). Exemplo: `src/missoes/cabeca.ts`.
   - `escolha: { id, opcoes }`: duas ou três respostas no fim das falas. A resposta fica no jogo salvo e se lê em `mission.escolhas[id]`. Os ids não mudam depois de publicados. `custa` cobra pela opção; sem dinheiro, ela aparece apagada, com o motivo.
     Em um passo com `carro`, as respostas são botões ao volante, junto da última legenda, e responder não é preciso.
   - `se: { escolha, opcao }`: o passo só existe para quem deu aquela resposta. Exemplo: `src/missoes/valmor.ts`.
   - `escurece: true`: a tela fica escura durante as falas.
   - Conversas opcionais: `opcionais`, no roteiro, diz o que cada pessoa tem a dizer; `opcionais: true`, no passo, deixa que aconteçam enquanto ele espera. Cada uma acontece uma vez só e fica no jogo salvo.
   - `cena: { voo, legenda, title }`: a câmera sai de trás de quem joga, passa pelos pontos de `voo` e mostra um título; as falas do passo entram como legenda no segundo `legenda`. Dá para pular, e quem pediu menos movimento vê só o último ponto, parado. Ao terminar, o jogo volta para onde estava.
   - `fora: ['duda']`: quem saiu do próprio ponto de encontro naquele passo. Não some na frente de quem acabou de falar com ela.
   - Conversa entre várias pessoas: cada fala diz quem fala: `{ quem = "Duda", fala = "Oi!" }`. Exemplos completos: `src/missoes/chegada.ts` e `textos/68-chegada.toml`; com carro, prazo e escolha, `src/missoes/taxi.ts` e `textos/72-taxi.toml`; com conversas opcionais e cena final, `src/missoes/carona.ts`.
   - Missão que acontece uma vez só: sem `repetir`. Que abre depois de outra: `depois: 'chegada'`. O que alguém passa a dizer depois dela: `depois`, em `foraDaVez`. Falas só da primeira vez que termina: `primeira`; do primeiro passo, ao repetir: `outraVez`. Pagamento só da primeira vez: `paga.umaVez`.
   - Missão fora da história: `extra: true`. O objetivo dela só aparece depois de começar; antes, o mapa grande mostra um anel com o objetivo do primeiro passo. Se ela se repete, `repetir: true`.
5. **Pôr no jogo:** uma linha em `src/missoes/index.ts`. A ordem da lista é a ordem em que o objetivo aparece na tela; só uma missão anda de cada vez. Com `espera`, a missão fica no meio enquanto outra anda, e volta depois.
6. `npm run build` recusa id ou texto errado, e `npm test` confere o resto, dizendo o arquivo e o passo.

O id da missão e os dos passos não mudam depois de publicados: os jogos salvos apontam para eles.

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
