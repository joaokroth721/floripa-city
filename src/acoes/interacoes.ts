import type { Point } from '../types.ts'

/**
 * O que uma coisa oferece a quem está perto. Uma pessoa, um carro, um banco ou uma porta diz sozinha
 * o texto do botão, onde está, até onde alcança e o que acontece; o jogo só escolhe o que mostrar.
 */
export interface Offer {
  /** Texto do botão, curto. Duas ofertas com o mesmo texto contam como uma: vale a mais próxima. */
  text: string
  at: Point
  /** Distância máxima, em metros. */
  reach: number
  /** Na dúvida, aparece primeiro a de maior prioridade; empate se decide pela distância. Sem número, 0. */
  priority?: number
  /** Altura do piso onde a coisa está. Quem está em outro andar não a alcança. Sem número, vale em qualquer altura. */
  floor?: number
  /** É o que a missão espera agora: vale até com as mãos ocupadas. */
  due?: boolean
  act(): void
}

/** Quem procura o que fazer. */
export interface Seeker { x: number; y: number; floor: number }
/** Devolve as ofertas de um tipo de coisa. Pode devolver tudo o que tem: o registro descarta o que está longe. */
export type Source = (me: Seeker) => Iterable<Offer>

/** Quantas opções cabem na tela ao mesmo tempo; cada uma tem sua tecla. */
export const KEYS = ['KeyE', 'KeyQ', 'KeyR']
/** Diferença de altura que ainda se alcança com a mão. */
const LEVEL = 2

export class Interactions {
  private sources = new Set<Source>()

  /** Acrescenta uma fonte de ofertas; a função devolvida a retira. */
  add(source: Source): () => void {
    this.sources.add(source)
    return () => { this.sources.delete(source) }
  }

  /** O que dá para fazer daqui, da melhor opção para a pior. due: só o que a missão espera agora. */
  around(me: Seeker, due = false): Offer[] {
    const best = new Map<string, { offer: Offer; away: number }>()
    for (const source of this.sources) for (const offer of source(me)) {
      const away = Math.hypot(offer.at[0] - me.x, offer.at[1] - me.y)
      if (away > offer.reach || (due && !offer.due) || (offer.floor !== undefined && Math.abs(offer.floor - me.floor) > LEVEL)) continue
      const rival = best.get(offer.text)
      if (!rival || rank(offer, away) > rank(rival.offer, rival.away)) best.set(offer.text, { offer, away })
    }
    return [...best.values()].sort((a, b) => rank(b.offer, b.away) - rank(a.offer, a.away)).slice(0, KEYS.length).map((v) => v.offer)
  }
}
/** A distância só desempata: nunca vale um ponto inteiro de prioridade. */
const rank = (offer: Offer, away: number) => (offer.priority ?? 0) - away / (away + 10)
