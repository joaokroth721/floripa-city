import * as THREE from 'three'

/** Ponto do modelo: x = direita, y = altura, z = para trás (a frente aponta para -z). */
type V = [number, number, number]
/** Que material é cada face; o shader de actors.ts lê este número. */
export const PART = { matte: 0, paint: 1, glass: 2, lamp: 3, brake: 4, gloss: 5 }
/** Detalhe do modelo: 0 = de perto, 1 = médio, 2 = de longe. */
export type Detail = 0 | 1 | 2
type Look = [number, number]
type Curve = [number, number][]

// O vidro do ônibus é mais claro: o salão é todo envidraçado.
const PANE: Look = [0x3a4b55, PART.glass]
const BLACK: Look = [0x17191c, PART.gloss], TRIM: Look = [0x26282b, PART.matte], DARK: Look = [0x0c0d0f, PART.matte], TYRE: Look = [0x1b1c1e, PART.matte]
const PAINT: Look = [0xffffff, PART.paint], GLASS: Look = [0x11181d, PART.glass], METAL: Look = [0xa9adb2, PART.gloss], CHROME: Look = [0xd5d8dc, PART.gloss]
const LAMP: Look = [0xfff4dc, PART.lamp], BRAKE: Look = [0xb0121c, PART.brake], PLATE: Look = [0xe9eaea, PART.matte], AMBER: Look = [0xd9741c, PART.gloss]

const curve = (line: Curve, z: number) => {
  if (z <= line[0][0]) return line[0][1]
  for (let i = 1; i < line.length; i++) if (z <= line[i][0]) {
    const [a, p] = line[i - 1], [b, q] = line[i]
    return p + ((q - p) * (z - a)) / (b - a)
  }
  return line[line.length - 1][1]
}

/** Monta a malha: cor, material e, nas rodas, o eixo em torno do qual giram. */
class Shell {
  private position: number[] = []; private normal: number[] = []; private color: number[] = []; private part: number[] = []; private spin: number[] = []
  private tint = new THREE.Color()
  /** Eixo das faces seguintes: altura, z e se esterça; altura 0 = não gira. */
  axle: V = [0, 0, 0]

  private corner(p: V, n: V, [, part]: Look, side: number) {
    this.position.push(p[0] * side, p[1], p[2])
    this.normal.push(n[0] * side, n[1], n[2])
    this.color.push(this.tint.r, this.tint.g, this.tint.b)
    this.part.push(part)
    this.spin.push(...this.axle)
  }

