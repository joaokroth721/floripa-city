import { apart, type Mover } from './crowd.ts'
import { along, dice, wrap, type Edge, type Leg, Network, rise } from './network.ts'
import { ground } from './relief.ts'

const FAR = 300, HIDDEN = 95

export interface Car extends Mover { look: number; bus: boolean; leg: Leg; prev: Leg; next: Leg | null; s: number; wait: number; force: number }

/** Trânsito que respeita a mão das ruas e para diante de gente e de outros carros. */
export class Traffic {
  readonly cars: Car[] = []
  private net: Network
  private random = dice(48)

  constructor(edges: Edge[], count: number, x: number, y: number) {
    this.net = new Network(edges)
    for (let i = 0; i < count; i++) {
      const bus = i % 8 === 7
      const car = { look: i, bus, length: bus ? 10.5 : 4, width: bus ? 2.5 : 1.8, mass: bus ? 11 : 1.2, speed: 0, wait: 0, force: 0 } as Car
      this.place(car, x, y, 0)
      this.cars.push(car)
    }
  }

  private place(car: Car, x: number, y: number, hidden: number) {
    let best = -Infinity
    const legs = this.net.near(x, y, FAR)
    for (let i = 0; i < 40; i++) {
      const leg = legs[Math.floor(this.random() * legs.length)]
      if (leg.length < 12) continue
      const s = this.random() * leg.length, [px, py] = along(leg, s, leg.edge.o ?? 0), d = Math.hypot(px - x, py - y)
      const space = Math.min(30, ...this.cars.filter((c) => c !== car).map((c) => Math.hypot(c.x - px, c.y - py)))
      const score = space - (d < hidden ? 200 : 0) - Math.max(0, d - FAR)
      if (score > best) {
        best = score
        Object.assign(car, { leg, prev: leg, s, x: px, y: py })
      }
    }
    car.next = this.net.next(car.leg, this.random, false)
    this.level(car)
    const [ax, ay] = this.point(car, car.s + 1), [bx, by] = this.point(car, car.s - 1)
    car.heading = Math.atan2(ax - bx, ay - by)
    car.speed = 3
    car.wait = car.force = 0
  }

  /** Trecho e distância nele, contando o anterior e o seguinte. */
  private spot(car: Car, s: number): [Leg, number] {
    return s < 0 && car.prev !== car.leg ? [car.prev, car.prev.length + s]
      : s > car.leg.length && car.next ? [car.next, s - car.leg.length] : [car.leg, s]
  }

  private point(car: Car, s: number) {
    const [leg, d] = this.spot(car, s)
    return along(leg, d, leg.edge.o ?? 0)
  }

  /** Altura e inclinação: em uma passagem vêm do traçado, que vale mesmo onde a cidade não está montada. */
  private level(car: Car) {
    const axle = car.length * 0.31, at = (s: number) => {
      const [leg, d] = this.spot(car, s), [x, y] = along(leg, d, leg.edge.o ?? 0)
      return rise(leg, d) ?? ground(x, y)
    }
    if (rise(...this.spot(car, car.s + axle)) === null && rise(...this.spot(car, car.s - axle)) === null) {
      car.z = ground(car.x, car.y)
      car.tilt = undefined
      return
    }
    const front = at(car.s + axle), back = at(car.s - axle)
    car.z = (front + back) / 2
    car.tilt = (front - back) / axle / 2
  }

  /** others: quem joga e pedestres; length, se for de carro. left: carros largados no caminho, que depois de um tempo se contornam. */
  update(dt: number, x: number, y: number, others: { x: number; y: number; z: number; length?: number }[], left: Mover[] = []) {
    for (const car of this.cars) {
      const half = car.length / 2, sin = Math.sin(car.heading), cos = Math.cos(car.heading)
      let want = (car.leg.edge.v ?? 8) * (car.bus ? 0.7 : 0.85)
      const bend = Math.abs(wrap(this.course(car, car.s + half + 5) - car.heading))
      want /= 1 + bend * 2.2

      let blocked = false
      const yield_ = (ox: number, oy: number, size: number, width: number) => {
        const dx = ox - car.x, dy = oy - car.y
        const ahead = dx * sin + dy * cos - half - size, side = Math.abs(dx * cos - dy * sin)
        if (ahead < -size - half || ahead > 14 || dx * sin + dy * cos < 0 || side > width) return
        const limit = Math.max(0, (ahead - 1.6) * 1.1)
        if (limit < 0.3) blocked = true
        want = Math.min(want, limit)
      }
      // Além dessa distância ninguém faz o carro frear.
      const far = (o: { x: number; y: number; z: number }) => Math.abs(o.x - car.x) + Math.abs(o.y - car.y) > 40 || apart(o, car)
      for (const o of others) if (!far(o)) yield_(o.x, o.y, o.length ? o.length / 2 : 0.3, o.length ? 1.9 : 1.5)
      if (car.force > 0) car.force -= dt
      else {
        for (const o of this.cars) if (o !== car && !far(o)) yield_(o.x, o.y, o.length / 2, 1.9)
        for (const o of left) if (!far(o)) yield_(o.x, o.y, o.length / 2, 1.6)
      }

      // Nó de trânsito: depois de esperar, um dos carros passa.
      car.wait = blocked ? car.wait + dt : 0
      if (car.wait > 5 + (car.look % 5)) {
        car.force = 2.5
        car.wait = 0
      }
      car.speed += Math.max(-9 * dt, Math.min(3 * dt, want - car.speed))
      car.s += car.speed * dt
      if (car.s > car.leg.length) {
        if (car.next) {
          car.s -= car.leg.length
          car.prev = car.leg
          car.leg = car.next
          car.next = this.net.next(car.leg, this.random, false)
        } else {
          this.place(car, x, y, HIDDEN)
          continue
        }
      }
      if (Math.hypot(car.x - x, car.y - y) > FAR * 1.4) {
        this.place(car, x, y, HIDDEN)
        continue
      }
      const [fx, fy] = this.point(car, car.s + half * 0.6), [rx, ry] = this.point(car, car.s - half * 0.6)
      const ease = Math.min(1, dt * 9)
      const mx = (fx + rx) / 2, my = (fy + ry) / 2
      car.x += (mx - car.x) * ease
      car.y += (my - car.y) * ease
      if (Math.hypot(fx - rx, fy - ry) > 0.2) car.heading += wrap(Math.atan2(fx - rx, fy - ry) - car.heading) * ease
      this.level(car)
    }
  }

  private course(car: Car, s: number) {
    const [ax, ay] = this.point(car, s + 1.5), [bx, by] = this.point(car, s - 1.5)
    return Math.hypot(ax - bx, ay - by) < 0.1 ? car.heading : Math.atan2(ax - bx, ay - by)
  }
}
