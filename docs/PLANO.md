# Floripa City (nome provisório): plano

Jogo de mundo aberto em Florianópolis, no navegador, feito aos poucos.
Inspiração: Bah City (Porto Alegre).

## Regra do projeto

Cada fase termina com algo jogável em um link. Só passamos à próxima depois de jogar e aprovar.

## Primeiro trecho: Rua Conselheiro Mafra

Cerca de 300 m de calçadão, entre o Mercado Público e a Casa da Alfândega.

- É só para pedestres: a primeira versão dispensa carros, trânsito e física de veículo.
- Tem dois marcos muito reconhecíveis, a cerca de 10 m da rua.
- Tem dados melhores que as outras candidatas (tabela abaixo).
- Cresce naturalmente para a Praça XV, a Catedral e a Felipe Schmidt.

| Rua | Prédios a até 25 m | Com nº de andares | Observação |
|---|---|---|---|
| Conselheiro Mafra (954 m) | 171 | 118 | melhor cobertura |
| Felipe Schmidt (1.761 m) | 159 | 61 | boa segunda rua |
| Hercílio Luz, avenida (2.879 m) | 138 | 59 | longa, com trânsito |
| Beira-Mar Norte (4.670 m) | 42 | 16 | boa para a fase de carros |
| Rendeiras, Lagoa (1.603 m) | 68 | 0 | quase sem dados de altura |

No trecho inicial são 61 prédios a até 40 m da rua, 26 com altura ou andares.
Os outros 35 precisam de estimativa ou conferência por foto, inclusive o Mercado e a Alfândega.

## Abertura

De 20 a 30 segundos, pulável:

1. Fim de tarde, câmera baixa sobre a água, com a Ponte Hercílio Luz em silhueta.
2. A câmera passa pela ponte e o título aparece.
3. Voo sobre o Centro até o Mercado Público.
4. A câmera desce atrás do personagem e o jogador assume o controle, sem corte.

Na fase 2, a ponte e a cidade ao fundo são versões simplificadas.

## Fases

| Fase | Entrega jogável | Pronto quando |
|---|---|---|
| 0. Base | Projeto, extração dos dados, link de teste | o trecho aparece em blocos no navegador |
| 1. A rua | Andar no trecho, com colisão e controles de PC e celular | dá para ir do Mercado à Alfândega a pé |
| 2. Abertura | Voo pela ponte, título e menu | emenda com o jogo sem corte |
| 3. Cara de Floripa | Mercado e Alfândega modelados, fachadas, luz, som ambiente | alguém daqui reconhece sem legenda |
| 4. Vida | Pedestres e uma primeira missão curta | há algo para fazer por 5 minutos |
| 5. Expansão | Praça XV, Catedral, Felipe Schmidt; depois carros e Beira-Mar | decidir após a fase 4 |

Fora do escopo por enquanto: multiplayer, polícia, praias, monetização.

### Andamento

- **Fases 0 e 1: prontas para avaliação.** Percurso de 170 m, do início do Mercado à Alfândega, com passeio livre em um raio de 230 m.
- **Fase 2: pronta para avaliação.** Voo de 25 s da água, por cima da Ponte Hercílio Luz, até o Mercado, sem corte.
  - Posição e comprimento da ponte vêm do mapa; vão central de 340 m e torres de 74 m. O resto da estrutura é aproximado.
  - 3.143 prédios distantes em blocos, relevo do entorno e morros do horizonte a partir de dados de altitude.
  - Refino do voo pelas fotos aéreas e da orla em `referencias-street-view` (só como referência): nuvens, mar da baía, sombras longas, fachadas e telhados
    nos prédios distantes, mata e casario nos morros, barcos, gaivotas e carros nas pontes. Árvores, casas dos morros, cores e barcos são preenchimento.
  - O terreno junto às cabeceiras da ponte é ajustado à mão em `tools/build_relief.py`.
- **Fase 3: pronta para avaliação.** Mercado (vão aberto), Alfândega, fachadas, telhados, calçadão, mobiliário, som, menu, mapa e opções.
  - Quadras sem dados foram completadas com prédios inventados no estilo do entorno.
- **Fase 4: pronta para avaliação.** Pedestres e a missão "Entregas do Seu Nilo": três clientes em 4 minutos, com recorde.
- **Fase 5: pronta para avaliação.** Praça XV com a Velha Figueira, Catedral, Palácio Cruz e Sousa, trânsito e carros dirigíveis.
  - Beira-Mar Norte: cerca de 1 km de avenida, com orla, ciclovia, areia e Trapiche, ligada ao Centro pelas ruas Esteves Júnior e Othon Gama d'Eça.
  - Postes, bancos e palmeiras da orla são preenchimento.
  - Lado leste do Centro: Avenida Hercílio Luz, Praça Getúlio Vargas, Teatro Álvaro de Carvalho, IEE e IFSC, até a Avenida Mauro Ramos. A área desenhada passou de 104 para 176 hectares.
  - Lado oeste: Ponte Hercílio Luz, Parque da Luz, Rita Maria, orla oeste e as quadras da Rio Branco e do Colégio Catarinense. São 245 hectares desenhados no total.
  - A ponte pode ser atravessada a pé até a cabeceira do continente. O viaduto da ilha desce só 10 m, em rampa suave de 240 m, até a cabeceira no alto do morro. O vão central e as torres não mudaram.
  - A Rua Almirante Lamego passa por baixo da cabeceira da ponte, em corte, e está aberta para carros (veja **Andares e passagens**).
  - Parte dos prédios (2.264 de 4.745), as palmeiras da orla oeste e muitas árvores são preenchimento.
  - Teatro: refeito pelas fotos. A frente é a ponta sul, na Rua dos Ilhéus, com pórtico, escada, sacada, portas verdes e platibanda de balaústres; as laterais são brancas. Medidas aproximadas.
- **Centro completo e as três pontes: pronto para avaliação.** São 490 hectares desenhados, em quatro bairros de `tools/regioes.toml`.
  - `bocaiuva`: Bocaiúva, Trompowsky, Presidente Coutinho, Mauro Ramos norte e a Beira-Mar até o Beiramar Shopping.
  - `aterro`: Rodoviária, Parque Náutico, CentroSul, Passarela do Samba, tribunais, Assembleia, Prainha e Menino Deus.
  - `estreito`: a cabeceira continental, entre a Via Expressa e a Beira-Mar Continental. `ilha = true` diz que só se chega por ponte.
  - **Pontes:** Hercílio Luz, Pedro Ivo Campos (sentido ilha) e Colombo Salles (sentido continente) se atravessam a pé, de bicicleta e de carro, com trânsito.
    As duas de concreto são passagens comuns (`tools/passagens.toml`); a Hercílio Luz segue com desenho próprio (`src/deck.ts`).
  - Os elevados agora descem até a rua dos dois lados. Contorno novo de `[terreno].aterro` e `[terreno].orla`, em listas; `sem_rua` interrompe a rua que o relevo de 20 m não consegue separar.
  - Marcos novos, só com ficha (`plot`): Rodoviária, CentroSul, Assembleia e Beiramar Shopping (`src/marcos-aterro.ts`).
  - Onde não há rua por perto, a placa no alto diz o bairro (`zones`, do `titulo` de cada um).
  - **Estimado:** altura das pontes de concreto (17 m no vão), nível da cabeceira continental, volumes e alturas dos quatro marcos, e quase todos os prédios do Estreito (6 de 900 têm altura no dado).
  - Fora por enquanto: a passarela embaixo da Pedro Ivo e o Túnel Antonieta de Barros, que espera o Saco dos Limões.
