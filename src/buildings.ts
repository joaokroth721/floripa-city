import * as THREE from 'three'
import { type Bay, facadeMaterial, layer } from './facades.ts'
import { type Contact, inside, offset, outward, type P3, Solid, span } from './solid.ts'
import { roofTile } from './textures.ts'
import type { Building, Point } from './types.ts'

const BAY = 3.2
/** Relevo de fachada só perto da rua jogável; o resto da cidade fica na textura. */
const NEAR = 55, STREET = 16
const LOW = [0xf0cf8c, 0xe7a97c, 0xd4806a, 0xf2e8d3, 0x9fc4b2, 0xa9c3d8, 0xe9bdb4, 0xf6edd8, 0xd8b27a, 0xc7d3a4]
const TALL = [0xe8e2d8, 0xd6d0c6, 0xcdbfa9, 0xdcd9d6, 0xbfc7cb, 0xe5d5bd]
const TRIM = 0xf5ecdb
const AWNING = [[0xb8402f, 0xf3ead8], [0x2f6d5b, 0xf3ead8], [0x2b5d86, 0xf3ead8], [0xd99a2b, 0xf3ead8]]
/** Palavras genéricas: nenhuma loja real. */
const SIGNS = ['PADARIA', 'CAFÉ', 'TECIDOS', 'ARMARINHO', 'LIVROS', 'SAPATOS', 'FLORES', 'ÓTICA']
const SIGN_COLORS = ['#7a2f25', '#2f5d50', '#234f73', '#5a3b26', '#33414a', '#8a5a1c', '#5b3a5e', '#1f5f6b']

type Roof = 'telha' | 'platibanda' | 'laje'
interface Style { ground: [Bay, Bay][]; upper: [Bay, Bay]; roof: Roof; period: number }
const SHOPS: [Bay, Bay][] = [['enrolar', 'vitrine'], ['portaReta', 'vitrine'], ['enrolar', 'portaReta']]
const COLONIAL: Style[] = [
  { ground: [['portaArco', 'portaArco'], ['enrolar', 'portaArco']], upper: ['guilhotina', 'guilhotina'], roof: 'telha', period: 2 },
  { ground: [['portaReta', 'enrolar'], ['vitrine', 'portaReta']], upper: ['veneziana', 'veneziana'], roof: 'telha', period: 2 },
]
const ECLECTIC: Style[] = [
  { ground: SHOPS, upper: ['arco', 'sacada'], roof: 'platibanda', period: 3 },
  { ground: [['portaArco', 'vitrine'], ['enrolar', 'vitrine']], upper: ['sacada', 'arco'], roof: 'platibanda', period: 2 },
]
const DECO: Style = { ground: SHOPS, upper: ['deco', 'deco'], roof: 'platibanda', period: 2 }
const MODERN: Style[] = [
  { ground: [['lojaModerna', 'lojaModerna']], upper: ['aluminio', 'persiana'], roof: 'laje', period: 3 },
  { ground: [['lojaModerna', 'vitrine']], upper: ['faixa', 'faixa'], roof: 'laje', period: 2 },
  { ground: [['lojaModerna', 'enrolar']], upper: ['persiana', 'aluminio'], roof: 'laje', period: 2 },
]
// Aproximações até a modelagem por fotos, na fase 3.
const NAMED: Record<string, { color: number; style: Style }> = {
  'Mercado Público Aldírio Simões': { color: 0xf3b740, style: { ground: [['arcada', 'arcada']], upper: ['arco', 'arco'], roof: 'telha', period: 2 } },
  'Casa da Alfândega': { color: 0xf1dcae, style: { ground: [['portaArco', 'portaArco']], upper: ['arco', 'arco'], roof: 'platibanda', period: 2 } },
}

export const hash = (p: Point) => Math.abs(Math.round(p[0] * 73.13 + p[1] * 191.7))
const lerp = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
const up = (p: Point, z: number): P3 => [p[0], p[1], z]

