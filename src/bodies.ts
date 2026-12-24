/** Corpo rígido simples: uma caixa que tomba, quica e escorrega. x = leste, y = norte, z = altura. */
const G = 9.8, STEP = 1 / 120

export interface Room {
  /** Altura do chão. */
  ground(x: number, y: number): number
  /** Tira um círculo de dentro das paredes; devolve a posição livre. */
  clear(x: number, y: number, r: number): [number, number]
}

export class Body {
  /** Centro de massa, velocidade e giro. */
  p: number[]
  v = [0, 0, 0]
  w = [0, 0, 0]
  /** Orientação: quatérnio x, y, z, w. */
  q: number[]
  asleep = false
  /** Maior batida do último passo, para o som. */
  bump = 0
  private corners: number[][]
  private k2: number
  private still = 0
  private rest = 0
  /** Tempo desde o último empurrão. */
  private awake = 0
  readonly r: number

  /** size: largura (na direção heading), profundidade e altura. */
  constructor(x: number, y: number, z: number, heading: number, size: [number, number, number]) {
    const [w, d, h] = size
    this.p = [x, y, z + h / 2]
    this.q = [0, 0, Math.sin(heading / 2), Math.cos(heading / 2)]
    this.corners = [-1, 1].flatMap((i) => [-1, 1].flatMap((j) => [-1, 1].map((k) => [(i * w) / 2, (j * d) / 2, (k * h) / 2])))
    this.k2 = (w * w + d * d + h * h) / 12
    this.r = Math.min(w, d) / 2
  }

  turn([x, y, z]: number[]): number[] {
    const [a, b, c, w] = this.q
    const tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x)
    return [x + w * tx + b * tz - c * ty, y + w * ty + c * tx - a * tz, z + w * tz + a * ty - b * tx]
  }

  /** Empurrão j (velocidade, já dividida pela massa) aplicado no ponto r, medido do centro. */
  push(j: number[], r: number[]) {
    for (let i = 0; i < 3; i++) this.v[i] += j[i]
    const spin = cross(r, j)
    for (let i = 0; i < 3; i++) this.w[i] += spin[i] / this.k2
    const fast = Math.hypot(...this.w)
    if (fast > 9) this.w = this.w.map((c) => (c * 9) / fast)
    this.asleep = false
    this.still = this.awake = 0
  }

  step(dt: number, room: Room) {
    this.bump = 0
    if (this.asleep) return
    for (this.rest = Math.min(0.1, this.rest + dt); this.rest >= STEP; this.rest -= STEP) this.advance(room)
    // Atravessada em uma dobra do terreno ou encostada na parede, a peça ficaria balançando: depois de um tempo, assenta.
    if ((this.awake += dt) > 4) for (const list of [this.v, this.w]) for (let i = 0; i < 3; i++) list[i] *= Math.exp(-7 * dt)
    this.still = Math.hypot(...this.v) + Math.hypot(...this.w) * 0.3 < (this.awake > 6 ? 0.45 : 0.16) ? this.still + dt : 0
    if (this.still > 0.4) this.asleep = true
  }

  private advance(room: Room) {
    const { p, v, w, q } = this
    v[2] -= G * STEP
    for (let i = 0; i < 3; i++) { p[i] += v[i] * STEP; w[i] *= 0.997 }
    const [a, b, c, d] = q, h = STEP / 2
    q[0] += h * (w[0] * d + w[1] * c - w[2] * b)
    q[1] += h * (w[1] * d + w[2] * a - w[0] * c)
    q[2] += h * (w[2] * d + w[0] * b - w[1] * a)
    q[3] += h * (-w[0] * a - w[1] * b - w[2] * c)
    const size = Math.hypot(...q)
    for (let i = 0; i < 4; i++) q[i] /= size

    // Cada canto encosta no chão que está embaixo dele: em ladeira, a peça se deita na inclinação da rua.
    const low = this.corners.map((corner) => this.turn(corner)).filter((r) => (r[3] = room.ground(p[0] + r[0], p[1] + r[1]) - p[2] - r[2]) > 0)
    let deep = 0
    for (const r of low) {
      deep = Math.max(deep, r[3])
      const u = cross(w, r), at = [v[0] + u[0], v[1] + u[1], v[2] + u[2]]
      if (at[2] >= 0) continue
      this.bump = Math.max(this.bump, -at[2])
      const e = at[2] < -1 ? 0.28 : 0, share = 1 / low.length
      const jn = ((-(1 + e) * at[2]) / (1 + (r[0] * r[0] + r[1] * r[1]) / this.k2)) * (low.length > 1 ? Math.max(share, 0.5) : 1)
      const slide = Math.hypot(at[0], at[1]), most = slide / (1 + (r[2] * r[2]) / this.k2)
      // Atrito de Coulomb: segura até 55% da batida.
      const jt = slide > 1e-5 ? Math.min(0.55 * jn, most) / slide : 0
      const j = [-at[0] * jt, -at[1] * jt, jn], spin = cross(r, j)
      for (let i = 0; i < 3; i++) { v[i] += j[i]; w[i] += spin[i] / this.k2 }
    }
    p[2] += deep * 0.4
    if (low.length > 1) for (let i = 0; i < 3; i++) { w[i] *= 0.985; if (i < 2) v[i] *= 0.995 }

    const [x, y] = room.clear(p[0], p[1], this.r), nx = x - p[0], ny = y - p[1], out = Math.hypot(nx, ny)
    if (out > 1e-6) {
      p[0] = x; p[1] = y
      const into = (v[0] * nx + v[1] * ny) / out
      if (into < 0) { v[0] -= (1.3 * into * nx) / out; v[1] -= (1.3 * into * ny) / out }
    }
  }
}

const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
