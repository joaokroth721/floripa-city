import { height } from './relief.ts'
import { type Barrier, OPEN, type Passage, RAILING, type Section } from './passages.ts'
import type { Point } from './types.ts'
import { FICHAS } from './places/index.ts'

/** Tabuleiro da Ponte Hercílio Luz: medidas próprias, física de passagem (src/passages.ts). Sem Three.js, para poder ser testado sozinho. */
export const DECK = 30, HALF = 4.8
/** Cabeceira da ilha, no alto do morro, e a altura da rua ali. */
export const HEAD: Point = [-1167.2, 767.9], LANDING = height(...HEAD)
/** O viaduto da ilha desce em rampa suave do tabuleiro até a rua. */
const RAMP = 240
/** Encontro de pedra na cabeceira. Logo depois dele a Rua Almirante Lamego passa por baixo, em corte. */
export const ABUTMENT = 4
/** Metade do piso entre os guarda-corpos. */
const FLOOR = HALF - 0.35

/** Altura do tabuleiro a uma distância da cabeceira da ilha. */
export const rise = (left: number) => LANDING + (DECK - LANDING) * Math.min(1, Math.max(0, left) / RAMP)

/** Curva do viaduto do continente: onde começa, onde acaba e o desvio do eixo reto, a partir da ponta oeste do eixo. */
export function curve([from, to]: Point[], bend: Point[]) {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]), [i, j] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
  const path = bend.map(([x, y]) => [(x - from[0]) * i + (y - from[1]) * j, (y - from[1]) * i - (x - from[0]) * j])
  const start = path[0][0], until = path[path.length - 1][0]
  const off = (s: number) => {
    if (s >= until) return 0
    const k = Math.max(1, path.findIndex((p) => p[0] > s)), [a, b] = [path[k - 1], path[k]]
    return a[1] + ((b[1] - a[1]) * (s - a[0])) / (b[0] - a[0])
  }
  return { start, until, off }
}

export class Deck {
  private length: number
  private last: number
  private off: (s: number) => number
  private dir: Point

  /** ends: pontas do eixo reto, no continente e na ilha; bend: traçado do viaduto do continente. */
  constructor(ends: Point[], bend: Point[]) {
    const [a, b] = ends
    this.length = Math.hypot(b[0] - a[0], b[1] - a[1])
    this.dir = [(b[0] - a[0]) / this.length, (b[1] - a[1]) / this.length]
    this.head = b
    const { start, off } = curve(ends, bend)
    this.off = off
    this.last = this.length - start - 8
  }
  private head: Point

  /** Distância até a cabeceira da ilha (positiva sobre a ponte) e desvio do eixo. */
  local(x: number, y: number): Point {
    const dx = this.head[0] - x, dy = this.head[1] - y, [i, j] = this.dir
    const left = dx * i + dy * j
    return [left, dx * j - dy * i - this.off(this.length - left)]
  }

  at(left: number, beside: number): Point {
    const side = beside + this.off(this.length - left)
    const [i, j] = this.dir
    return [this.head[0] - left * i - side * j, this.head[1] - left * j + side * i]
  }

  /** Ponto mais longe da ilha a que se chega: depois da curva do continente o mapa acaba. */
  get stop(): Point { return this.at(this.last, 0) }

  /** A ponte como passagem: só para quem está a pé, aberta na cabeceira e fechada no continente. */
  passage(): Passage {
    const s: Section[] = [], f: number[] = [], walls: Barrier[] = [], round = this.last + 8
    for (let left = 0; left < round + 5; left += left < ABUTMENT ? ABUTMENT : 6) {
      const at = Math.min(left, round), [a, b] = [this.at(at, -FLOOR), this.at(at, FLOOR)]
      s.push([...a, ...b, rise(at)])
    }
    for (let i = 1; i < s.length; i++) {
      const [a, b] = [s[i - 1], s[i]], open = i > 1
      f.push(open ? OPEN : 0)
      for (const k of [0, 2]) walls.push([a[k], a[k + 1], a[4] - (open ? 1 : 9), a[4] + 1.3, b[k], b[k + 1], b[4] - (open ? 1 : 9), b[4] + 1.3, RAILING])
    }
    const { stop } = this, [bx, by] = this.at(this.last - 1, 0)
    return { id: 'ponte', n: FICHAS.ponte.short, k: 'pe', w: FLOOR * 2, t: 1, s, f, walls, piers: [], end: [[...stop, stop[0] - bx, stop[1] - by]] }
  }
}