- **Beira-Mar Norte, Trindade e UFSC: pronto para avaliação** (298 hectares: `beiramar-norte`, `trindade`, `madre-benvenuta`).
  - Marcos: Reitoria com mosaico abstrato próprio, igreja da Trindade, Centro de Cultura e Eventos e Biblioteca (`src/ufsc.ts`). Elevado Vilson Kleinübing e a ponte do Rio Itacorubi.
  - Estimado: medidas dos marcos e do elevado; o exterior da Biblioteca é quase todo inventado, porque só há foto de dentro.
  - Falta: o piso da Praça da Cidadania; passarelas do trevo e as pontezinhas do campus.
- **Morro da Lagoa, Centrinho e Rendeiras: pronto para avaliação** (180 hectares: `morro-da-lagoa`, `lagoa`, `rendeiras`).
  - Marcos: Igreja da Lagoa, Mirante do Morro, 39 trapiches e baleeiras (`src/lagoa.ts`), Ponte da Lagoa.
  - `salt()`, em `tools/build_map.py`, é o único lugar que diz o que é água no nível 0: mar e lagoa.
- **Praias: pronto para avaliação** (199 hectares: `joaquina`, `dunas`, `praia-mole`).
  - `src/praias.ts` monta onda, areia molhada, guarda-sóis, cadeiras, pranchas, postos de guarda-vidas e pedras a partir da linha da costa. Praia nova pede uma zona em `BEACHES` e, onde houver pedras, outra em `ROCKS`.
  - Nas dunas vale o relevo quase cru, e se sobe a pé. Areia a mais de 45 m da água mantém o relevo. Em 26 dos 39 trapiches da Lagoa se anda até a ponta (`jetties`, em `build_map.py`).
  - Estimado: largura da areia da Mole, posição de postos, guarda-sóis e pedras. Falta: banhistas, bares com modelo próprio, a Galheta e a areia do lado leste das dunas, que o dado não marca.
- **Volta pelo sul: pronta para avaliação** (88 hectares: `prainha-sul`, `saco-dos-limoes`, `carvoeira`, `pantanal`), com o Túnel Antonieta de Barros.
  - Outro túnel: uma `[[passagem]]` com `tunel = [[a, b]]`, com a boca onde o terreno alcança a pista; o corte do morro sai sozinho. O limite de passeio pode ter buracos no meio (`keyhole`, em `cut_map.py`).
  - Estimado: alturas e larguras do túnel e dos viadutos, sem foto. Falta: som próprio dentro do túnel.
- **Serra da Lagoa refeita:** a descida tem perfil próprio (`serra-alta` e `serra-baixa`, em `tools/passagens.toml`), com muros entre as curvas; antes subia 9 m no meio do caminho. `tests/serra.e2e.mjs` desce e sobe de carro.
- **Villa Romana, CIC e Hospital Universitário** têm cara própria. Falta o Iguatemi e os supermercados.
- **Um mapa só, do Estreito à Praia Mole.** São 238 km de ruas em 17 bairros. `tests/ligacao.test.ts` confere que, pela mão certa, se vai e volta entre todos eles.
  - Prédio do dado que invade a pista é aparado na beira do asfalto; rua fechada só aos domingos (Beira-Mar) conta como aberta.
  - Chaves novas de `tools/regioes.toml`: `ilha`, `quintal`, `lote_minimo` e, em `[terreno]`, `vazio`, `sem_rua`, `pista_simples`, `orla_lagoa`, `areia`, `plano` e `vista`.
  - O contorno de um bairro deve passar uns 46 m do eixo da rua principal: só se anda até 32 m da borda.
  - Gerar tudo leva uns 3 minutos. A página tem 14 MB; o relevo e a malha de ruas são os próximos a repartir.
- **Marcos e pisos refeitos com as fotos de `docs/referencias-street-view`.** As fotos são só referência visual: nenhuma vira textura do jogo, e letreiros de lojas não são copiados.
  - Mercado: torres com mirante escuro, andar de janelas sobre a boca larga com pilar, ameias, cobertura de ripas, mesas com toalha e bandeirinhas. Alfândega: óculos e portas com moldura de pedra, sete janelas com sacada, pilastras e vasos.
  - Catedral: creme e branca, arco e relógio entre as torres, campanários de oito lados, no alto de uma escadaria em leque que se sobe a pé. Palácio: balaustrada com estátuas, esquadrias de madeira e ornamentos brancos.
  - Pisos: paralelepípedo em volta do Mercado e da Alfândega, pedra portuguesa com ondas nos calçadões e na Praça XV, blocos na orla.
  - Rua: tendas e ônibus azuis, táxis brancos e vermelhos, palmeiras-imperiais, postes de globo, muretas da Praça XV, Trapiche de postes azuis com o catamarã.
  - Aproximado: medidas dos marcos, posição exata de tendas, táxis, palmeiras e postes, e a escadaria da Catedral (2,4 m). O braço oeste do transepto não está no mapa aberto.
  - Falta usar: muros e jardins dos prédios da Bocaiúva, Almirante Lamego e Esteves Júnior.
- **Fachadas pelas fotos de rua: pronto para avaliação.** O mapa não cresceu; mudou a arquitetura do que já existia.
  - As fotos do KartaView têm posição e direção: o contorno dos prédios foi projetado em 351 delas, e 498 prédios foram identificados. Cor, andares, telhado, janelas, térreo e marquise de cada um estão em `tools/fachadas.toml`, com o número da foto.
  - Mais 368 prédios inventados, encostados em torres, viraram embasamento de 1 ou 2 andares: antes tapavam as torres de verdade.
  - Dez vãos novos em `src/facades.ts`: porta de aço, portaria, garagem, janela com moldura, esquadria, janelinha com ar-condicionado, sacada de alvenaria e de vidro, pele de vidro e brise. Sacadas de apartamento e marquises têm volume.
  - Quem não aparece nas fotos continua sorteado, com cores e estilos na proporção vista nelas: casario no núcleo antigo, apartamentos e comércio de laje em volta. Parede sem rua na frente não tem mais loja.
  - Aproximado: cores a olho (clareadas, porque a luz do jogo satura), andares de torre com erro de uns 2 e 303 das 498 identificações são prováveis, e não certas.
  - Peças com volume: esquina curva, pilotis, térreo em balanço, arcos, cunhais, balaustrada, pilares inclinados, torre de igreja, toldo e marquise coloridos (69 prédios anotados pelas fotos), mais ar-condicionado, brises, cornijas, caixas-d'água e antenas em todos. O térreo recuado é só visual: a parede de colisão continua no contorno do prédio.
  - Vão do Mercado refeito pelas fotos de dentro: cobertura em guarda-chuva invertido sobre colunas azul-escuras, aduelas brancas, portas verdes, lojas acesas, mesas de madeira e aquecedores.
  - Falta usar: muros e jardins na frente dos edifícios, paredes cegas com mural e os outros interiores (Palácio, Teatro, Museu da Escola).
