import * as THREE from 'three'

// O Pirão, um vira-lata caramelo, feito aqui mesmo: bolas e cápsulas que se fundem, cobertas por uma malha só, com ossos.
// Modelo próprio deste projeto, sem nada de fora. Medidas em metros: x = direita, y = altura, -z = para a frente, patas em y = 0.

type V3 = [number, number, number]
/** Ossos, cada um com o de que sai e o ponto em que gira. e e d: esquerda e direita dele. */
const LEG = (s: 1 | -1, k: string): [string, string, V3][] => [
  [`ombro${k}`, 'peito', [0.07 * s, 0.4, -0.16]], [`braco${k}`, `ombro${k}`, [0.08 * s, 0.265, -0.105]], [`mao${k}`, `braco${k}`, [0.08 * s, 0.085, -0.145]],
  [`coxa${k}`, 'quadril', [0.068 * s, 0.42, 0.2]], [`canela${k}`, `coxa${k}`, [0.088 * s, 0.275, 0.13]], [`pe${k}`, `canela${k}`, [0.085 * s, 0.135, 0.27]],
]
export const OSSOS: [name: string, from: string | null, at: V3][] = [
  ['quadril', null, [0, 0.45, 0.2]], ['peito', 'quadril', [0, 0.46, -0.01]], ['pescoco', 'peito', [0, 0.49, -0.2]], ['cabeca', 'pescoco', [0, 0.65, -0.31]], ['boca', 'cabeca', [0, 0.645, -0.36]],
  ['rabo1', 'quadril', [0, 0.5, 0.285]], ['rabo2', 'rabo1', [0, 0.575, 0.375]], ['rabo3', 'rabo2', [0, 0.665, 0.415]],
  ['orelhae', 'cabeca', [-0.05, 0.722, -0.31]], ['orelhad', 'cabeca', [0.05, 0.722, -0.31]],
  ...LEG(-1, 'e'), ...LEG(1, 'd'),
]
/** Ponta das patas, no corpo parado. */
export const PATAS = { mao: [0.08, 0.02, -0.18] as V3, pe: [0.085, 0.02, 0.215] as V3 }
const bone = new Map(OSSOS.map(([name], i) => [name, i]))

/** Uma parte do corpo: cápsula de a até b, com um raio em cada ponta. soft: quanto se funde com as outras. */
interface Part { a: V3; b: V3; ra: number; rb: number; bone: number; soft: number }
const PARTS: Part[] = []
const part = (name: string, a: V3, ra: number, b: V3 = a, rb = ra, soft = 0.035) => PARTS.push({ a, b, ra, rb, bone: bone.get(name)!, soft })
part('peito', [0, 0.45, -0.125], 0.118, [0, 0.468, 0.02], 0.1)
part('peito', [0, 0.405, -0.185], 0.078)
part('peito', [0, 0.505, -0.13], 0.07, [0, 0.505, 0], 0.07)
part('quadril', [0, 0.475, 0.04], 0.092, [0, 0.475, 0.17], 0.09)
part('quadril', [0, 0.46, 0.2], 0.098)
part('pescoco', [0, 0.475, -0.175], 0.09, [0, 0.635, -0.295], 0.062)
part('cabeca', [0, 0.69, -0.325], 0.068, [0, 0.685, -0.35], 0.062, 0.02)
for (const s of [-1, 1]) part('cabeca', [0.03 * s, 0.66, -0.345], 0.045, [0.018 * s, 0.655, -0.4], 0.03, 0.02)
part('cabeca', [0, 0.668, -0.395], 0.037, [0, 0.655, -0.488], 0.0255, 0.022)
part('boca', [0, 0.632, -0.37], 0.026, [0, 0.626, -0.468], 0.0165, 0.008)
part('rabo1', [0, 0.495, 0.275], 0.034, [0, 0.575, 0.375], 0.031)
part('rabo2', [0, 0.575, 0.375], 0.031, [0, 0.665, 0.415], 0.031)
part('rabo3', [0, 0.665, 0.415], 0.031, [0, 0.745, 0.375], 0.012)
for (const [s, k] of [[-1, 'e'], [1, 'd']] as const) {
  part(`ombro${k}`, [0.055 * s, 0.44, -0.145], 0.066, [0.078 * s, 0.285, -0.11], 0.04)
  part(`braco${k}`, [0.079 * s, 0.27, -0.107], 0.036, [0.08 * s, 0.095, -0.143], 0.0225, 0.02)
  part(`mao${k}`, [0.08 * s, 0.08, -0.146], 0.0235, [0.08 * s, 0.03, -0.165], 0.026, 0.015)
  part(`mao${k}`, [0.08 * s, 0.026, -0.165], 0.026, [0.08 * s, 0.023, -0.19], 0.023, 0.015)
  part(`coxa${k}`, [0.052 * s, 0.435, 0.185], 0.082, [0.084 * s, 0.295, 0.14], 0.05)
  part(`canela${k}`, [0.087 * s, 0.275, 0.135], 0.043, [0.085 * s, 0.145, 0.262], 0.0225, 0.02)
  part(`pe${k}`, [0.085 * s, 0.135, 0.265], 0.0225, [0.085 * s, 0.04, 0.232], 0.0225, 0.015)
  part(`pe${k}`, [0.085 * s, 0.026, 0.225], 0.026, [0.085 * s, 0.023, 0.195], 0.023, 0.015)
}

