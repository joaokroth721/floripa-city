import * as THREE from 'three'
import { ground } from './relief.ts'
import type { Point } from './types.ts'

/** Quantos pedaços de marca existem ao mesmo tempo e quanto cada um dura, em segundos. */
const COUNT = 240, LIFE = 14, HALF = 0.09

/** Marcas de pneu no asfalto: uma malha só, em que o pedaço mais velho dá lugar ao novo e todos somem aos poucos. */
export class Marks {
  readonly mesh: THREE.Mesh
  private position = new THREE.BufferAttribute(new Float32Array(COUNT * 12), 3)
  private color = new THREE.BufferAttribute(new Float32Array(COUNT * 16), 4)
  private age = new Float32Array(COUNT).fill(Infinity)
  private dark = new Float32Array(COUNT)
  private next = 0
  /** Último ponto de cada roda; null com o pneu solto. */
  private trail = new Map<string, Point>()

  constructor() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', this.position.setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('color', this.color.setUsage(THREE.DynamicDrawUsage))
    g.setIndex(Array.from({ length: COUNT }, (_, i) => [0, 1, 2, 0, 2, 3].map((k) => i * 4 + k)).flat())
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 1.1
    this.mesh.visible = false
  }

  /** A roda name passou por aqui arrastando com força dark (0 a 1); 0 levanta o risco. z: nível do carro. */
  drag(name: string, x: number, y: number, dark: number, z?: number) {
    const from = this.trail.get(name)
    if (!dark) return void this.trail.delete(name)
    if (!from) return void this.trail.set(name, [x, y])
    const dx = x - from[0], dy = y - from[1], l = Math.hypot(dx, dy)
    if (l < 0.35) return
    this.trail.set(name, [x, y])
    if (l > 4) return
    const i = this.next, nx = (-dy / l) * HALF, ny = (dx / l) * HALF
    this.next = (i + 1) % COUNT
    this.age[i] = 0
    this.dark[i] = dark
    ;[[from[0] + nx, from[1] + ny], [from[0] - nx, from[1] - ny], [x - nx, y - ny], [x + nx, y + ny]].forEach(([a, b], k) => this.position.setXYZ(i * 4 + k, a, ground(a, b, z) + 0.125, -b))
    this.position.needsUpdate = true
  }

  update(dt: number) {
    let alive = false
    for (let i = 0; i < COUNT; i++) {
      if (this.age[i] > LIFE) continue
      this.age[i] += dt
      alive = true
      const alpha = Math.max(0, 1 - this.age[i] / LIFE) * this.dark[i] * 0.62
      for (let k = 0; k < 4; k++) this.color.setXYZW(i * 4 + k, 0.012, 0.011, 0.013, alpha)
    }
    this.mesh.visible = alive
    if (alive) this.color.needsUpdate = true
  }

  clear() {
    this.age.fill(Infinity)
    this.trail.clear()
    this.color.array.fill(0)
    this.color.needsUpdate = true
  }
}
