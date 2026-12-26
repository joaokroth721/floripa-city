import type { Walls } from './collision.ts'
import type { Mover } from './crowd.ts'
import type { Parked } from './drive.ts'
import { FROTA, type Kind } from './frota.ts'
import { along, dice, type Edge, legs, rise } from './network.ts'
import { ground } from './relief.ts'
import { distance, tileAt } from './tiles.ts'
import type { Point } from './types.ts'

/** Lugar junto ao meio-fio. rank: ordem do sorteio; ok: conferido com as paredes, ou undefined se o entorno ainda não estava montado. */
interface Slot { x: number; y: number; heading: number; kind: Kind; draw: number; rank: number; ok?: boolean }

/** De cada cem carros parados, quantos são de cada tipo; o resto é ônibus, onde a rua comporta. */
const SHARE: [Kind, number][] = [['popular', 40], ['seda', 22], ['suv', 18], ['picape', 8], ['taxi', 7]]
/** Números de look que dão cada desenho (STREET, em src/vehicles.ts). */
const LOOKS: Partial<Record<Kind, number[]>> = { popular: [0, 3, 5, 8], suv: [1, 6, 10], seda: [2, 7], picape: [4] }
/** Distância entre dois carros parados. */
const GAP = 26

/** Um carro parado. draw: número qualquer, que decide a cor. */
export function park(kind: Kind, x: number, y: number, heading: number, draw: number): Parked {
  const ficha = FROTA[kind], { width, length } = ficha.size, base = LOOKS[kind], look = base ? base[draw % base.length] + 11 * draw : draw * 8
  return { x, y, z: ground(x, y), heading, look, ficha, width, length, mass: ficha.mass, speed: 0, side: 0, steer: 0, skid: 0, ...(kind === 'taxi' && { taxi: true }), ...(kind === 'onibus' && { bus: true }) }
}

/** Todas as vagas possíveis da cidade, por quadrado, sem olhar as paredes. */
function sort(edges: Edge[]): Map<string, Slot[]> {
  const random = dice(733), tiles = new Map<string, Slot[]>()
  for (const leg of legs(edges)) {
    const v = leg.edge.v ?? 0
    if (v > 12 || leg.length <= 14) continue
    // Meia pista até o meio-fio, descontada meia largura do carro.
    const curb = v === 12 ? 5.5 : v === 9 ? 4.5 : v === 8 ? 4 : 3.25
    for (let s = 7; s < leg.length - 7; s += 6) {
      let draw = random() * 100
      const spread = Math.floor(random() * 13), rank = random(), room = curb >= 4.5 && s > 13 && s < leg.length - 13
      const kind = SHARE.find(([, n]) => (draw -= n) < 0)?.[0] ?? (room ? 'onibus' : 'popular'), side = curb - (kind === 'onibus' ? 1.45 : 1.15)
      // Em viaduto e rua em corte não se estaciona.
      if (rise(leg, s) !== null) continue
      const [x, y] = along(leg, s, side), [ax, ay] = along(leg, s + 1, side), [bx, by] = along(leg, s - 1, side)
      const slot: Slot = { x, y, heading: Math.atan2(ax - bx, ay - by), kind, draw: spread, rank }, key = tileAt(x, y), list = tiles.get(key)
      if (list) list.push(slot)
      else tiles.set(key, [slot])
    }
  }
  return tiles
}

/**
 * Carros parados que dá para dirigir, na cidade inteira: entram e saem conforme quem joga anda, com um limite
 * de quantos existem ao mesmo tempo. O último que foi dirigido fica onde foi largado.
 */
export class Parking {
  readonly cars: Parked[] = []
  readonly max: number
  /** O último carro dirigido. */
  last: Parked | null = null
  private walls: Walls
  private ready: (x: number, y: number) => boolean
  private changed: (car: Parked, entered: boolean) => void
  private slots: Map<string, Slot[]>
  private range: number
  private wait = 0
  private traffic: Mover[] = []
  private seen: Point = [Infinity, Infinity]
  /** Acabou de chegar aqui (começo, recomeço): os carros podem surgir à vista até tudo em volta estar pronto. */
  private arriving = true