/** Paredes: posição e cor comuns, mais o desenho do vão em cada andar. */
class Walls extends Solid {
  look: number[] = []; top: number[] = []; bay: number[] = []
  wall(a: Point, b: Point, z0: number, z1: number, u: number, v: number, color: number, look: [Bay, Bay, number, number], eave = 0) {
    this.face([up(a, z0), up(b, z0), up(b, z1), up(a, z1)], color)
    this.bay.push(0, 0, u, 0, u, v, 0, 0, u, v, 0, v)
    for (let i = 0; i < 6; i++) {
      this.look.push(layer(look[0]), layer(look[1]), look[2], look[3])
      this.top.push(eave)
    }
  }
  geometry() {
    const g = super.geometry()
    g.setAttribute('aLook', new THREE.Float32BufferAttribute(this.look, 4))
    g.setAttribute('aTop', new THREE.Float32BufferAttribute(this.top, 1))
    g.setAttribute('aBay', new THREE.Float32BufferAttribute(this.bay, 2))
    return g
  }
}

/** Tira vértices quase alinhados, para reconhecer prédios de quatro cantos. */
function corners(full: Point[]): Point[] {
  const ring = full.filter((p, i) => span(p, full[(i + 1) % full.length]) > 0.05)
  return ring.filter((p, i) => {
    const e = outward(ring[(i + ring.length - 1) % ring.length], p), f = outward(p, ring[(i + 1) % ring.length])
    return Math.abs(e[0] * f[1] - e[1] * f[0]) > 0.17
  })
}

/** Telhado de telha sobre quatro cantos; onde encosta no vizinho termina em oitão. */
function tiled(q: Point[], z: number, eaves: number[], pitch: number, tiles: Solid, extra: Solid, near: boolean, wall: number) {
  const long = span(q[0], q[1]) + span(q[2], q[3]) >= span(q[1], q[2]) + span(q[3], q[0])
  if (!long) { q = [...q.slice(1), q[0]]; eaves = [...eaves.slice(1), eaves[0]] }
  const o = offset(q, eaves)
  const color = [0xffffff, 0xf0ded2, 0xe2cfc6][hash(q[0]) % 3]
  const low = (i: number) => z - Math.max(0, eaves[i]) * pitch
  const eave = Math.min(low(0), low(2))
  const m1 = lerp(o[3], o[0], 0.5), m2 = lerp(o[1], o[2], 0.5)
  const half = (span(o[1], o[2]) + span(o[3], o[0])) / 4, length = span(m1, m2)
  const ridge = eave + Math.min(half * pitch, 4.5)
  const cut = (free: boolean) => free ? Math.min(0.5, half / length) : 0
  const r1 = lerp(m1, m2, cut(eaves[3] > 0)), r2 = lerp(m2, m1, cut(eaves[1] > 0))
  const slope = Math.hypot(half, ridge - eave)
  const plane = (a: Point, b: Point, c: Point, d?: Point) => {
    const l = span(a, b), along = (p: Point) => ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l
    tiles.face([up(a, eave), up(b, eave), up(c, ridge), ...(d ? [up(d, ridge)] : [])], color,
      [[0, 0], [l, 0], [along(c), slope], ...(d ? [[along(d), slope] as Point] : [])])
  }
  plane(o[0], o[1], r2, r1)
  plane(o[2], o[3], r1, r2)
  if (eaves[1] > 0) plane(o[1], o[2], r2)
  else extra.face([up(o[1], eave), up(o[2], eave), up(r2, ridge)], wall)
  if (eaves[3] > 0) plane(o[3], o[0], r1)
  else extra.face([up(o[3], eave), up(o[0], eave), up(r1, ridge)], wall)
  if (!near) return
  o.forEach((a, i) => { // testeira e forro do beiral
    if (eaves[i] <= 0) return
    const j = (i + 1) % 4
    extra.face([up(a, eave - 0.14), up(o[j], eave - 0.14), up(o[j], eave + 0.02), up(a, eave + 0.02)], 0x9a5a3c)
    extra.face([up(q[i], eave - 0.14), up(q[j], eave - 0.14), up(o[j], eave - 0.14), up(a, eave - 0.14)], 0xe9dcc6)
  })
}