- **Kits de fachada por bairro: pronto para avaliação** (`src/kits.ts`). Os 4.234 prédios sem levantamento por foto sorteiam estilo, cor, telhado e topo de regras do bairro.
  - São cinco: `centro-antigo` (o casario, com as regras que já existiam), `geral` (quadras comuns, idem), `centro-moderno` (concreto, vidro em faixa, brises, esquina curva), `orla` (torres claras de sacada corrida, laterais quase cegas e cobertura recuada) e `residencial` (apartamentos com portaria e garagem, casas de telha, cores quentes).
  - Quem manda: `tools/correcoes.toml`, depois `tools/fachadas.toml`, depois o kit. Prédio com cor levantada por foto não usa kit nem vitrine sorteada.
  - Onde vale: `kit` no bairro ou na parte e blocos `[[fachada]]` (rua, contorno ou círculo), em `tools/regioes.toml`. Bairro novo sem `kit` fica com `geral`. O jogo lê os contornos em `src/map/kits.json`.
  - Para criar um kit: 1) um bloco no fim de `KITS`, em `src/kits.ts`: famílias de estilo com chance em partes de 20 (`low`, até quatro andares; `tall`, acima), cores, `round` (esquina curva) e `crown` (cobertura); 2) o nome no fim de `KITS`, em `tools/regioes.py`; 3) onde vale, em `tools/regioes.toml`; 4) `python tools/mapa.py --correcoes`, `npm test` e `npm run test:mapa`.
  - Vitrines: cada um dos oito letreiros tem a sua (`src/vitrines.ts`), nos prédios sem foto. Cada vão desenhado custa 1,3 MB na placa de vídeo do PC e 0,33 MB no celular; são 32.
  - Peso: sacadas seguidas são uma peça só e as que não dão para a rua ficam no desenho da parede.
  - Aproximado: qual prédio é de que estilo é sorteio. De longe, menos de 1% dos prédios, nas divisas entre kits, muda de estilo ao chegar perto.
  - Falta: muros, grades e jardins na frente dos prédios residenciais. Há um rascunho no commit `081530d`, que pede conferir calçadas e carros parados.
- **Alas do Mercado por dentro: prontas para avaliação** (`src/market.ts`). Entra-se a pé pelas pontas, pela rua e pelo vão: doze portas abertas.
  - Cada ala tem um corredor de 5 m com 36 bancas (peixe, frutas, grãos, frios, bares, cestaria e algumas fechadas), telha aparente, tesouras verdes, lanternim e gaivotas penduradas. Há quem atenda atrás dos balcões e fregueses andando.
  - Nomes e números das bancas são inventados; a posição de portas, passagens e bancas é aproximada. Nas bancas não se entra.
  - As medidas do corredor estão em dois lugares, que precisam mudar juntos: `src/market.ts` (desenho) e `market_walls`, em `tools/build_map.py` (paredes); `tests/market.test.ts` confere.
  - Para outro interior: marcar o grupo com `userData.room` e as malhas com `userData.indoor`; ele só é desenhado a até 85 m e fica fora da versão vista de longe.
- **Catedral por dentro: pronta para avaliação** (`src/cathedral.ts`). Sobe-se a escadaria e entra-se a pé pela porta da frente.
  - Pelas fotos: entrada embaixo do coro com o órgão, nave de abóbada branca, corredor de faixas rosa em V, 30 bancos, transepto com os vitrais, arco com a faixa pintada, seis altares laterais e a capela-mor com retábulo. Há fiéis sentados e visitantes andando.
  - Vitrais e pinturas são desenhos próprios, no espírito dos originais. Medidas, número de altares laterais e imagens são aproximados. Ao coro não se sobe.
  - O piso de dentro está em `hall`, na ficha do lugar. As medidas se repetem em `src/cathedral.ts`, na ficha e em `cathedral_walls` (`tools/build_map.py`); `tests/cathedral.test.ts` confere.
- **Visual em GLSL: pronto para avaliação.** Reboco, vidro, petit-pavé, asfalto, grama e folhas têm shader próprio (`src/surfaces.ts`).
  - Na qualidade alta do PC entram também sombras de canto, brilho e correção de cor (`src/effects.ts`). A automática desliga isso primeiro e, em aparelho fraco, volta aos materiais simples.
  - Tempo variável, sol ou chuva, nas opções. Com chuva, o chão reflete a rua; embaixo dos terminais não chove.
- **Física da rua: pronta para avaliação.** Bancos, postes, árvores, bancas, mesas, colunas e guarda-corpos têm corpo (`src/street.ts`).
  - Dá para subir nos bancos. De carro, postes, bancos, vasos e lixeiras tombam conforme a velocidade; correndo, dá para derrubar lixeiras.
  - Os caixotes de laranja no vão do Mercado caem com um esbarrão.
- **Relevo: pronto para avaliação.** O chão tem altura de verdade em toda a área jogável e emenda com os morros em volta.
  - `src/relief.ts` é a única fonte de altura (`height`, `slope`, `ground`), sem Three.js. `src/drape.ts` corta os pisos nas mesmas dobras da grade: o que se vê é onde se pisa.
  - `tools/build_relief.py` grava `src/map/relevo.json`: um nó a cada 20 m perto da cidade e a cada 40 m no entorno. Fonte: Copernicus DEM de 30 m. O geoportal da prefeitura não respondeu.
  - O nível 0 é a orla, os aterros, o Mercado e a Alfândega (cerca de 2 m reais). A Praça XV sobe de 2 a 8 m, a Catedral fica a 10 m, o Parque da Luz a 27 m e o alto entre o Centro e a Beira-Mar chega a 30 m.
  - Aproximado: o dado inclui prédios e copas, então é filtrado e suavizado; a Praça XV e a cabeceira da ponte têm alturas estimadas; ladeiras de mais de 12% foram suavizadas.
  - Em ladeira, as lojas descem em lances com a rua, e o lado baixo do prédio ganha andares embaixo: alguns ficam mais altos do que são.
  - `ground` escolhe entre o terreno e as passagens que passam por cima ou por baixo dele.
- **Andares e passagens: prontos para avaliação.** Um sistema só para viaduto, passarela, escada, rua em corte e túnel.
  - Ninguém tem número de andar: basta a altura dos pés. `ground`, em `src/relief.ts`, dá o piso que se alcança a partir dela, e muros, pilares e guarda-corpos só valem na altura deles. Por isso dá para passar por cima e por baixo do mesmo ponto.
  - `tools/passagens.toml` diz o que é passagem. O traçado, o nome e o trecho suspenso vêm do dado aberto (marcas `is_bridge` e `is_tunnel`); ponte do dado que não estiver no arquivo, nem na lista do que fica de fora, faz a ferramenta parar.
  - `tools/passagens.py` faz as contas (seções, muros, pilares) em `src/map/passagens.json`, e `tools/cut_map.py` reparte pelos quadrados. A malha de carros e pedestres leva a altura de cada ponto, então o trânsito acerta o nível mesmo longe, onde a cidade não está montada.
  - Carro (`z` e `tilt`), bicicleta (`floor`), pedestre e quem joga (`player.floor`, `player.on`) levam o próprio nível. Em `src/acoes`, cada oferta diz o seu em `floor`: do viaduto não se entra no carro que está embaixo. Bicicleta passa em tudo, menos escada acima; carro não entra em passagem de pedestre.
  - No jogo: `src/passages.ts` é a física, sem Three.js, e `src/overpass.ts` é o desenho, de perto e de longe.
  - Feitos: pontes Pedro Ivo Campos e Colombo Salles, Elevado Carl Hoepcke, as duas pistas do Elevado Francisco Dias Velho, a passarela da Avenida Gustavo Richard, as quatro pontezinhas do lago da Praça Getúlio Vargas, a Rua Almirante Lamego em corte e a escada dela até a cabeceira da ponte.
  - A Ponte Hercílio Luz usa a mesma física, com as medidas de `src/deck.ts`. O vão central, as torres e o resto do desenho são os mesmos; só o muro de pedra da cabeceira encurtou de 20 para 4 m, com um apoio do outro lado da rua, para a Almirante Lamego passar.
  - **Estimado, a conferir por foto ou visita:** todas as alturas (o dado aberto não traz nenhuma; 6,2 m de piso, para 5 m livres embaixo), larguras, inclinação das rampas, posição dos pilares, guarda-corpos e as duas escadas da passarela. As fotos de `docs/referencias-street-view` não mostram os elevados. O nível da Almirante Lamego segue a tendência do modelo de relevo.
  - Fora: a ponte sem tipo nem acesso no dado sobre a Paulo Fontes, perto da Rodoviária (w37705611); o acesso de 4 m da Câmara Municipal; e rampas de garagem particular. Não há túnel de rua na área: túnel tem física, desenho e luz, mas só teste de unidade. O Antonieta de Barros entra quando o mapa chegar lá.