  /**
   * Superfície lisa sobre uma grade de pontos. look devolve o material de cada quadrado (null = buraco);
   * out: para que lado ela olha; mirror repete do lado esquerdo.
   */
  grid(rows: V[][], look: (i: number, j: number) => Look | null, out: V, mirror = true) {
    const n = rows[0].length, sum = rows.map((r) => r.map((): V => [0, 0, 0]))
    const cross = (a: V, b: V, c: V): V => {
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
      return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    }
    let facing = 0
    const quads: [number, number, V][] = []
    for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < n; j++) {
      const a = rows[i][j], b = rows[i][j + 1], c = rows[i + 1][j + 1], d = rows[i + 1][j], p = cross(a, b, c), q = cross(a, c, d)
      const f: V = [p[0] + q[0], p[1] + q[1], p[2] + q[2]]
      facing += f[0] * out[0] + f[1] * out[1] + f[2] * out[2]
      quads.push([i, j, f])
      for (const [k, l] of [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]]) for (let e = 0; e < 3; e++) sum[k][l][e] += f[e]
    }
    const flip = facing < 0 ? -1 : 1
    const unit = sum.map((r, i) => r.map((v, j): V => {
      // No plano do meio a normal não pende para nenhum lado, senão aparece uma quina.
      const x = mirror && Math.abs(rows[i][j][0]) < 1e-6 ? 0 : v[0], l = Math.hypot(x, v[1], v[2]) || 1
      return [(x / l) * flip, (v[1] / l) * flip, (v[2] / l) * flip]
    }))
    for (const [i, j, f] of quads) {
      const kind = Math.hypot(...f) > 1e-7 ? look(i, j) : null
      if (!kind) continue
      this.tint.set(kind[0])
      const ring = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]]
      if (flip < 0) ring.reverse()
      for (const side of mirror ? [1, -1] : [1]) for (const k of side > 0 ? [0, 1, 2, 0, 2, 3] : [2, 1, 0, 3, 2, 0]) {
        const [r, c] = ring[k]
        this.corner(rows[r][c], unit[r][c], kind, side)
      }
    }
  }

  /** Placa de quatro cantos; os cantos dizem a ordem, out o lado. */
  quad(a: V, b: V, c: V, d: V, look: Look, out: V, mirror = false) { this.grid([[a, b], [d, c]], () => look, out, mirror) }

  box(w: number, h: number, d: number, x: number, y: number, z: number, look: Look, mirror = false) {
    const at = (i: number, j: number, k: number): V => [x + (w / 2) * i, y + (h / 2) * j, z + (d / 2) * k]
    for (const s of [-1, 1]) {
      this.quad(at(s, -1, -1), at(s, 1, -1), at(s, 1, 1), at(s, -1, 1), look, [s, 0, 0], mirror)
      this.quad(at(-1, s, -1), at(1, s, -1), at(1, s, 1), at(-1, s, 1), look, [0, s, 0], mirror)
      this.quad(at(-1, -1, s), at(1, -1, s), at(1, 1, s), at(-1, 1, s), look, [0, 0, s], mirror)
    }
  }

  /** Roda do lado direito e a do esquerdo. x: face de fora do pneu. */
  wheel(x: number, z: number, r: number, width: number, detail: Detail, truck: boolean, front: boolean) {
    this.axle = [r, z, front ? 1 : 0]
    const n = [20, 10, 8][detail], rim = r * (truck ? 0.58 : 0.68)
    // Do fundo do aro para fora e de volta por cima do pneu: [recuo, raio].
    const lathe = (line: [number, number][], looks: Look[], out: V) => this.grid(line.map(([inset, radius]) => Array.from({ length: n + 1 }, (_, i): V =>
      [x - inset, r + Math.sin((i / n) * Math.PI * 2) * radius, z + Math.cos((i / n) * Math.PI * 2) * radius])), (i) => looks[i], out)
    if (detail === 2) {
      lathe([[0, 0], [0, r]], [TYRE], [1, 0, 0])
      lathe([[-0.012, 0], [-0.012, rim * 0.9]], [METAL], [1, 0, 0])
    } else {
      lathe([[0.015, rim], [0, rim + 0.02], [0.005, r - 0.035], [0.03, r]], [METAL, TYRE, TYRE], [1, 0, 0])
      this.tread(x, z, r, width, n)
      if (detail === 1) lathe([[0.03, 0], [0.02, rim]], [METAL], [1, 0, 0])
      else {
        lathe([[0.07, 0], [0.07, rim * 0.96], [0.015, rim]], [DARK, METAL], [1, 0, 0])
        lathe([[0.008, 0], [0.012, rim * 0.2], [0.07, rim * 0.24]], [CHROME, METAL], [1, 0, 0])
        const spokes = truck ? 8 : 5, wide = truck ? 0.16 : 0.2
        for (let k = 0; k < spokes; k++) {
          const a = (k / spokes) * Math.PI * 2, at = (radius: number, side: number, inset: number): V =>
            [x - inset, r + Math.sin(a) * radius + Math.cos(a) * side, z + Math.cos(a) * radius - Math.sin(a) * side]
          const near = rim * wide, far = rim * wide * 0.75
          this.grid([[at(rim * 0.12, -near, 0.05), at(rim * 0.12, -near * 0.6, 0.014), at(rim * 0.12, near * 0.6, 0.014), at(rim * 0.12, near, 0.05)],
            [at(rim * 0.98, -far, 0.05), at(rim * 0.98, -far * 0.6, 0.014), at(rim * 0.98, far * 0.6, 0.014), at(rim * 0.98, far, 0.05)]], () => METAL, [1, 0, 0])
        }
      }
    }
    this.axle = [0, 0, 0]
  }

  private tread(x: number, z: number, r: number, width: number, n: number) {
    for (let i = 0; i < n; i++) {
      const [a, b] = [i, i + 1].map((k) => (k / n) * Math.PI * 2), at = (t: number, inset: number): V => [x - inset, r + Math.sin(t) * r, z + Math.cos(t) * r]
      this.quad(at(a, 0.03), at(b, 0.03), at(b, width), at(a, width), TYRE, [0, Math.sin((a + b) / 2), Math.cos((a + b) / 2)], true)
    }
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    const set = (name: string, list: number[], size: number) => g.setAttribute(name, new THREE.Float32BufferAttribute(list, size))
    set('position', this.position, 3); set('normal', this.normal, 3); set('color', this.color, 3); set('aPart', this.part, 1); set('aAxle', this.spin, 3)
    return g
  }
}

interface Hull { top: Curve; half: Curve; low: number; wheels: [number, number]; r: number; rows: (low: number, top: number, half: number) => [number, number][] }

/** Casco varrido da frente para trás, com as caixas de roda recortadas. */
class Body {
  readonly front: number; readonly back: number
  private hull: Hull; private arch: number

