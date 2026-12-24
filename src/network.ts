import type { Point } from './types.ts'

export interface Edge { a: number; b: number; p: Point[]; v?: number; o?: number; f?: number; r?: number; w?: number }
/** Um trecho percorrido em um sentido. */
export interface Leg { points: Point[]; length: number; from: number; to: number; edge: Edge; id: number }

export function legs(edges: Edge[]): Leg[] {
  return edges.flatMap((edge, i) => {
    const length = edge.p.slice(1).reduce((sum, p, k) => sum + Math.hypot(p[0] - edge.p[k][0], p[1] - edge.p[k][1]), 0)
    const both: Leg[] = []
    if (edge.f !== 0) both.push({ points: edge.p, length, from: edge.a, to: edge.b, edge, id: i })
    if (edge.r !== 0) both.push({ points: [...edge.p].reverse(), length, from: edge.b, to: edge.a, edge, id: i })
    return both
  })
}

/** Ponto a uma distância do começo do trecho, deslocado para a direita de quem anda. */
export function along(leg: Leg, distance: number, right: number): Point {
  let rest = Math.max(0, Math.min(leg.length, distance))
  for (let i = 1; i < leg.points.length; i++) {
    const [a, b] = [leg.points[i - 1], leg.points[i]]
    const dx = b[0] - a[0], dy = b[1] - a[1], step = Math.hypot(dx, dy)
    if (rest <= step || i === leg.points.length - 1) {
      return [a[0] + (dx * rest + dy * right) / step, a[1] + (dy * rest - dx * right) / step]
    }
    rest -= step
  }
  return leg.points[0]
}

export class Network {
  readonly legs: Leg[]
  private out = new Map<number, Leg[]>()

  constructor(edges: Edge[]) {
    this.legs = legs(edges)
    for (const leg of this.legs) {
      const list = this.out.get(leg.from)
      if (list) list.push(leg)
      else this.out.set(leg.from, [leg])
    }
  }

  /** Trechos que passam a até r metros do ponto; se não houver nenhum, todos. */
  near(x: number, y: number, r: number): Leg[] {
    const found = this.legs.filter(({ points, length }) => {
      const [a, b] = points[points.length >> 1]
      return Math.hypot(a - x, b - y) < r + length
    })
    return found.length ? found : this.legs
  }

  /** Próximo trecho ao acaso; só volta pelo mesmo caminho se não houver outro (e se puder). */
  next(leg: Leg, random: () => number, back: boolean): Leg | null {
    const all = this.out.get(leg.to) ?? [], onward = all.filter((l) => l.id !== leg.id)
    const pool = onward.length ? onward : back ? all : []
    return pool.length ? pool[Math.floor(random() * pool.length)] : null
  }
}

/** Trechos que correm inteiros a até r metros de uma linha. */
export function beside(edges: Edge[], line: Point[], r: number): Edge[] {
  const away = ([x, y]: Point) => Math.min(...line.slice(1).map(([bx, by], i) => {
    const [ax, ay] = line[i], dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
    return Math.hypot(x - ax - dx * t, y - ay - dy * t)
  }))
  return edges.filter(({ p }) => p.every((at) => away(at) < r))
}

/** Sorteio repetível, para os testes. */
export function dice(seed: number): () => number {
  let s = seed
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
