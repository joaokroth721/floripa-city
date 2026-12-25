import type { Walls } from './collision.ts'
import { apart, type Mover } from './crowd.ts'
import { FROTA, type Veiculo } from './frota.ts'
import { passages } from './passages.ts'
import { ground, height } from './relief.ts'
import type { Point } from './types.ts'

/** Um veículo que dá para dirigir. O jeito de andar vem da ficha (src/frota.ts). */
export interface Parked extends Mover {
  look: number; bus?: boolean; taxi?: boolean
  ficha: Veiculo
  /** Velocidade para a direita, quando derrapa, e posição do volante, de -1 a 1. */
  side: number; steer: number
  /** Quanto os pneus arrastam, de 0 a 1: som e marca no chão. */
  skid: number
  /** Já foi dirigido: não está mais na vaga. */
  moved?: boolean
}
type Driven = Mover & Partial<Pick<Parked, 'ficha' | 'side' | 'steer' | 'skid'>>

/** Metade da largura e do comprimento para as colisões: uma fila de círculos ao longo do carro. */
const half = (v: Mover) => (v.width ?? 1.8) / 2 + 0.05
/** Acima disto o carro atravessou a parede em vez de encostar nela. */
const DEEP = 1.2

/**
 * Um passo da direção: acelera, freia, dá ré, derrapa e desliza nas paredes. Devolve a força da batida, em m/s.
 * climb: quanto a rua sobe por metro para a frente; hand: freio de mão; wet: chão molhado, de 0 a 1.
 */
export function drive(car: Driven, gas: number, wheel: number, dt: number, walls: Walls, others: Mover[], climb = 0, hand = false, wet = 0): number {
  const f = car.ficha ?? FROTA.popular, hold = 1 + (f.grip.wet / f.grip.dry - 1) * wet, grip = f.grip.dry * hold
  const pressed = Math.abs(gas) > 0.08, braking = pressed && gas * car.speed < 0, fast = Math.abs(car.speed)
  if (braking) car.speed -= Math.sign(car.speed) * Math.min(fast, Math.abs(gas) * f.brake * hold * dt)
  else if (pressed && !hand) car.speed += gas * f.accel * (gas < 0 ? 0.8 : 1) * Math.max(0, 1 - (fast / (gas > 0 ? f.top : f.reverse)) ** 2) * dt
  else car.speed -= Math.sign(car.speed) * Math.min(fast, 2.2 * dt)
  if (hand) car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), 5 * hold * dt)
  // A ladeira pesa, mas não carrega: solto, o carro para em qualquer rua; em barranco, nem acelerando sobe.
  if (Math.abs(car.speed) > 0.3 || (pressed && !hand)) car.speed -= 9.8 * climb * (Math.abs(climb) > 0.25 ? 1.3 : f.climb) * dt
  car.speed = Math.max(-f.reverse, Math.min(f.top * 1.1, car.speed))

  // O volante demora um pouco para virar, mais ainda nos pesados.
  const steer = car.steer = (car.steer ?? 0) + (wheel - (car.steer ?? 0)) * Math.min(1, dt * 9 / Math.sqrt(f.mass))
  const v = Math.abs(car.speed), was = car.heading
  // Devagar manda o raio de curva; depressa, os pneus. Com a traseira solta pelo freio de mão, gira mais.
  const turn = steer * Math.sign(car.speed) * Math.min(v / f.radius, (grip * (hand ? 1.7 : 1)) / Math.max(v, 1)) * dt
  car.heading += turn
  // O corpo gira antes do embalo: a diferença vira velocidade de lado, que os pneus vão tirando.
  const ahead = car.speed, side = car.side ?? 0, c = Math.cos(turn), s = Math.sin(turn)
  car.speed = ahead * c + side * s
  car.side = side * c - ahead * s
  car.side -= Math.sign(car.side) * Math.min(Math.abs(car.side), grip * (hand ? 0.55 : 1.6 - 0.75 * wet) * dt)
  const drag = Math.abs(car.side) > 0.7 ? Math.min(1, Math.abs(car.side) / 4) : 0
  car.skid = Math.max(drag, hand && v > 2 ? 0.6 : 0, braking && fast > 8 ? 0.35 : 0)

  const mass = car.mass ?? f.mass, r = half(car), reach = car.length / 2 - r + 0.1, rows = Math.max(2, Math.ceil((2 * reach) / (1.6 * r)) + 1)
  const steps = Math.max(1, Math.ceil((Math.hypot(car.speed, car.side) * dt) / 0.3))
  let bump = 0
  for (let i = 0; i < steps; i++) {
    const from: Point = [car.x, car.y], sin = Math.sin(car.heading), cos = Math.cos(car.heading), t = dt / steps
    // Em cima de um viaduto só valem as muretas dele, e não o que está lá embaixo.
    const level = passages.on(car.x, car.y, car.z) ? car.z : undefined
    car.x += (sin * car.speed + cos * car.side) * t
    car.y += (cos * car.speed - sin * car.side) * t
    // De cada eixo fica só o maior empurrão para cada lado: um ônibus encostado na parede tem vários círculos nela.
    let west = 0, east = 0, south = 0, north = 0, through = false, solid = 0, weight = 0
    const push = (x: number, y: number) => {
      west = Math.min(west, x); east = Math.max(east, x)
      south = Math.min(south, y); north = Math.max(north, y)
    }
    for (let k = 0; k < rows && !through; k++) {
      const end = reach - (2 * reach * k) / (rows - 1), px = car.x + sin * end, py = car.y + cos * end
      const [qx, qy] = walls.move(px, py, 0, 0, r, above(px, py, level), level), deep = Math.hypot(qx - px, qy - py)
      through = deep > DEEP || walls.sight(...from, px, py, car.z + 0.5) < 1
      if (deep > 1e-6) {
        push(qx - px, qy - py)
        solid = 1
      }
      for (const o of others) {
        if (Math.abs(o.x - px) + Math.abs(o.y - py) > 12 || apart(o, car)) continue
        const os = Math.sin(o.heading), oc = Math.cos(o.heading), or = half(o), long = Math.max(0, o.length / 2 - or)
        const along = Math.max(-long, Math.min(long, (px - o.x) * os + (py - o.y) * oc))
        const dx = px - o.x - os * along, dy = py - o.y - oc * along, d = Math.hypot(dx, dy)
        if (d >= r + or || d < 1e-3) continue
        let into = r + or - d
        const theirs = o.mass ?? 1.2, loose = 'ficha' in o
        // Carro parado cede conforme o peso de cada um; quem está no trânsito fica no trilho.
        if (loose && v > 1.5) {
          const give = Math.min(into, 0.4) * (mass / (mass + theirs)), at: Point = [o.x, o.y]
          ;[o.x, o.y] = walls.move(o.x, o.y, (-dx / d) * give, (-dy / d) * give, or, above(o.x, o.y, o.tilt === undefined ? undefined : o.z), o.tilt === undefined ? undefined : o.z)
          settle(o)
          into -= Math.min(give, Math.hypot(o.x - at[0], o.y - at[1]))
        }
        // Sobreposição funda se desfaz aos poucos: nunca prende os dois.
        into = Math.min(into, 0.35)
        push((dx / d) * into, (dy / d) * into)
        weight = Math.max(weight, theirs / (mass + theirs))
      }
    }
    if (through) {
      ;[car.x, car.y] = from
      if (!i) car.heading = was
      bump = Math.max(bump, Math.abs(car.speed))
      car.speed *= -0.15
      car.side = 0
      return bump
    }
    const pushX = west + east, pushY = south + north, size = Math.hypot(pushX, pushY)
    if (size < 1e-6) {
      settle(car)
      continue
    }
    car.x += pushX
    car.y += pushY
    // Bater de frente para; raspar só segura um pouco. No carro dos outros, conta o peso: o ônibus segue empurrando.
    const hit = Math.abs(pushX * sin + pushY * cos) / size, loss = Math.min(0.9, 0.7 * hit * (solid || weight ** 2 * 4))
    bump = Math.max(bump, Math.abs(car.speed) * loss)
    car.speed *= 1 - loss
    car.side *= 0.5
    settle(car)
  }
  return bump
}

