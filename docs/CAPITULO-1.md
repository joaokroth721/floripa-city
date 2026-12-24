# Capítulo 1: "Cadê tu?"

Roteiro detalhado do Centro. O enredo completo está em [ENREDO.md](ENREDO.md).

- **Meta de duração:** 30 a 40 minutos, sem contar as extras.
- **Quando:** agosto, em dois dias. As missões 1 a 3 são o primeiro dia; as 4 a 7, o segundo.
- **O que o jogador sente:** chegar sem conhecer ninguém e sair com gente para se despedir.
- **Coordenadas:** em metros, no mesmo sistema de `src/mission.ts`. Todos os pontos a pé foram conferidos: dá para chegar neles a partir do início do jogo.
- **Protagonista:** Davi, 24 anos, de Lages. A ficha dele está em [ENREDO.md](ENREDO.md#davi-o-protagonista).

## Só para quem escreve: o que Caio fez antes

1. Meses atrás, trabalhava em uma sala da Ilha Nova na Rua Trajano. Foi esse o endereço que mandou para Davi.
2. Descobriu o golpe, saiu de lá e foi trabalhar com Seu Nilo. Morava no Rio Vermelho.
3. Pediu dinheiro emprestado a Seu Valmor para devolver a caução de uma família.
4. Fugiu na véspera da chegada de Davi. **O "ajudante que sumiu", da fala que Nilo já tem no jogo, é o Caio.**

## Elenco do capítulo

| Personagem | Onde fica | Jeito de falar |
|---|---|---|
| **Seu Nilo** | Vão do Mercado `[-271, 299.5]` | Apressado e carinhoso, reclama do gelo |
| **Tainha** | Ponto de táxi `[-176, 200]` | Fala sem parar, toda história tem um primo |
| **Dona Marlene** | Frente da Catedral `[50, 359.5]` | Calma, faz perguntas que incomodam |
| **Seu Didi** | Figueira `[22, 263.5]` | Rabugento, só respeita quem joga dominó |
| **Seu Valmor** | Vão do Mercado `[-290, 311]` | Seco; no fundo, magoado |
| **Duda** | Rua Trajano `[-86, 309]` | Simpática, resolve tudo, sempre no celular |
| **Pirão** | Começa no vão do Mercado | Late, abana o rabo, foge |
| **Dona Lurdes** | Só ao telefone | Carinhosa, pergunta pouco e percebe tudo |
| **Caio** | Só em áudio | Animado; na última escuta, dá para notar o cansaço |

## Dinheiro

Davi chega com **R$ 40**. O dinheiro nunca trava a história; ele muda conversas.

| Origem | Valor |
|---|---|
| Entregas do Seu Nilo | + R$ 60, e + R$ 20 se sobrar mais de 1 minuto |
| Turno do Tainha | até + R$ 90, conforme a direção |
| Dívida do Seu Valmor | − R$ 150, opcional |

---

## 1. Ninguém na chegada

**Local:** do Mercado `[-318.6, 364.9]` à Rua Trajano `[-86, 309]`, cerca de 240 m em linha reta.
**Ensina:** andar, correr, mapa e conversar.

**Abertura:** a câmera desce, como já acontece hoje, e toca o áudio:

> **Caio (áudio):** Vem, piá, que aqui tem lugar pra ti! Sala 3 da Rua Trajano, não tem erro. Chegando, eu te pago um pastel.

**Objetivos**
1. Vá até o endereço do Caio, na Rua Trajano.
2. Fale com a moça na porta.
3. Ligue para o Caio.
4. Volte ao Mercado e procure trabalho.

**Falas**

> **Duda:** Oi! Veio ver a sala? Acabou de vagar.
> **Davi:** Eu procuro o Caio. Ele me passou este endereço.
> **Duda:** Caio? Nunca ouvi falar. Aqui está vazio faz tempo.
> **Duda:** Olha, eu trabalho com aluguel. Se precisares de um canto, me procura. Sou a Duda.

> **Telefone:** O número chamado está desligado ou fora da área de cobertura.
> **Davi:** Quarenta reais e nenhum pastel. Bah. Começamos bem.

**Pista escondida:** Duda diz que a sala "acabou de vagar" e, em seguida, que está vazia "faz tempo".
**Recompensa:** contato da Duda.

## 2. Entregas do Seu Nilo

**Local e regras:** iguais às de hoje: Nilo, Zenaide, Didi, Marlene e volta, em 4 minutos.
**Ensina:** cronômetro e o coração do Centro.

As falas atuais ficam. Entram apenas estas, no fim:

> **Seu Nilo:** Tudo entregue! Toma, sessenta reais. E essa jaqueta, com o sol que está? És de onde?
> **Davi:** De Lages. Meu nome é...
> **Seu Nilo:** Nome eu esqueço. Vais ser o **Serrano**.
> **Davi:** O senhor sabe de um lugar pra dormir?
> **Seu Nilo:** Fala com o Tainha, no ponto de táxi. Ele tem um sofá e nenhum juízo.

**Se o tempo acabar:** Nilo reclama, dá mais gelo e deixa tentar de novo.
**Recompensa:** R$ 60 e o apelido. A entrega pode ser repetida para bater o recorde.

## 3. Turno do Tainha

**Local:** começa no ponto de táxi `[-176, 200]`.
**Ensina:** dirigir e conhecer as bordas do Centro.

> **Tainha:** O Nilo mandou? Então sabes trabalhar. Meu joelho travou, e tenho três corridas marcadas.
> **Tainha:** Faz as três sem me amassar o carro e o sofá é teu. Tem uma mola solta, mas é gente boa.

**As corridas**

| Passageiro | Embarque | Destino | Mania |
|---|---|---|---|
| **Rute**, professora atrasada | Av. Paulo Fontes `[-425.5, 387.8]` | Instituto de Educação `[414.6, -31.9]` | Tem pressa: 2 min 30 s |
| **Seu Ademar**, com um vaso no colo | Praça Getúlio Vargas `[280.2, 731.3]` | Beira-Mar `[-359.8, 1424.1]` | Não pode bater |
| **Casal de turistas** | Beira-Mar `[-359.8, 1424.1]` | Av. Paulo Fontes, oeste `[-538.7, 438.8]` | Muda o destino no caminho: quer ver a ponte |

> **Rute:** Aluguel subiu de novo. Agora moro a duas horas da escola.
> **Seu Ademar:** Este vaso é tudo que sobrou da minha casa. Pediram o imóvel de volta, assim, de um dia pro outro.
> **Turista:** Que cidade linda! Nosso apartamento era de uma família, sabia? Saiu baratinho.

As três conversas parecem soltas. Juntas, apresentam o tema do jogo.

**Pagamento:** R$ 30 por corrida. Cada batida tira R$ 5, até o mínimo de R$ 10 por corrida.
**Se falhar:** a corrida recomeça do embarque, sem repetir as anteriores.

**Cena final:** já no sofá, o telefone toca.

> **Dona Lurdes:** Chegaste bem, filho? O Caio foi te buscar?

**Escolha:** *"Foi, mãe. Tá tudo certo."*, *"Ele se atrasou."* ou *"Ainda não achei ele."* A resposta muda o tom das próximas ligações.

A tela escurece. Só se ouvem a mola do sofá, um ronco e o áudio, de novo:

> **Caio (áudio):** Vem, piá, que aqui tem lugar pra ti...
> **Tainha (do outro quarto):** Dorme, Serrano! Amanhã a cidade te conhece.

**Recompensa:** até R$ 90, o sofá como ponto de salvamento e o direito de pegar o táxi.

## 4. O nome errado

**Local:** vão do Mercado, com Seu Valmor `[-290, 311]`.
**Ensina:** escolher respostas.

Nilo manda buscar um caixote na banca do Valmor.

> **Seu Valmor:** És novo por aqui? Tens família na ilha?
> **Davi:** Tenho. O Caio.
> **Seu Valmor:** *(larga o caixote)* O Caio me levou cento e cinquenta reais e sumiu anteontem.

**Escolha**

| Resposta | Efeito agora | Efeito depois |
|---|---|---|
| **Pagar a dívida** (só com R$ 150) | − R$ 150. Valmor amolece | Conta que Caio pediu o dinheiro "pra ajudar uma família" |
| **"Eu trabalho pra pagar"** | Carregar três caixotes pelo vão | Mesma informação, sem gastar |
| **"Isso é problema dele"** | Valmor encerra a conversa | A informação só vem de Marlene, na missão 6. Valmor fica frio até o final do jogo |

Depois, com Nilo:

> **Seu Nilo:** Tu és irmão do Caio? Ele é o ajudante que me sumiu!
> **Seu Nilo:** Trabalhava direito, o guri. Largou o avental, largou o cachorro... quem é que larga um cachorro?

**Recompensa:** o primeiro rastro do Caio.

## 5. Cadê o Pirão?

**Local:** começa no vão do Mercado, ao lado do Nilo.
**Ensina:** seguir alguém.

Pirão cheira a jaqueta de Davi, reconhece o cheiro da família e sai correndo.

**Caminho do cachorro**

| Parada | Ponto | O que acontece |
|---|---|---|
| 1. Largo da Alfândega | `[-186, 246]` | Come algo com Zenaide: *"Esse aí espera o dono todo dia."* |
| 2. Figueira | `[22, 263.5]` | Deita aos pés do Didi: *"O dono dele joga mal, mas joga limpo."* |
| 3. Rua Trajano | `[-86, 309]` | Arranha a porta da sala vazia e chora |
| 4. Armário no Mercado | `[-250, 287]` | Senta diante de um armário trancado e late |

**Regras:** Pirão corre um pouco mais devagar que Davi e espera nas paradas. A mais de 35 m de distância, ele para e late para orientar. Não há como perder a missão.

**Cena marcante:** na porta da Trajano, não há marcador nem objetivo por alguns segundos. O jogador só pode se aproximar e fazer carinho.

> **Davi:** Ele também não veio te buscar, né?

**Pista escondida:** se Duda disse a verdade, por que o cachorro do Caio conhece aquela porta?
**Recompensa:** Pirão passa a acompanhar o jogador no Centro.

## 6. A chave da Marlene

**Local:** frente da Catedral `[50, 359.5]`.

> **Dona Marlene:** A chave está comigo, sim. O Caio pediu que eu só entregasse a quem merecesse.
> **Davi:** E como é que se merece?
> **Dona Marlene:** Ajudando sem perguntar quanto paga.

**Os três favores**, em qualquer ordem:

1. **O bolo da igreja:** pegue o bolo nas tendas `[73, 327]` e leve à Igreja do Rosário `[42, 525]`, cerca de 200 m em linha reta. Correr, pular ou esbarrar em alguém entorta o bolo; com três descuidos, volta-se às tendas.
2. **As pedras do Didi:** o vento levou três peças de dominó. Procure em volta da Figueira: `[10, 280]`, `[30, 250]` e `[-5, 255]`. Pirão late perto de cada uma.
3. **Um minuto de conversa:** sente-se com Marlene. É o favor que ninguém costuma fazer.

> **Dona Marlene:** Se descobrires que o Caio fez algo ruim, o que vais fazer?

**Escolha:** *"Ouvir o lado dele"*, *"Ir embora"* ou *"Não sei"*. Nenhuma é errada. O jogo guarda a resposta, e Caio a menciona no capítulo 7.

> **Dona Marlene:** Ele deu dinheiro a uma família que nem conhecia. Quem rouba não faz isso. Toma a chave.
> **Dona Marlene:** E Serrano é apelido. Qual é o teu nome?
> **Davi:** Davi.

É a primeira pessoa da ilha a perguntar. Daqui em diante, ela é a única do Centro que o chama pelo nome.

**No armário** `[-250, 287]`
- Uma foto de Davi e Caio crianças, na porteira da fazenda.
- A guia do Pirão.
- Um **recibo de aluguel no Rio Vermelho**, pago até dezembro, em nome de "Caio e família".

**Recompensa:** a foto, que vira tela de lembranças no menu, e o próximo destino.

## 7. Carona

**Local:** Duda espera na Rua Trajano `[-86, 309]`. O carro está junto ao ponto de táxi `[-180, 192]`.

**Objetivos**
1. Despeça-se do Nilo, do Tainha e da Marlene, se quiser.
2. Ligue para a Duda e encontre-a.
3. Dirija até a Beira-Mar Norte `[37, 1601]`.

**Despedidas**, opcionais:

> **Seu Nilo:** Leva este peixe. Não é presente, é pra não chegares de mão vazia.
> **Tainha:** O sofá fica. A mola também.
> **Dona Marlene:** Chegar é fácil, Davi. Difícil é ter pra quem voltar.

**No carro**

> **Duda:** Rio Vermelho? É caminho meu! Dirige tu, que eu tenho umas mensagens.
> **Duda:** E o Pirão, vai atrás? Que fofo.
> **Davi:** Vai. Ele não desgruda mais.
> **Duda:** E no armário, só tinha o recibo? Nada escrito?

**Pista escondida:** Davi nunca disse a ela o nome do cachorro nem falou do armário. O jogo não comenta. Quem percebe pode escolher *"Como sabes disso?"*, e Duda responde: *"O Mercado inteiro sabe, amor."*

**Encerramento:** na Beira-Mar, a câmera sobe e mostra a ponte ao fundo. O celular da Duda acende no painel, com a mensagem visível por um instante:

> **"Está contigo?"**

Título na tela: **Capítulo 2: O quarto dos fundos**.

Enquanto o Rio Vermelho não existir, aparece "Continua" e o Centro fica livre, com as missões extras.

---

## Missões extras

| Missão | Abre após | Resumo | Recompensa |
|---|---|---|---|
| **Dominó desfalcado** | Missão 6 | Didi precisa de três parceiros: Zenaide, Valmor e Tainha. Cada um pede algo antes | Boné do Didi |
| **O mais rápido da ilha** | Missão 3 | Corrida a pé contra Cabeça, da cabeceira da ilha `[-1150, 770]` até a do continente | Tênis e recorde salvo |
| **Fotos antigas** | Missão 5 | Didi dá quatro fotos: Mercado, Alfândega, Palácio e Catedral. Ache o ângulo de cada uma | Fotos no menu |

## Ganchos que voltam depois

| Plantado aqui | Volta em |
|---|---|
| Duda se contradiz sobre a sala | Capítulo 6 |
| Duda sabe o nome do Pirão e do armário | Capítulo 6 |
| Seu Ademar perdeu a casa | Final, na audiência |
| Dívida do Valmor | Final: ele testemunha, com boa ou má vontade |
| Resposta dada a Marlene | Capítulo 7 |
| Recibo em nome de "Caio e família" | Capítulo 2: Bilica já espera por Davi |

---

## O que falta construir

**Já existe:** conversa, cronômetro, recorde, corrida, pulo, carros, mapa, objetivo na tela e a missão 2.

| Peça | Usada em |
|---|---|
| Lista de missões em etapas (ir, falar, levar, seguir, dirigir) no lugar da missão única de `src/mission.ts` | todas |
| Progresso, dinheiro e escolhas salvos | todas |
| Respostas de múltipla escolha na conversa | 4, 6, 7 |
| Áudios do Caio (com legenda) e escurecimento de tela | 1, 3 |
| Passageiros, embarque e contagem de batidas | 3, 7 |
| Cachorro: modelo, corrida e acompanhamento | 5, 6 |
| Carregar objeto frágil e achar objetos no chão | 6 |
| Armário e porta da sala como objetos com que se interage | 1, 5, 6 |
| Davi: trocar boné e camiseta listrada por jaqueta xadrez, jeans e botina | todas |
| Aparência própria para Duda, Valmor e Tainha | 1, 3, 4 |

**Ordem sugerida, com algo jogável em cada entrega**

1. **Base e chegada:** etapas, progresso salvo, dinheiro e missões 1 e 2.
2. **Táxi:** missão 3.
3. **Mercado e Pirão:** escolhas, cachorro e missões 4 e 5.
4. **Chave e carona:** missões 6 e 7 e o encerramento.
5. **Extras.**

**Atenção:** hoje a primeira caminhada termina na Alfândega. A missão 1 muda esse destino para a Rua Trajano, então os testes de percurso, abertura e missão precisam ser revistos junto.

**A conferir ao montar:** se as três corridas cabem nos tempos propostos e se a vista da ponte aparece no encerramento. Os valores deste roteiro são ponto de partida e ainda não foram testados no jogo.
