import type { Ficha } from './ficha.ts'

/**
 * Uma ficha por lugar; a chave é o id, que não muda mais: missões e gravações apontam para ele.
 * Na falta de espaço no mapa grande, os primeiros têm preferência.
 */
export const FICHAS = {
  mercado: {
    name: 'Mercado Público Aldírio Simões', short: 'Mercado Público',
    model: 'mercado', sign: 20, map: true, cover: true, sound: 'feira',
    spots: {
      vao: { at: [-271.4, 298.8], facing: 2.6, text: 'no vão do Mercado' },
      caixotes: { at: [-268.6, 296.85], facing: 0.55, text: 'junto aos caixotes do Mercado' },
      // Na falha entre as mesas, ao lado da porta que dá na ala da peixaria.
      valmor: { at: [-283, 309.6], facing: -2.55, text: 'na outra ponta do vão do Mercado' },
      caixote1: { at: [-284.75, 311.75], facing: -2.6, text: 'na banca do Seu Valmor' },
      caixote3: { at: [-284.1, 311.3], facing: -2.56, text: 'na banca do Seu Valmor' },
      encomenda: { at: [-283.45, 310.8], facing: -2.62, text: 'na banca do Seu Valmor' },
      // Do outro lado do vão, encostada na parede.
      pilha1: { at: [-292, 298.6], facing: 0.55, text: 'do outro lado do vão' },
      pilha2: { at: [-291.3, 298.15], facing: 0.6, text: 'do outro lado do vão' },
      // O Pirão, deitado ao lado do Seu Nilo; e o armário, na última falha entre as mesas.
      pirao: { at: [-272.9, 299.1], facing: 2.1, text: 'no vão do Mercado' },
      armario: { at: [-254.4, 293.9], facing: -2.594, text: 'no vão do Mercado' },
      piraoArmario: { at: [-254.9, 292.6], facing: 0.55, text: 'no vão do Mercado' },
      entregue: { at: [-270.2, 298.1], facing: 0.55, text: 'ao lado do Seu Nilo' },
    },
  },
  alfandega: {
    name: 'Casa da Alfândega', short: 'Casa da Alfândega',
    model: 'alfandega', map: true,
    spots: {
      largo: { at: [-186, 246], facing: 0.55, text: 'no Largo da Alfândega' },
      pirao: { at: [-184.8, 246], facing: -1.4, text: 'no Largo da Alfândega' },
    },
  },
  palacio: {
    name: 'Palácio Cruz e Sousa', short: 'Palácio Cruz e Sousa',
    model: 'palacio', front: { a: [-7.1, 321.7], b: [8, 344.9], depth: 24 }, map: true,
  },
  catedral: {
    name: 'Catedral Metropolitana', short: 'Catedral',
    model: 'catedral', front: { a: [47.1, 377.3], b: [68.5, 367.7], depth: 40.7 }, sign: 37, map: true,
    // O embasamento e a escadaria em leque que leva até a porta.
    floor: 2.4, stairs: { at: [57.8, 372.5], out: [-0.41, -0.912], step: 0.2, top: 4.6, bottom: 10.6, reach: 1,
      // Alpendre, porta, entrada, nave, transepto e capela-mor: as medidas de src/cathedral.ts.
      hall: [[4, 29.4, 38, 0.3], [4, 28.5, 29.4, 0.15], [11, 0, 28.5], [16.6, 14.4, 27]] },
    cover: true,
    spots: {
      frente: { at: [50, 359.5], facing: 3.55, text: 'em frente à Catedral' },
      // Fora do caminho de quem passa, virado para a praça.
      banco: { at: [52.5, 355.8], facing: 3.6, text: 'em frente à Catedral' },
    },
  },
  teatro: { name: 'Teatro Álvaro de Carvalho', short: 'Teatro (TAC)', model: 'teatro', map: true },
  // A ponte tem desenho próprio em src/bridge.ts; aqui, o ponto do vão em que o nome aparece no mapa.
  ponte: { name: 'Ponte Hercílio Luz', short: 'Ponte Hercílio Luz', at: [-1326.28, 730.58], map: true,
    // Onde a rua chega à ponte: daqui para a frente, só a pé.
    spots: {
      cabeceira: { at: [-1148.2, 773.4], facing: -1.8, text: 'na cabeceira da Ponte Hercílio Luz' },
      // Já no tabuleiro, do lado esquerdo de quem vai para o continente.
      largada: { at: [-1169.9, 766.5], facing: 1.34, text: 'na cabeceira da Ponte Hercílio Luz' },
      continente: { at: [-1938.7, 597.4], facing: -1.53, text: 'na cabeceira do continente', floor: 30 },
    },
  },
  figueira: {
    name: 'Velha Figueira', short: 'Velha Figueira', at: [18.3, 269.2], model: 'figueira', trunk: 1.7,
    spots: {
      banco: { at: [22, 263.5], facing: -0.6, text: 'na Velha Figueira' },
      pirao: { at: [22.1, 264.5], facing: 0.7, text: 'na Velha Figueira' },
      volta: { at: [18.3, 269.2], facing: 0, text: 'em volta da Velha Figueira' },
      pedra1: { at: [10, 280], facing: 0.5, text: 'em volta da Velha Figueira' },
      pedra2: { at: [30, 250], facing: 2, text: 'em volta da Velha Figueira' },
      pedra3: { at: [-5, 255], facing: -0.8, text: 'em volta da Velha Figueira' },
    },
  },
  tendas: {
    name: 'Tendas da Praça XV', short: 'Tendas da Praça XV', at: [73.3, 333.8],
    spots: { frente: { at: [72.2, 332], facing: -2.606, text: 'nas tendas da Praça XV' } },
  },
  // O ponto do roteiro, [42; 525], fica dentro de um prédio: aqui é a entrada do adro, com a igreja atrás.
  rosario: {
    name: 'Igreja do Rosário', short: 'Igreja do Rosário', at: [54, 538],
    spots: { entrada: { at: [43.6, 518.4], facing: -2.673, text: 'na Igreja do Rosário' } },
  },
  // O endereço que o Caio mandou: uma porta fechada, onde nenhuma marquise do outro lado da rua tapa a conversa.
  trajano: {
    name: 'Rua Trajano', short: 'Rua Trajano', at: [-97.9, 289.5],
    spots: {
      porta: { at: [-97.9, 289.5], facing: -1.01, text: 'na Rua Trajano' },
      batente: { at: [-97, 288.9], facing: -1.01, text: 'na Rua Trajano' },
      pirao: { at: [-97.6, 289.3], facing: 2.13, text: 'na Rua Trajano' },
    },
  },
  // Ao lado da fila de táxis.
  pontotaxi: {
    name: 'Ponto de táxi', short: 'Ponto de táxi', at: [-183.2, 200.1],
    spots: {
      calcada: { at: [-171.8, 197.2], facing: 0.58, text: 'no ponto de táxi da Avenida Paulo Fontes' },
      carona: { at: [-163.5, 190.2], facing: 0.58, text: 'no ponto de táxi da Avenida Paulo Fontes' },
      rua: { at: [-174, 189.5], facing: -1, text: 'no ponto de táxi da Avenida Paulo Fontes' },
    },
  },
  // Onde alguém espera um táxi ou desce dele: parada é na calçada, e rua, onde o carro encosta.
  tolentino: {
    name: 'Rua Francisco Tolentino', short: 'Rua Francisco Tolentino', at: [-425.5, 387.8],
    spots: {
      parada: { at: [-426.9, 390.3], facing: 0.59, text: 'na Rua Francisco Tolentino' },
      rua: { at: [-420.2, 391.5], facing: 0.59, text: 'na Rua Francisco Tolentino' },
    },
  },
  ouropreto: {
    name: 'Rua Visconde de Ouro Preto', short: 'Rua Visconde de Ouro Preto', at: [280.2, 731.3],
    spots: {
      parada: { at: [278.1, 729.3], facing: -1.22, text: 'na Rua Visconde de Ouro Preto' },
      rua: { at: [276.4, 731.8], facing: -1.22, text: 'na Rua Visconde de Ouro Preto' },
    },
  },
  beiramar: {
    name: 'Avenida Beira-Mar Norte', short: 'Avenida Beira-Mar Norte', at: [-359.8, 1424.1],
    spots: {
      rua: { at: [-363.7, 1428.5], facing: -0.35, text: 'na Avenida Beira-Mar Norte' },
      // Uma quadra adiante, do mesmo lado.
      parada: { at: [-272.2, 1453.2], facing: -0.33, text: 'na Avenida Beira-Mar Norte' },
      parada2: { at: [-271.2, 1453.5], facing: -0.5, text: 'na Avenida Beira-Mar Norte' },
      rua2: { at: [-273.8, 1457.7], facing: -0.33, text: 'na Avenida Beira-Mar Norte' },
      // Depois da curva, vindo do Centro: mais adiante, os prédios tapam a ponte até para a câmera no alto.
      vista: { at: [-749, 1315.7], facing: -1.9, text: 'na Avenida Beira-Mar Norte' },
    },
  },
  // Até onde o mapa deixa ir de carro na frente do Instituto Estadual de Educação.
  instituto: {
    name: 'Avenida Mauro Ramos', short: 'Avenida Mauro Ramos', at: [437.6, 8.9],
    spots: { rua: { at: [437.6, 8.9], facing: 1.95, text: 'no Instituto, na Avenida Mauro Ramos' } },
  },
  trapiche: {
    name: 'Trapiche da Beira-Mar Norte', short: 'Trapiche', at: [-710.5, 1476.3],
    // Meio do catamarã atracado e o rumo da proa.
    spots: { atracadouro: { at: [-690.5, 1484], facing: -0.36825, text: 'no Trapiche' } },
  },
} satisfies Record<string, Ficha>
