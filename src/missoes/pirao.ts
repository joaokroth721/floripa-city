import type { Roteiro } from './roteiro.ts'

const salvo = 'salvo.atras_do_pirao', objetivo = 'pirao.objetivo_seguir'

/** Cadê o Pirão?: o cachorro do Caio reconhece o cheiro da família e leva o Davi por onde o dono andava. */
export const PIRAO: Roteiro = {
  id: 'pirao',
  depois: 'valmor',
  bicho: 'pirao',
  acompanha: true,
  passos: [
    { id: 'cheiro', com: 'nilo', faz: 'cheirando', objetivo: 'pirao.objetivo_nilo', falas: 'pirao.cheiro' },
    // Os caminhos foram traçados por onde se anda a pé; tests/pirao.test.ts confere a folga de cada trecho.
    { id: 'largo', ate: { place: 'alfandega', meet: 'pirao', raio: 9 }, guia: [[-272.6, 296.6], [-268, 289.5], [-252, 280], [-239, 271], [-222.5, 265.5]], objetivo, salvo },
    { id: 'zenaide', com: 'zenaide', faz: 'comendo', objetivo: 'pirao.objetivo_zenaide', falas: 'pirao.zenaide', salvo },
    { id: 'figueira', ate: { place: 'figueira', meet: 'pirao', raio: 9 }, guia: [[-136, 213.5], [-93, 190.5], [-69.5, 217.5], [-58, 216.5], [-31, 230], [-29, 237.5], [-6.5, 256.5], [11.5, 261]], objetivo, salvo },
    { id: 'didi', com: 'didi', faz: 'deitado', objetivo: 'pirao.objetivo_didi', falas: 'pirao.didi', salvo },
    { id: 'trajano', ate: { place: 'trajano', meet: 'pirao', raio: 9 }, guia: [[17, 260], [-16, 259.5], [-76, 296], [-89.5, 304], [-98, 292]], fora: ['duda'], objetivo, salvo },
    { id: 'carinho', com: 'pirao', faz: 'arranhando', silencio: 25, fora: ['duda'], objetivo: 'pirao.objetivo_carinho', falas: 'pirao.carinho', salvo },
    { id: 'mercado', ate: { place: 'mercado', meet: 'piraoArmario', raio: 9 }, guia: [[-107.5, 281], [-125, 256.5], [-166.5, 270], [-213, 297], [-241, 272], [-253.5, 281.5], [-256, 290]], fora: ['duda'], objetivo, salvo },
    { id: 'armario', com: 'armario', faz: 'sentado', objetivo: 'pirao.objetivo_armario', falas: 'pirao.armario', salvo },
  ],
  foraDaVez: {
    nilo: { durante: 'pirao.nilo_espera' },
    zenaide: { parada: 'entregas.cliente_espera', durante: 'pirao.zenaide_espera' },
    didi: { parada: 'entregas.cliente_espera', durante: 'pirao.didi_espera' },
    armario: { parada: 'pirao.armario_trancado' },
    sala3: { parada: 'pirao.ninguem', durante: 'pirao.ninguem' },
  },
}