const away = ({ a, b, ra, rb }: Part, x: number, y: number, z: number) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = dx * dx + dy * dy + dz * dz
  const t = l ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / l)) : 0
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t) - ra - (rb - ra) * t
}
/** Distância até a pele: negativa por dentro. */
function skin(x: number, y: number, z: number, parts = PARTS): number {
  let d = 9
  for (const p of parts) {
    const e = away(p, x, y, z), h = Math.max(0, p.soft - Math.abs(d - e)) / p.soft
    d = Math.min(d, e) - h * h * p.soft * 0.25
  }
  return d
}

const smooth = (from: number, to: number, v: number) => { const t = Math.max(0, Math.min(1, (v - from) / (to - from))); return t * t * (3 - 2 * t) }
const CARAMEL = new THREE.Color(0xad7743), DARK = new THREE.Color(0x7d502b), CREAM = new THREE.Color(0xe2c9a0), MUZZLE = new THREE.Color(0x4b3428)
/** A pelagem: lombo mais escuro, barriga, peito e patas claros, focinho de carvão. */
function coat(out: THREE.Color, x: number, y: number, z: number, down: number, name: string): THREE.Color {
  const grain = 0.93 + 0.14 * Math.abs(Math.sin(x * 91 + z * 57) * Math.sin(y * 83 - z * 39))
  out.copy(CARAMEL)
  if (/quadril|peito|pescoco|rabo/.test(name)) out.lerp(DARK, 0.75 * smooth(0.5, 0.57, y - Math.max(0, -z - 0.2) * 0.9))
  if (/quadril|peito|coxa|ombro/.test(name)) out.lerp(CREAM, 0.85 * smooth(0.35, 0.9, down) * smooth(0.47, 0.38, y))
  if (/peito|pescoco/.test(name)) out.lerp(CREAM, 0.95 * smooth(0.055, 0.03, Math.abs(x)) * smooth(-0.2, -0.25, z) * smooth(0.6, 0.54, y))
  if (/mao|pe[ed]/.test(name)) out.lerp(CREAM, smooth(0.1, 0.05, y))
  if (/rabo3/.test(name)) out.lerp(CREAM, 0.8 * smooth(0.69, 0.73, y))
  if (/cabeca|boca/.test(name)) {
    out.lerp(CREAM, 0.7 * smooth(0.655, 0.63, y) * smooth(-0.43, -0.4, z))
    out.lerp(MUZZLE, 0.85 * smooth(-0.41, -0.455, z + Math.abs(x) * 0.4))
  }
  return out.multiplyScalar(grain)
}

/** Junta os triângulos de várias formas, com cor, ossos e pesos. */
class Mesher {
  position: number[] = []; normal: number[] = []; color: number[] = []; index: number[] = []; bones: number[] = []; weights: number[] = []

  vertex(p: V3, n: V3, c: THREE.Color, bones: number[], weights: number[]) {
    this.position.push(...p); this.normal.push(...n); this.color.push(c.r, c.g, c.b)
    this.bones.push(...bones); this.weights.push(...weights)
    return this.position.length / 3 - 1
  }
  /** Uma peça inteira presa a um osso só. */
  rigid(g: THREE.BufferGeometry, color: number, name: string) {
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), from = this.position.length / 3, c = new THREE.Color(color)
    for (let i = 0; i < p.count; i++) this.vertex([p.getX(i), p.getY(i), p.getZ(i)], [n.getX(i), n.getY(i), n.getZ(i)], c, [bone.get(name)!, 0, 0, 0], [1, 0, 0, 0])
    for (const i of g.index!.array) this.index.push(from + i)
  }
  geometry() {
    const g = new THREE.BufferGeometry()
    for (const [name, list, size] of [['position', this.position, 3], ['normal', this.normal, 3], ['color', this.color, 3], ['skinWeight', this.weights, 4]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(list, size))
    return g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.bones, 4)).setIndex(this.index)
  }
}

