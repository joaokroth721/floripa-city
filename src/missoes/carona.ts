import type { Roteiro } from './roteiro.ts'

const vista = { place: 'beiramar', meet: 'vista' } as const

/** Carona: as despedidas do Centro, a Duda ao lado até a Beira-Mar e o fim do capítulo 1. */
export const CARONA: Roteiro = {
  id: 'carona',
  depois: 'pirao',
  carro: { tipo: ['seda', 'popular', 'suv', 'picape'], vaga: { place: 'pontotaxi', meet: 'rua' }, objetivo: 'carona.objetivo_carro', chamar: 'carona.chamar', aviso: 'carona.outro_carro' },
  opcionais: { nilo: 'carona.adeus_nilo', tainha: 'carona.adeus_tainha', marlene: 'carona.adeus_marlene', didi: 'carona.adeus_didi', zenaide: 'carona.adeus_zenaide' },
  passos: [
    { id: 'ligar', telefone: 'carona.ligar', opcionais: true, objetivo: 'carona.objetivo_ligar', falas: 'carona.telefonema' },
    { id: 'duda', com: 'duda', opcionais: true, objetivo: 'carona.objetivo_encontrar', falas: 'carona.encontro', salvo: 'carona.salvo_partida' },
    { id: 'embarque', ate: { place: 'pontotaxi', meet: 'rua', raio: 14 }, carro: 'para', embarca: ['duda2'], fora: ['duda'], opcionais: true, objetivo: 'carona.objetivo_buscar', falas: 'carona.no_carro', salvo: 'carona.salvo_partida' },
    // Mais ou menos no meio do caminho, venha o carro por onde vier.
    { id: 'pergunta', ate: { ...vista, raio: 800 }, carro: 'passa', recomeca: 'embarque', fora: ['duda'], objetivo: 'carona.objetivo_levar', falas: 'carona.armario', salvo: 'carona.salvo_partida' },
    {
      id: 'beira-mar', ate: { ...vista, raio: 14 }, carro: 'para', recomeca: 'embarque', fora: ['duda'], objetivo: 'carona.objetivo_levar', falas: 'carona.parada', salvo: 'carona.salvo_partida',
      // A Duda não devia saber do armário. O jogo guarda a resposta e não comenta.
      escolha: { id: 'armario-1', opcoes: [
        { id: 'desconfiou', texto: 'carona.resposta_desconfiou', falas: 'carona.duda_desconversa' },
        { id: 'respondeu', texto: 'carona.resposta_respondeu', falas: 'carona.duda_entende' },
      ] },
    },
    {
      id: 'encerramento', fora: ['duda'], objetivo: 'carona.objetivo_ponte', falas: 'carona.celular', salvo: 'carona.salvo_fim',
      cena: {
        // Sobe de olho no carro, vira para o mar e segue por cima dele até os prédios saírem da frente da ponte.
        voo: [
          { t: 3.5, eye: [-744, 1304, 13], look: [-752, 1335, 3] },
          { t: 6.5, eye: [-800, 1365, 30], look: [-860, 1400, 20] },
          { t: 11, eye: [-970, 1425, 48], look: [-1180, 1100, 42] },
          { t: 20, eye: [-1030, 1410, 45], look: [-1240, 1000, 42] },
        ],
        legenda: 9,
        title: { from: 13.5, to: 19, texto: 'carona.titulo', linha: 'carona.continua' },
      },
    },
  ],
  foraDaVez: {
    duda: { parada: 'chegada.duda_ocupada', durante: 'carona.duda_espera' },
    nilo: { durante: 'carona.nilo_espera' },
    tainha: { durante: 'carona.tainha_espera' },
    marlene: { durante: 'carona.marlene_espera' },
    didi: { durante: 'carona.didi_espera' },
    zenaide: { durante: 'carona.zenaide_espera' },
  },
}
