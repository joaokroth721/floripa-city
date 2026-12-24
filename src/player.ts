import type * as THREE from 'three'
import { createCharacter } from './character.ts'
import type { Walls } from './collision.ts'
import type { Deck } from './deck.ts'
import { ground, height } from './relief.ts'
import { type Point, within } from './types.ts'

const RADIUS = 0.35
const WALK = 2.6, RUN = 6.5, JUMP = 4.6, GRAVITY = 13

export interface Intent { x: number; y: number; run: boolean; jump: boolean }

export class Player {
  readonly body: THREE.Group
  heading = 0
  /** Altura do pulo, a partir do piso. */
  height = 0
  /** Pés em alguma coisa: chão, banco ou mesa. */
  grounded = true
  speed = 0
  /** Altura do piso: terreno, degrau da escadaria ou tabuleiro da ponte. */
  floor = 0
  /** Quanto o piso está acima do terreno. */
  private lift = 0
  aloft = false
  private climb = 0
  private phase = 0
  private limbs: THREE.Object3D[]

  constructor(public x: number, public y: number, private walls: Walls, private limit: Point[], private deck?: Deck) {
    ;({ body: this.body, limbs: this.limbs } = createCharacter())
    this.floor = ground(x, y)
    this.pose(0)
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
    const before: Point = [this.x, this.y]
    const step = this.speed * dt
    const dx = Math.sin(this.heading) * step, dy = Math.cos(this.heading) * step
    let outside = false
    if (this.aloft) {
      const held = this.deck!.hold(this.x + dx, this.y + dy)
      ;[this.x, this.y] = held.at
      outside = held.end
    } else {
      ;[this.x, this.y] = this.walls.move(this.x, this.y, dx, dy, RADIUS, this.height)
      outside = !within(this.limit, this.x, this.y)
      if (outside) [this.x, this.y] = before
      this.aloft = !!this.deck?.enters(before, [this.x, this.y])
    }
    const floor = this.aloft ? this.deck!.floor(this.x, this.y) : null
    this.aloft = floor !== null
    // O terreno se segue à risca; nos degraus o corpo sobe aos poucos, sem tranco.
    const land = height(this.x, this.y)
    this.lift = this.aloft ? 0 : this.lift + (ground(this.x, this.y, this.floor) - land - this.lift) * Math.min(1, dt * 16)
    this.floor = floor ?? land + this.lift

    if (intent.jump && this.grounded) this.climb = JUMP
    const rest = this.aloft ? 0 : this.walls.support(this.x, this.y, this.height)
    this.climb -= GRAVITY * dt
    this.height = Math.max(rest, this.height + this.climb * dt)
    this.grounded = this.height === rest && this.climb <= 0
    if (this.grounded) this.climb = 0

    this.phase += Math.hypot(this.x - before[0], this.y - before[1]) * (this.speed > 4 ? 2.1 : 3.4)
    this.pose(Math.min(1, this.speed / RUN))
    return outside
  }

  private pose(effort: number) {
    const swing = !this.grounded ? 0.5 : Math.sin(this.phase) * Math.min(1, effort * 1.9) * (0.45 + effort * 0.4)
    ;[swing, -swing, -swing * 0.8, swing * 0.8].forEach((a, i) => { this.limbs[i].rotation.x = a })
    this.body.position.set(this.x, 0.09 + this.floor + this.height + Math.abs(Math.cos(this.phase)) * 0.05 * effort, -this.y)
    this.body.rotation.set(-0.12 * effort, -this.heading, 0, 'YXZ')
  }
}
