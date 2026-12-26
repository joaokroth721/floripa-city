import * as THREE from 'three'
import { BULB, paintMaterial } from './glow.ts'
import { type Passage, CLEAR, CUT, OPEN, PARAPET, RETAINING, ROOF, type Section, STAIRS, TUNNEL } from './passages.ts'
import { height } from './relief.ts'
import { once } from './shared.ts'
import { type P3, Solid } from './solid.ts'
import type { Point } from './types.ts'

const CONCRETE = 0xb9b2a8, SIDE = 0xa8a198, UNDER = 0x8f8982, STONE = 0x9c9488, TAR = 0x5b595b, SLAB = 0xc6beb0, STEEL = 0x8b9499, WHITE = 0xe9e6df
/** O piso fica um pouco acima do asfalto da rua: na ponta os dois se sobrepõem sem piscar. */
const LIFT = 0.085

/** Ponto da seção a t metros da borda esquerda. */
const across = ([lx, ly, rx, ry]: Section, t: number): Point => {
  const k = t / Math.hypot(rx - lx, ry - ly)
  return [lx + (rx - lx) * k, ly + (ry - ly) * k]
}
const wide = ([lx, ly, rx, ry]: Section) => Math.hypot(rx - lx, ry - ly)

/** Faixa de piso entre duas seções, de a a b metros da borda esquerda (b negativo conta da direita). */
function strip(s: Solid, from: Section, to: Section, a: number, b: number, up: number, color: number) {
  const at = (section: Section, t: number): P3 => [...across(section, t < 0 ? wide(section) + t : t), section[4] + up]
  // Sentido anti-horário visto de cima: a esquerda vem por último.
  s.face([at(from, a), at(from, b), at(to, b), at(to, a)], color)
}

/** Pisos com a textura das ruas; o resto da passagem é pintura lisa. */
interface Floors { tar: Solid; slab: Solid; plain: Solid }

function floor({ tar, slab, plain: s }: Floors, p: Passage) {
  let along = 0
  p.f.forEach((flag, i) => {
    const [a, b] = [p.s[i], p.s[i + 1]], end = 1e-9
    const length = Math.hypot((b[0] + b[2] - a[0] - a[2]) / 2, (b[1] + b[3] - a[1] - a[3]) / 2)
    if (flag & STAIRS) stairs(s, a, b, length)
    else if (p.k === 'pe') strip(slab, a, b, 0, -end, LIFT, SLAB)
    else {
      const c = p.c ?? 0
      strip(tar, a, b, 0, -end, LIFT, TAR)
      if (c) for (const [m, n] of [[0, c], [-c, -end]]) strip(slab, a, b, m, n, LIFT + 0.03, SLAB)
      // Bordo contínuo, e tracejado no meio.
      const edge = c + 0.45
      for (const [m, n] of [[edge, edge + 0.12], [-edge - 0.12, -edge]]) strip(s, a, b, m, n, LIFT + 0.02, WHITE)
      // Uma linha no meio; na ponte de quatro faixas, três.
      for (const k of p.w > 14 ? [-3.8, 0, 3.8] : [0]) if (Math.floor(along / 5) % 2 === 0) strip(s, a, b, wide(a) / 2 + k - 0.07, wide(a) / 2 + k + 0.07, LIFT + 0.02, WHITE)
    }
    if (flag & OPEN) {
      // O lado de baixo do tabuleiro; as laterais são as próprias muretas.
      const low = (v: Section, k: 0 | 2): P3 => [v[k], v[k + 1], v[4] - p.t]
      s.face([low(a, 0), low(b, 0), low(b, 2), low(a, 2)], UNDER)
    }
    if (flag & TUNNEL) {
      const top = (v: Section, k: 0 | 2): P3 => [v[k], v[k + 1], v[4] + CLEAR]
      s.face([top(a, 0), top(b, 0), top(b, 2), top(a, 2)], WHITE)
      // A laje vista de cima, na boca; e, por dentro, a barra clara das paredes.
      const over = (v: Section, k: 0 | 2): P3 => [v[k], v[k + 1], v[4] + CLEAR + ROOF]
      if (flag & CUT) s.face([over(a, 0), over(a, 2), over(b, 2), over(b, 0)], CONCRETE)
      const wall = (v: Section, t: number, up: number): P3 => [...across(v, t < 0 ? wide(v) + t : t), v[4] + up]
      s.face([wall(a, 0.26, 0.1), wall(b, 0.26, 0.1), wall(b, 0.26, 2.6), wall(a, 0.26, 2.6)], WHITE)
      s.face([wall(a, -0.26, 0.1), wall(b, -0.26, 0.1), wall(b, -0.26, 2.6), wall(a, -0.26, 2.6)].reverse() as P3[], WHITE)
    }
    along += length
  })
}

