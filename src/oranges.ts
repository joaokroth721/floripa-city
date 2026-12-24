import * as THREE from 'three'
import { closest, type Walls } from './collision.ts'
import { slope } from './relief.ts'

/** Física em JavaScript puro: esferas com gravidade, quique, atrito e choque entre si, contra as paredes e contra quem joga. */
export class Oranges {
  readonly max = 120
  count = 0
  mesh: THREE.InstancedMesh
  private p = new Float32Array(this.max * 3)
  private v = new Float32Array(this.max * 3)
  private q = new Float32Array(this.max * 4)
  private r = new Float32Array(this.max)
  private walls: Walls
  private grid = new Map<number, number[]>()
  private rest = 0
  private still = 0
  private push = 0.3
  private seen: [number, number] = [0, 0]

  private ground: (x: number, y: number) => number

  constructor(walls: Walls, ground: (x: number, y: number) => number) {
    this.walls = walls
    this.ground = ground
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshLambertMaterial({ color: 0xffffff }), this.max)
    this.mesh.castShadow = this.mesh.receiveShadow = true
    this.mesh.frustumCulled = false
    this.mesh.count = 0
    const c = new THREE.Color()
    for (let i = 0; i < this.max; i++) this.mesh.setColorAt(i, c.setHSL(0.042 + (i % 7) * 0.004, 1, 0.36 + (i % 5) * 0.015))
  }

  /** Derruba n laranjas de uma altura, empurradas na direção dada. */
  spill(x: number, y: number, dx: number, dy: number, n: number) {
    this.still = 0
    for (let k = 0; k < n && this.count < this.max; k++) {
      const i = this.count++, side = (k % 7 - 3) * 0.2, row = Math.floor(k / 7) % 6
      this.r[i] = 0.075 + (k % 4) * 0.008
      this.p.set([x - dy * side + dx * row * 0.2, 1.2 + Math.floor(k / 42) * 0.21 + (k % 3) * 0.01, y + dx * side + dy * row * 0.2], i * 3)
      this.v.set([dx * (2.2 + (k % 5) * 0.4), 0.6, dy * (2.2 + (k % 5) * 0.4)], i * 3)
      this.q.set([0, 0, 0, 1], i * 4)
    }
  }

  /** r: raio de quem empurra, a pé ou de carro. */
  step(dt: number, px: number, py: number, r = 0.3) {
    if (!this.count) return
    const moved = Math.hypot(px - this.seen[0], py - this.seen[1]) > 0.001
    // Tudo parado e ninguém por perto: não há o que calcular.
    if (this.still > 1 && !(moved && this.near(px, py, r + 0.5))) return
    this.seen = [px, py]
    this.push = r
    this.rest = Math.min(this.rest + dt, 0.05)
    for (; this.rest >= 1 / 120; this.rest -= 1 / 120) this.solve(1 / 120, px, py)
    let fastest = 0
    for (let i = 0; i < this.count * 3; i++) if (i % 3 !== 1) fastest = Math.max(fastest, Math.abs(this.v[i]))
    this.still = fastest < 0.04 ? this.still + dt : 0
    this.show()
  }

  private near(x: number, y: number, r: number) {
    for (let i = 0; i < this.count; i++) if (Math.hypot(this.p[i * 3] - x, this.p[i * 3 + 2] - y) < r) return true
    return false
  }

  // p e v: x = leste, segundo = altura, terceiro = norte.
  private solve(h: number, px: number, py: number) {
    const { p, v, r, q, count, grid } = this, cell = 0.22
    grid.clear()
    for (let i = 0; i < count; i++) {
      const a = i * 3
      v[a + 1] -= 9.8 * h
      for (let k = 0; k < 3; k++) p[a + k] += v[a + k] * h
      const floor = this.ground(p[a], p[a + 2]) + r[i]
      if (p[a + 1] < floor) {
        p[a + 1] = floor
        v[a + 1] = v[a + 1] < -0.6 ? -v[a + 1] * 0.42 : 0
        const slow = Math.exp(-0.55 * h)
        const [east, north] = slope(p[a], p[a + 2])
        v[a] = (v[a] - 7 * east * h) * slow; v[a + 2] = (v[a + 2] - 7 * north * h) * slow
      }
      for (const { s } of this.walls.near(p[a], p[a + 2], r[i])) {
        const [cx, cy] = closest(s, p[a], p[a + 2])
        this.bounce(a, p[a] - cx, p[a + 2] - cy, r[i], 0.45)
      }
      if (p[a + 1] < 1.8) this.bounce(a, p[a] - px, p[a + 2] - py, r[i] + this.push, 1.1)
      let speed = Math.hypot(v[a], v[a + 2])
      // Quase parada, a laranja assenta em vez de deslizar para sempre.
      if (speed < 0.12 && p[a + 1] <= floor + 1e-4) { v[a] *= 0.96; v[a + 2] *= 0.96; speed *= 0.96 }
      if (speed > 0.01) this.roll(q, i * 4, v[a + 2] / speed, v[a] / speed, (speed * h) / r[i])
      const key = Math.floor(p[a] / cell) * 73856093 ^ Math.floor(p[a + 1] / cell) * 19349663 ^ Math.floor(p[a + 2] / cell) * 83492791
      const list = grid.get(key)
      if (list) list.push(i)
      else grid.set(key, [i])
    }
    for (let i = 0; i < count; i++) {
      const a = i * 3, gx = Math.floor(p[a] / cell), gy = Math.floor(p[a + 1] / cell), gz = Math.floor(p[a + 2] / cell)
      for (let x = gx - 1; x <= gx + 1; x++) for (let y = gy - 1; y <= gy + 1; y++) for (let z = gz - 1; z <= gz + 1; z++) {
        for (const j of grid.get(x * 73856093 ^ y * 19349663 ^ z * 83492791) ?? []) if (j > i) this.hit(a, j * 3, r[i] + r[j])
      }
    }
  }

  private bounce(a: number, dx: number, dy: number, reach: number, e: number) {
    const { p, v } = this, d = Math.hypot(dx, dy)
    if (d >= reach || d < 1e-6) return
    const nx = dx / d, ny = dy / d, into = v[a] * nx + v[a + 2] * ny
    p[a] += nx * (reach - d); p[a + 2] += ny * (reach - d)
    if (into < 0) { v[a] -= (1 + e) * into * nx; v[a + 2] -= (1 + e) * into * ny }
  }

  private hit(a: number, b: number, reach: number) {
    const { p, v } = this, dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], d2 = dx * dx + dy * dy + dz * dz
    if (d2 >= reach * reach || d2 < 1e-9) return
    const d = Math.sqrt(d2), n = [dx / d, dy / d, dz / d], push = (reach - d) / 2
    let along = 0
    for (let k = 0; k < 3; k++) { p[a + k] -= n[k] * push; p[b + k] += n[k] * push; along += (v[b + k] - v[a + k]) * n[k] }
    if (along < 0) for (let k = 0; k < 3; k++) { v[a + k] += n[k] * along * 0.65; v[b + k] -= n[k] * along * 0.65 }
  }

  /** Gira em torno do eixo horizontal (ax, 0, az) do mundo da cena. */
  private roll(q: Float32Array, i: number, ax: number, az: number, angle: number) {
    // Norte é -z na cena: rolar para leste gira em -z, para norte gira em -x.
    const s = Math.sin(angle / 2), x = -ax * s, z = -az * s, w = Math.cos(angle / 2), [a, b, c, d] = [q[i], q[i + 1], q[i + 2], q[i + 3]]
    const out = [w * a + x * d - z * b, w * b + z * a - x * c, w * c + z * d + x * b, w * d - x * a - z * c], l = Math.hypot(...out)
    for (let k = 0; k < 4; k++) q[i + k] = out[k] / l
  }

  private show() {
    const m = new THREE.Matrix4(), at = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3()
    for (let i = 0; i < this.count; i++) {
      m.compose(at.set(this.p[i * 3], this.p[i * 3 + 1], -this.p[i * 3 + 2]), q.fromArray(this.q, i * 4), s.setScalar(this.r[i]))
      this.mesh.setMatrixAt(i, m)
    }
    this.mesh.count = this.count
    this.mesh.instanceMatrix.needsUpdate = true
  }
  clear() { this.count = this.mesh.count = 0 }
}