- **Cidade em pedaços: pronta para avaliação.** A cidade é dividida em 58 quadrados de 240 m (`src/tiles.ts`, `src/city.ts`).
  - Só os quadrados até 320 m de quem joga (200 m no celular) ficam completos. São montados aos poucos entre os quadros e soltos, com a memória, quando ficam longe.
  - O resto aparece em versão leve, com a mesma cor, altura e fachada (`src/longe.ts`). Na abertura, o caminho do voo é montado com antecedência.
  - Paredes e mobiliário entram e saem junto com o quadrado. O que foi derrubado volta ao lugar quando o quadrado é montado de novo.
  - Costa, trapiche e o mobiliário do começo do percurso ficam sempre em cena. Os marcos também, mas a mais de 800 m trocam para uma versão simples.
  - `tools/dados.ts` lê `base.json`, `longe.json` e `quadras/` e monta os arquivos do jogo. A origem deles é um arquivo por bairro (`centro.json` e, para os próximos, `bairros/`), que não vai para o jogo.
  - O minimapa e o mapa grande usam ladrilhos de 360 x 360 pixels, um por quadrado (`src/chart.ts`): são desenhados quando aparecem e só ficam
    os mais recentes (28 no celular, 48 no PC). De longe entra uma versão reduzida, com tamanho máximo fixo mesmo que a cidade cresça.
- **Dados separados do código: pronto para avaliação** (`src/carga.ts`, `src/partida.ts`, `tools/dados.ts`). O jogo pede cada arquivo do mapa pelo nome, sem saber de onde ele vem.
  - `npm run build` continua gerando um único `dist/index.html`, que funciona sem rede e abre do disco. É o que se publica.
    Os dados vão em blocos no fim da página, na ordem de uso: o painel aparece logo, com o andamento em bytes, e o jogo começa quando chegam o código,
    o relevo, as ruas, o solo, a cidade em vulto e os quadrados do começo. O resto da cidade entra enquanto a página termina de chegar.
  - `npm run build:partes` é a opção para quando a cidade ficar grande demais para um arquivo: os mesmos dados ao lado da página, baixados conforme a distância,
    260 m antes de serem montados e também no rumo de quem anda. Só serve onde a página puder buscar arquivos ao lado dela.
  - Na opção em partes, falha ou demora tem nova tentativa com espera crescente, até 20 s, e um aviso discreto. Os nomes levam um resumo do conteúdo: versões não se misturam.
  - Se a próxima quadra não chegou, quem joga (a pé, de bicicleta ou de carro) desacelera e para antes da primeira parede que ainda pode existir (`src/espera.ts`); voltar é livre.
    Estado novo sobre rodas precisa de `restrain`, em `src/acoes/estados.ts`.
  - `readTile` continua síncrono, mas só lê o que já chegou: antes, pergunte com `hasTile`, espere com `bringTiles` ou, para tudo, `carga().whole()` (é o que o editor faz).
    A malha de ruas inteira está à mão desde a carga. Continuar um jogo salvo espera os quadrados daquele lugar.
  - No arquivo único, o tamanho total ainda cresce com a cidade; o que se espera para começar a jogar, quase nada.
  - Crescem com a cidade nas duas formas, porque são lidos inteiros no começo: `base.json` e `abertura.json` (dentro do código), `relevo.json`, `malha.json`, `solo.webp` e o índice.
    Com bairros novos, o próximo a repartir é a malha de ruas. O mapa grande, visto de longe, também precisa de todos os quadrados.
- **Versão leve para qualquer bairro: pronta para avaliação.** Três jeitos de ver um quadrado, e só um por vez (`src/longe.ts`):
  - completo até 320 m (200 m no celular); leve, uma caixa por prédio, até 1,3 km (900 m); em vulto, com os prédios juntados de 80 em 80 m e as torres à parte, até 6 km (4 km).
  - Leve e vulto vêm em blocos de quadrados, baixados e soltos conforme a distância. O térreo de cada caixa vem do contorno de verdade: o prédio não muda de altura na troca.
  - A troca é um pontilhado de 0,4 s, com material opaco, que só existe enquanto dura a troca (`src/dissolver.ts`).
  - O terreno agora passa por baixo da cidade toda: onde o quadrado completo não está, aparece o chão, e não mais o mar.
  - `tests/cidade10.e2e.mjs` monta uma cidade dez vezes maior, só para teste, e confere que abertura, memória e triângulos têm teto.
- **Testes a cada mudança:** o GitHub roda build, testes de unidade, conferência dos arquivos do mapa e todos os `tests/*.e2e.mjs`
  (`.github/workflows/testes.yml`). Quando um roteiro falha, as telas ficam guardadas por 7 dias na página da execução.
- **Mapa por partes e correções à mão: ferramentas prontas.** Um comando só, `python tools/mapa.py` (uso no `README.md`).
  - Os bairros são contornos em `tools/regioes.toml`. Bairro novo entra no fim da lista: o que já é de um bairro de cima não muda, e só são regravados os quadrados que ele toca.
  - No Centro, árvores e prédios inventados foram mantidos como estavam. Nos bairros novos, cada um depende só do lugar, e não do tamanho do mapa.
  - Refazer um quadrado (`--quadras`) também pode regravar o vizinho, quando muda um prédio encostado na divisa: ele decide onde há janela.
  - `tools/correcoes.toml` guarda o que foi conferido por foto ou visita: prédio (cor, altura, andares, telhado, vãos, sem loja, remover, acrescentar), árvore, poste e banco. Vale por cima do dado aberto, perto e ao longe, e sobrevive a cada nova geração. Se o alvo sumir, o comando para e diz qual foi.
  - As alturas provisórias dos cinco marcos já estão lá. As fachadas levantadas por foto ficam em `tools/fachadas.toml`, aplicado antes.
  - Editor dentro do jogo (`src/editor/`, passo a passo no `README.md`): aponta, corrige com visualização imediata e exporta no formato de `tools/correcoes.toml`. Duas correções do mesmo prédio somam, e vale a de baixo.
  - Limites: altura corrigida só muda a estimativa dos vizinhos sem dado se for de um marco, e quando o bairro é gerado de novo; telha exige prédio de quatro cantos; de longe, o número de andares aparece pela altura.
  - Bairro à beira-mar pede estender `[terreno].orla`; fora da área baixada, aumentar `BBOX` em `tools/fetch_overture.py`.
- **Textos em um só lugar: pronto.** Falas, avisos, botões e dicas ficam em `textos/*.toml` (passo a passo no `README.md`).
  - Escolhido TOML porque já é o formato das correções do mapa, aceita comentário e não depende de recuo. O leitor é próprio (`tools/textos/ler.ts`), para os erros saírem em português com a linha.
  - A compilação confere cada chave e cada valor. O `index.html` é preenchido no build, então os textos aparecem antes de o jogo carregar.
  - Outra língua, um dia: outra pasta com as mesmas chaves. Falta decidir o que fazer com os nomes das fichas (`no vão do Mercado`), que entram no meio das frases.