/** Degraus de cerca de 17 cm; quem sobe anda em uma rampa com a mesma inclinação. */
function stairs(s: Solid, a: Section, b: Section, length: number) {
  const rise = b[4] - a[4], n = Math.max(1, Math.round(Math.abs(rise) / 0.17))
  if (length < 0.1) return
  const mix = (t: number, z: number): Section => [0, 1, 2, 3].map((k) => a[k] + (b[k] - a[k]) * t).concat(z) as Section
  for (let i = 0; i < n; i++) {
    const [t, u] = [i / n, (i + 1) / n], low = a[4] + (rise * i) / n, high = a[4] + (rise * (i + 1)) / n, z = Math.max(low, high)
    const [p, q] = [mix(t, z), mix(u, z)]
    strip(s, p, q, 0, -1e-9, LIFT - 0.05, SLAB)
    // O espelho fica no lado baixo do degrau.
    const v = rise > 0 ? p : q, foot = Math.min(low, high) + LIFT - 0.05, top = z + LIFT - 0.05, l: Point = [v[0], v[1]], r: Point = [v[2], v[3]]
    s.face(rise > 0 ? [[...l, foot], [...r, foot], [...r, top], [...l, top]].reverse() as P3[] : [[...l, foot], [...r, foot], [...r, top], [...l, top]] as P3[], STONE)
    s.face(rise > 0 ? [[...l, foot], [...r, foot], [...r, top], [...l, top]] as P3[] : [[...l, foot], [...r, foot], [...r, top], [...l, top]].reverse() as P3[], STONE)
  }
}

/** Placa em pé entre dois pontos, com topo e pé que acompanham a subida. */
function slab(s: Solid, a: Point, b: Point, low: [number, number], high: [number, number], thick: number, color: number, cap = color) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n: Point = [(-(b[1] - a[1]) / l) * thick / 2, ((b[0] - a[0]) / l) * thick / 2]
  const at = (p: Point, side: number, z: number): P3 => [p[0] + n[0] * side, p[1] + n[1] * side, z]
  s.face([at(a, -1, low[0]), at(b, -1, low[1]), at(b, -1, high[1]), at(a, -1, high[0])], color)
  s.face([at(b, 1, low[1]), at(a, 1, low[0]), at(a, 1, high[0]), at(b, 1, high[1])], color)
  s.face([at(a, -1, high[0]), at(b, -1, high[1]), at(b, 1, high[1]), at(a, 1, high[0])], cap)
  s.face([at(a, 1, low[0]), at(a, -1, low[0]), at(a, -1, high[0]), at(a, 1, high[0])], color)
  s.face([at(b, -1, low[1]), at(b, 1, low[1]), at(b, 1, high[1]), at(b, -1, high[1])], color)
}