  constructor(hull: Hull) {
    this.hull = hull
    this.front = hull.top[0][0]
    this.back = hull.top[hull.top.length - 1][0]
    this.arch = hull.r * 1.17
  }
  private low(z: number, cut: boolean) {
    let y = this.hull.low
    if (cut) for (const w of this.hull.wheels) {
      const d = Math.abs(z - w)
      if (d < this.arch) y = Math.max(y, this.hull.r + Math.sqrt(this.arch ** 2 - d ** 2))
    }
    return y
  }
  private section(z: number, cut: boolean) { return this.hull.rows(this.low(z, cut), curve(this.hull.top, z), curve(this.hull.half, z)) }
  /** Meia largura do casco inteiro em z, na altura h; negativa fora dele. */
  width(z: number, h: number): number {
    const line = this.section(z, false)
    if (h < line[0][1] || h > line[line.length - 1][1]) return -1
    for (let i = 1; i < line.length; i++) if (h <= line[i][1]) {
      const [x0, y0] = line[i - 1], [x1, y1] = line[i]
      return y1 - y0 < 1e-6 ? x1 : x0 + ((x1 - x0) * (h - y0)) / (y1 - y0)
    }
    return -1
  }
  /** Onde a frente (end = -1) ou a traseira (1) chega à lateral x, na altura h. */
  private reach(x: number, h: number, end: number): number {
    const from = end < 0 ? this.front : this.back
    for (let t = 0; t < 1; t += 0.005) if (this.width(from - end * t, h) >= Math.abs(x)) return from - end * t
    return from - end
  }
  build(s: Shell, detail: Detail, look: (z: number, row: number) => Look | null, extra: number[] = [], keep = [0, 1, 2, 3, 4, 5, 6, 7]) {
    // keep: que linhas da seção entram; a de longe usa poucas.
    const { top, half, wheels } = this.hull, steps = [9, 5, 0][detail], stops = new Set([...(detail < 2 ? top : top.filter((_, i) => i % 2 === 0 || i === top.length - 1)), ...(detail < 2 ? half : [])].map((p) => p[0]))
    for (const z of extra) stops.add(z)
    for (const w of wheels) for (let i = 0; i <= steps && steps; i++) stops.add(w - this.arch * Math.cos((i / steps) * Math.PI))
    const zs = [...stops].filter((z) => z >= this.front && z <= this.back).sort((a, b) => a - b).filter((z, i, all) => !i || z - all[i - 1] > 0.004)
    const rows = zs.map((z) => this.section(z, detail < 2)).map((line, i) => keep.map((k): V => [line[k][0], line[k][1], zs[i]]))
    s.grid(rows, (i, j) => look((zs[i] + zs[i + 1]) / 2, keep[j]), [1, 0.5, 0])
    for (const [ring, end, z] of [[rows[0], -1, zs[0] + 0.02], [rows[rows.length - 1], 1, zs[zs.length - 1] - 0.02]] as const)
      s.grid([ring.map((p): V => [...p]), ring.map(([, y, d]): V => [0, y, d])], (_, j) => look(z, keep[j]), [0, 0, end])
  }
  /** Adesivo que acompanha a frente ou a traseira; cantos em (x, altura), do meio para fora, de baixo para cima. */
  face(s: Shell, end: number, [a, b, c, d]: [number, number][], look: Look, nx = 3, mirror = true, lift = 0.012) {
    const rows = Array.from({ length: nx + 1 }, (_, i) => [0, 0.5, 1].map((v): V => {
      const u = i / nx, x = (a[0] + (b[0] - a[0]) * u) * (1 - v) + (d[0] + (c[0] - d[0]) * u) * v, y = (a[1] + (b[1] - a[1]) * u) * (1 - v) + (d[1] + (c[1] - d[1]) * u) * v
      return [x + Math.sign(x) * lift * 0.4 * Number(mirror), y, this.reach(x, y, end) + end * lift]
    }))
    s.grid(rows, () => look, [0, 0, end], mirror)
  }
  /** Adesivo na lateral; cantos em (z, altura). */
  side(s: Shell, [a, b, c, d]: [number, number][], look: Look, nz = 1, sides: 0 | 1 | -1 = 0, lift = 0.008, tall = [0, 0.5, 1]) {
    const rows = Array.from({ length: nz + 1 }, (_, i) => tall.map((v): V => {
      const u = i / nz, z = (a[0] + (b[0] - a[0]) * u) * (1 - v) + (d[0] + (c[0] - d[0]) * u) * v, y = (a[1] + (b[1] - a[1]) * u) * (1 - v) + (d[1] + (c[1] - d[1]) * u) * v
      return [(this.width(z, y) + lift) * (sides || 1), y, z]
    }))
    s.grid(rows, () => look, [sides || 1, 0, 0], sides === 0)
  }
  /** Fundo escuro: fecha as caixas de roda por dentro. */
  floor(s: Shell, high: number) {
    const w = curve(this.hull.half, 0) * 0.72
    const [a, b] = this.hull.wheels, reach = this.arch + 0.02
    s.box(w * 2, high - this.hull.low, b - a + reach * 2, 0, (high + this.hull.low) / 2 + 0.01, (a + b) / 2, DARK)
  }
}

interface CarShape {
  top: Curve; half: Curve; low: number; wheels: [number, number]; r: number
  /** Linha do teto: base do para-brisa, teto e base do vidro de trás. */
  roof: Curve
  /** Meia largura da cabine embaixo e em cima. */
  cabin: [number, number]
  /** Colunas: onde a de trás começa e a do meio. */
  rear: number; pillar: number
  kind: 'hatch' | 'sedan' | 'suv' | 'pickup'; taxi?: boolean
}