/** Cobre o corpo com uma malha: um vértice em cada cubo que a pele atravessa, puxado até ela. */
function hide(m: Mesher, cell: number) {
  const low: V3 = [-0.2, -0.02, -0.55], n = [0.4, 0.82, 1.02].map((s) => Math.ceil(s / cell) + 1), step = [1, n[0], n[0] * n[1]]
  const field = new Float32Array(n[0] * n[1] * n[2]).fill(1), at = (i: number, k: number) => low[k] + i * cell, COARSE = 4
  // Em blocos: longe da pele não há o que medir ponto a ponto, e perto dela só contam as partes vizinhas.
  const blocks = n.map((s) => Math.ceil(s / COARSE)), close: (Part[] | null)[] = [], REACH = cell * COARSE + 0.04
  for (let k = 0; k < n[2]; k += COARSE) for (let j = 0; j < n[1]; j += COARSE) for (let i = 0; i < n[0]; i += COARSE) {
    const half = COARSE / 2, mid: V3 = [at(i + half, 0), at(j + half, 1), at(k + half, 2)], d = skin(...mid), list = Math.abs(d) > REACH ? null : PARTS.filter((p) => away(p, ...mid) < REACH)
    close.push(list)
    if (d > REACH) continue
    for (let c = k; c < Math.min(n[2], k + COARSE); c++) for (let b = j; b < Math.min(n[1], j + COARSE); b++) for (let a = i; a < Math.min(n[0], i + COARSE); a++) field[a + b * step[1] + c * step[2]] = list ? skin(at(a, 0), at(b, 1), at(c, 2), list) : -1
  }
  const made = new Map<number, number>(), tint = new THREE.Color(), E = 0.002
  const slope = (x: number, y: number, z: number, near: Part[]): V3 => {
    const g: V3 = [skin(x + E, y, z, near) - skin(x - E, y, z, near), skin(x, y + E, z, near) - skin(x, y - E, z, near), skin(x, y, z + E, near) - skin(x, y, z - E, near)], l = Math.hypot(...g) || 1
    return [g[0] / l, g[1] / l, g[2] / l]
  }
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    const here = i + j * step[1] + k * step[2]
    let inside = 0, x = 0, y = 0, z = 0, cuts = 0
    for (let c = 0; c < 8; c++) if (field[here + (c & 1) + (c >> 1 & 1) * step[1] + (c >> 2) * step[2]] < 0) inside++
    if (!inside || inside === 8) continue
    for (let c = 0; c < 8; c++) for (let axis = 0; axis < 3; axis++) {
      if (c >> axis & 1) continue
      const p = field[here + (c & 1) + (c >> 1 & 1) * step[1] + (c >> 2) * step[2]], q = field[here + ((c | 1 << axis) & 1) + ((c | 1 << axis) >> 1 & 1) * step[1] + ((c | 1 << axis) >> 2) * step[2]]
      if (p < 0 === q < 0) continue
      const t = p / (p - q)
      x += (c & 1) + (axis === 0 ? t : 0); y += (c >> 1 & 1) + (axis === 1 ? t : 0); z += (c >> 2) + (axis === 2 ? t : 0)
      cuts++
    }
    const p: V3 = [at(i + x / cuts, 0), at(j + y / cuts, 1), at(k + z / cuts, 2)]
    const near = close[Math.floor(i / COARSE) + blocks[0] * (Math.floor(j / COARSE) + blocks[1] * Math.floor(k / COARSE))] ?? PARTS, out = slope(...p, near), d = skin(...p, near)
    for (let a = 0; a < 3; a++) p[a] -= out[a] * d
    const normal = slope(...p, near)
    // Cada ponto segue os ossos das partes que estão perto dele.
    const pull = new Map<number, number>()
    const gaps = near.map((part) => away(part, ...p)), nearest = Math.min(...gaps)
    near.forEach((part, w) => { pull.set(part.bone, Math.max(pull.get(part.bone) ?? 0, Math.exp((nearest - gaps[w]) / 0.014))) })
    const best = [...pull].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = best.reduce((s, [, w]) => s + w, 0)
    while (best.length < 4) best.push([0, 0])
    made.set(here, m.vertex(p, normal, coat(tint, ...p, -normal[1], OSSOS[best[0][0]][0]), best.map(([b]) => b), best.map(([, w]) => w / sum)))
  }
  for (const here of made.keys()) for (let axis = 0; axis < 3; axis++) {
    const u = step[(axis + 1) % 3], v = step[(axis + 2) % 3], a = field[here] < 0, b = field[here + step[axis]] < 0
    if (a === b) continue
    const quad = [here, here - u, here - u - v, here - v].map((c) => made.get(c))
    if (quad.includes(undefined)) continue
    const [p, q, r, s] = (a ? quad : quad.reverse()) as number[]
    m.index.push(p, q, r, p, r, s)
  }
}