- **Ficha dos lugares** (`src/places`). Cada lugar tem uma ficha em `src/places/fichas.ts`; letreiro, mapa grande, som, chuva, escadaria, paredes e missão leem dela.
  - Para criar um lugar, acrescentar uma ficha: a chave é o id, e `name` e `short` são obrigatórios. Os outros campos estão explicados em `src/places/ficha.ts`.
  - Só um nome no mapa: `at` e `map: true`. Prédio com desenho próprio: `plot` (contorno e altura) e `model`; o prédio comum que estiver ali sai sozinho, de perto e de longe.
  - Modelo novo: uma função em `MODELS`, no fim de `src/landmarks.ts`. A versão vista de longe é feita sozinha a partir dele.
  - Personagens apontam para o id e um ponto de encontro (`spots`), em `src/missoes/personagens.ts`.
  - Prédio marcado com nome em `tools/build_map.py` precisa de ficha com modelo; `tests/places.test.ts` confere.
  - Limite conhecido: os modelos ainda são todos construídos na carga (de 10 a 60 ms cada nesta máquina). Com dezenas de marcos, passar a construir só os que estiverem perto.
- **Biblioteca de objetos: pronta para avaliação** (`src/objetos`). Tudo o que há na calçada vem de um catálogo: uma ficha por objeto, com desenho, corpo, tombo, som, sombra, versão simples, lâmpada e assento.
  - Para criar um objeto, escrever uma ficha em `src/objetos/catalogo.ts` e o desenho dela em `src/objetos/modelos.ts`. Os campos estão explicados em `src/objetos/ficha.ts`, e `tests/objetos.test.ts` confere se a ficha está completa.
  - Para pôr na rua: `street.stand('orelhao', x, y, direção)`, ou `street.line('mureta', a, b)` para o que vai de um ponto a outro. O relevo, as paredes, a sombra e a troca pela versão simples saem sozinhos.
  - No mapa, vai em `objetos`, pelo nome: por regra em `tools/objetos.py`, ou à mão com `[[objeto]]` em `tools/correcoes.toml` (o tipo novo entra em `KINDS`, em `tools/correcoes.py`).
  - Cada tipo é um desenho só por quadrado, mais um para a versão simples. Todas as árvores perto de quem joga têm agora a copa completa e projetam sombra; antes, só as do começo do percurso.
  - Novos, por regra: 245 placas com o nome das ruas, 94 semáforos, 560 postes com fiação, 372 lixeiras de casa, 36 orelhões e 13 bicicletários. São preenchimento: a posição real precisa de foto ou visita.
  - A regra respeita asfalto, faixas, ciclovia, percurso e missões, e deixa pelo menos 95 cm até a parede (75 cm nos postes). Não há fiação a menos de 330 m da figueira, nem em avenida, praça ou calçadão.
  - Os semáforos ficam no amarelo, sem piscar, e brilham à noite: o trânsito ainda não os vê.
- **Limites de peso: pronto para avaliação** (`src/peso.ts`). Cada quadrado tem um teto de triângulos, vértices, desenhos, memória e trabalho de montagem, um para PC e outro para celular.
  - `tests/peso.e2e.mjs` monta todos os quadrados e acusa os que passam. Conta trabalho, não tempo: o resultado é igual em qualquer máquina. Roda no GitHub a cada mudança; com `tabela` no fim do comando, lista todos.
  - **Aviso de peso:** a frase diz o quadrado, a medida, o quanto passou e o que mais pesa nele. Por exemplo: "Quadrado -5_3, no PC: triângulos acima do teto, 220 mil para 175 mil (26% a mais). O que mais pesa: árvore 81%, piso 4%".
  - O que fazer, nesta ordem: dar uma versão simples ao objeto que mais pesa, ou trazer mais para perto a troca (`swap`) e o sumiço (`far`); tirar peças; dividir em mais etapas, se o aviso for de "uma etapa só". Subir o teto é a última saída, e só com medida em aparelho real.
  - Sobram uns 18%. Os mais pesados são o Parque da Luz (-5_3, árvores) e os quadrados cheios de prédios a leste e a norte da Praça XV.
  - O mesmo teste desenha sete lugares conhecidos (`SCENES`) e confere triângulos e desenhos da cena inteira, sombras incluídas, sem gente nem carros.
  - **Detalhe por distância nos marcos e interiores** (`src/miudezas.ts`): peças de até 35 cm somem a 75 m, as de até 90 cm a 170 m; além de 240 m o marco troca pela versão do meio.
    É automático para o que é feito com `Kit`. As sombras dos marcos vêm da versão do meio.
  - Nas bancas do Mercado, a mercadoria é desenhada peça por peça a até 24 m; adiante, em manchas das mesmas cores. Quem está fora só vê o miolo miúdo bem perto das portas.
    Interior novo precisa dizer em `userData.inside` as caixas em que se está dentro; lá, a vista de fora vai até 200 m.
  - Nos prédios, cornijas somem a 170 m e cunhais, balaústres, molduras e aparelhos de ar, a 75 m, sem projetar sombra. A mata distante, fora do voo, tem copa de oito faces.
  - Para medir em aparelho real: Opções, "Mostrar quadros por segundo". Aparecem o ritmo, os quadros lentos, o quadrado, os triângulos e a memória, e "Copiar medidas" leva tudo, com o nome do aparelho e da placa.
- **Dia e noite: pronto para avaliação.** Amanhecer, dia, fim de tarde e noite, com sol ou chuva.
  - Um dia dura 24 minutos e começa no pôr do sol da abertura, em passo desigual: cerca de 6 minutos de fim de tarde, 1,5 de crepúsculo, 6 de noite, 2,5 de amanhecer e 8 de dia.
  - Opção "Hora do dia": passar o tempo, sempre fim de tarde, sempre dia ou sempre noite. A abertura é sempre no fim de tarde; com hora fixa, o céu corre até ela em poucos segundos.
  - Padrão: passar o tempo. Quem joga pela primeira vez vê o pôr do sol durante toda a primeira entrega e só depois a cidade se acende; com a hora parada, quase ninguém descobriria a noite.
  - O arco do sol é o de Florianópolis no verão, com um desvio de 9 graus em volta da hora da abertura, para passar pelo pôr do sol que o jogo já tinha.
  - À noite: janelas e lojas acesas, postes, faróis, marcos e Ponte Hercílio Luz iluminados, reflexo na baía e no chão molhado, estrelas, lua cheia, grilos e cigarras.
  - Os postes são um conjunto só, de preenchimento. Nas ruas residenciais, 560 de concreto com fiação, que também iluminam (`tools/objetos.py`); nas avenidas, no centro antigo e nos calçadões, mais uns 500 sem fio (`src/postes.ts`), nunca a menos de 25 m de um com fio.
    Os sem fio tombam, e apagam. Os de fiação são de concreto grosso: param o carro e não caem.
  - Objeto que acende: `light` na ficha (altura, avanço e alcance) e o vidro pintado com `BULB`. O mapa de luz e o halo saem sozinhos, e apagam quando a peça tomba.
  - Dentro do Mercado e da Catedral as lâmpadas ficam acesas; o que muda com a hora é a claridade que entra, os vitrais e as janelas.
  - Quem precisa da hora lê `time.hour` em `src/main.ts` ou `life.hour`, de 0 a 24.