const HATCH: CarShape = {
  kind: 'hatch', low: 0.22, wheels: [-1.24, 1.26], r: 0.315, cabin: [0.79, 0.58], rear: 1.2, pillar: 0.3,
  top: [[-1.99, 0.58], [-1.94, 0.68], [-1.82, 0.76], [-1.5, 0.85], [-1.02, 0.93], [-0.4, 0.94], [0.6, 0.96], [1.5, 0.99], [1.84, 0.98], [1.94, 0.92], [2, 0.8]],
  half: [[-1.99, 0.58], [-1.94, 0.71], [-1.82, 0.8], [-1.55, 0.855], [-0.8, 0.87], [0.8, 0.875], [1.5, 0.86], [1.82, 0.81], [1.94, 0.74], [2, 0.64]],
  roof: [[-1.06, 0.92], [-0.64, 1.2], [-0.25, 1.41], [0.1, 1.475], [0.6, 1.49], [1.1, 1.46], [1.48, 1.39], [1.7, 1.17], [1.86, 0.97]],
}
const SEDAN: CarShape = {
  kind: 'sedan', low: 0.21, wheels: [-1.3, 1.26], r: 0.32, cabin: [0.79, 0.57], rear: 0.92, pillar: 0.22,
  top: [[-2.1, 0.57], [-2.05, 0.67], [-1.92, 0.75], [-1.55, 0.84], [-1.1, 0.91], [-0.4, 0.93], [0.6, 0.95], [1.3, 1.0], [1.85, 1.02], [2.02, 0.97], [2.1, 0.8]],
  half: [[-2.1, 0.58], [-2.05, 0.71], [-1.92, 0.8], [-1.6, 0.86], [-0.8, 0.875], [0.8, 0.88], [1.6, 0.86], [1.92, 0.81], [2.04, 0.74], [2.1, 0.64]],
  roof: [[-1.14, 0.9], [-0.7, 1.18], [-0.28, 1.39], [0.05, 1.45], [0.45, 1.46], [0.85, 1.4], [1.2, 1.22], [1.56, 1.0]],
}
const SUV: CarShape = {
  kind: 'suv', low: 0.27, wheels: [-1.3, 1.29], r: 0.36, cabin: [0.82, 0.64], rear: 1.32, pillar: 0.3,
  top: [[-2.06, 0.72], [-2.02, 0.86], [-1.9, 0.94], [-1.55, 1.0], [-1.0, 1.05], [-0.4, 1.06], [0.6, 1.08], [1.5, 1.11], [1.9, 1.1], [2, 1.02], [2.06, 0.86]],
  half: [[-2.06, 0.64], [-2.02, 0.77], [-1.9, 0.85], [-1.6, 0.89], [-0.8, 0.9], [0.8, 0.9], [1.6, 0.89], [1.88, 0.85], [2, 0.78], [2.06, 0.68]],
  roof: [[-1.0, 1.04], [-0.62, 1.3], [-0.26, 1.53], [0.1, 1.61], [0.7, 1.63], [1.2, 1.61], [1.62, 1.54], [1.8, 1.32], [1.94, 1.08]],
}
const PICKUP: CarShape = {
  kind: 'pickup', low: 0.27, wheels: [-1.36, 1.3], r: 0.345, cabin: [0.8, 0.61], rear: 0.52, pillar: -0.02,
  top: [[-2.12, 0.66], [-2.08, 0.79], [-1.95, 0.87], [-1.6, 0.94], [-1.1, 1.0], [-0.4, 1.01], [0.6, 1.02], [0.9, 1.06], [2.0, 1.07], [2.08, 1.04], [2.12, 0.98]],
  half: [[-2.12, 0.62], [-2.08, 0.75], [-1.95, 0.83], [-1.65, 0.875], [-0.8, 0.885], [0.8, 0.885], [1.7, 0.88], [2.0, 0.86], [2.08, 0.82], [2.12, 0.76]],
  roof: [[-1.12, 0.99], [-0.76, 1.23], [-0.4, 1.46], [-0.1, 1.53], [0.25, 1.54], [0.55, 1.51], [0.68, 1.3], [0.78, 1.03]],
}

