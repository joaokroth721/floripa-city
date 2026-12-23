import type { Point } from './types.ts'

/** Tabuleiro da Ponte Hercílio Luz. Sem Three.js, para poder ser testado sozinho. */
export const DECK = 30, HALF = 4.8
/** Rampa da cabeceira da ilha: no jogo o chão é plano, na realidade a ponte chega a um morro. */
const RAMP = 240
/** Trecho final da rampa, baixo demais para passar por baixo. */
export const ABUTMENT = 20

/** Altura do tabuleiro a uma distância da cabeceira da ilha. */
export const rise = (left: number) => DECK * Math.min(1, Math.max(0, left) / RAMP)

export class Deck {
  private length: number
  private dir: Point

  /** ends: cabeceira do continente e da ilha. */
  constructor(ends: Point[]) {
    const [a, b] = ends
    this.length = Math.hypot(b[0] - a[0], b[1] - a[1])
    this.dir = [(b[0] - a[0]) / this.length, (b[1] - a[1]) / this.length]
    this.head = b
  }
  private head: Point

  /** Distância até a cabeceira da ilha (positiva sobre a ponte) e desvio do eixo. */
  local(x: number, y: number): Point {
    const dx = this.head[0] - x, dy = this.head[1] - y, [i, j] = this.dir
    return [dx * i + dy * j, dx * j - dy * i]
  }

  at(left: number, side: number): Point {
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
    const [left, side] = this.local(x, y), end = left > this.length - 8, wide = HALF - 0.7
    return { at: this.at(end ? this.length - 8 : left, Math.max(-wide, Math.min(wide, side))), end }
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