/** Telhado em anel, para prédio de pátio com contornos de mesmo número de cantos. */
function courtyard(outer: Point[], hole: Point[], z: number, pitch: number, tiles: Solid, extra: Solid) {
  const inner = [...hole].reverse()
  const from = inner.reduce((best, p, i) => span(p, outer[0]) < span(inner[best], outer[0]) ? i : best, 0)
  const ring = outer.map((_, i) => inner[(i + from) % inner.length])
  const o = offset(outer, outer.map(() => 0.6)), n = outer.length
  outer.forEach((_, i) => {
    const j = (i + 1) % n, mid = (k: number) => lerp(o[k], ring[k], 0.5)
    const width = Math.min(span(o[i], ring[i]), span(o[j], ring[j])) * 0.35
    const eave = z - 0.6 * pitch, ridge = eave + Math.min(3.2, width * pitch), l = span(o[i], o[j])
    const slope = Math.hypot(width, ridge - eave)
    tiles.face([up(o[i], eave), up(o[j], eave), up(mid(j), ridge), up(mid(i), ridge)], 0xffffff, [[0, 0], [l, 0], [l - width, slope], [width, slope]])
    tiles.face([up(ring[j], eave), up(ring[i], eave), up(mid(i), ridge), up(mid(j), ridge)], 0xffffff, [[0, 0], [l, 0], [l, slope], [0, slope]])
    extra.face([up(o[i], eave - 0.16), up(o[j], eave - 0.16), up(o[j], eave + 0.02), up(o[i], eave + 0.02)], 0x9a5a3c)
    extra.face([up(outer[i], eave - 0.16), up(outer[j], eave - 0.16), up(o[j], eave - 0.16), up(o[i], eave - 0.16)], 0xe9dcc6)
  })
}

/** Faixa saliente (cornija, friso) nas arestas livres. */
function band(ring: Point[], open: boolean[], z0: number, z1: number, out: number, color: number, solid: Solid) {
  const o = offset(ring, open.map((f) => f ? out : 0))
  ring.forEach((a, i) => {
    if (!open[i]) return
    const j = (i + 1) % ring.length
    solid.face([up(o[i], z0), up(o[j], z0), up(o[j], z1), up(o[i], z1)], color)
    solid.face([up(o[i], z1), up(o[j], z1), up(ring[j], z1), up(a, z1)], color)
    solid.face([up(a, z0), up(ring[j], z0), up(o[j], z0), up(o[i], z0)], color)
  })
}

function parapet(ring: Point[], open: boolean[], z: number, h: number, color: number, walls: Walls, solid: Solid) {
  const back = offset(ring, ring.map(() => -0.22))
  ring.forEach((a, i) => {
    const j = (i + 1) % ring.length
    walls.wall(a, ring[j], z, z + h, 0.1, 0.1, color, ['liso', 'liso', 0, 2])
    solid.face([up(back[j], z), up(back[i], z), up(back[i], z + h), up(back[j], z + h)], color)
    solid.face([up(a, z + h), up(ring[j], z + h), up(back[j], z + h), up(back[i], z + h)], TRIM)
  })
  band(ring, open, z + h - 0.16, z + h, 0.1, TRIM, solid)
}