function car(shape: CarShape, detail: Detail): THREE.BufferGeometry {
  const s = new Shell(), { top, roof, cabin, rear, pillar, kind, r, wheels } = shape, tough = kind === 'suv' || kind === 'pickup'
  const body = new Body({
    ...shape,
    rows: (low, high, w) => {
      const h = high - low, skirt = Math.min(0.09, h * 0.2)
      return [[w - 0.045, low], [w - 0.008, low + skirt], [w, low + h * 0.5], [w - 0.012, high - Math.min(0.12, h * 0.3)], [w - 0.035, high - Math.min(0.055, h * 0.15)], [w - 0.1, high - 0.006], [w * 0.5, high + 0.014], [0, high + 0.022]]
    },
  })
  body.build(s, detail, (_, row) => row === 0 ? TRIM : PAINT, [], detail < 2 ? undefined : [0, 1, 4, 7])
  if (detail < 2) body.floor(s, r * 2.17)

  // Cabine: a mesma varredura, com vidro onde a face é janela.
  const base = roof[0][0], end = roof[roof.length - 1][0], open = roof.findIndex(([, h], i) => i > 1 && h - roof[i - 1][1] < 0.1), close = roof.length - 3
  const tail = roof[close][0], stops = roof.map((p) => p[0])
  if (detail < 2) stops.push(pillar - 0.045, pillar + 0.045, rear)
  stops.sort((a, b) => a - b)
  const rows = stops.map((z) => {
    const b = curve(top, z) - 0.03, h = Math.max(b + 0.001, curve(roof, z)), H = h - b
    // As pontas da cabine são mais estreitas: o para-brisa é curvo.
    const pinch = 1 - 0.1 * Math.max(0, (base + 0.45 - z) / 0.45, (z - end + 0.4) / 0.4) ** 2
    const w = cabin[0] * pinch, t = w + (cabin[1] - cabin[0]) * Math.min(1, H / 0.55)
    const at = (y: number, x: number): V => [x, y, z], lean = (y: number) => w + ((t - w) * (y - b)) / H, eave = h - Math.min(0.085, H * 0.3)
    return [at(b, w), at(b + Math.min(0.05, H * 0.2), lean(b + Math.min(0.05, H * 0.2)) + 0.004), at(eave, lean(eave) + 0.004), at(h - Math.min(0.03, H * 0.12), t - 0.02), at(h, t - 0.075), at(h + 0.016 * Math.min(1, H * 3), t * 0.5), at(h + 0.022 * Math.min(1, H * 3), 0)]
  })
  const windscreen = roof[open][0], keep = detail < 2 ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 4, 6]
  s.grid(rows.map((row) => keep.map((k) => row[k])), (i, column) => {
    const j = keep[column]
    const z = (stops[i] + stops[i + 1]) / 2
    if (j >= 4) return z < windscreen || z > tail ? GLASS : PAINT
    if (j >= 2) return PAINT
    if (j === 0) return z > rear ? PAINT : BLACK
    return z > rear ? PAINT : detail < 2 && Math.abs(z - pillar) < 0.05 ? BLACK : GLASS
  }, [1, 0.5, 0])

  for (const [i, z] of wheels.entries()) s.wheel(curve(shape.half, z) - (detail === 2 ? -0.01 : 0.012), z, r, 0.2, detail, false, i === 0)

  // Frente e traseira.
  const lamp = curve(top, body.front + 0.06), stern = curve(top, body.back - 0.1), nx = detail ? 2 : 5
  const eye = lamp - 0.075
  if (detail === 2) {
    body.face(s, -1, [[0.4, eye - 0.04], [0.68, eye - 0.02], [0.68, eye + 0.06], [0.4, eye + 0.03]], LAMP, 1)
    body.face(s, 1, [[0.42, stern - 0.2], [0.7, stern - 0.18], [0.7, stern - 0.05], [0.42, stern - 0.08]], BRAKE, 1)
    if (shape.taxi) s.box(0.5, 0.13, 0.16, 0, curve(roof, 0.2) + 0.08, 0.2, [0xf4c430, PART.gloss])
    return s.geometry()
  }
  body.face(s, -1, [[0.37, eye - 0.055], [0.775, eye - 0.02], [0.79, eye + 0.055], [0.4, eye + 0.015]], BLACK, nx, true, 0.008)
  body.face(s, -1, [[0.41, eye - 0.035], [0.745, eye - 0.005], [0.755, eye + 0.04], [0.43, eye + 0.004]], LAMP, nx)
  // Grade entre os faróis e tomada de ar no para-choque.
  body.face(s, -1, [[0, eye - 0.065], [0.355, eye - 0.055], [0.38, eye + 0.012], [0, eye + 0.018]], BLACK, nx, true, 0.007)
  const intake = shape.low + (tough ? 0.1 : 0.07)
  body.face(s, -1, [[0, intake], [0.5, intake], [0.42, intake + 0.12], [0, intake + 0.12]], DARK, nx, true, 0.007)
  if (kind === 'pickup') body.face(s, 1, [[0.58, 0.6], [0.745, 0.6], [0.745, stern - 0.1], [0.61, stern - 0.1]], BRAKE, nx)
  else if (kind === 'sedan') body.face(s, 1, [[0.3, stern - 0.21], [0.74, stern - 0.2], [0.74, stern - 0.1], [0.42, stern - 0.105]], BRAKE, nx)
  else body.face(s, 1, [[0.48, stern - 0.27], [0.735, stern - 0.25], [0.735, stern - 0.1], [0.54, stern - 0.115]], BRAKE, nx)
  body.face(s, 1, [[0, shape.low + 0.03], [0.66, shape.low + 0.03], [0.6, shape.low + 0.14], [0, shape.low + 0.14]], TRIM, nx, true, 0.008)
  // Placas no padrão Mercosul: faixa azul em cima.
  for (const [e, y] of [[-1, intake + 0.16], [1, kind === 'sedan' ? stern - 0.18 : 0.55]]) {
    const tab = (x: number, a: number, b: number, look: Look, lift: number) => body.face(s, e, [[0, y + a], [x, y + a], [x, y + b], [0, y + b]], look, 1, true, lift)
    tab(0.2, -0.065, 0.065, PLATE, 0.022)
    tab(0.2, 0.035, 0.065, [0x1d3f94, PART.matte], 0.026)
    if (!detail) for (let k = 0; k < 4; k++) body.face(s, e, [[0.025 + k * 0.042, y - 0.045], [0.052 + k * 0.042, y - 0.045], [0.052 + k * 0.042, y + 0.02], [0.025 + k * 0.042, y + 0.02]], TRIM, 1, true, 0.027)
  }

  // Espelhos.
  const mz = base + 0.42, my = curve(top, mz) + 0.07
  s.box(0.17, 0.12, 0.09, cabin[0] + 0.13, my + 0.02, mz, tough ? BLACK : PAINT, true)
  s.quad([cabin[0] + 0.06, my - 0.03, mz + 0.05], [cabin[0] + 0.2, my - 0.03, mz + 0.05], [cabin[0] + 0.2, my + 0.07, mz + 0.05], [cabin[0] + 0.06, my + 0.07, mz + 0.05], GLASS, [0, 0, 1], true)

  if (tough) for (const w of wheels) { // moldura preta das caixas de roda
    const n = detail ? 6 : 10, R = r * 1.17
    s.grid(Array.from({ length: n + 1 }, (_, i) => [0, 0.065].map((e): V => {
      const a = (i / n) * Math.PI, y = r + Math.sin(a) * (R + e), z = w - Math.cos(a) * (R + e)
      return [Math.max(0.6, body.width(z, y)) + 0.012, y, z]
    })), () => TRIM, [1, 0, 0])
  }
  if (shape.taxi) {
    s.box(0.52, 0.13, 0.16, 0, curve(roof, 0.2) + 0.09, 0.2, [0xf4c430, PART.gloss])
    s.box(0.56, 0.03, 0.2, 0, curve(roof, 0.2) + 0.03, 0.2, BLACK)
  }
  if (kind === 'suv') s.box(0.035, 0.05, 1.25, cabin[1] - 0.09, 1.635, 0.62, METAL, true)
  if (kind === 'pickup') { // caçamba com capota marítima
    const z0 = 0.86, z1 = 2.02, y = 1.105
    s.quad([0.74, y, z0], [-0.74, y, z0], [-0.74, y, z1], [0.74, y, z1], TRIM, [0, 1, 0])
    for (const z of [z0, z1]) s.box(1.5, 0.05, 0.04, 0, y - 0.015, z, BLACK)
    s.box(0.04, 0.05, z1 - z0, 0.74, y - 0.015, (z0 + z1) / 2, BLACK, true)
  }
  if (detail) return s.geometry()

  // Só de perto: vincos das portas, maçanetas, piscas, limpadores, antena e escapamento.
  const sill = shape.low + 0.13, first = base + 0.36, last = Math.min(rear - 0.05, wheels[1] - r * 1.17 + 0.12)
  const seams = [first, pillar, ...(kind === 'pickup' ? [rear + 0.04] : [last])]
  for (const z of seams) {
    const y = Math.max(sill, ...wheels.map((w) => Math.abs(z - w) < r * 1.25 ? r + Math.sqrt((r * 1.25) ** 2 - (z - w) ** 2) : 0))
    body.side(s, [[z, y], [z + 0.013, y], [z + 0.013, curve(top, z) - 0.05], [z, curve(top, z) - 0.05]], DARK, 1, 0, 0.007, [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.88, 1])
  }
  for (const z of seams.slice(1)) {
    const y = curve(top, z) - 0.15
    body.side(s, [[z - 0.24, y], [z - 0.07, y], [z - 0.07, y + 0.032], [z - 0.24, y + 0.032]], tough ? BLACK : PAINT, 1, 0, 0.026)
    body.side(s, [[z - 0.25, y - 0.012], [z - 0.06, y - 0.012], [z - 0.06, y + 0.004], [z - 0.25, y + 0.004]], DARK, 1, 0, 0.006)
  }
  const hood = first - 0.32
  body.side(s, [[hood, 0.66], [hood + 0.07, 0.66], [hood + 0.06, 0.69], [hood + 0.01, 0.69]], AMBER, 1)
  body.face(s, -1, [[0.56, intake + 0.04], [0.65, intake + 0.04], [0.65, intake + 0.1], [0.56, intake + 0.1]], LAMP, 1)
  if (kind !== 'pickup') body.face(s, 1, [[0, stern - 0.045], [0.6, stern - 0.045], [0.6, stern - 0.038], [0, stern - 0.038]], DARK, nx, true, 0.004)
  for (const x of [-0.34, 0.2]) { // limpadores deitados na base do para-brisa
    const at = (dx: number, z: number): V => [x + dx, curve(roof, z) + 0.035, z]
    s.quad(at(-0.2, base + 0.09), at(0.22, base + 0.15), at(0.22, base + 0.17), at(-0.2, base + 0.11), DARK, [0, 1, -1])
  }
  if (kind === 'hatch') s.box(0.014, 0.17, 0.014, 0, 1.55, 1.05, DARK)
  s.box(0.06, 0.05, 0.14, -0.5, shape.low + 0.03, body.back - 0.05, METAL)
  return s.geometry()
}