function edges(s: Solid, p: Passage) {
  for (const [x, y, low, high, x1, y1, low1, high1, kind] of p.walls) {
    const a: Point = [x, y], b: Point = [x1, y1]
    if (kind === PARAPET) slab(s, a, b, [low, low1], [high, high1], 0.24, SIDE, CONCRETE)
    else if (kind === RETAINING) {
      // Um pouco mais comprido, para os cantos se fecharem.
      const l = Math.hypot(x1 - x, y1 - y) || 1, i = ((x1 - x) / l) * 0.15, j = ((y1 - y) / l) * 0.15
      slab(s, [x - i, y - j], [x1 + i, y1 + j], [low, low1], [high, high1], 0.24, STONE, CONCRETE)
    }
    else {
      // Grade: a viga na altura do piso, montantes e dois tubos.
      const top: [number, number] = [high, high1], shift = (d: number): [number, number] => [top[0] + d, top[1] + d]
      slab(s, a, b, [low, low1], shift(-0.93), 0.14, SIDE)
      for (const d of [0, -0.45]) slab(s, a, b, shift(d - 0.06), shift(d), 0.06, STEEL)
      const length = Math.hypot(x1 - x, y1 - y), n = Math.max(1, Math.round(length / 1.6))
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, z = high + (high1 - high) * t
        s.box(x + (x1 - x) * t, y + (y1 - y) * t, [(x1 - x) / length, (y1 - y) / length], 0.05, 0.05, z - 0.95, z - 0.03, STEEL)
      }
    }
  }
}

const rectangle = (x: number, y: number, angle: number, w: number, d: number): Point[] => {
  const c = Math.cos(angle) / 2, n = Math.sin(angle) / 2
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x + c * w * i - n * d * j, y + n * w * i + c * d * j])
}
/** Corpo dos pilares, para as paredes. */
export const footings = ({ piers }: Pick<Passage, 'piers'>) => piers.map(([x, y, angle, w, d, low, high]) => ({ ring: rectangle(x, y, angle, w, d), low, high }))

/** Postes altos e curvos das pontes de quatro faixas, dos dois lados. */
function posts(s: Solid, p: Passage) {
  if (p.w < 14) return
  let gone = 0
  for (let i = 1; i < p.s.length; i++) {
    const [a, b] = [p.s[i - 1], p.s[i]], step = Math.hypot((b[0] + b[2] - a[0] - a[2]) / 2, (b[1] + b[3] - a[1] - a[3]) / 2)
    if (gone > 0 && gone < 38) { gone += step; continue }
    gone = step
    if (!(p.f[i - 1] & OPEN)) { gone = 0; continue }
    for (const side of [0.3, -0.3]) {
      const [x, y] = across(b, side < 0 ? wide(b) + side : side), [ix, iy] = across(b, side < 0 ? wide(b) - 2.2 : 2.2), l = Math.hypot(ix - x, iy - y), dir: Point = [(ix - x) / l, (iy - y) / l]
      s.box(x, y, [1, 0], 0.16, 0.16, b[4], b[4] + 9, 0xe4e4e0)
      s.box((x + ix) / 2, (y + iy) / 2, dir, l, 0.1, b[4] + 8.9, b[4] + 9, 0xe4e4e0)
      s.box(ix, iy, dir, 0.7, 0.3, b[4] + 8.8, b[4] + 8.95, BULB)
    }
  }
}

function columns(s: Solid, p: Passage) {
  for (const [x, y, angle, w, d, low, high] of p.piers) {
    const dir: Point = [Math.cos(angle), Math.sin(angle)]
    s.box(x, y, dir, w, d, low, high, CONCRETE)
    // Travessa que recebe o tabuleiro.
    if (p.w > 5) s.box(x, y, dir, w + 0.3, p.w - 1.6, high - 0.7, high + 0.02, SIDE)
  }
}

