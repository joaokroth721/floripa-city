import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Intent } from './player.ts'
import type { Point } from './types.ts'

/** Uma bicicleta: onde está, como anda e o que gira. */
export interface Bike {
  x: number; y: number; heading: number; speed: number
  /** Altura do piso em que está. */
  floor: number
  /** Guidão (-1 a 1), inclinação para a direita e quanto o piso sobe por metro para a frente. */
  steer: number; lean: number; climb: number
  /** Ângulo dos pedais e das rodas. */
  pedals: number; roll: number
  home: { at: Point; heading: number }; color: number
}

/** Onde ficam: junto à ciclovia da Beira-Mar (perto do Trapiche e na outra ponta), na Praça XV e ao lado do Mercado. */
export const STANDS: { at: Point; heading: number; bikes: number }[] = [
  { at: [-658, 1427.4], heading: -0.36, bikes: 3 },
  { at: [-398, 1472], heading: -0.5, bikes: 2 },
  { at: [40, 274], heading: 0.4, bikes: 2 },
  { at: [-236, 307.5], heading: 2.1, bikes: 2 },
]
export const GAP = 0.75, WHEEL = 0.33
const PAINTS = [0x2f7fa6, 0xd8584a, 0xe0a52e, 0x3f7a5c]
/** Altura do quadril no selim, lugar do pedal (altura, à frente), braço do pedal e punho. */
const HIP = 0.98, CRANK = [0.29, 0.14], ARM = 0.17, GRIP = [1.03, 0.42]

/** Passeio, com a corrida ligada, e o limite na descida, em m/s. */
export const CRUISE = 5.4, FAST = 8.6, LIMIT = 11.5

/** Um passo dos pedais e do guidão: muda velocidade, rumo e inclinação; quem anda é o personagem. */
export function pedal(bike: Bike, { x: wheel, y: gas, run, hand }: Intent, dt: number) {
  const top = (run ? FAST : CRUISE) * Math.max(0.35, 1 - Math.max(0, bike.climb) * 2.6)
  if (hand) bike.speed -= Math.sign(bike.speed) * Math.min(Math.abs(bike.speed), 8 * dt)
  else if (gas > 0.08) {
    if (bike.speed < top * gas) bike.speed += (bike.speed < 0 ? 6 : 3.4) * (1 - Math.max(0, bike.speed / (top * 1.25)) ** 2) * dt
    else bike.speed -= Math.min(bike.speed - top * gas, 0.7 * dt)
  } else if (gas < -0.08) {
    // Freia; parada, anda para trás com os pés no chão.
    bike.speed = bike.speed > 0.1 ? Math.max(0, bike.speed + gas * 6.5 * dt) : Math.max(-0.9, bike.speed - 2 * dt)
  } else bike.speed -= Math.sign(bike.speed) * Math.min(Math.abs(bike.speed), (Math.abs(bike.speed) < 1 ? 2.5 : 0.55) * dt)
  // Ladeira cansa e embala, mas ninguém escorrega parado.
  if (Math.abs(bike.speed) > 0.5) bike.speed -= 9.8 * Math.max(-0.3, Math.min(0.3, bike.climb)) * 0.55 * dt
  if (gas > 0.08 && !hand) bike.speed = Math.max(bike.speed, Math.min(0.9, bike.speed + 3 * dt))
  bike.speed = Math.min(LIMIT, bike.speed)

  bike.steer += (wheel - bike.steer) * Math.min(1, dt * 7)
  const v = Math.abs(bike.speed), turn = bike.steer * Math.min(v / 1.9, 6 / Math.max(v, 1)) * Math.sign(bike.speed)
  bike.heading += turn * dt
  bike.lean += (Math.atan((v * turn) / 9.8) - bike.lean) * Math.min(1, dt * 8)
  if (gas > 0.08) bike.pedals += v * 1.15 * dt
  bike.roll += (bike.speed / WHEEL) * dt
}