/** Letras de painel eletrônico, cinco linhas de três pontos. */
const DOTS: Record<string, string> = { T: '111010010010010', I: '111010010010111', C: '111100100100111', E: '111100110100111', N: '110101101101101' }
const WHITE: Look = [0xf3f4f3, PART.gloss], BLUE: Look = [0x1567c4, PART.gloss], SKY: Look = [0x49a7e6, PART.gloss], YELLOW: Look = [0xf2bd1d, PART.gloss], LED: Look = [0xfff0c8, PART.lamp]

/** Urbano de piso alto. executive: os amarelinhos, só com a porta da frente. */
function bus(executive: boolean, detail: Detail): THREE.BufferGeometry {
  const s = new Shell(), upper = executive ? YELLOW : WHITE, skirt = executive ? YELLOW : BLUE, tail = executive ? YELLOW : BLUE
  const levels = [0.34, 0.95, 1.42, 2.5]
  const body = new Body({
    low: levels[0], wheels: [-2.65, 2.75], r: 0.48,
    top: [[-5.2, 2.72], [-5.14, 2.92], [-4.98, 3.03], [-4.6, 3.08], [4.8, 3.08], [5.06, 3.02], [5.18, 2.9], [5.2, 2.74]],
    half: [[-5.2, 1.02], [-5.14, 1.14], [-5, 1.21], [-4.7, 1.24], [4.8, 1.24], [5.05, 1.2], [5.16, 1.13], [5.2, 1.02]],
    rows: (low, high, w) => [[w - 0.02, low], [w, Math.max(low + 0.01, levels[1])], [w, Math.max(low + 0.02, levels[2])], [w - 0.035, levels[3]], [w - 0.06, high - 0.2], [w - 0.13, high - 0.08], [w - 0.32, high - 0.01], [0, high + 0.03]],
  })
  const from = -4.35, pane = 1.28, count = 7, stops: number[] = [3.4]
  if (detail < 2) for (let i = 0; i <= count; i++) stops.push(from + i * pane - 0.035, from + i * pane + 0.035)
  body.build(s, detail, (z, row) => {
    if (row === 0) return skirt
    if (row === 1) return z > 3.4 ? tail : upper
    if (row === 2) {
      if (z < -4.9 || z > from + count * pane) return z > 0 ? tail : BLACK
      const k = (z - from) / pane
      return detail < 2 && Math.abs(k - Math.round(k)) * pane < 0.036 ? BLACK : PANE
    }
    return z > 4.7 ? tail : row === 3 && !executive ? BLACK : upper
  }, stops)
  body.floor(s, 1.1)
  for (const [i, z] of [-2.65, 2.75].entries()) s.wheel(detail === 2 ? 1.25 : 1.215, z, 0.48, 0.28, detail, true, i === 0)

  const n = detail ? 3 : 6
  // Máscara preta com para-brisa, letreiro e faróis.
  body.face(s, -1, [[0, 1.12], [1.14, 1.2], [1.14, 2.81], [0, 2.84]], BLACK, n, true, 0.01)
  body.face(s, -1, [[0, 1.32], [1.08, 1.36], [1.1, 2.4], [0, 2.44]], PANE, n, true, 0.02)
  body.face(s, -1, [[0.72, 0.8], [1.12, 0.88], [1.13, 1.04], [0.78, 0.94]], BLACK, n, true, 0.012)
  body.face(s, -1, [[0.78, 0.835], [1.08, 0.9], [1.09, 1.01], [0.83, 0.93]], LAMP, n, true, 0.02)
  body.face(s, 1, [[0.88, 1.0], [1.09, 1.0], [1.09, 1.5], [0.88, 1.5]], BRAKE, 2, true, 0.012)
  body.face(s, 1, [[0, 1.75], [0.95, 1.75], [0.93, 2.55], [0, 2.58]], PANE, n, true, 0.012)
  if (!executive) { // o azul da traseira avança em diagonal, com um filete claro
    body.side(s, [[1.95, 0.95], [3.42, 0.95], [3.42, 1.42], [2.35, 1.42]], BLUE, 1, 0, 0.006)
    body.side(s, [[1.8, 0.95], [1.95, 0.95], [2.35, 1.42], [2.2, 1.42]], SKY, 1, 0, 0.007)
  }
  // Ar-condicionado e escotilhas.
  s.box(1.5, 0.2, 1.9, 0, 3.17, -2.6, upper)
  s.box(1.3, 0.1, 1.2, 0, 3.13, 1.1, upper)
  if (detail === 2) return s.geometry()

  body.face(s, -1, [[0, 2.52], [0.92, 2.52], [0.9, 2.78], [0, 2.8]], DARK, n, true, 0.018)
  if (executive) for (const y of [1.08, 1.22]) body.side(s, [[-4.6, y], [4.7, y], [4.7, y + 0.05], [-4.6, y + 0.05]], [0x22509a, PART.gloss], 24, 0, 0.004)
  else body.side(s, [[-4.6, 0.96], [1.82, 0.96], [1.86, 1.01], [-4.6, 1.01]], SKY, 16, 0, 0.004)
  // As portas ficam do lado da calçada.
  for (const z of executive ? [-4.25] : [-4.25, 0.1]) {
    body.side(s, [[z - 0.56, 0.4], [z + 0.56, 0.4], [z + 0.56, 2.5], [z - 0.56, 2.5]], BLACK, 2, 1, 0.012)
    for (const k of [-0.27, 0.27]) body.side(s, [[z + k - 0.22, 0.52], [z + k + 0.22, 0.52], [z + k + 0.22, 2.4], [z + k - 0.22, 2.4]], PANE, 1, 1, 0.02)
  }
  for (const [e, y] of [[-1, 0.62], [1, 0.78]]) body.face(s, e, [[0, y - 0.065], [0.2, y - 0.065], [0.2, y + 0.065], [0, y + 0.065]], PLATE, 1, true, 0.02)
  s.box(0.1, 0.42, 0.16, 1.36, 2.05, -5.22, BLACK, true)
  s.box(0.2, 0.04, 0.04, 1.26, 2.28, -5.16, BLACK, true)
  if (detail) return s.geometry()

  // Só de perto: letreiro do terminal central, caixilhos, grade, limpadores e luzes de posição.
  const word = 'TICEN', dot = 0.042
  // De quem olha de frente para o ônibus, a esquerda é +x.
  ;[...word].forEach((letter, l) => [...DOTS[letter]].forEach((on, i) => {
    if (on === '0') return
    const x = (word.length * 2 - 0.5) * dot - (l * 4 + (i % 3)) * dot, y = 2.745 - Math.floor(i / 3) * dot
    body.face(s, -1, [[x - 0.017, y - 0.017], [x + 0.017, y - 0.017], [x + 0.017, y + 0.017], [x - 0.017, y + 0.017]], LED, 1, false, 0.024)
  }))
  body.face(s, -1, [[0, 1.2], [0.012, 1.2], [0.012, 2.44], [0, 2.44]], BLACK, 1, true, 0.024)
  for (const y of [0.9, 0.97, 1.04]) body.face(s, -1, [[0, y], [0.62, y], [0.64, y + 0.035], [0, y + 0.035]], DARK, 3, true, 0.012)
  for (const y of [1.24, 1.32, 1.4]) body.face(s, 1, [[0, y], [0.6, y], [0.6, y + 0.03], [0, y + 0.03]], DARK, 2, true, 0.01)
  for (let i = 0; i < count; i++) {
    const a = from + i * pane + 0.05, b = a + pane - 0.1
    body.side(s, [[a, 2.12], [b, 2.12], [b, 2.145], [a, 2.145]], BLACK, 1, 0, 0.006)
  }
  for (const z of [-3.6, -1.5, 0.9, 1.9, 4.2]) {
    body.side(s, [[z, 0.8], [z + 0.09, 0.8], [z + 0.09, 0.84], [z, 0.84]], AMBER, 1, 0, 0.012)
    body.side(s, [[z + 0.3, 0.4], [z + 0.312, 0.4], [z + 0.312, 0.93], [z + 0.3, 0.93]], DARK, 1, 0, 0.004)
  }
  for (const k of [-0.75, 0.15]) body.face(s, -1, [[k, 1.36], [k + 0.03, 1.36], [k + 0.42, 1.92], [k + 0.4, 1.92]], DARK, 2, false, 0.032)
  return s.geometry()
}

