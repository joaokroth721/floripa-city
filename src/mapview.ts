/** Contas do mapa grande: posição, zoom e lugar dos nomes. Sem tela, para poder ser testado sozinho. */
import { type Point, within } from './types.ts'

export const MAX_SCALE = 5

export class MapView {
  /** Centro da vista, em metros. */
  x = 0
  y = 0
  /** Pixels por metro. */
  scale = 1
  width = 1
  height = 1
  private bounds: number[]
  private limit: Point[]

  /** bounds: oeste, sul, leste, norte. limit: contorno da área de passeio. */
  constructor(bounds: number[], limit: Point[]) {
    this.bounds = bounds
    this.limit = limit
    this.x = (bounds[0] + bounds[2]) / 2
    this.y = (bounds[1] + bounds[3]) / 2
  }

  /** Mais longe que isso, a área de passeio já cabe inteira. */
  get minScale() { return Math.min(MAX_SCALE, Math.min(this.width / (this.bounds[2] - this.bounds[0]), this.height / (this.bounds[3] - this.bounds[1])) * 0.95) }

  resize(width: number, height: number) {
    this.width = Math.max(1, width)
    this.height = Math.max(1, height)
    this.clamp()
  }

  toScreen([x, y]: Point): Point {
    return [this.width / 2 + (x - this.x) * this.scale, this.height / 2 - (y - this.y) * this.scale]
  }

  toMap(sx: number, sy: number): Point {
    return [this.x + (sx - this.width / 2) / this.scale, this.y - (sy - this.height / 2) / this.scale]
  }

  look([x, y]: Point, scale = this.scale) {
    this.x = x
    this.y = y
    this.scale = scale
    this.clamp()
  }

  pan(dx: number, dy: number) {
    this.x -= dx / this.scale
    this.y += dy / this.scale
    this.clamp()
  }

  /** Aproxima mantendo parado o ponto debaixo do cursor ou dos dedos. */
  zoom(factor: number, sx = this.width / 2, sy = this.height / 2) {
    const [x, y] = this.toMap(sx, sy)
    this.scale = Math.max(this.minScale, Math.min(MAX_SCALE, this.scale * factor))
    this.x = x - (sx - this.width / 2) / this.scale
    this.y = y + (sy - this.height / 2) / this.scale
    this.clamp()
  }

  walkable([x, y]: Point) {
    return within(this.limit, x, y)
  }

  private clamp() {
    this.scale = Math.max(this.minScale, Math.min(MAX_SCALE, this.scale))
    const [west, south, east, north] = this.bounds
    this.x = Math.max(west, Math.min(east, this.x))
    this.y = Math.max(south, Math.min(north, this.y))
  }
}

const SPACING = 20 // metros entre lugares possíveis para um nome

export interface Anchor { at: Point; angle: number }
export interface StreetLabel { name: string; length: number; anchors: Anchor[] }

/** Lugares possíveis para cada nome: o meio dos trechos, do maior para o menor, e depois o resto da rua. O texto nunca fica de ponta-cabeça. */
export function streetLabels(streets: { n: string; l: Point[][] }[]): StreetLabel[] {
  return streets.map(({ n, l }) => {
    let total = 0
    const parts = l.flatMap((line) => {
      const steps = line.slice(1).map((p, i) => Math.hypot(p[0] - line[i][0], p[1] - line[i][1]))
      const length = steps.reduce((a, b) => a + b, 0)
      const place = (along: number, middle: boolean) => {
        let i = 0, rest = along
        while (i < steps.length - 1 && rest > steps[i]) rest -= steps[i++]
        const a = line[i], b = line[i + 1] ?? a, t = rest / (steps[i] || 1)
        let angle = Math.atan2(a[1] - b[1], b[0] - a[0])
        if (angle > Math.PI / 2) angle -= Math.PI
        if (angle <= -Math.PI / 2) angle += Math.PI
        return { rank: middle ? length : 0, at: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] as Point, angle }
      }
      total += length
      const out = [place(length / 2, true)]
      for (let along = SPACING / 2; along < length; along += SPACING) out.push(place(along, false))
      return out
    }).sort((a, b) => b.rank - a.rank)
    return { name: n, length: total, anchors: parts }
  }).sort((a, b) => b.length - a.length)
}

/** Guarda o espaço já ocupado por textos inclinados, como uma fila de círculos. */
export class Crowd {
  private taken: [number, number, number][] = []

  claim(x: number, y: number, angle: number, width: number, height: number): boolean {
    const r = height * 0.65, half = Math.max(0, width / 2 - r)
    const count = Math.max(1, Math.ceil(half / r))
    const spots: [number, number, number][] = []
    for (let i = -count; i <= count; i++) {
      const along = (half * i) / count
      spots.push([x + Math.cos(angle) * along, y + Math.sin(angle) * along, r])
    }
    if (spots.some(([a, b]) => this.taken.some(([c, d, s]) => Math.hypot(a - c, b - d) < r + s))) return false
    this.taken.push(...spots)
    return true
  }
}