/** Pernas e braços de quem pedala: ângulos e quanto cada um encurta, por enquanto no lugar do joelho e do cotovelo. */
export function riding(bike: Bike): { hip: number; lean: number; turns: number[]; stretch: number[] } {
  const lean = 0.24, turns: number[] = [], stretch: number[] = []
  for (const half of [0, Math.PI]) {
    const down = HIP - 0.05 - (CRANK[0] + ARM * Math.cos(bike.pedals + half)), ahead = CRANK[1] + ARM * Math.sin(bike.pedals + half)
    turns.push(Math.atan2(ahead, down) + lean)
    stretch.push(Math.hypot(down, ahead) / 0.88)
  }
  const shoulder = [HIP + 0.52 * Math.cos(lean), 0.52 * Math.sin(lean)]
  const down = shoulder[0] - GRIP[0], ahead = GRIP[1] - shoulder[1]
  turns.push(Math.atan2(ahead, down) + lean, Math.atan2(ahead, down) + lean)
  stretch.push(Math.hypot(down, ahead) / 0.66, Math.hypot(down, ahead) / 0.66)
  return { hip: HIP, lean, turns, stretch }
}

const DARK = 0x24282b, METAL = 0xb9bec2, LEATHER = 0x5b3b26, STRAW = 0xc79a5b
type V = [number, number, number]
/** Pinta uma peça; todas viram uma malha só. */
function paint(g: THREE.BufferGeometry, color: number) {
  const c = new THREE.Color(color), out = g.index ? g.toNonIndexed() : g
  out.deleteAttribute('uv')
  return out.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: out.getAttribute('position').count }, () => [c.r, c.g, c.b]).flat(), 3))
}
/** Tubo entre dois pontos. */
function tube(a: V, b: V, r: number, color: number, sides = 6) {
  const from = new THREE.Vector3(...a), way = new THREE.Vector3(...b).sub(from), g = new THREE.CylinderGeometry(r, r, way.length(), sides)
  return paint(g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize())).translate(...from.addScaledVector(way, 0.5).toArray()), color)
}
const box = (w: number, h: number, d: number, [x, y, z]: V, color: number) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color)

/** O selim fica na origem; a frente aponta para -z, como em todos os modelos. */
const REAR = 0.42, FRONT = -0.66
function shapes(color: number) {
  const seat: V = [0, 0.82, 0.05], crank: V = [0, CRANK[0], -CRANK[1]], head: V = [0, 0.86, -0.46], rear: V = [0, WHEEL, REAR]
  const wheel = mergeGeometries([
    paint(new THREE.TorusGeometry(WHEEL - 0.022, 0.022, 6, 22).rotateY(Math.PI / 2), DARK),
    paint(new THREE.TorusGeometry(WHEEL - 0.05, 0.01, 4, 22).rotateY(Math.PI / 2), METAL),
    ...Array.from({ length: 5 }, (_, i) => { const a = (i / 5) * Math.PI, y = Math.cos(a) * 0.29, z = Math.sin(a) * 0.29; return tube([0, -y, -z], [0, y, z], 0.004, METAL, 3) }),
    tube([-0.05, 0, 0], [0.05, 0, 0], 0.025, METAL),
  ])
  const guard = (from: number, to: number, z: number) => paint(new THREE.TorusGeometry(WHEEL + 0.025, 0.022, 4, 12, to - from).rotateZ(from).rotateY(Math.PI / 2).translate(0, WHEEL, z), color)
  const frame = mergeGeometries([
    // Quadro baixo, de passeio.
    tube(crank, seat, 0.02, color), tube(crank, [0, 0.62, -0.5], 0.024, color), tube([0, 0.55, -0.02], [0, 0.8, -0.47], 0.02, color),
    ...[-0.06, 0.06].flatMap((x) => [tube([x, WHEEL, REAR], [x * 0.4, 0.68, 0.02], 0.011, color), tube([x, WHEEL, REAR], [x * 0.6, CRANK[0], -CRANK[1]], 0.013, color)]),
    tube(seat, [0, 0.9, 0.06], 0.014, METAL),
    box(0.2, 0.05, 0.16, [0, 0.93, 0.13], LEATHER), box(0.09, 0.045, 0.16, [0, 0.93, -0.01], LEATHER),
    guard(0.15, 2.7, REAR), box(0.13, 0.015, 0.34, [0, 0.72, REAR + 0.02], METAL), box(0.05, 0.05, 0.02, [0, 0.66, REAR + 0.2], 0xc02026),
    box(0.02, 0.05, 0.42, [0.05, 0.31, 0.13], color), tube([-0.06, ...rear.slice(1)] as V, [0.06, ...rear.slice(1)] as V, 0.02, METAL),
  ])
  // Tudo o que vira com o guidão, com a origem na caixa de direção.
  const front = mergeGeometries([
    ...[-0.05, 0.05].map((x) => tube([x, WHEEL, FRONT], [x * 0.5, 0.68, -0.53], 0.013, color)), tube([0, 0.62, -0.505], head, 0.022, color), tube(head, [0, 1.0, -0.43], 0.014, METAL),
    ...[-1, 1].flatMap((s) => [tube([0, 1.0, -0.43], [s * 0.2, 1.05, -0.47], 0.012, METAL), tube([s * 0.2, 1.05, -0.47], [s * 0.27, GRIP[0], -0.34], 0.015, DARK)]),
    guard(0.5, 2.4, FRONT), box(0.05, 0.06, 0.04, [0, 0.78, -0.57], 0xfff4dc),
    // Cestinho.
    ...[-0.16, 0.16].map((x) => box(0.012, 0.2, 0.24, [x, 0.92, -0.67], STRAW)), ...[-0.79, -0.55].map((z) => box(0.32, 0.2, 0.012, [0, 0.92, z], STRAW)), box(0.32, 0.012, 0.24, [0, 0.82, -0.67], STRAW),
  ]).translate(0, -head[1], -head[2])
  const pedals = mergeGeometries([
    paint(new THREE.CylinderGeometry(0.085, 0.085, 0.01, 14).rotateZ(Math.PI / 2).translate(0.045, 0, 0), METAL),
    ...[1, -1].flatMap((s) => [tube([-s * 0.07, 0, 0], [-s * 0.07, s * ARM, 0], 0.011, METAL), box(0.09, 0.02, 0.07, [-s * 0.12, s * ARM, 0], DARK)]),
  ])
  return { wheel, frame, front, pedals, head }
}

