import type { Point, Rings } from './types.ts'

type Segment = [number, number, number, number]
/** seen: última consulta que já contou esta parede, que pode estar em várias células. */
interface Wall { s: Segment; seen: number }
const CELL = 8
const key = (i: number, j: number) => (i + 32768) * 65536 + j + 32768

/** Ponto do segmento mais próximo de (x, y). */
export function closest(s: Segment, x: number, y: number): Point {
  const dx = s[2] - s[0], dy = s[3] - s[1]
  const t = Math.max(0, Math.min(1, ((x - s[0]) * dx + (y - s[1]) * dy) / (dx * dx + dy * dy || 1)))
  return [s[0] + dx * t, s[1] + dy * t]
}

/** Paredes dos prédios em uma grade, para testar só o que está perto. */
export class Walls {
  private grid = new Map<number, Wall[]>()
  /** Lista reaproveitada a cada consulta, para não criar lixo a cada quadro. */
  private found: Wall[] = []
  private turn = 0

  constructor(polygons: Rings[]) {
    for (const ring of polygons.flat()) {
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length]
        this.add([a[0], a[1], b[0], b[1]])
      })
    }
  }

  private add(s: Segment) {
    const wall: Wall = { s, seen: 0 }
    const [x0, x1] = [Math.min(s[0], s[2]), Math.max(s[0], s[2])].map((v) => Math.floor(v / CELL))
    const [y0, y1] = [Math.min(s[1], s[3]), Math.max(s[1], s[3])].map((v) => Math.floor(v / CELL))
    for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) {
      const cell = this.grid.get(key(i, j))
      if (cell) cell.push(wall)
      else this.grid.set(key(i, j), [wall])
    }
  }

  /** Vale até a próxima consulta. */
  private near(x: number, y: number, r: number): Wall[] {
    const { found } = this, turn = ++this.turn
    found.length = 0
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
      for (let j = Math.floor((y - r) / CELL); j <= Math.floor((y + r) / CELL); j++)
        for (const w of this.grid.get(key(i, j)) ?? []) if (w.seen !== turn) {
          w.seen = turn
          found.push(w)
        }
    return found
  }

  /** Move um círculo, deslizando nas paredes. */
  move(x: number, y: number, dx: number, dy: number, r: number): Point {
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (r * 0.5)))
    for (let n = 0; n < steps; n++) {
      const from: Point = [x, y]
      x += dx / steps
      y += dy / steps
      let free = false
      for (let pass = 0; pass < 4 && !free; pass++) {
        free = true
        for (const { s } of this.near(x, y, r)) {
          const [cx, cy] = closest(s, x, y)
          const d = Math.hypot(x - cx, y - cy)
          if (d >= r - 1e-6) continue
          free = false
          if (d < 1e-9) return from
          x = cx + ((x - cx) / d) * r
          y = cy + ((y - cy) / d) * r
        }
      }
      // Canto apertado demais: fica onde estava.
      if (!free && this.clearance(x, y, r) < r * 0.9) return from
    }
    return [x, y]
  }

  /** Distância até a parede mais próxima, limitada a max. */
  clearance(x: number, y: number, max: number): number {
    let best = max
    for (const { s } of this.near(x, y, max)) {
      const [cx, cy] = closest(s, x, y)
      best = Math.min(best, Math.hypot(x - cx, y - cy))
    }
    return best
  }

  /** Fração (0 a 1) do caminho de a até b que está livre de paredes. */
  sight(ax: number, ay: number, bx: number, by: number): number {
    let best = 1
    const dx = bx - ax, dy = by - ay
    const reach = Math.hypot(dx, dy) / 2
    for (const { s } of this.near((ax + bx) / 2, (ay + by) / 2, reach)) {
      const ex = s[2] - s[0], ey = s[3] - s[1]
      const det = dx * ey - dy * ex
      if (Math.abs(det) < 1e-9) continue
      const t = ((s[0] - ax) * ey - (s[1] - ay) * ex) / det
      const u = ((s[0] - ax) * dy - (s[1] - ay) * dx) / det
      if (t >= 0 && t < best && u >= 0 && u <= 1) best = t
    }
    return best
  }
}