/** Tipos de veículo e o tamanho deles, para a sombra no chão. */
export const MODELS = [
  { build: (d: Detail) => car(HATCH, d), size: [1.8, 4] },
  { build: (d: Detail) => car(SEDAN, d), size: [1.8, 4.2] },
  { build: (d: Detail) => car(SUV, d), size: [1.85, 4.1] },
  { build: (d: Detail) => car(PICKUP, d), size: [1.8, 4.2] },
  { build: (d: Detail) => car({ ...SEDAN, taxi: true }, d), size: [1.8, 4.2] },
  { build: (d: Detail) => bus(false, d), size: [2.5, 10.4] },
  { build: (d: Detail) => bus(true, d), size: [2.5, 10.4] },
]
const TAXI = 4, BUS = 5, STREET = [0, 2, 1, 0, 3, 0, 2, 1, 0, TAXI, 2]

// Nas ruas de Santa Catarina quase tudo é branco, prata, cinza ou preto; as cores vivas são exceção.
const PAINTS = [0xf0f1ef, 0xb4b9be, 0x3c4045, 0xf0f1ef, 0x9b1c1f, 0x14161a, 0x83898f, 0xe9eae8, 0x1f4b80, 0xb4b9be, 0x5b6066, 0xeceae2, 0x6d1a20].map((c) => new THREE.Color(c))

type Any = { look: number; bus?: boolean; taxi?: boolean; leg?: unknown }
/** Modelo de um veículo, sempre o mesmo para o mesmo look. Fora do trânsito e do ponto, táxi vira sedã. */
export function modelOf(v: Any): number {
  if (v.bus) return BUS + Number((v.look >> 3) % 4 === 3)
  if (v.taxi) return TAXI
  const id = STREET[v.look % STREET.length]
  return id === TAXI && !v.leg ? 1 : id
}
export const paintOf = (v: Any) => PAINTS[v.bus || modelOf(v) === TAXI ? 0 : v.look % PAINTS.length]
