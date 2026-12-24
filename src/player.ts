import type * as THREE from 'three'
import { createCharacter } from './character.ts'
import type { Walls } from './collision.ts'
import { type Passage, passages } from './passages.ts'
import { ground, height } from './relief.ts'
import { type Point, within } from './types.ts'

const RADIUS = 0.35
/** Altura do quadril em pé, de onde saem as pernas. */
const HIP = 0.9
const WALK = 2.6, RUN = 6.5, JUMP = 4.6, GRAVITY = 13

/** hand: freio de mão; horn: buzina. */
export interface Intent { x: number; y: number; run: boolean; jump: boolean; hand?: boolean; horn?: boolean }

export class Player {
  readonly body: THREE.Group
  heading = 0
  /** Altura do pulo, a partir do piso. */
  height = 0
  /** Pés em alguma coisa: chão, banco ou mesa. */
  grounded = true
  speed = 0
  /** Altura do piso: terreno, degrau da escadaria ou passagem. */
  floor = 0
  /** Viaduto, passarela ou rua em corte em que se está. */
  on: Passage | null = null
  /** Quanto o piso está acima do terreno. */
  private lift = 0
  /** Para onde a câmera olha: o que é "para a frente" quando se anda. */
  view = 0
  private climb = 0
  private phase = 0
  private limbs: THREE.Object3D[]
  x!: number
  y!: number
  private walls!: Walls
  private limit!: Point[]

  constructor(x: number, y: number, walls: Walls, limit: Point[]) {
    Object.assign(this, { x, y, walls, limit })
    ;({ body: this.body, limbs: this.limbs } = createCharacter())
    this.floor = ground(x, y)
    this.walk(0)
  }

  /** Anda na direção pedida em relação à câmera. Devolve true se bateu no limite do mapa. */
  update(dt: number, intent: Intent, yaw: number): boolean {
    const push = Math.min(1, Math.hypot(intent.x, intent.y))
    const target = push > 0.08 ? push * (intent.run ? RUN : WALK) : 0
    this.speed += (target - this.speed) * Math.min(1, dt * 10)
    if (target) {
      const want = yaw + Math.atan2(intent.x, intent.y)
      const turn = Math.atan2(Math.sin(want - this.heading), Math.cos(want - this.heading))
      this.heading += turn * Math.min(1, dt * 12)
    }
    return this.advance(dt, intent.jump)
  }

  /** Avança com a velocidade e o rumo atuais, sobre qualquer piso; a bicicleta também anda por aqui. Devolve true se bateu no limite do mapa. */
  advance(dt: number, jump: boolean): boolean {
    const before: Point = [this.x, this.y]
    const step = this.speed * dt
    const dx = Math.sin(this.heading) * step, dy = Math.cos(this.heading) * step
    this.shove(dx, dy)
    // Em cima de uma passagem o limite é o fim dela: a ponte e os elevados saem da área desenhada.
    const outside = this.on ? passages.closed(this.on, this.x, this.y) : !within(this.limit, this.x, this.y)
    if (outside) [this.x, this.y] = before
    // O terreno e as passagens se seguem à risca; nos degraus o corpo sobe aos poucos, sem tranco.
    const land = height(this.x, this.y), next = ground(this.x, this.y, this.floor)
    this.on = passages.on(this.x, this.y, next)
    this.lift = this.on ? 0 : this.lift + (next - land - this.lift) * Math.min(1, dt * 16)
    this.floor = this.on ? next : land + this.lift

    if (jump && this.grounded) this.climb = JUMP
    const rest = this.on ? 0 : this.walls.support(this.x, this.y, this.height)
    this.climb -= GRAVITY * dt
    this.height = Math.max(rest, this.height + this.climb * dt)
    this.grounded = this.height === rest && this.climb <= 0
    if (this.grounded) this.climb = 0

    this.phase += Math.hypot(this.x - before[0], this.y - before[1]) * (this.speed > 4 ? 2.1 : 3.4)
    this.walk(Math.min(1, this.speed / RUN))
    return outside
  }

  /** Nível do piso para as paredes: em uma passagem só valem os muros dela. */
  get level() { return this.on ? this.floor : undefined }
  /** Altura dos pés para o que está pousado no chão: um banco embaixo do viaduto não segura quem está em cima. */
  get above() { return this.height + (this.on ? Math.max(0, this.floor - height(this.x, this.y)) : 0) }
  /** Bem acima do chão, longe do que há na rua. */
  get aloft() { return this.above - this.height > 1 }

  /** Desloca o corpo, deslizando nas paredes do nível em que está. */
  shove(dx: number, dy: number) { [this.x, this.y] = this.walls.move(this.x, this.y, dx, dy, RADIUS, this.above, this.level) }

  /** Põe quem joga em pé neste ponto, parado. up: altura do que há debaixo dos pés, como um assento. */
  stand(x: number, y: number, up = 0) {
    this.ride(x, y, this.heading)
    this.height = up
    this.walk(0)
  }

  /** Vai junto com um carro ou um assento: outra coisa decide o lugar. z: nível de onde se procura o piso. */
  ride(x: number, y: number, heading: number, z = this.floor) {
    Object.assign(this, { x, y, heading, height: 0, climb: 0, speed: 0, lift: 0, grounded: true })
    this.floor = ground(x, y, z)
    this.on = passages.on(x, y, this.floor)
  }

  /** Postura sem andar. hip: altura do quadril; lean e roll: inclinação para a frente e para a direita; turns: ângulo de pernas e braços, esquerda e direita; stretch: comprimento de cada um. */
  pose(hip: number, lean: number, roll: number, turns: number[], stretch = [1, 1, 1, 1]) {
    turns.forEach((a, i) => {
      this.limbs[i].rotation.x = a
      this.limbs[i].scale.y = stretch[i]
    })
    // O corpo se inclina em volta do quadril, e não dos pés.
    const back = Math.sin(lean) * HIP
    this.body.position.set(this.x - Math.sin(this.heading) * back, 0.09 + this.floor + this.height + hip - HIP * Math.cos(lean), -(this.y - Math.cos(this.heading) * back))
    this.body.rotation.set(-lean, -this.heading, -roll, 'YXZ')
  }

  private walk(effort: number) {
    const swing = !this.grounded ? 0.5 : Math.sin(this.phase) * Math.min(1, effort * 1.9) * (0.45 + effort * 0.4)
    ;[swing, -swing, -swing * 0.8, swing * 0.8].forEach((a, i) => {
      this.limbs[i].rotation.x = a
      this.limbs[i].scale.y = 1
    })
    this.body.position.set(this.x, 0.09 + this.floor + this.height + Math.abs(Math.cos(this.phase)) * 0.05 * effort, -this.y)
    this.body.rotation.set(-0.12 * effort, -this.heading, 0, 'YXZ')
  }
}