/** Altura sobre o terreno, para o que está pousado nele; level: piso da passagem, se está em uma. */
const above = (x: number, y: number, level?: number) => level === undefined ? 0 : Math.max(0, level - height(x, y))

/** Apoia o carro no piso que ele alcança: a rua ou a passagem em que já estava. */
export function settle(car: Mover) {
  const sin = Math.sin(car.heading), cos = Math.cos(car.heading), axle = car.length * 0.31
  car.z = ground(car.x, car.y, car.z)
  car.tilt = passages.on(car.x, car.y, car.z)
    ? (ground(car.x + sin * axle, car.y + cos * axle, car.z) - ground(car.x - sin * axle, car.y - cos * axle, car.z)) / axle / 2 : undefined
}

/** Lugar livre em volta do veículo para descer, ou null se estiver cercado. */
export function exitSpot(car: Mover, walls: Walls): Point | null {
  const sin = Math.sin(car.heading), cos = Math.cos(car.heading), w = half(car) + 0.65, l = car.length / 2 + 0.7
  for (const [side, ahead] of [[-w, 0], [w, 0], [-w - 0.7, 0], [w + 0.7, 0], [w, l * 0.6], [-w, l * 0.6], [0, -l], [0, l]]) {
    const x = car.x + cos * side + sin * ahead, y = car.y - sin * side + cos * ahead
    const level = car.tilt === undefined ? undefined : car.z
    if (walls.sight(car.x, car.y, x, y, car.z + 0.5) === 1 && walls.clearance(x, y, 0.5, above(x, y, level), level) >= 0.4) return [x, y]
  }
  return null
}

/** Tira um círculo de cima dos carros que estão no mesmo nível, z; devolve o empurrão. */
export function pushFromCars(x: number, y: number, r: number, cars: Mover[], z = ground(x, y)): Point {
  let px = 0, py = 0
  for (const c of cars) {
    if (Math.abs(c.z - z) > 2.2) continue
    const sin = Math.sin(c.heading), cos = Math.cos(c.heading), dx = x - c.x, dy = y - c.y
    const ahead = dx * sin + dy * cos, side = dx * cos - dy * sin
    const overA = c.length / 2 + r - Math.abs(ahead), overS = half(c) + r - Math.abs(side)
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