  /** ready: a cidade em volta deste ponto já está montada, com as paredes. changed: carro que entrou (true) ou saiu. */
  constructor(edges: Edge[], light: boolean, walls: Walls, ready: Parking['ready'], changed: Parking['changed']) {
    this.walls = walls
    this.ready = ready
    this.changed = changed
    this.slots = sort(edges)
    this.max = light ? 14 : 26
    this.range = light ? 130 : 170
  }

  private fits(slot: Slot): boolean {
    const bus = slot.kind === 'onibus', need = bus ? 1.55 : 1.3
    return (bus ? [-4.4, -2.9, -1.5, 0, 1.5, 2.9, 4.4] : [-1.5, 0, 1.5, 3.2]).every((d) => this.walls.clearance(slot.x + Math.sin(slot.heading) * d, slot.y + Math.cos(slot.heading) * d, need) >= need)
  }

  /** traffic: quem está andando, para nenhum carro nascer em cima dele. */
  update(dt: number, x: number, y: number, traffic: Mover[]) {
    this.traffic = traffic
    const jumped = Math.hypot(x - this.seen[0], y - this.seen[1]) > 60
    if (jumped) this.arriving = true
    if (!jumped && (this.wait -= dt) > 0) return
    this.wait = 0.5
    this.seen = [x, y]
    for (const car of [...this.cars]) if (car !== this.last && Math.hypot(car.x - x, car.y - y) > this.range * 1.35) this.remove(car)

    const around = [...this.slots].filter(([key]) => distance(key, x, y) < this.range).flatMap(([, list]) => list)
      .filter((s) => s.ok !== false && Math.hypot(s.x - x, s.y - y) < this.range).sort((a, b) => a.rank - b.rank)
    // Conferir paredes custa; andando, só algumas vagas novas por vez.
    let whole = true, checks = this.arriving ? Infinity : 40
    for (const slot of around) {
      if (this.cars.length >= this.max) break
      if (this.cars.some((c) => Math.hypot(c.x - slot.x, c.y - slot.y) < GAP)) continue
      if (slot.ok === undefined) {
        if (checks-- <= 0 || !this.ready(slot.x, slot.y)) { whole = false; continue }
        if (!(slot.ok = this.fits(slot))) continue
      }
      const away = Math.hypot(slot.x - x, slot.y - y)
      if (away < 9 || traffic.some((c) => Math.abs(c.x - slot.x) + Math.abs(c.y - slot.y) < 9)) continue
      // Ninguém vê um carro surgir perto.
      if (!this.arriving && away < 90) continue
      this.add(park(slot.kind, slot.x, slot.y, slot.heading, slot.draw))
    }
    if (whole) this.arriving = false
  }

  /** Traz um carro deste tipo à vaga livre mais próxima, mesmo à vista: para quem precisa dele agora. null se não houver onde pôr. */
  bring(kind: Kind, x: number, y: number): Parked | null {
    const away = (o: { x: number; y: number }) => Math.hypot(o.x - x, o.y - y)
    const slot = [...this.slots].filter(([key]) => distance(key, x, y) < this.range).flatMap(([, list]) => list)
      .filter((s) => s.kind !== 'onibus' && s.ok !== false && away(s) > 9 && away(s) < this.range).sort((a, b) => away(a) - away(b))
      .find((s) => (s.ok ?? (this.ready(s.x, s.y) && this.fits(s))) && ![...this.cars, ...this.traffic].some((c) => Math.hypot(c.x - s.x, c.y - s.y) < 8))
    if (!slot) return null
    const car = park(kind, slot.x, slot.y, slot.heading, 0)
    this.add(car)
    return car
  }

  add(car: Parked) {
    this.cars.push(car)
    this.changed(car, true)
  }

  private remove(car: Parked) {
    this.cars.splice(this.cars.indexOf(car), 1)
    this.changed(car, false)
  }

  /** Devolve às vagas o que foi dirigido. */
  reset() {
    this.last = null
    for (const car of this.cars.filter((c) => c.moved)) this.remove(car)
    this.arriving = true
    this.wait = 0
  }
}