/** Lugar dos caixotes: no vão do Mercado, a alguns passos do Seu Nilo. */
export const CRATES: [number, number] = [-268.6, 296.85]
const WOOD = 0xa9794a, DARK = 0x7a5432

/** Caixotes de laranja empilhados: quem esbarra derruba, e elas rolam pelo chão. */
export class Crates {
  readonly group = new THREE.Group()
  readonly oranges: Oranges
  private top = new THREE.Group()
  private fallen = 0
  private way: [number, number] = [0, 1]
  private at: [number, number]

  constructor(at: [number, number], heading: number, walls: Walls, ground: (x: number, y: number) => number) {
    this.at = at
    this.oranges = new Oranges(walls, ground)
    const wood = new THREE.MeshLambertMaterial({ color: WOOD }), dark = new THREE.MeshLambertMaterial({ color: DARK })
    const box = (to: THREE.Group, w: number, h: number, d: number, x: number, y: number, z: number, m = wood) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(x, y, z), m)
      mesh.castShadow = mesh.receiveShadow = true
      to.add(mesh)
    }
    const crate = (to: THREE.Group, y: number) => {
      box(to, 0.7, 0.03, 0.5, 0, y + 0.02, 0, dark)
      for (const s of [-1, 1]) for (const k of [0, 1, 2]) {
        box(to, 0.74, 0.09, 0.025, 0, y + 0.07 + k * 0.12, s * 0.25)
        box(to, 0.025, 0.09, 0.5, s * 0.36, y + 0.07 + k * 0.12, 0)
      }
    }
    crate(this.group, 0)
    crate(this.group, 0.38)
    crate(this.top, 0)
    this.top.position.y = 0.76
    const fruit = new THREE.MeshLambertMaterial({ color: 0xd96a08 }), ball = new THREE.SphereGeometry(0.085, 10, 8)
    const heap = new THREE.InstancedMesh(ball, fruit, 24), m = new THREE.Matrix4()
    for (let i = 0; i < 24; i++) heap.setMatrixAt(i, m.makeTranslation((i % 4 - 1.5) * 0.165, 0.32 + (i > 11 ? 0.1 : 0) + (i % 3) * 0.012, (Math.floor(i / 4) % 3 - 1) * 0.15))
    heap.castShadow = true
    this.top.add(heap)
    this.group.add(this.top)
    this.group.position.set(at[0], ground(...at), -at[1])
    this.group.rotation.y = -heading
  }

  /** Devolve true no instante em que o caixote cai. */
  step(dt: number, x: number, y: number, r: number): boolean {
    const dx = this.at[0] - x, dy = this.at[1] - y, d = Math.hypot(dx, dy) || 1
    const hit = !this.fallen && d < r + 0.42
    if (hit) {
      this.way = [dx / d, dy / d]
      this.oranges.spill(this.at[0] + this.way[0] * 0.5, this.at[1] + this.way[1] * 0.5, ...this.way, this.oranges.max)
      this.top.children[this.top.children.length - 1].visible = false
    }
    if (hit || (this.fallen && this.fallen < 1)) {
      const t = this.fallen = Math.min(1, this.fallen + dt / 0.45)
      // Tomba para longe de quem esbarrou, até o chão.
      const turn = this.group.rotation.y, ax = this.way[0] * Math.cos(turn) + this.way[1] * Math.sin(turn), az = this.way[0] * Math.sin(turn) - this.way[1] * Math.cos(turn)
      this.top.position.set(ax * t * 0.85, 0.76 * (1 - t * t) + 0.36 * t, az * t * 0.85)
      this.top.quaternion.setFromAxisAngle(new THREE.Vector3(az, 0, -ax), t * Math.PI / 2)
    }
    this.oranges.step(dt, x, y, r)
    return hit
  }

  reset() {
    this.fallen = 0
    this.top.position.set(0, 0.76, 0)
    this.top.quaternion.identity()
    this.top.children[this.top.children.length - 1].visible = true
    this.oranges.clear()
  }
}