/** Desenho de uma bicicleta. */
export class BikeView {
  readonly group = new THREE.Group()
  private tilt = new THREE.Group(); private bar = new THREE.Group(); private wheels: THREE.Mesh[]; private pedals: THREE.Mesh
  constructor(bike: Bike, material: THREE.Material) {
    const { wheel, frame, front, pedals, head } = shapes(bike.color)
    const mesh = (g: THREE.BufferGeometry) => { const m = new THREE.Mesh(g, material); m.castShadow = true; return m }
    this.wheels = [mesh(wheel), mesh(wheel)]
    this.wheels[0].position.set(0, WHEEL, REAR)
    this.bar.position.set(...head)
    this.wheels[1].position.set(0, WHEEL - head[1], FRONT - head[2])
    this.bar.add(mesh(front), this.wheels[1])
    this.pedals = mesh(pedals)
    this.pedals.position.set(0, CRANK[0], -CRANK[1])
    this.tilt.add(mesh(frame), this.wheels[0], this.bar, this.pedals)
    this.group.add(this.tilt)
  }

  /** ridden: com alguém em cima; sem ninguém, descansa no pezinho. */
  update(bike: Bike, ridden: boolean) {
    this.group.position.set(bike.x, 0.09 + bike.floor, -bike.y)
    this.group.rotation.set(Math.atan(bike.climb), -bike.heading, 0, 'YXZ')
    this.tilt.rotation.z = ridden ? -bike.lean : 0.12
    this.bar.rotation.y = ridden ? -bike.steer * 0.5 / (1 + Math.abs(bike.speed) * 0.25) : 0.35
    for (const w of this.wheels) w.rotation.x = -bike.roll
    this.pedals.rotation.x = -bike.pedals
  }
}

/** Paraciclo: um arco baixo entre as bicicletas. */
export function rack(bikes: number): THREE.BufferGeometry {
  return mergeGeometries(Array.from({ length: bikes + 1 }, (_, i) => (i - bikes / 2) * GAP).flatMap((x) => [
    tube([x, 0, -0.45], [x, 0.72, -0.45], 0.025, METAL), tube([x, 0, 0.1], [x, 0.72, 0.1], 0.025, METAL), tube([x, 0.72, -0.475], [x, 0.72, 0.125], 0.025, METAL)]))
}

export function fleet(floor: (x: number, y: number) => number, climb: (x: number, y: number, heading: number) => number): Bike[] {
  return STANDS.flatMap(({ at, heading, bikes }, s) => Array.from({ length: bikes }, (_, i): Bike => {
    const beside = (i - (bikes - 1) / 2) * GAP, spot: Point = [at[0] + Math.cos(heading) * beside, at[1] - Math.sin(heading) * beside]
    return { x: spot[0], y: spot[1], heading, speed: 0, floor: floor(...spot), steer: 0, lean: 0, climb: climb(...spot, heading), pedals: 1.6, roll: 0, home: { at: spot, heading }, color: PAINTS[(s + i) % PAINTS.length] }
  }))
}
