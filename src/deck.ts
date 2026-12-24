import { height } from './relief.ts'
import type { Point } from './types.ts'

/** Tabuleiro da Ponte Hercílio Luz. Sem Three.js, para poder ser testado sozinho. */
export const DECK = 30, HALF = 4.8
/** Cabeceira da ilha, no alto do morro, e a altura da rua ali. */
export const HEAD: Point = [-1167.2, 767.9], LANDING = height(...HEAD)
/** O viaduto da ilha desce em rampa suave do tabuleiro até a rua. */
const RAMP = 240
/** Trecho final, em que o barranco ainda encosta no tabuleiro. */
export const ABUTMENT = 20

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

  /** Altura do piso, ou null quando se sai pela cabeceira. */
  floor(x: number, y: number): number | null {
    const [left] = this.local(x, y)
    return left < 0 ? null : rise(left)
  }

  /** Entrou na ponte: passou da cabeceira, entre os guarda-corpos. */
  enters(from: Point, to: Point): boolean {
    const [a] = this.local(...from), [b, side] = this.local(...to)
    return a < 0.4 && b >= 0 && b < 2 && Math.abs(side) < HALF - 0.6
  }

  /** Segura quem está em cima entre os guarda-corpos e antes do fim do mapa. */
  hold(x: number, y: number): { at: Point; end: boolean } {
    const [left, side] = this.local(x, y), end = left > this.last, wide = HALF - 0.7
    return { at: this.at(end ? this.last : left, Math.max(-wide, Math.min(wide, side))), end }
  }

  /** Área da rampa em que um carro não cabe. */
  blocks(x: number, y: number): boolean {
    const [left, side] = this.local(x, y)
    return left > -1.6 && left < ABUTMENT && Math.abs(side) < HALF + 1
  }

  /** Muros da rampa vistos de baixo, abertos na cabeceira. */
  walls(): Point[] {
    const t = 0.3, h = HALF
    return [[0, -h], [ABUTMENT, -h], [ABUTMENT, h], [0, h], [0, h - t], [ABUTMENT - t, h - t], [ABUTMENT - t, t - h], [0, t - h]]
      .map(([a, b]) => this.at(a, b))
  }
}