/** Frontão recortado no meio da platibanda, com pináculos nos cantos. */
function pediment(a: Point, b: Point, z: number, color: number, solid: Solid) {
  const length = span(a, b), n = outward(a, b), w = Math.min(4.2, length * 0.45)
  const at = (s: number, y: number, d: number): P3 => {
    const p = lerp(a, b, 0.5 + s / length)
    return [p[0] + n[0] * d, p[1] + n[1] * d, z + y]
  }
  const curve: Point[] = [[-w / 2, 0]]
  for (let i = 0; i <= 8; i++) {
    const t = Math.PI * (i / 8)
    curve.push([-Math.cos(t) * w * 0.36, 0.3 + Math.sin(t) * 0.85])
  }
  curve.push([w / 2, 0])
  // A curva vai da esquerda para a direita por cima: horária vista da rua.
  solid.face([...curve].reverse().map(([s, y]) => at(s, y, 0.04)), color)
  solid.face(curve.map(([s, y]) => at(s, y, -0.2)), color)
  for (let i = 0; i < curve.length - 1; i++) {
    const [p, q] = [curve[i], curve[i + 1]]
    solid.face([at(p[0], p[1], 0.12), at(q[0], q[1], 0.12), at(q[0], q[1], -0.2), at(p[0], p[1], -0.2)], TRIM)
    solid.face([at(q[0], q[1] - 0.14, 0.12), at(q[0], q[1], 0.12), at(p[0], p[1], 0.12), at(p[0], p[1] - 0.14, 0.12)], TRIM)
  }
  for (const s of [-length / 2 + 0.3, length / 2 - 0.3]) {
    const p = at(s, 0, -0.1)
    solid.cone(p[0], p[1], p[2], p[2] + 0.35, 0.2, 0.14, 6, TRIM)
    solid.cone(p[0], p[1], p[2] + 0.35, p[2] + 0.62, 0.24, 0.2, 6, TRIM)
    solid.cone(p[0], p[1], p[2] + 0.62, p[2] + 1.0, 0.2, 0, 6, TRIM)
  }
}

function balcony(c: Point, dir: Point, n: Point, z: number, solid: Solid) {
  const w = 1.9, d = 0.62, iron = 0x2f3436
  const at = (s: number, t: number): Point => [c[0] + dir[0] * s + n[0] * t, c[1] + dir[1] * s + n[1] * t]
  const mid = at(0, d / 2)
  solid.box(mid[0], mid[1], dir, w, d, z - 0.14, z, TRIM)
  for (const s of [-w / 2 + 0.2, w / 2 - 0.2]) { const p = at(s, d * 0.3); solid.box(p[0], p[1], dir, 0.14, d * 0.6, z - 0.42, z - 0.14, TRIM) }
  const rail = at(0, d - 0.04)
  solid.box(rail[0], rail[1], dir, w, 0.06, z + 0.88, z + 0.94, iron)
  for (const s of [-w / 2 + 0.03, w / 2 - 0.03]) { const p = at(s, d / 2); solid.box(p[0], p[1], dir, 0.05, d, z + 0.88, z + 0.94, iron) }
  for (let i = 0; i <= 12; i++) { // balaústres de uma face só, vistos da rua
    const s = -w / 2 + (w * i) / 12, p = at(s - 0.018, d - 0.03), q = at(s + 0.018, d - 0.03)
    solid.face([up(p, z), up(q, z), up(q, z + 0.9), up(p, z + 0.9)], iron)
  }
}

function awning(c: Point, dir: Point, n: Point, z: number, w: number, colors: number[], solid: Solid) {
  const at = (s: number, t: number, y: number): P3 => [c[0] + dir[0] * s + n[0] * t, c[1] + dir[1] * s + n[1] * t, y]
  const strips = 8, out = 1.15, drop = 0.5
  for (let i = 0; i < strips; i++) {
    const a = -w / 2 + (w * i) / strips, b = a + w / strips, color = colors[i % 2]
    const front = [at(a, out, z - drop), at(b, out, z - drop), at(b, 0.03, z), at(a, 0.03, z)]
    solid.face(front, color)
    solid.face([...front].reverse(), 0x8d7a68)
    solid.face([at(a, out, z - drop - 0.2), at(b, out, z - drop - 0.2), at(b, out, z - drop), at(a, out, z - drop)], color)
  }
}

function signTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512; canvas.height = 64 * SIGNS.length
  const c = canvas.getContext('2d')!
  SIGNS.forEach((word, i) => {
    c.fillStyle = SIGN_COLORS[i]; c.fillRect(0, i * 64, 512, 64)
    c.strokeStyle = '#f1dfb4'; c.lineWidth = 3; c.strokeRect(7, i * 64 + 7, 498, 50)
    c.fillStyle = '#f6e8c6'; c.font = 'bold 38px Georgia, "Times New Roman", serif'
    c.textAlign = 'center'; c.textBaseline = 'middle'
    c.fillText(word.split('').join('\u200a'), 256, i * 64 + 34)
  })
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