- **Interações, estados e veículos: prontos para avaliação** (`src/acoes`, `src/frota.ts`).
  - **Criar uma interação:** um arquivo em `src/acoes` e uma linha em `ACTIONS`, no `index.ts` da pasta. `main.ts` não muda.
    `offers` devolve o que a coisa oferece: texto do botão, lugar, alcance, prioridade, altura do piso e o que acontece.
    O jogo mostra até três opções (E, Q e R, ou botões na tela). Prioridades em uso: ligar 11, conversar 10, carro 5, bicicleta 4, sentar 0.
  - Peça da rua em que se senta: basta `seat` na ficha dela, em `src/street.ts`.
  - **Criar um estado** (barco, nado): o nome em `StateName` (`src/acoes/estados.ts`) e uma ficha em `states`, com para onde se pode ir, câmera,
    botões de toque, corpo visível, passo da física e saída. O estado que leva a ele precisa citá-lo em `to`.
    `leave(true)` vem do recomeço e não pode recusar. `tests/estados.test.ts` confere todos: ninguém fica preso, invisível ou sem controle.
  - Quem anda sobre rodas a pé, como a bicicleta, usa `player.advance`, que já cuida de parede, piso e ponte. A postura é `player.sit` ou `player.cycle`.
  - Estar em cima da ponte não é um estado: é o piso em que se está, e vale a pé e de bicicleta.
  - **Criar um veículo:** uma ficha em `FROTA` (`src/frota.ts`), o desenho em `MODELS` (`src/vehicles.ts`), a ligação entre os dois em `BY_MODEL`
    e a frequência em `SHARE` (`src/vagas.ts`). `tests/frota.test.ts` imprime a comparação entre os tipos.
  - Carros parados aparecem na cidade toda, até 26 no PC e 14 no celular. Surgem a 90 m ou mais; o último dirigido fica onde foi largado.
  - Bicicletas em quatro paraciclos (`STANDS`, em `src/bikes.ts`): dois na Beira-Mar, um na Praça XV e um no Mercado.
- **Davi, quem joga: pronto para avaliação** (`src/pessoas`; história em [PERSONAGENS.md](PERSONAGENS.md)). Troca o boneco de boné e mochila.
  - Corpo de um modelo da Rocketbox com a cabeça de outro, encaixada osso por osso. Anda, corre, pula, senta e pedala com joelhos e cotovelos.
  - `player.stance` diz o que o corpo faz, e `Gait` (`src/pessoas/ler.ts`) escolhe os quadros. Postura nova: um movimento em `clips` (`tools/pessoas.mjs`), um nome em `Stance` e uma linha em `Gait`.
  - A postura na bicicleta é calculada em `riding`, na ferramenta, com as medidas de `src/bikes.ts`: mudou a bicicleta, `npm run pessoas -- davi`.
- **Gente da cidade com corpo de verdade: pronta para avaliação** (`src/pessoas`). Pedestres, vendedores do Mercado, fiéis da Catedral e quem faz parte da missão; os bonecos simples saíram.
  - Quinze modelos da [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) (licença MIT, em `src/pessoas/LICENSE.txt`). A roupa muda de cor de uma pessoa para outra; pele e cabelo, não.
  - Andam no ritmo do chão, sentam, conversam, acenam e olham em volta, conforme o `move` da rotina. Correr e levar susto ainda usam o passo apressado.
  - Quem é quem fica em `src/pessoas/elenco.ts`: `TYPES` liga cada perfil da rotina aos corpos que combinam. Pessoa parada em um lugar: `standing(corpo, x, y, rumo)`.
  - Cada pessoa tem três versões (3.400, 1.100 e 320 triângulos) e uma textura só. Os ossos são calculados na placa de vídeo, com uma malha por modelo e por distância.
  - **Pessoa nova:** uma linha em `PEOPLE` (`tools/pessoas.mjs`), `npm run pessoas -- nome` e o nome em `GENTE` e em `TYPES`.
  - Custo: cerca de 170 KB por pessoa. O jogo inteiro tem 7,1 MB (3,6 MB comprimido); o próximo passo para diminuir é baixar cada pessoa à parte, em vez de levar tudo no HTML.
  - Dedos e rosto não se mexem, e não há crianças: as da biblioteca têm outro esqueleto.
- **Rotina dos pedestres: pronta para avaliação.** Cada pessoa tem perfil, destino e duração; quem anda junto anda junto. A lógica (`src/crowd.ts`) não usa Three.js e o sorteio é repetível.
  - Nenhum lugar é escrito à mão: bancos, muretas, pontos, terminais, tendas, vitrines, rodas de conversa, vistas para foto, bancas do Mercado e nave da Catedral saem dos dados de cada quadrado e das fichas (`src/spots.ts`). Bairro novo já nasce com eles.
  - Os caminhos saem da malha (`src/ways.ts`), que liga na carga as calçadas soltas de cada quadra, sempre em esquinas e nunca cortando avenida.
  - **Criar uma rotina:** uma linha em `ACTIVITIES`, em `src/routines.ts` (onde se faz, quanto dura, movimentos, pressa, horário), e o peso dela em `likes`, nos perfis de `PROFILES`. Lugar de outro tipo: mais um `SpotKind` e um `yield` em `drafts`, em `src/spots.ts`.
  - **Criar uma fala:** uma frase de até 60 letras em `textos/75-pedestres.toml`, na situação certa. As regras estão no começo do arquivo.
  - Além do que a pessoa está fazendo, há falas para a hora, a chuva que começa e para, os lugares de `TALKED` (`src/speech.ts`), quem joga correndo, sentado, de bicicleta, batendo o carro ou o táxi. Quem é turista não diz as listas `_ilha`, com manezês; quem mora aqui não diz as `_turista`. Nenhuma frase volta antes de outras oito.
  - Do banco de falas (`docs/FALAS.md`, em outra branch) faltam as do Pirão, que ainda não existe, e as conversas ouvidas, que pedem dois pedestres falando um com o outro.
  - Cada pessoa traz `move` (andar, correr, parado, sentado, conversando, acenando, susto, olhando) e `seat`, a altura do assento (0 em pé); `Habit`, em `src/pessoas/ler.ts`, escolhe o movimento do corpo.
  - **Ligar o relógio:** escrever `life.hour`, de 0 a 24. Sem isso vale 17,5 (fim de tarde). A chuva vem de `life.rain`.
  - **Assustar ou chamar a atenção:** `life.crowd.event('tombo', x, y)`; a buzina vai em `life.rolling.horn`.
  - Limites: ninguém senta nos bancos dos terminais, nem nas cadeiras do Mercado e da Catedral; as pessoas não abrem guarda-chuva; travessia é na esquina, sem olhar a faixa pintada.
- **Jogo salvo: pronto para avaliação** (`src/save`). Um texto só, com versão, dividido em partes: `jogador`, `missoes`, `inventario`, `tempo` e `mundo`.
  - Grava a cada 15 s, ao pausar, ao esconder ou fechar a aba e a cada passo da missão. Sem `localStorage`, o jogo segue e avisa.
  - "Continuar" aparece na tela inicial. Na pausa, "Jogo salvo" copia, cola e apaga. Jogar do zero pergunta antes e mantém o recorde.
  - Parte estragada ou desconhecida não derruba as outras. O desconhecido volta para o arquivo como veio. O que sairia de cena fica em `floripa-city:jogo-anterior`, só o mais recente e ainda sem botão para recuperar.
  - Lugar salvo que não serve mais vira o ponto livre mais próximo de onde se consegue sair andando (`src/save/place.ts`); sem nenhum a 40 m, o começo.
  - **Dado novo:** em `src/save/parts.ts`, acrescentar o campo em `write` e em `check`, aceitando a falta dele, que é o caso dos jogos já salvos. Sistema novo: uma `Part` com id próprio, na lista de `Session` em `src/main.ts`. Para gravar na hora, `session.ask()`.
  - Apontar sempre para ids (lugar, missão, passo, item), nunca para a posição em uma lista. Um id publicado não muda.
  - **Versão nova:** só quando um campo muda de nome ou de sentido. Somar 1 em `VERSION`, acrescentar um passo em `STEPS` (`src/save/format.ts`) e um exemplo em `tests/salvos`. Passos e exemplos já publicados não mudam mais.
  - Quem salva dirigindo, pedalando ou sentado volta a pé, ao lado. Em cima da ponte, na Catedral e nas alas do Mercado, volta no mesmo lugar.
  - Limites: o carro e a bicicleta em uso voltam para onde ficam no começo; laranjas e postes derrubados voltam ao lugar; com duas abas abertas, vale a última que gravar.