/** Orelha que sobe e dobra para a frente: uma folha com os dois lados. */
function ear(m: Mesher, s: 1 | -1, name: string) {
  const line: [V3, number][] = [[[0.042, 0.718, -0.315], 0.042], [[0.064, 0.772, -0.312], 0.039], [[0.08, 0.79, -0.336], 0.033], [[0.092, 0.772, -0.366], 0.022], [[0.097, 0.742, -0.382], 0.005]]
  const across = [0.35, 0.05, -0.93], outer = new THREE.Color(0x7d481f), inner = new THREE.Color(0xc99a72), b = [bone.get(name)!, 0, 0, 0], w = [1, 0, 0, 0]
  const point = (i: number, side: number, up: number): V3 => {
    const [[x, y, z], wide] = line[i], out = 1 - Math.abs(side)
    return [s * (x + across[0] * side * wide + out * 0.009 * up), y + across[1] * side * wide + out * 0.007 * up, z + across[2] * side * wide]
  }
  for (const up of [1, -0.2]) {
    const from = m.position.length / 3
    line.forEach((_, i) => { for (const side of [-1, 0, 1]) m.vertex(point(i, side, up), [s * 0.8 * Math.sign(up), 0.5 * Math.sign(up), 0.2 * side], up > 0 ? outer : inner, b, w) })
    for (let i = 0; i < line.length - 1; i++) for (const k of [0, 1]) {
      const p = from + i * 3 + k, quad = [p, p + 1, p + 4, p, p + 4, p + 3]
      m.index.push(...(s * up > 0 ? quad : quad.reverse()))
    }
  }
}

/** Coleira justa no pescoço, com a medalha pendurada na frente. */
function collar(m: Mesher) {
  const mid: V3 = [0, 0.572, -0.243], along: V3 = [0, 0.8, -0.6], up: V3 = [0, 0.6, 0.8], N = 24, HALF = 0.011, blue = new THREE.Color(0x1f6f8f), b = [bone.get('pescoco')!, 0, 0, 0], w = [1, 0, 0, 0], from = m.position.length / 3
  const out = (a: number, k: number): V3 => {
    const d: V3 = [Math.sin(a), Math.cos(a) * up[1], Math.cos(a) * up[2]], c = mid.map((v, i) => v + along[i] * k) as V3
    let r = 0.03
    while (skin(c[0] + d[0] * r, c[1] + d[1] * r, c[2] + d[2] * r) < 0.006) r += 0.002
    return c.map((v, i) => v + d[i] * r) as V3
  }
  for (let i = 0; i <= N; i++) for (const k of [-HALF, HALF]) { const a = (i / N) * Math.PI * 2; m.vertex(out(a, k), [Math.sin(a), Math.cos(a) * up[1], Math.cos(a) * up[2]], blue, b, w) }
  for (let i = 0; i < N; i++) { const p = from + i * 2; m.index.push(p, p + 2, p + 1, p + 1, p + 2, p + 3) }
  const [x, y, z] = out(Math.PI, 0)
  m.rigid(new THREE.SphereGeometry(1, 8, 6).scale(0.013, 0.015, 0.006).translate(x, y - 0.018, z - 0.004), 0xd9b23a, 'pescoco')
}

/** O bicho inteiro. cell: tamanho dos triângulos, em metros. */
export function corpo(cell: number): THREE.BufferGeometry {
  const m = new Mesher(), ball = (r: V3, at: V3, detail = 10) => new THREE.SphereGeometry(1, detail, Math.ceil(detail * 0.7)).scale(...r).translate(...at)
  hide(m, cell)
  m.rigid(ball([0.0165, 0.0125, 0.013], [0, 0.671, -0.508]), 0x14100f, 'cabeca')
  for (const [s, k] of [[-1, 'e'], [1, 'd']] as const) {
    ear(m, s, `orelha${k}`)
    m.rigid(ball([0.0125, 0.0135, 0.01], [0.034 * s, 0.7, -0.394]), 0x1c0f08, 'cabeca')
    m.rigid(ball([0.0035, 0.0035, 0.003], [0.036 * s, 0.706, -0.4025], 5), 0xffffff, 'cabeca')
  }
  m.rigid(new THREE.BoxGeometry(0.018, 0.004, 0.075).translate(0, 0.644, -0.44), 0xc9606a, 'boca')
  collar(m)
  return m.geometry()
}
