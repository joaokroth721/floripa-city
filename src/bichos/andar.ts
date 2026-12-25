import type { Walls } from '../collision.ts'
import { apart } from '../crowd.ts'
import { type Passage, passages } from '../passages.ts'
import { ground, height } from '../relief.ts'
import type { Point } from '../types.ts'

export interface Vizinho { x: number; y: number; z: number }
/** Meia largura do bicho, distância que ele guarda de gente e segundos parado até passar por cima do que há na frente. */
const RADIUS = 0.2, ROOM = 0.62, TIRED = 1.2
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

/** Um bicho andando na rua, sem tela: pisa onde se pisa, não entra em parede nem em carro e desvia de quem está no caminho. */
export class Andarilho {
  x = 0; y = 0; z = 0; heading = 0; speed = 0
  /** Quanto o chão sobe por metro, no rumo em que anda. */
  climb = 0
  private walls: Walls
  private others: () => Iterable<Vizinho>
  private push: (x: number, y: number, z: number) => Point
  private on: Passage | null = null
  /** Altura do que há debaixo das patas, como uma mureta. */
  private up = 0
  /** Segundos querendo andar sem sair do lugar. */
  stuck = 0

  /** others: gente em volta; push: empurrão para fora dos carros. */
  constructor(walls: Walls, others: () => Iterable<Vizinho>, push: (x: number, y: number, z: number) => Point) {
    this.walls = walls
    this.others = others
    this.push = push
  }

  /** Aparece parado neste ponto. z: nível de onde se procura o piso. */
  put([x, y]: Point, heading: number, z?: number) {
    Object.assign(this, { x, y, heading, z: ground(x, y, z), speed: 0, up: 0, stuck: 0, climb: 0 })
    this.on = passages.on(x, y, this.z)
  }

  away([x, y]: Point) { return Math.hypot(x - this.x, y - this.y) }

  /** Um passo rumo a um ponto, a no máximo top m/s, freando a stop metros dele. Devolve quanto falta. */
  go(dt: number, to: Point, top: number, stop = 0): number {
    const far = this.away(to), want = far <= stop ? 0 : Math.min(top, 0.3 + (far - stop) * 4)
    this.speed += Math.max(-16 * dt, Math.min(10 * dt, want - this.speed))
    let dx = far > 0.01 ? (to[0] - this.x) / far : 0, dy = far > 0.01 ? (to[1] - this.y) / far : 0
    const [ax, ay] = [dx, dy]
    for (const o of this.others()) {
      const ox = o.x - this.x, oy = o.y - this.y
      if (Math.abs(ox) + Math.abs(oy) > 2.6 || apart(o, this)) continue
      const d = Math.hypot(ox, oy) || 0.01, ahead = ox * ax + oy * ay, side = ox * ay - oy * ax
      // Passa pelo lado em que já está.
      if (ahead > 0 && ahead < 1.8 && Math.abs(side) < ROOM && far > ahead) {
        const turn = (side > 0 ? -1 : 1) * (ROOM - Math.abs(side)) * 2.2
        dx += ay * turn
        dy -= ax * turn
      }
      if (d < ROOM * 0.8) { dx -= (ox / d) * 1.5; dy -= (oy / d) * 1.5 }
    }
    const l = Math.hypot(dx, dy) || 1, step = this.speed * dt, before: Point = [this.x, this.y]
    this.shift((dx / l) * step, (dy / l) * step)
    const [px, py] = this.push(this.x, this.y, this.z)
    if (px || py) this.shift(px, py)
    const mx = this.x - before[0], my = this.y - before[1], moved = Math.hypot(mx, my), floor = this.z
    this.stuck = want > 0.5 && moved < step * 0.35 ? this.stuck + dt : Math.max(0, this.stuck - dt * 0.5)
    if (moved > 0.15 * dt) this.face(dt, Math.atan2(mx, my), 11)

    // O terreno se segue à risca; em degrau e mureta o corpo sobe aos poucos.
    const next = ground(this.x, this.y, this.z)
    this.on = passages.on(this.x, this.y, next)
    this.up = this.on ? 0 : this.walls.support(this.x, this.y, this.above)
    this.z += (next + this.up - this.z) * Math.min(1, dt * 14)
    if (moved > 0.01) this.climb += (Math.max(-0.7, Math.min(0.7, (this.z - floor) / moved)) - this.climb) * Math.min(1, dt * 6)
    else this.climb *= Math.max(0, 1 - dt * 4)
    return this.away(to)
  }

  /** Vira aos poucos. */
  face(dt: number, angle: number, quick = 6) {
    const off = wrap(angle - this.heading)
    this.heading += Math.sign(off) * Math.min(Math.abs(off), quick * dt)
  }

  /** Cansou de esperar passagem: sobe no banco ou no caixote que está na frente. Parede ele nunca atravessa. */
  private get above() { return this.stuck > TIRED ? 9 : this.up + (this.on ? Math.max(0, this.z - height(this.x, this.y)) : 0) }
  private shift(dx: number, dy: number) { [this.x, this.y] = this.walls.move(this.x, this.y, dx, dy, RADIUS, this.above, this.on ? this.z : undefined) }
}
