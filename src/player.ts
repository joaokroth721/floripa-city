import * as THREE from 'three'
import type { Walls } from './collision.ts'
import type { Point } from './types.ts'

const RADIUS = 0.35
const WALK = 2.6, RUN = 6.5, JUMP = 4.6, GRAVITY = 13

export interface Intent { x: number; y: number; run: boolean; jump: boolean }

export class Player {
  readonly body = new THREE.Group()
  heading = 0
  height = 0
  private speed = 0
  private climb = 0
  private phase = 0
  private limbs: THREE.Object3D[] = []

  constructor(public x: number, public y: number, private walls: Walls, private center: Point, private limit: number) {
    const part = (g: THREE.BufferGeometry, color: number, x: number, y: number, z = 0) => {
      const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color }))
      mesh.position.set(x, y, z)
      mesh.castShadow = true
      return mesh
    }
    const limb = (x: number, y: number, r: number, length: number, upper: number, lower: number, end: number) => {
      const joint = new THREE.Group()
      joint.position.set(x, y, 0)
      joint.add(part(new THREE.CapsuleGeometry(r * 1.15, length * 0.4, 3, 8), upper, 0, -length * 0.24),
        part(new THREE.CapsuleGeometry(r, length * 0.42, 3, 8), lower, 0, -length * 0.66),
        part(new THREE.BoxGeometry(r * 2, r * 1.5, r * 3), end, 0, -length * 0.96, -r * 0.6))
      this.limbs.push(joint)
      return joint
    }
    const skin = 0xb98561, shirt = 0xffffff, shorts = 0x0b5d7a
    this.body.add(
      part(new THREE.CapsuleGeometry(0.2, 0.36, 4, 10), shirt, 0, 1.2),
      part(new THREE.CylinderGeometry(0.205, 0.205, 0.1, 12), 0xd8432f, 0, 1.2),
      part(new THREE.CapsuleGeometry(0.19, 0.08, 4, 10), shorts, 0, 0.92),
      part(new THREE.SphereGeometry(0.145, 14, 10), skin, 0, 1.64),
      part(new THREE.SphereGeometry(0.155, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0xd8432f, 0, 1.67),
      part(new THREE.BoxGeometry(0.2, 0.025, 0.16), 0xd8432f, 0, 1.69, -0.2),
      limb(-0.11, 0.9, 0.075, 0.86, shorts, skin, 0xf2f2f2),
      limb(0.11, 0.9, 0.075, 0.86, shorts, skin, 0xf2f2f2),
      limb(-0.27, 1.42, 0.055, 0.62, shirt, skin, skin),
      limb(0.27, 1.42, 0.055, 0.62, shirt, skin, skin))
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
    ;[this.x, this.y] = this.walls.move(this.x, this.y, Math.sin(this.heading) * step, Math.cos(this.heading) * step, RADIUS)
    const far = Math.hypot(this.x - this.center[0], this.y - this.center[1])
    const outside = far > this.limit
    if (outside) [this.x, this.y] = before

    if (intent.jump && this.height === 0) this.climb = JUMP
    this.climb -= GRAVITY * dt
    this.height = Math.max(0, this.height + this.climb * dt)
    if (this.height === 0) this.climb = 0

    this.phase += Math.hypot(this.x - before[0], this.y - before[1]) * (this.speed > 4 ? 2.1 : 3.4)
    this.pose(Math.min(1, this.speed / RUN))
    return outside
  }

  private pose(effort: number) {
    const swing = this.height > 0 ? 0.5 : Math.sin(this.phase) * Math.min(1, effort * 1.9) * (0.45 + effort * 0.4)
    ;[swing, -swing, -swing * 0.8, swing * 0.8].forEach((a, i) => { this.limbs[i].rotation.x = a })
    this.body.position.set(this.x, 0.09 + this.height + Math.abs(Math.cos(this.phase)) * 0.05 * effort, -this.y)
    this.body.rotation.set(-0.12 * effort, -this.heading, 0, 'YXZ')
  }
}
