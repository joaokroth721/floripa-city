import type { Point } from '../types.ts'

// Corrida a pé contra alguém: contas puras, sem tela. Quem liga isto ao jogo é src/acoes/corrida.ts.

/** Segundos da contagem, e quanto se pode passar da linha antes da hora, em metros. */
export const COUNT = 3
const LINE = 0.5
/** Quanto ele ganha e perde de velocidade, em m/s², e quão depressa muda de lado, em m/s. */
const PUSH = 5, BRAKE = 8, SHIFT = 2.4
/** Entre os meios de duas pessoas, em metros: mais perto que isto uma atravessa a outra. */
const BODY = 0.75
const clamp = (v: number, most: number) => Math.max(-most, Math.min(most, v))

/** Um caminho em pontos. s: metros desde o começo; side: metros à direita dele. Antes do começo e depois do fim, segue reto. */
export class Track {
  readonly length: number
  private legs: { from: Point; heading: number; s: number; long: number }[] = []

  constructor(points: Point[]) {
    let s = 0
    points.slice(1).forEach((b, i) => {
      const a = points[i], long = Math.hypot(b[0] - a[0], b[1] - a[1])
      this.legs.push({ from: a, heading: Math.atan2(b[0] - a[0], b[1] - a[1]), s, long })
      s += long
    })
    this.length = s
  }

  private leg(s: number) { return this.legs.find((l) => s < l.s + l.long) ?? this.legs[this.legs.length - 1] }
  heading(s: number) { return this.leg(s).heading }

  at(s: number, side: number): Point {
    const { from, heading, s: start } = this.leg(s), sin = Math.sin(heading), cos = Math.cos(heading)
    return [from[0] + sin * (s - start) + cos * side, from[1] + cos * (s - start) - sin * side]
  }

  local(x: number, y: number): [s: number, side: number] {
    let best = Infinity, found: [number, number] = [0, 0]
    this.legs.forEach(({ from, heading, s, long }, i) => {
      const dx = x - from[0], dy = y - from[1], sin = Math.sin(heading), cos = Math.cos(heading), along = dx * sin + dy * cos, side = dx * cos - dy * sin
      const kept = Math.max(i ? 0 : -Infinity, Math.min(i < this.legs.length - 1 ? long : Infinity, along)), d = Math.hypot(along - kept, side)
      if (d < best) [best, found] = [d, [s + kept, side]]
    })
    return found
  }
}

/** Quem está no caminho. */
export interface Other { x: number; y: number }

/** Alguém que corre por um caminho no próprio ritmo. Desvia de quem está na frente ou freia; nunca encosta nem empurra. */
export class Runner {
  s = 0
  speed = 0
  side: number

  readonly track: Track
  /** O lado em que prefere ir, e até onde pode desviar. */
  readonly lane: number
  private room: number

  constructor(track: Track, lane: number, room: number) {
    this.track = track
    this.side = this.lane = lane
    this.room = room
  }

  get at(): Point { return this.track.at(this.s, this.side) }

  /** want: velocidade que quer; way: 1 para o fim do caminho, -1 para o começo. */
  step(dt: number, want: number, others: Iterable<Other>, way: 1 | -1 = 1) {
    const [x, y] = this.at, near: [ahead: number, side: number][] = []
    for (const o of others) if (Math.abs(o.x - x) + Math.abs(o.y - y) < 14) {
      const [s, side] = this.track.local(o.x, o.y)
      near.push([(s - this.s) * way, side])
    }
    const taken = (lane: number) => near.some(([a, b]) => a > -BODY && a < 2.5 + this.speed && Math.abs(b - lane) < 1.1)
    let lane = this.side, best = Infinity
    if (want > 0) for (let k = -3; k <= 3; k++) {
      const to = k ? (this.room * k) / 3 : this.lane, cost = Math.abs(to - this.side) + Math.abs(to - this.lane) * 0.4 + (taken(to) ? 20 : 0)
      if (cost < best) [best, lane] = [cost, to]
    }
    for (const [a, b] of near) if (a > 0 && Math.abs(b - this.side) < BODY + 0.1) want = Math.min(want, Math.max(0, (a - BODY - 0.3) * 2.5))
    this.speed += Math.max(-BRAKE * dt, Math.min(PUSH * dt, want - this.speed))
    const go = this.speed * dt, shift = clamp(lane - this.side, SHIFT * dt)
    /** Daria para ir ali sem chegar perto demais de ninguém? Quem já está perto só pode se afastar. */
    const free = (da: number, db: number) => near.every(([a, b]) => { const d = Math.hypot(a - da, b - this.side - db); return d >= BODY || d >= Math.hypot(a, b - this.side) })
    const [da, db] = [[go, shift], [go, 0], [0, shift]].find(([a, b]) => free(a, b)) ?? [0, 0]
    if (!da) this.speed = 0
    this.s += da * way
    this.side += db
  }
}

/** Uma corrida: a contagem, com a largada queimada, e quem cruza primeiro. */
export class Race {
  /** Segundos até a largada; 0 ou menos, valendo. */
  count = COUNT
  time = 0
  readonly rival: Runner
  private pace: [number, number]
  private reach: number

  /** pace: velocidade do adversário no começo e no fim; reach: até onde do meio do caminho a chegada vale. */
  constructor(rival: Runner, pace: [number, number], reach: number) {
    this.rival = rival
    this.pace = pace
    this.reach = reach
  }

  /** me: quem joga; others: os outros no caminho. */
  step(dt: number, me: Other & { speed: number }, others: Iterable<Other>): 'queimou' | 'ja' | 'venceu' | 'perdeu' | null {
    const { rival } = this, { length } = rival.track, [s, side] = rival.track.local(me.x, me.y)
    if (this.count > 0) {
      if (s > LINE) {
        this.count = COUNT
        return 'queimou'
      }
      // Quem ainda está com o dedo na tecla não faz a contagem andar.
      if (Math.abs(me.speed) > 0.5 || (this.count -= dt) > 0) return null
      return 'ja'
    }
    this.time += dt
    const [from, to] = this.pace
    rival.step(dt, from + (to - from) * Math.max(0, Math.min(1, rival.s / length)), [me, ...others])
    if (s >= length && Math.abs(side) <= this.reach && s < length + 12) return 'venceu'
    return rival.s >= length ? 'perdeu' : null
  }
}