- **Mochila e dinheiro: prontos para avaliação** (`src/bag`). Sem loja por enquanto. Tecla I, botão abaixo da pausa ou menu.
  - **Item novo:** uma ficha em `src/bag/itens.ts`; a chave é o id, e o desenho é o miolo de um SVG de 48 x 48. Pôr e tirar com `bag.add(id, n)` e `bag.remove(id, n)`, que dizem se deu certo; é tudo ou nada.
  - A mochila tem 12 lugares (`SLOTS`). Item de missão não ocupa lugar, para uma mochila cheia não travar a missão.
  - Dinheiro em centavos inteiros: `wallet.move(valor, motivo)`, negativo para gasto. O texto de cada motivo fica em `src/bag/ui.ts`.
  - Os valores ficam todos em `src/bag/valores.ts`: R$ 12,00 por entrega e R$ 0,10 por segundo de gelo que sobrar.
  - O motor das missões só avisa o que aconteceu (`listen`); `src/bag/missoes.ts` é quem mexe na mochila e no dinheiro. Se o gelo derreter, os peixes saem e o que já foi pago fica.
- **Missões como roteiro: pronto para avaliação** (`src/missoes`). Cada missão é um arquivo de dados. Como criar outra está no [README](../README.md#missões).
- **Capítulo 1, missões 1 e 2: prontas para avaliação.** O jogo começa com "Ninguém na chegada" (`src/missoes/chegada.ts`): áudio do Caio, Rua Trajano, Duda, ligação e volta ao Mercado. Só então abrem as entregas do Seu Nilo, que na primeira vez terminam com o apelido "Serrano".
  - O primeiro destino passou da Casa da Alfândega para a Rua Trajano. Jogo novo começa com R$ 40,00 (`src/bag/valores.ts`).
  - Quem já jogava as entregas continua com elas abertas (`abertas`, no jogo salvo da versão 4) e vê a chegada como primeira missão por fazer.
  - "Voltar ao Mercado" larga só a missão que corre contra o relógio; as outras seguem no mesmo passo.
- **Capítulo 1, missão 3, "Turno do Tainha": pronta para avaliação** (`src/missoes/taxi.ts`). Abre depois das entregas: três corridas de táxi, a ligação da Dona Lurdes, com escolha de resposta, e a primeira noite no sofá.
  - Qualquer táxi da frota serve. Se não houver um a até 60 m, ele aparece na vaga livre mais próxima; a pé, o botão "Chamar outro táxi" resolve carro preso ou perdido. Trocar de táxi com passageiro a bordo volta ao embarque.
  - Falha, "Voltar ao Mercado" e jogo salvo no meio de uma corrida voltam ao embarque daquela corrida, sem repetir as anteriores.
  - O prazo da Rute é de 4 min 50 s, e não os 2 min 30 s do roteiro: são 2 km, 3 min com a rua vazia e de 4 min 20 s a 5 min para quem não ultrapassa ninguém.
  - Cada corrida paga R$ 30,00, menos R$ 5,00 por batida, com mínimo de R$ 10,00 (`src/bag/valores.ts`). Com Seu Ademar, a terceira batida quebra o vaso.
  - A resposta à Dona Lurdes fica no jogo salvo, em `missoes.escolhas`, com o id `lurdes-1`: `mentira`, `atraso` ou `verdade`. Ainda não muda nada.
  - Pontos que mudaram em relação ao roteiro: o Instituto recuou para dentro do mapa, em [437,6; 8,9], o casal embarca uma quadra adiante de onde desce o Seu Ademar, em [-273,8; 1457,7], e desce na cabeceira da ponte, em [-1148,2; 773,4], porque do fim da Avenida Paulo Fontes ela não aparece.
  - `tests/estrada.ts` acha o caminho pelas ruas e dirige por ele: serve para conferir qualquer corrida nova.
- **Capítulo 1, missão 4, "O nome errado": pronta para avaliação** (`src/missoes/valmor.ts`). Abre depois do turno do Tainha e acontece uma vez só: o caixote do Seu Nilo, a dívida do Caio com Seu Valmor e três respostas (pagar R$ 150, trabalhar, virar as costas).
  - A resposta fica em `escolhas.valmor` (`pagar`, `trabalhar` ou `problema-dele`), para as missões 6 e do fim do jogo. Quem vira as costas não fica sabendo da família que o Caio ajudou.
  - Os caixotes já estão na banca antes da missão e ficam onde foram largados depois dela. O que está nas mãos sai do passo da missão, não de um campo no jogo salvo: a versão do formato continua a 4.
  - O Davi segura o caixote com os movimentos de sempre, só com os braços trocados (`src/postura.ts`).
- **Capítulo 1, missão 5, "Cadê o Pirão?": pronta para avaliação** (`src/missoes/pirao.ts`). Abre depois da 4 e acontece uma vez só: o cachorro do Caio leva o Davi ao Largo, à Figueira, à porta da Rua Trajano e a um armário trancado no Mercado, cerca de 700 m. Depois ele acompanha o Davi.
  - O modelo é próprio, feito por código em `src/bichos/modelo.ts`, sem arquivo nem licença de fora. `corpo.ts` faz as posturas, `andar.ts` anda pela rua e `src/acoes/bichos.ts` decide o que fazer.
  - Ele corre a 5,7 m/s (o Davi, a 6,5), vai mais devagar a partir de 11 m e, a mais de 35 m, para e late: som do lado certo e legenda com a direção. O lugar dele não vai no jogo salvo: ao continuar, ele está no trecho do caminho mais perto de quem joga.
  - Na porta da Trajano são até 25 s sem objetivo nem alvo; depois o objetivo volta, para ninguém ficar sem saída. A Duda sai da rua durante esse trecho.
  - Solto, some quando o Davi entra em um carro ou fica a mais de 45 m sem vê-lo, e volta por trás da câmera.
  - Pontos que mudaram em relação ao roteiro: a porta é a da Duda, em [-97,9; 289,5]; o armário foi para a falha entre as mesas do vão, em [-254,4; 293,9], porque em [-250; 287] há mesas; Seu Valmor fica em [-283; 309,6], pelo mesmo motivo.
- **Capítulo 1, missão 6, "A chave da Marlene": pronta para avaliação** (`src/missoes/chave.ts`). Abre depois da 5 e acontece uma vez só: três favores em qualquer ordem, a pergunta da Marlene, a chave e o armário do Caio.
  - Os favores já feitos ficam em `feitos`, na missão, e os descuidos com o bolo, em `descuidos`: campos novos que faltam nos jogos antigos, sem mudar a versão do formato.
  - Pedestre que vem andando nunca entorta o bolo: só conta correr, pular e encostar em quem já estava parado à frente. Entre um descuido e outro há 4 s para reagir. `tests/chave.test.ts` leva o bolo inteiro com a rua cheia.
  - A resposta fica em `escolhas['marlene-1']`: `ouvir`, `ir-embora` ou `nao-sei`. O Caio se lembra dela no capítulo 7. Daqui em diante só a Marlene, no Centro, chama o Davi pelo nome.
  - A foto, a guia e o recibo ficam na mochila (`keep`, em `src/bag/itens.ts`) e saem do passo da missão: um jogo salvo com a missão feita sempre os tem. A foto é desenho nosso, de costas (`src/bag/foto.ts`).
  - Pontos que mudaram em relação ao roteiro: a Igreja do Rosário recebe o bolo na entrada do adro, em [43,6; 518,4], porque [42; 525] fica dentro de um prédio; as tendas, em [72,2; 332], junto à mesa. A placa de lá é a da Rua Presidente Nereu Ramos. Não havia banco perto da Catedral: há um agora, em [52,5; 355,8], que os pedestres não usam.
  - Por fazer: a igreja ainda é um prédio comum, sem desenho próprio.
- **Capítulo 1, missão 7, "Carona", e o fim do capítulo: prontas para avaliação** (`src/missoes/carona.ts`). Despedidas opcionais, ligação e encontro com a Duda, carro junto ao ponto de táxi, direção até a Beira-Mar Norte e a cena final, com o título do capítulo 2. Depois, passeio livre.
  - Abre depois da missão 6. Quem já a tinha terminado em um jogo salvo não a perde, e joga as que faltam.
  - O destino do roteiro, [37; 1601], não serviu: a ponte fica a 1,6 km, atrás dos prédios. O carro para em [-749; 1315,7], ainda na Avenida Beira-Mar Norte, e a câmera segue por cima do mar até as duas torres aparecerem.
  - Serve qualquer sedã, carro popular, SUV ou picape. O carro da Duda espera junto ao ponto de táxi; quem está a mais de 150 m de lá recebe outro por perto. Carro trocado, "Voltar ao Mercado" e jogo salvo no meio voltam ao embarque.
  - A resposta sobre o armário fica em `missoes.escolhas`, com o id `armario-1`: `desconfiou` ou `respondeu`; quem não responde não tem o id. As despedidas feitas ficam em `ditas`, na missão. Nenhuma das duas muda nada ainda.
  - O jogo salvo guarda a chegada antes da cena: quem fecha no meio dela a vê de novo ao continuar.
- **Missão extra "O mais rápido da ilha": pronta para avaliação** (`src/missoes/cabeca.ts`). Abre depois do turno do Tainha: corrida a pé contra o Cabeça, de uma cabeceira à outra da Ponte Hercílio Luz (787 m).
  - Quem corre sem parar leva 121 a 122 s e ganha por uns 3 s: ele sai na frente a 7,2 m/s, cansa e é alcançado perto do fim. Perder ou queimar a largada não custa nada, e "Correr de novo" leva os dois de volta à largada.
  - As contas da corrida estão em `src/missoes/corrida.ts` e a ligação com o jogo, em `src/acoes/corrida.ts`. O adversário desvia ou freia, e nunca encosta em ninguém. Jogo salvo no meio volta à largada.
  - Só o Davi tem o movimento de correr. `src/atleta.ts` o empresta ao Cabeça na hora de carregar; se `tools/pessoas.mjs` passar a gravar a corrida nos outros corpos, esse arquivo some.
  - O prêmio é de R$ 20,00, uma vez só, e o recorde. O roteiro prevê um tênis, que espera a troca de roupa.
  - Se a ponte mudar, `caminho` e os pontos `largada` e `continente`, em `src/places/fichas.ts`, mudam junto: `tests/corrida.test.ts` acusa.
- Falta medir os quadros por segundo em aparelhos reais: os testes automáticos rodam sem placa de vídeo. O resumo com "Copiar medidas" já serve para isso.
- Cores, janelas e alturas dos prédios que não aparecem nas fotos continuam provisórias.

## Técnica

- Three.js, TypeScript e Vite. Site estático, sem servidor.
- `tools/mapa.py` gera os arquivos do mapa a partir dos dados abertos e das correções à mão; o jogo só lê esses arquivos.
- Coordenadas em metros, com origem no Centro.
- Meta: 60 fps no PC e 30 fps em celular intermediário, medida a cada fase.

### Luz

A luz de cada hora sai de um lugar só, `src/daylight.ts`: sol, lua, céu, neblina, nuvens, mar, vidros, chuva e o quanto a cidade está acesa.
O fim de tarde da abertura é a primeira tabela do arquivo (`golden`); mexer nela muda a cara do jogo.

- Os números vão em um vetor, `uDay`, o mesmo para todos os materiais. Mudar a hora é trocar números: nada é recompilado.
- As luzes dos postes ficam em um mapa visto de cima, pintado em volta de quem joga (`src/glow.ts`). Não há luz de verdade além da do sol ou da lua.

**Regra para material novo:**

1. Prefira `MeshLambertMaterial`: hora, neblina, postes e farol chegam sozinhos, sem escrever nada.
2. Em shader, cor de céu, sol, neblina, vidro ou janela é sempre um nome `L_*` (`L_HAZE`, `L_ZENITH`, `L_SHINE`, `L_GLASS_LOW`, `L_WINDOW`...). A cor própria do material entra multiplicando, com `tom(r, g, b)`.
3. `ShaderMaterial` recebe `uDay: { value: day }` e começa por `${LIGHT}`.
4. O que acende à noite multiplica por `L_LAMPS` (postes e faróis), `L_SHOPS`, `L_FLOOD` (monumentos) ou compara com `L_NEAR` (janelas). Nada de ligar e desligar luz, sombra ou material conforme a hora.
5. `MeshBasicMaterial` brilha igual de dia e à noite: só para sombra pintada, marcador do jogo ou lâmpada (`bulbs`). Os outros passam por `follows(material, 'L_...')`.
   Dentro de um lugar, a claridade própria multiplica por `L_ROOM`, e o que se vê contra a luz de fora, como vitral, por `L_PANES`.
6. Lâmpada em peça pintada usa a cor `BULB`; para clarear o chão, `street.light(...)` ou `light` no tipo da peça, em `src/street.ts`.

`tests/daylight.test.ts` acusa cor de luz escrita à mão, material Basic ou luz nova fora da lista e confere, número por número, o fim de tarde da abertura.
`tests/luz.e2e.mjs` percorre o dia inteiro e falha se algum shader novo for montado.

## Dados

| Dado | Fonte | Situação |
|---|---|---|
| Pontes e túneis | Overture Maps, marcas `is_bridge` e `is_tunnel` dos segmentos | dá traçado e trecho suspenso; não traz altura, e a largura (só em caminhos) não serve |
| Ruas, prédios, comércios | Overture Maps, versão 2026-12-16 (inclui OpenStreetMap) | testado: 5.254 prédios e 1.727 segmentos de via no Centro |
| Relevo | Copernicus DEM GLO-30 (30 m), na AWS | em uso, filtrado; inclui parte dos prédios. Os Terrain Tiles (SRTM), menos precisos, ficaram só no horizonte |
| Relevo detalhado | Geoportal da prefeitura | não respondeu; seria a melhor fonte |
| Fachadas | KartaView, Wikimedia e capturas do Street View, só como referência visual | cerca de 1.900 em `docs/referencias-street-view`; 389 do KartaView dentro do mapa |

## Cuidados

- Creditar OpenStreetMap e Overture no jogo e seguir a licença ODbL dos dados.
- Não usar imagens do Google Street View como textura.
- Não usar nome, logo ou identidade visual de GTA, nem marcas reais de lojas sem autorização.

## Quem faz o quê

- **Claude:** código, dados, modelos, testes e coordenação das fases.
- **João:** decidir a direção, jogar cada versão e, na fase 3, fotografar as fachadas.
