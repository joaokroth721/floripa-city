import type * as THREE from 'three'
import { createCharacter } from './character.ts'
import type { Walls } from './collision.ts'
import { type Point, within } from './types.ts'

const RADIUS = 0.35
const WALK = 2.6, RUN = 6.5, JUMP = 4.6, GRAVITY = 13

export interface Intent { x: number; y: number; run: boolean; jump: boolean }

export class Player {
  readonly body: THREE.Group
  heading = 0
  height = 0
  /** Pés em alguma coisa: chão, banco ou mesa. */
  grounded = true
  speed = 0
  private climb = 0
  private phase = 0
  private limbs: THREE.Object3D[]

  constructor(public x: number, public y: number, private walls: Walls, private limit: Point[]) {
    ;({ body: this.body, limbs: this.limbs } = createCharacter())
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
    ;[this.x, this.y] = this.walls.move(this.x, this.y, Math.sin(this.heading) * step, Math.cos(this.heading) * step, RADIUS, this.height)
    const outside = !within(this.limit, this.x, this.y)
    if (outside) [this.x, this.y] = before

    if (intent.jump && this.grounded) this.climb = JUMP
    const ground = this.walls.support(this.x, this.y, this.height)
    this.climb -= GRAVITY * dt
    this.height = Math.max(ground, this.height + this.climb * dt)
    this.grounded = this.height === ground && this.climb <= 0
    if (this.grounded) this.climb = 0

    this.phase += Math.hypot(this.x - before[0], this.y - before[1]) * (this.speed > 4 ? 2.1 : 3.4)
    this.pose(Math.min(1, this.speed / RUN))
    return outside
  }

  private pose(effort: number) {
    const swing = !this.grounded ? 0.5 : Math.sin(this.phase) * Math.min(1, effort * 1.9) * (0.45 + effort * 0.4)
    ;[swing, -swing, -swing * 0.8, swing * 0.8].forEach((a, i) => { this.limbs[i].rotation.x = a })
    this.body.position.set(this.x, 0.09 + this.height + Math.abs(Math.cos(this.phase)) * 0.05 * effort, -this.y)
    this.body.rotation.set(-0.12 * effort, -this.heading, 0, 'YXZ')
  }
}