/** As passagens de um quadrado: pisos, pintura, muros, guarda-corpos e pilares. As lâmpadas são só de túnel. */
export function createPassages(list: Passage[]): THREE.Mesh[] {
  const deck: Floors = { tar: new Solid(), slab: new Solid(), plain: new Solid() }, body = new Solid(), lamps = new Solid()
  for (const p of list) {
    floor(deck, p)
    edges(body, p)
    columns(body, p)
    posts(body, p)
    // Duas fileiras de luminárias, a cada 6 m.
    let since = Infinity
    p.f.forEach((flag, i) => {
      if (!(flag & TUNNEL)) return
      since += Math.hypot(p.s[i + 1][0] - p.s[i][0], p.s[i + 1][1] - p.s[i][1])
      if (since < 6) return
      since = 0
      const [a, b] = [p.s[i], p.s[i + 1]], dir: Point = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...dir)
      for (const side of [0.24, 0.76]) {
        const [x, y] = across(a, wide(a) * side)
        lamps.box(x, y, [dir[0] / l, dir[1] / l], 1.6, 0.3, a[4] + CLEAR - 0.14, a[4] + CLEAR - 0.02, 0xffe9c0)
      }
    })
  }
  const paint = once('pintura', paintMaterial)
  const out = [deck.plain, body].filter((s) => s.position.length).map((s) => s.mesh(paint))
  for (const [name, { position, normal }] of [['asfalto', deck.tar], ['lajota', deck.slab]] as const) if (position.length) {
    const g = new THREE.BufferGeometry(), uv = new Float32Array((position.length / 3) * 2)
    // A textura é medida no plano, como a das ruas.
    for (let i = 0; i < uv.length / 2; i++) uv.set([position[i * 3], -position[i * 3 + 2]], i * 2)
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    const mesh = new THREE.Mesh(g, once(name, () => new THREE.MeshLambertMaterial({ color: name === 'asfalto' ? TAR : SLAB, name })))
    mesh.castShadow = mesh.receiveShadow = true
    out.push(mesh)
  }
  if (lamps.position.length) out.push(lamps.mesh(once('luz de túnel', () => new THREE.MeshBasicMaterial({ vertexColors: true })), false))
  return out
}

/** Versão leve: largura, espessura, eixo com altura, marcas de cada trecho e pilares. */
export type Lite = [w: number, t: number, line: [number, number, number][], flags: number[], piers: number[][]]
export const liteMaterial = () => once('viaduto ao longe', () => new THREE.MeshLambertMaterial())

/** De longe, cada trecho é uma caixa inclinada e uma tampa cor de asfalto. Rua em corte não se vê. */
export function liteSpots([w, t, line, flags, piers]: Lite): { at: THREE.Matrix4; tint: number }[] {
  const out: { at: THREE.Matrix4; tint: number }[] = [], x = new THREE.Vector3(), y = new THREE.Vector3(0, 1, 0), z = new THREE.Vector3()
  /** Caixa entre dois pontos do eixo; o topo acompanha a subida e os lados ficam no prumo. */
  const box = (a: number[], b: number[], width: number, top: number, bottom: number, tint: number) => {
    x.set(b[0] - a[0], b[2] - a[2], a[1] - b[1])
    const flat = Math.hypot(x.x, x.z)
    z.set(-x.z / flat, 0, x.x / flat).multiplyScalar(width)
    const m = new THREE.Matrix4().makeBasis(x, y.set(0, top - bottom, 0), z)
    out.push({ at: m.setPosition((a[0] + b[0]) / 2, (a[2] + b[2]) / 2 + (top + bottom) / 2, -(a[1] + b[1]) / 2), tint })
  }
  flags.forEach((flag, i) => {
    // Do túnel só a boca aparece: um bloco de concreto encravado no morro.
    if (flag & TUNNEL && flag & CUT) box(line[i], line[i + 1], w, CLEAR + ROOF, -0.6, SIDE)
    if (flag & (CUT | TUNNEL)) return
    const a = line[i], b = line[i + 1], mid = (a[2] + b[2]) / 2
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.1) return
    const low = flag & OPEN ? -t : Math.min(-0.4, height((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) - mid - 1)
    box(a, b, w, w > 5 ? 0.9 : 0.1, low, w > 5 ? SIDE : SLAB)
    if (w > 5) box(a, b, w - 0.5, 0.93, 0.85, TAR)
  })
  for (const [px, py, angle, along, side, low, high] of piers) {
    const dx = Math.cos(angle) * along / 2, dy = Math.sin(angle) * along / 2
    box([px - dx, py - dy, 0], [px + dx, py + dy, 0], side, high, low, CONCRETE)
  }
  return out
}
