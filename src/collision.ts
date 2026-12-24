import { aloft, type Barrier } from './passages.ts'
import { height as land } from './relief.ts'
import { type Point, type Rings, within } from './types.ts'

type Segment = [number, number, number, number]
/** Coisa da rua (banco, poste, tronco): barra quem está abaixo do topo, mas não a visão da câmera. on: ainda no lugar. */
export interface Thing { ring: Point[]; top: number; on: boolean }
/**
 * seen: última consulta que já contou esta parede, que pode estar em várias células.
 * low e high: pé e topo de um muro de passagem; sem eles, a parede sobe do chão e não tem fim.
 */
interface Wall { s: Segment; seen: number; thing?: Thing; low?: number; high?: number }
/** Paredes acrescentadas juntas, para sair juntas. */
export type Batch = Map<number, Wall[]>
/** Folga para subir em cima de alguma coisa: muretas de até 30 cm se sobem andando, como um degrau. */
const LIP = 0.06, STEP = 0.31
const over = (height: number, top: number) => height >= top - (top <= STEP ? STEP : LIP)
/** Altura de quem anda: o que passa acima disso não atrapalha. */
const TALL = 1.7
/**
 * Barra quem tem os pés em z? height é o pulo ou, em cima de uma passagem, a altura sobre o terreno.
 * Pular não vence guarda-corpo: por isso z é o piso, sem o pulo.
 */
function bars({ thing, low, high }: Wall, height: number, z: number, high_: boolean): boolean {
  if (thing) return !over(height, thing.top)
  if (low === undefined || high === undefined) return !high_
  return z < high - 0.1 && z + TALL > low
}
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
  private batch: Batch | null = null

  constructor(polygons: Rings[]) {
    this.solid(polygons)
  }

  /** Acrescenta contornos de prédios. */
  solid(polygons: Rings[]) {
    for (const ring of polygons.flat()) {
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length]
        this.add([a[0], a[1], b[0], b[1]])
      })
    }
  }

  /** Tudo o que for acrescentado dentro de fill pode ser tirado depois com remove. */
  collect(fill: () => void): Batch {
    const batch: Batch = this.batch = new Map()
    try { fill() } finally { this.batch = null }
    return batch
  }

  remove(batch: Batch) {
    for (const [k, gone] of batch) {
      const out = new Set(gone), rest = this.grid.get(k)?.filter((w) => !out.has(w))
      if (rest?.length) this.grid.set(k, rest)
      else this.grid.delete(k)
    }
  }

  /** Acrescenta uma coisa da rua, com contorno convexo. */
  thing(ring: Point[], top: number): Thing {
    const thing: Thing = { ring, top, on: true }
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length]
      this.add([a[0], a[1], b[0], b[1]], thing)
    })
    return thing
  }

  /** Muros e guarda-corpos de passagens: só valem na altura deles. */
  barriers(list: Barrier[]) {
    for (const [x, y, low, high, x1, y1, low1, high1] of list) this.add([x, y, x1, y1], undefined, Math.min(low, low1), Math.max(high, high1))
  }

  /** Pilares de passagens: contorno, pé e topo. */
  pillar(ring: Point[], low: number, high: number) {
    ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; this.add([a[0], a[1], b[0], b[1]], undefined, low, high) })
  }

  private add(s: Segment, thing?: Thing, low?: number, high?: number) {
    const wall: Wall = { s, seen: 0, thing, low, high }
    const [x0, x1] = [Math.min(s[0], s[2]), Math.max(s[0], s[2])].map((v) => Math.floor(v / CELL))
    const [y0, y1] = [Math.min(s[1], s[3]), Math.max(s[1], s[3])].map((v) => Math.floor(v / CELL))
    for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) {
      for (const grid of this.batch ? [this.grid, this.batch] : [this.grid]) {
        const cell = grid.get(key(i, j))
        if (cell) cell.push(wall)
        else grid.set(key(i, j), [wall])
      }
    }
  }

  /** Paredes perto de um ponto. A lista vale até a próxima consulta. */
  near(x: number, y: number, r: number): Wall[] {
    const { found } = this, turn = ++this.turn
    found.length = 0
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
      for (let j = Math.floor((y - r) / CELL); j <= Math.floor((y + r) / CELL); j++)
        for (const w of this.grid.get(key(i, j)) ?? []) if (w.seen !== turn && (!w.thing || w.thing.on)) {
          w.seen = turn
          found.push(w)
        }
    return found
  }

  /** Altura do que há debaixo dos pés de quem está a height do chão: 0 na rua, o assento em cima de um banco. */
  support(x: number, y: number, height: number): number {
    let best = 0
    for (const { thing } of this.near(x, y, 1))
      if (thing && thing.top > best && over(height, thing.top) && within(thing.ring, x, y)) best = thing.top
    return best
  }

  /**
   * Move um círculo, deslizando nas paredes. height: altura dos pés, que passam por cima do que for mais baixo.
   * z: nível do piso de quem anda; sem ele, é o do terreno.
   */
  move(x: number, y: number, dx: number, dy: number, r: number, height = 0, z = land(x, y)): Point {
    const up = aloft(x, y, z)
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (r * 0.5)))
    for (let n = 0; n < steps; n++) {
      const from: Point = [x, y]
      x += dx / steps
      y += dy / steps
      let free = false
      for (let pass = 0; pass < 4 && !free; pass++) {
        free = true
        for (const wall of this.near(x, y, r)) {
          if (!bars(wall, height, z, up)) continue
          const { s, thing } = wall
          const [cx, cy] = closest(s, x, y)
          let d = Math.hypot(x - cx, y - cy)
          if (d >= r - 1e-6) continue
          free = false
          if (d < 1e-9) return from
          // Quem foi parar dentro de uma coisa sai pelo lado mais próximo.
          if (thing && within(thing.ring, x, y)) d = -d
          x = cx + ((x - cx) / d) * r
          y = cy + ((y - cy) / d) * r
        }
      }
      // Canto apertado demais: fica onde estava.
      if (!free && this.clearance(x, y, r, height, z) < r * 0.9) return from
    }
    return [x, y]
  }

  /** Distância até a parede mais próxima, limitada a max. */
  clearance(x: number, y: number, max: number, height = 0, z = land(x, y)): number {
    let best = max
    const up = aloft(x, y, z)
    for (const wall of this.near(x, y, max)) {
      if (!bars(wall, height, z, up)) continue
      const { s } = wall
      const [cx, cy] = closest(s, x, y)
      best = Math.min(best, Math.hypot(x - cx, y - cy))
    }
    return best
  }

  /** Fração (0 a 1) do caminho de a até b que está livre de paredes. eye: altura em que se olha; sem ela, a dos olhos na rua. */
  sight(ax: number, ay: number, bx: number, by: number, eye = land(ax, ay) + 1.5): number {
    let best = 1
    const up = aloft(ax, ay, eye - 1.5)
    const dx = bx - ax, dy = by - ay
    const reach = Math.hypot(dx, dy) / 2
    for (const { s, thing, low, high } of this.near((ax + bx) / 2, (ay + by) / 2, reach)) {
      if (thing || (low === undefined || high === undefined ? up : eye < low || eye > high)) continue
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
