import { VALORES } from '../bag/valores.ts'
import type { Roteiro } from './roteiro.ts'

/** O mais rápido da ilha: corrida a pé contra o Cabeça, de uma cabeceira à outra da Ponte Hercílio Luz. */
export const CABECA: Roteiro = {
  id: 'cabeca',
  depois: 'taxi',
  extra: true,
  passos: [
    { id: 'desafio', com: 'cabeca', objetivo: 'cabeca.objetivo', falas: 'cabeca.desafio' },
    {
      id: 'corrida', ate: { place: 'ponte', meet: 'continente', raio: 5 }, objetivo: 'cabeca.objetivo_corrida', falas: 'cabeca.venceu', salvo: 'salvo.na_corrida',
      corrida: {
        contra: 'cabeca',
        // O meio do tabuleiro, com a curva do continente: os pontos saem de Deck.at, em src/deck.ts.
        caminho: [[-1170.1, 767.2], [-1881.8, 600.3], [-1902.6, 597.1], [-1916.9, 596.5], [-1938.7, 597.4]], folga: 3.4,
        // Sai na frente e cansa: quem corre sem parar o alcança perto do fim.
        ritmo: [7.2, 5.5],
        contagem: 'cabeca.contagem', tempo: 'cabeca.tempo', ja: 'cabeca.ja', queimou: 'cabeca.queimou', so_a_pe: 'cabeca.so_a_pe',
        largada: 'cabeca.largada', perdeu: 'cabeca.perdeu', denovo: 'cabeca.denovo',
      },
      paga: { valor: VALORES.aposta, motivo: 'aposta', umaVez: true },
    },
  ],
  foraDaVez: { cabeca: { parada: 'cabeca.parado' } },
  outraVez: 'cabeca.outra_vez',
  primeira: 'cabeca.primeira',
  recorde: 'cabeca.recorde',
  repetir: true,
}
