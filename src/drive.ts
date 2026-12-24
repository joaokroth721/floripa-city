import type { Walls } from './collision.ts'
import { apart, type Mover } from './crowd.ts'
import { along, type Edge, legs } from './network.ts'
import { passages } from './passages.ts'
import { ground, height } from './relief.ts'
import type { Point } from './types.ts'

const TOP = 15, REVERSE = -4.5, BODY = 0.95, AXLE = 1.15

export interface Parked extends Mover { look: number }

/** Carros estacionados junto ao meio-fio, do mais perto ao mais longe de near. */
export function parkedCars(edges: Edge[], walls: Walls, near: Point, count: number): Parked[] {
  const spots = legs(edges).filter((l) => (l.edge.v ?? 0) <= 12 && l.length > 14).flatMap((leg) => {
    const found: Parked[] = []
    // Meia pista até o meio-fio, descontada meia largura do carro.
    const side = (leg.edge.v === 12 ? 5.5 : leg.edge.v === 9 ? 4.5 : leg.edge.v === 8 ? 4 : 3.25) - 1.15
    for (let s = 7; s < leg.length - 7; s += 6) {
      const [x, y] = along(leg, s, side), [ax, ay] = along(leg, s + 1, side), [bx, by] = along(leg, s - 1, side)
      const heading = Math.atan2(ax - bx, ay - by)
      const free = [-1.5, 0, 1.5].every((d) => walls.clearance(x + Math.sin(heading) * d, y + Math.cos(heading) * d, 1.3) >= 1.3)
      if (free) found.push({ x, y, z: ground(x, y), heading, speed: 0, length: 4, look: 0 })
    }
    return found
  }).sort((a, b) => Math.hypot(a.x - near[0], a.y - near[1]) - Math.hypot(b.x - near[0], b.y - near[1]))
  const chosen: Parked[] = []
  for (const spot of spots) {
    if (chosen.length >= count) break
    if (chosen.every((c) => Math.hypot(c.x - spot.x, c.y - spot.y) > 26)) chosen.push({ ...spot, look: 3 + chosen.length * 5 })
  }
  return chosen
}

/** Direção simples: acelera, freia, dá ré e desliza nas paredes. climb: quanto a rua sobe por metro para a frente. */
export function drive(car: Mover, gas: number, wheel: number, dt: number, walls: Walls, others: Mover[], climb = 0) {
  const braking = gas * car.speed < 0
  if (Math.abs(gas) > 0.08) car.speed += gas * (braking ? 13 : 5.5) * dt
  else car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), 2.2 * dt)
  // A ladeira pesa, mas não carrega: solto, o carro para em qualquer rua; em barranco, nem acelerando sobe.
  if (Math.abs(car.speed) > 0.3 || Math.abs(gas) > 0.08) car.speed -= 9.8 * climb * (Math.abs(climb) > 0.25 ? 1.3 : 0.5) * dt
  car.speed = Math.max(REVERSE, Math.min(TOP, car.speed))
  const grip = Math.min(1, Math.abs(car.speed) / 5) / (1 + Math.abs(car.speed) * 0.07)
  car.heading += wheel * Math.sign(car.speed) * grip * 2.1 * dt

  const steps = Math.max(1, Math.ceil((Math.abs(car.speed) * dt) / 0.3))
  for (let i = 0; i < steps; i++) {
    const from = [car.x, car.y], up = passages.on(car.x, car.y, car.z), level = up ? car.z : undefined
    const sin = Math.sin(car.heading), cos = Math.cos(car.heading)
    car.x += (sin * car.speed * dt) / steps
    car.y += (cos * car.speed * dt) / steps
    let pushX = 0, pushY = 0
    for (const end of [AXLE, -AXLE]) {
      const px = car.x + sin * end, py = car.y + cos * end
      const [qx, qy] = walls.move(px, py, 0, 0, BODY, up ? Math.max(0, car.z - height(px, py)) : 0, level)
      pushX += qx - px
      pushY += qy - py
      if (walls.sight(from[0], from[1], px, py, car.z + 0.5) < 1) pushX = NaN
      for (const o of others) {
        if (apart(o, car)) continue
        const os = Math.sin(o.heading), oc = Math.cos(o.heading)
        const reach = Math.max(0, o.length / 2 - BODY)
        const t = Math.max(-reach, Math.min(reach, (px - o.x) * os + (py - o.y) * oc))
        const dx = px - o.x - os * t, dy = py - o.y - oc * t, d = Math.hypot(dx, dy)
        if (d < BODY * 2 && d > 1e-3) {
          pushX += (dx / d) * (BODY * 2 - d)
          pushY += (dy / d) * (BODY * 2 - d)
        }
      }
    }
    if (Number.isNaN(pushX) || Math.hypot(pushX, pushY) > 1.2) {
      ;[car.x, car.y] = from
      car.speed *= -0.15
      return
    }
    if (pushX || pushY) {
      car.x += pushX
      car.y += pushY
      // Bater de frente para; raspar só segura um pouco.
      const hit = Math.abs(pushX * sin + pushY * cos) / Math.hypot(pushX, pushY)
      car.speed *= 1 - 0.7 * hit
    }
    settle(car)
  }
}

/** Apoia o carro no piso que ele alcança: a rua ou a passagem em que já estava. */
export function settle(car: Mover) {
  const sin = Math.sin(car.heading), cos = Math.cos(car.heading), axle = car.length * 0.31
  car.z = ground(car.x, car.y, car.z)
  car.tilt = passages.on(car.x, car.y, car.z)
    ? (ground(car.x + sin * axle, car.y + cos * axle, car.z) - ground(car.x - sin * axle, car.y - cos * axle, car.z)) / axle / 2 : undefined
}

/** Lugar livre ao lado do carro para descer, ou null se estiver cercado. */
export function exitSpot(car: Mover, walls: Walls): Point | null {
  for (const side of [-1.6, 1.6, -2.3, 2.3]) {
    const x = car.x + Math.cos(car.heading) * side, y = car.y - Math.sin(car.heading) * side
    const level = car.tilt === undefined ? undefined : car.z, above = level === undefined ? 0 : Math.max(0, car.z - height(x, y))
    if (walls.sight(car.x, car.y, x, y, car.z + 0.5) === 1 && walls.clearance(x, y, 0.5, above, level) >= 0.4) return [x, y]
  }
  return null
}

/** Tira um círculo de cima dos carros; devolve o empurrão. */
export function pushFromCars(x: number, y: number, r: number, cars: Mover[], z = ground(x, y)): Point {
  let px = 0, py = 0
  for (const c of cars) {
    if (Math.abs(c.z - z) > 2.2) continue
    const sin = Math.sin(c.heading), cos = Math.cos(c.heading), dx = x - c.x, dy = y - c.y
    const ahead = dx * sin + dy * cos, side = dx * cos - dy * sin
    const overA = c.length / 2 + r - Math.abs(ahead), overS = BODY + r - Math.abs(side)
    if (overA <= 0 || overS <= 0) continue
    if (overS < overA) {
      const k = (side >= 0 ? 1 : -1) * overS
      px += cos * k
      py -= sin * k
    } else {
      const k = (ahead >= 0 ? 1 : -1) * overA
      px += sin * k
      py += cos * k
    }
  }
  return [px, py]
}