export function createBuildings(list: Building[], route: Point[], scene: THREE.Scene, light: boolean, contact: Contact) {
  const walls = new Walls(), solid = new Solid(), tiles = new Solid(), signs = new Solid()
  const flats: THREE.BufferGeometry[] = []
  const boxes = list.map((b) => new THREE.Box2().setFromPoints(b.p[0].map((p) => new THREE.Vector2(...p))))
  const point = new THREE.Vector2()
  /** Altura até onde a aresta está encostada em outro prédio, sem portas nem janelas. */
  const covered = (a: Point, b: Point, self: number) => [0.2, 0.5, 0.8].map((t) => {
    const p = lerp(a, b, t), n = outward(a, b)
    const q: Point = [p[0] + n[0] * 0.5, p[1] + n[1] * 0.5]
    point.set(...q)
    return Math.max(0, ...list.map((o, i) => i !== self && boxes[i].containsPoint(point) && inside(q, o.p[0]) ? o.h : 0))
  }).sort((p, q) => p - q)[1]
  const toRoute = (p: Point) => Math.min(...route.map((r) => span(p, r)))
  let sign = 0

  list.forEach((b, self) => {
    const id = hash(b.p[0][0]), named = b.n ? NAMED[b.n] : undefined
    const floors = Math.max(1, Math.round((b.h - 0.5) / 3.2)), tall = b.h / floors
    const pick = <T>(from: T[]) => from[(id >> 2) % from.length]
    const style = named?.style ?? (floors > 4 ? pick(MODERN) : floors === 4 ? (id % 2 ? DECO : pick(ECLECTIC))
      : id % 5 < 2 ? pick(COLONIAL) : id % 5 < 4 ? pick(ECLECTIC) : DECO)
    const color = named?.color ?? pick(floors <= 4 ? LOW : TALL)
    const ground = pick(style.ground), shift = id % style.period
    const ring = corners(b.p[0]), quad = ring.length === 4
    const near = Math.min(...ring.map((p, i) => Math.min(toRoute(p), toRoute(lerp(p, ring[(i + 1) % ring.length], 0.5))))) < NEAR
    const tileRoof = style.roof === 'telha' && (quad || b.p.length > 1)

    b.p.forEach((full, r) => {
      const outline = r ? full : ring
      outline.forEach((a, i) => {
        const c = outline[(i + 1) % outline.length], length = span(a, c)
        if (length < 0.05) return
        const bays = length < 1.8 ? 0 : Math.max(1, Math.round(length / BAY))
        const hidden = bays ? Math.min(floors, Math.ceil(covered(a, c, self) / tall - 0.1)) : floors
        const eave = tileRoof ? b.h : 0
        const plain: [Bay, Bay, number, number] = ['liso', 'liso', 0, 2]
        const n = outward(a, c), out = (p: Point, d: number): Point => [p[0] + n[0] * d, p[1] + n[1] * d]
        if (!r) contact.strip(a, c, out(a, 1.1), out(c, 1.1), 0.5)
        if (hidden) walls.wall(a, c, 0, tall * hidden, length / BAY, hidden, color, plain, hidden < floors ? 0 : eave)
        else walls.wall(a, c, 0, tall, bays, 1, color, [...ground, shift, 2], floors > 1 ? 0 : eave)
        const from = Math.max(1, hidden)
        if (floors > from) walls.wall(a, c, tall * from, b.h, bays, floors - from, color, [...style.upper, shift, style.period], eave)
        if (hidden) return

        const mid = lerp(a, c, 0.5)
        if (!near || r || Math.min(toRoute(a), toRoute(mid), toRoute(c)) > STREET) return
        const dir: Point = [(c[0] - a[0]) / length, (c[1] - a[1]) / length]
        for (let k = 0; k < bays; k++) {
          const at = lerp(a, c, (k + 0.5) / bays), other = (k + shift) % 2 === 0
          const shop = ground[other ? 1 : 0], roll = hash(at)
          const front = out(at, 0.05)
          if (floors > 1 && style.upper[(k + shift) % style.period === 0 ? 1 : 0] === 'sacada')
            for (let f = 1; f < Math.min(floors, 4); f++) balcony(at, dir, n, tall * f, solid)
          if (named || !['enrolar', 'vitrine', 'lojaModerna'].includes(shop)) continue
          const w = (length / bays) * 0.86
          if (roll % 5 < 2) awning(at, dir, n, tall * 0.74, w, AWNING[(id + (roll % 2)) % 4], solid)
          if (roll % 5 < 3) {
            const s = sign++ % SIGNS.length, v = 1 - (s + 1) / SIGNS.length, z = tall * 0.775, hh = w * 0.125
            const p = lerp(front, [front[0] - dir[0], front[1] - dir[1]], w / 2), q = lerp(front, [front[0] + dir[0], front[1] + dir[1]], w / 2)
            signs.face([up(p, z), up(q, z), up(q, z + hh), up(p, z + hh)], 0xffffff, [[0, v], [1, v], [1, v + 1 / SIGNS.length], [0, v + 1 / SIGNS.length]])
          }
        }
        if (style.roof === 'platibanda' && length > 6) pediment(a, c, b.h + 0.85, color, solid)
        if (style === DECO || style.roof === 'laje') { // marquise
          const p = out(mid, 0.55)
          solid.box(p[0], p[1], dir, length, 1.1, tall - 0.12, tall + 0.08, 0xe4ddd0)
        }
      })
    })

    const open = ring.map((a, i) => covered(a, ring[(i + 1) % ring.length], self) < b.h - 1)
    if (b.p.length > 1 && tileRoof) courtyard(b.p[0], b.p[1], b.h, 0.5, tiles, solid)
    else if (tileRoof) tiled(ring, b.h, open.map((f) => f ? 0.55 : -0.01), 0.52, tiles, solid, near, color)
    else if (quad && floors <= 4 && style.roof === 'platibanda') tiled(ring, b.h, ring.map(() => -0.23), 0.3, tiles, solid, false, color)
    else {
      const shape = new THREE.Shape(ring.map((p) => new THREE.Vector2(...p)))
      shape.holes.push(...b.p.slice(1).map((h) => new THREE.Path(h.map((p) => new THREE.Vector2(...p)))))
      flats.push(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, b.h, 0).toNonIndexed())
    }
    if (near && !tileRoof) {
      parapet(ring, open, b.h, 0.85, color, walls, solid)
      if (style.roof === 'platibanda') band(ring, open, b.h - 0.3, b.h, 0.28, TRIM, solid)
      else band(ring, open, b.h - 0.15, b.h, 0.12, TRIM, solid)
    }
    if (near && floors > 1 && floors <= 4 && style !== DECO) band(ring, open, tall - 0.1, tall + 0.1, 0.1, TRIM, solid)
    if (floors > 5) { // casa de máquinas e caixa d'água
      const c = ring.reduce((s, p) => [s[0] + p[0] / ring.length, s[1] + p[1] / ring.length] as Point, [0, 0] as Point)
      const e = span(ring[0], ring[1])
      if (inside(c, ring)) solid.box(c[0], c[1], [(ring[1][0] - ring[0][0]) / e, (ring[1][1] - ring[0][1]) / e], 4.5, 3.5, b.h, b.h + 3, 0xcfc8bc)
    }
  })
  for (const g of flats) {
    const p = g.getAttribute('position').array
    for (let i = 0; i < p.length; i += 9)
      solid.face([0, 3, 6].map((k) => [p[i + k], -p[i + k + 2], p[i + k + 1]] as P3), 0xa39a8e)
  }

  scene.add(
    walls.mesh(facadeMaterial(light)),
    solid.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })),
    tiles.mesh(new THREE.MeshLambertMaterial({ map: roofTile(), vertexColors: true })),
    signs.mesh(new THREE.MeshLambertMaterial({ map: signTexture(), vertexColors: true }), false))
}
