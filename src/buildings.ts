import * as THREE from 'three'
import { casters, chunks } from './chunks.ts'
import { type Bay, facadeMaterial, layer } from './facades.ts'
import { type Contact, inside, offset, outward, type P3, Solid, span } from './solid.ts'
import { footing, height } from './relief.ts'
import { once } from './shared.ts'
import { roofTile } from './textures.ts'
import type { Building, Fix, Point } from './types.ts'

const BAY = 3.2
/** Relevo de fachada só perto da rua jogável; o resto da cidade fica na textura. */
const NEAR = 55, STREET = 16
/** Alcance e altura das sacadas com volume: as mais altas ficam só no desenho da parede. */
const BALCONIES = 14
// Tons levantados nas fotos de rua do Centro (tools/fachadas.toml): no casario antigo há cor forte; no resto mandam branco, creme e cinza.
const OLD = [0xefece4, 0xe6cf8e, 0xe2ded3, 0xe9b07c, 0xe4e3dd, 0xd9b45c, 0xece6da, 0xc6dbe2, 0xe6d3a0, 0xaeb0b2, 0xeceae4, 0xe6b3a3, 0xddd2bd, 0xa9cdb4, 0xe2cc9c, 0xf0cf7e]
const LOW = [0xefece4, 0xe9dfbf, 0xb9b3a6, 0xf0eee8, 0xe8d5ac, 0xdcdde0, 0xece9e0, 0xe3bb96, 0xa9a59c, 0xece6d8, 0xe6c78c, 0xdccba4, 0xefece4, 0xd99a80, 0xe2ded3, 0x8b96a0]
const TALL = [0xefece4, 0xd3cdc2, 0xeadfc6, 0xdfe4ea, 0xc9b89a, 0xe8e4d8, 0xd9d8d3, 0xeceae4, 0xd8c6a0, 0xdfd4c3, 0xb9a78e, 0xeeece6, 0xd9c6ae, 0xa8957e, 0xeceae4, 0xd3a684]
const TRIM = 0xf5ecdb
const AWNING = [[0xb8402f, 0xf3ead8], [0x2f6d5b, 0xf3ead8], [0x2b5d86, 0xf3ead8], [0xd99a2b, 0xf3ead8]]
/** Palavras genéricas: nenhuma loja real. */
const SIGNS = ['PADARIA', 'CAFÉ', 'TECIDOS', 'ARMARINHO', 'LIVROS', 'SAPATOS', 'FLORES', 'ÓTICA']
const SIGN_COLORS = ['#7a2f25', '#2f5d50', '#234f73', '#5a3b26', '#33414a', '#8a5a1c', '#5b3a5e', '#1f5f6b']

interface Style { ground: [Bay, Bay][]; upper: [Bay, Bay]; roof: NonNullable<Fix['telhado']>; period: number; marquise?: boolean }
const SHOPS: [Bay, Bay][] = [['aco', 'vitrine'], ['portaReta', 'aco'], ['enrolar', 'aco'], ['lojaModerna', 'aco']]
/** Casario do núcleo antigo, até quatro andares. */
const COLONIAL: Style[] = [
  { ground: [['portaArco', 'portaArco'], ['aco', 'portaArco']], upper: ['guilhotina', 'guilhotina'], roof: 'telha', period: 2 },
  { ground: [['portaReta', 'aco'], ['vitrine', 'portaReta']], upper: ['veneziana', 'veneziana'], roof: 'telha', period: 2 },
]
const ECLECTIC: Style[] = [
  { ground: SHOPS, upper: ['moldura', 'moldura'], roof: 'platibanda', period: 2 },
  { ground: SHOPS, upper: ['arco', 'sacada'], roof: 'platibanda', period: 3 },
  { ground: [['portaArco', 'vitrine'], ['aco', 'portaArco']], upper: ['moldura', 'sacada'], roof: 'platibanda', period: 3 },
]
const DECO: Style = { ground: SHOPS, upper: ['deco', 'deco'], roof: 'platibanda', period: 2, marquise: true }
/** Comércio baixo de laje, em todo o Centro: marquise sobre a calçada e janela larga em cima. */
const PLAIN: Style[] = [
  { ground: SHOPS, upper: ['esquadria', 'esquadria'], roof: 'laje', period: 2, marquise: true },
  { ground: [['lojaModerna', 'aco'], ['lojaModerna', 'lojaModerna']], upper: ['aluminio', 'persiana'], roof: 'laje', period: 2, marquise: true },
  { ground: [['garagem', 'portaria'], ['lojaModerna', 'garagem']], upper: ['persiana', 'aluminio'], roof: 'laje', period: 3 },
  { ground: [['portaria', 'lojaModerna']], upper: ['faixa', 'faixa'], roof: 'laje', period: 2 },
]
/** Escritórios altos do núcleo. */
const OFFICE: Style[] = [
  { ground: [['lojaModerna', 'aco'], ['aco', 'vitrine']], upper: ['esquadria', 'esquadria'], roof: 'laje', period: 2, marquise: true },
  { ground: [['lojaModerna', 'aco']], upper: ['aluminio', 'persiana'], roof: 'laje', period: 3, marquise: true },
  { ground: [['lojaModerna', 'portaria']], upper: ['brise', 'brise'], roof: 'laje', period: 2, marquise: true },
  { ground: [['lojaModerna', 'vitrine']], upper: ['faixa', 'faixa'], roof: 'laje', period: 2, marquise: true },
  { ground: [['portaria', 'lojaModerna']], upper: ['varanda', 'aluminio'], roof: 'laje', period: 2, marquise: true },
]
/** Edifícios de apartamentos das quadras em volta. */
const HOMES: Style[] = [
  { ground: [['portaria', 'garagem']], upper: ['varanda', 'janelinha'], roof: 'laje', period: 2 },
  { ground: [['garagem', 'portaria']], upper: ['varandaVidro', 'aluminio'], roof: 'laje', period: 3 },
  { ground: [['portaria', 'lojaModerna']], upper: ['varanda', 'aluminio'], roof: 'laje', period: 3 },
  { ground: [['portaria', 'garagem']], upper: ['aluminio', 'janelinha'], roof: 'laje', period: 3 },
  { ground: [['portaria', 'portaria']], upper: ['cortina', 'cortina'], roof: 'laje', period: 2 },
  { ground: [['lojaModerna', 'portaria']], upper: ['persiana', 'varanda'], roof: 'laje', period: 3 },
]
/** Núcleo antigo: do Mercado e da Felipe Schmidt à Catedral e à Praça XV. */
const historic = ([x, y]: Point) => Math.hypot(x + 70, y - 330) < 300
/** Térreo de quem não dá para a rua. */
const PLAIN_SIDE: [Bay, Bay] = ['liso', 'liso']
export const hash = (p: Point) => Math.abs(Math.round(p[0] * 73.13 + p[1] * 191.7))
/** Embaralha o número do prédio, para cor, estilo e térreo não andarem juntos. */
const mix = (id: number, salt: number) => (Math.imul(id + salt * 7919, 2654435761) >>> 8)
const lerp = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
const up = (p: Point, z: number): P3 => [p[0], p[1], z]

/** Paredes: posição e cor comuns, mais o desenho do vão em cada andar. */
class Walls extends Solid {
  look: number[] = []; top: number[] = []; bay: number[] = []
  /** end: altura do pé no lado b, quando a parede acompanha a ladeira. */
  wall(a: Point, b: Point, z0: number, z1: number, u: number, v: number, color: number, look: [Bay, Bay, number, number], eave = 0, end = z0) {
    this.face([up(a, z0), up(b, end), up(b, z1), up(a, z1)], color)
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

function balcony(c: Point, dir: Point, n: Point, z: number, solid: Solid, fine: Solid) {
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
    fine.face([up(p, z), up(q, z), up(q, z + 0.9), up(p, z + 0.9)], iron)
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

/** Peitoril saliente de sacada de apartamento: o fundo já está desenhado na parede. */
function terrace(c: Point, dir: Point, n: Point, z: number, w: number, color: number, solid: Solid, glass: boolean) {
  const at = (s: number, t: number, y: number): P3 => [c[0] + dir[0] * s + n[0] * t, c[1] + dir[1] * s + n[1] * t, y]
  const d = 1.05, a = -w / 2, b = w / 2, top = z + (glass ? 0.16 : 1.05), low = z - 0.12
  solid.face([at(a, d, low), at(b, d, low), at(b, d, top), at(a, d, top)], color)
  solid.face([at(b, d, low), at(b, 0, low), at(b, 0, top), at(b, d, top)], color)
  solid.face([at(a, 0, low), at(a, d, low), at(a, d, top), at(a, 0, top)], color)
  solid.face([at(a, 0, low), at(b, 0, low), at(b, d, low), at(a, d, low)], 0xb5aea2)
  solid.face([at(a, d, top), at(b, d, top), at(b, 0, top), at(a, 0, top)], glass ? 0xcfc8bc : TRIM)
  if (!glass) return
  // Vidro esverdeado e corrimão de metal.
  for (const [y0, y1, tint] of [[top, z + 0.98, 0x9fb9b4], [z + 0.98, z + 1.06, 0xd8dbda]]) {
    solid.face([at(a, d, y0), at(b, d, y0), at(b, d, y1), at(a, d, y1)], tint)
    solid.face([at(b, d, y0), at(b, 0, y0), at(b, 0, y1), at(b, d, y1)], tint)
    solid.face([at(a, 0, y0), at(a, d, y0), at(a, d, y1), at(a, 0, y1)], tint)
  }
}

/** Diz se uma parede dá para a rua: há uma via com nome logo à frente dela. */
export function frontage(streets: { l: Point[][] }[]) {
  const CELL = 40, grid = new Map<string, [Point, Point][]>()
  for (const { l } of streets) for (const line of l) for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]], cells = new Set<string>(), n = Math.ceil(span(a, b) / 10) + 1
    for (let k = 0; k <= n; k++) { const p = lerp(a, b, k / n); cells.add(`${Math.floor(p[0] / CELL)}_${Math.floor(p[1] / CELL)}`) }
    for (const cell of cells) grid.set(cell, [...grid.get(cell) ?? [], [a, b]])
  }
  const hit = (p: Point, q: Point) => {
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++)
      for (const [a, b] of grid.get(`${Math.floor(p[0] / CELL) + i}_${Math.floor(p[1] / CELL) + j}`) ?? []) {
        const side = (u: Point, v: Point, w: Point) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0])
        if (side(p, q, a) > 0 !== side(p, q, b) > 0 && side(a, b, p) > 0 !== side(a, b, q) > 0) return true
      }
    return false
  }
  return (a: Point, b: Point, reach = 20) => {
    const n = outward(a, b)
    return [0.2, 0.5, 0.8].some((t) => { const p = lerp(a, b, t); return hit(p, [p[0] + n[0] * reach, p[1] + n[1] * reach]) })
  }
}
export type Frontage = ReturnType<typeof frontage>

/** Altura do chão embaixo da reta de a até b, com o pé um pouco enterrado para a parede não abrir fresta nas dobras do terreno. */
function foot(a: Point, b: Point): [number, number] {
  const p = height(...a), q = height(...b), dip = Math.max(...[0.25, 0.5, 0.75].map((t) => p + (q - p) * t - height(...lerp(a, b, t))))
  const sink = dip > 0.01 || p !== q ? 0.08 + Math.max(0, dip) : 0
  return [p - sink, q - sink]
}

/** Aparência de um prédio, sorteada pelo primeiro canto e pelo bairro, ou corrigida à mão. Quem o desenha de longe usa a mesma. */
export function lookOf(id: number, h: number, at: Point, fix: Fix = {}) {
  const floors = fix.andares ?? Math.max(1, Math.round((h - 0.5) / 3.2)), old = historic(at)
  const pick = <T>(from: T[], salt = 0) => from[mix(id, salt) % from.length], luck = mix(id, 1) % 20
  const drawn = floors > 4 ? pick(old ? OFFICE : luck < 15 ? HOMES : OFFICE, 2)
    : old ? luck < 5 ? pick(COLONIAL, 2) : luck < 11 ? pick(ECLECTIC, 2) : luck < 14 ? DECO : pick(PLAIN, 2)
      : luck < 2 ? pick(COLONIAL, 2) : luck < 4 ? pick(ECLECTIC, 2) : luck < 6 ? DECO : pick(PLAIN, 2)
  const style = !fix.telhado && !fix.janelas && !fix.terreo && fix.marquise === undefined ? drawn
    : { ...drawn, roof: fix.telhado ?? drawn.roof, upper: fix.janelas ?? drawn.upper, ground: fix.terreo ? [fix.terreo] : drawn.ground,
      period: fix.janelas ? 2 : drawn.period, marquise: fix.marquise ?? drawn.marquise }
  return { floors, style, color: fix.cor ?? pick(floors > 4 ? TALL : old ? OLD : LOW, 3), pick }
}

/**
 * Monta os prédios em etapas curtas, para caber entre um quadro e outro; devolve os enfeites, que somem de longe.
 * rim: vizinhos de parede que são desenhados por outro quadrado.
 */
export function* createBuildings(own: Building[], rim: Building[], route: Point[], scene: THREE.Object3D, light: boolean, contact: Contact, faces: Frontage): Generator<void, THREE.Group[]> {
  const list = [...own, ...rim]
  // extras: o que é grande demais para sumir perto; fine: grades finas, que nem projetam sombra.
  const walls = new Walls(), solid = new Solid(), extras = new Solid(), fine = new Solid(), tiles = new Solid(), signs = new Solid()
  const flats: THREE.BufferGeometry[] = []
  const feet = list.map((b) => footing(b.p[0]))
  const boxes = list.map((b) => new THREE.Box2().setFromPoints(b.p[0].map((p) => new THREE.Vector2(...p))))
  // Da esquerda para a direita, só se compara com quem ainda alcança o começo do prédio.
  const neighbors: number[][] = boxes.map(() => [])
  let open: number[] = []
  for (const i of boxes.map((_, k) => k).sort((a, b) => boxes[a].min.x - boxes[b].min.x)) {
    const wide = boxes[i].clone().expandByScalar(0.6)
    open = open.filter((k) => boxes[k].max.x >= wide.min.x)
    for (const k of open) if (boxes[k].intersectsBox(wide)) {
      neighbors[i].push(k)
      neighbors[k].push(i)
    }
    open.push(i)
  }
  /** Altura até onde a aresta está encostada em outro prédio, sem portas nem janelas. */
  const covered = (a: Point, b: Point, self: number) => [0.2, 0.5, 0.8].map((t) => {
    const p = lerp(a, b, t), n = outward(a, b)
    const q: Point = [p[0] + n[0] * 0.5, p[1] + n[1] * 0.5]
    let top = 0
    for (const i of neighbors[self]) if (feet[i].base + list[i].h > top && inside(q, list[i].p[0])) top = feet[i].base + list[i].h
    return top - feet[self].base
  }).sort((p, q) => p - q)[1]
  const toRoute = (p: Point) => Math.min(...route.map((r) => span(p, r)))
  let sign = 0

  yield
  const raise = (b: Building, self: number) => {
    const id = hash(b.p[0][0]), { floors, style, color, pick } = lookOf(id, b.h, b.p[0][0], b.x), tall = b.h / floors
    // Escolas e hospitais: portas e janelas no lugar das lojas.
    const window = style.upper.find((w) => w !== 'sacada') ?? 'arco'
    const ground: [Bay, Bay] = b.s && !b.x?.terreo ? ['portaReta', window] : pick(style.ground, 4), shift = id % style.period
    const ring = corners(b.p[0]), quad = ring.length === 4
    const away = Math.min(...ring.map((p, i) => Math.min(toRoute(p), toRoute(lerp(p, ring[(i + 1) % ring.length], 0.5)))))
    const near = away < NEAR, detail = near || !light, { base } = feet[self]
    for (const s of [walls, solid, extras, fine, tiles, signs]) s.base = base
    const tileRoof = style.roof === 'telha' && quad && b.p.length === 1

    if (away < 110) contact.outline(ring)
    b.p.forEach((full, r) => {
      const outline = r ? full : ring
      outline.forEach((a, i) => {
        const c = outline[(i + 1) % outline.length], length = span(a, c)
        if (length < 0.05) return
        const bays = length < 1.8 ? 0 : Math.max(1, Math.round(length / BAY))
        const hidden = bays ? Math.max(0, Math.min(floors, Math.ceil(covered(a, c, self) / tall - 0.1))) : floors
        const eave = tileRoof ? base + b.h : 0
        const plain: [Bay, Bay, number, number] = ['liso', 'liso', 0, 2]
        const street = !hidden && bays > 0 && !r && (faces(a, c) || Math.min(toRoute(a), toRoute(lerp(a, c, 0.5)), toRoute(c)) <= STREET)
        const base0 = street ? ground : b.s ? ground : PLAIN_SIDE
        const n = outward(a, c), out = (p: Point, d: number): Point => [p[0] + n[0] * d, p[1] + n[1] * d]
        /** Loja de cada vão: teto, andares entre ela e o primeiro piso e a altura deles. */
        const shops: { low: number; extra: number; step: number }[] = []
        if (hidden) {
          const [p, q] = foot(a, c)
          walls.wall(a, c, p - base, tall * hidden, length / BAY, hidden, color, plain, hidden < floors ? 0 : eave, q - base)
        } else {
          // Em ladeira o térreo vai em lances que descem com a rua: as portas ficam sempre na altura da calçada.
          // Onde o chão está bem abaixo do nível do prédio, aparece mais um andar embaixo.
          const [p, q] = foot(a, c), runs = Math.min(bays, Math.max(1, Math.ceil(Math.abs(p - q) / 0.5)))
          for (let r = 0; r < runs; r++) {
            const k = Math.round((bays * r) / runs), m = Math.round((bays * (r + 1)) / runs)
            const from = lerp(a, c, k / bays), to = lerp(a, c, m / bays), [s, t] = foot(from, to)
            const drop = base - (s + t) / 2, extra = Math.max(0, Math.round(drop / tall)), step = (tall + drop) / (extra + 1)
            // Teto da loja: os andares entre a calçada e o primeiro piso do prédio têm a mesma altura.
            const low = extra ? step - drop : tall
            walls.wall(from, to, s - base, low, m - k, 1, color, [...base0, shift + k, 2], floors > 1 || extra ? 0 : eave, t - base)
            if (extra) walls.wall(from, to, low, tall, m - k, extra, color, [...style.upper, shift + k, style.period], floors > 1 ? 0 : eave)
            for (let j = k; j < m; j++) shops[j] = { low, extra, step }
          }
        }
        const from = Math.max(1, hidden)
        if (floors > from) walls.wall(a, c, tall * from, b.h, bays, floors - from, color, [...style.upper, shift, style.period], eave)
        if (hidden) return

        const dir: Point = [(c[0] - a[0]) / length, (c[1] - a[1]) / length]
        if (detail && !r) for (let k = 0; k < bays; k++) {
          const bay = style.upper[(k + shift) % style.period === 0 ? 1 : 0]
          if (bay !== 'varanda' && bay !== 'varandaVidro') continue
          for (let f = 1; f < Math.min(floors, BALCONIES); f++)
            terrace(lerp(a, c, (k + 0.5) / bays), dir, n, tall * f + 0.12, (length / bays) * 0.94, color, extras, bay === 'varandaVidro')
        }
        if (!detail || !street) return
        if (style.marquise && length > 3) { // laje sobre a calçada, em lances quando a rua desce
          for (let k = 0; k < bays;) {
            let m = k + 1
            while (m < bays && Math.abs(shops[m].low - shops[k].low) < 0.05) m++
            const p = out(lerp(a, c, (k + m) / 2 / bays), 0.65)
            solid.box(p[0], p[1], dir, (length * (m - k)) / bays, 1.3, shops[k].low - 0.34, shops[k].low - 0.1, 0xd6d0c4)
            k = m
          }
        }
        for (let k = 0; k < bays; k++) {
          const at = lerp(a, c, (k + 0.5) / bays), other = (k + shift) % 2 === 0
          const shop = ground[other ? 1 : 0], roll = hash(at), { low, extra, step } = shops[k], sill = height(...at) - base
          const front = out(at, 0.05)
          if (floors > 1 && style.upper[(k + shift) % style.period === 0 ? 1 : 0] === 'sacada')
            for (let f = 1 - extra; f < Math.min(floors, 4); f++) balcony(at, dir, n, f < 1 ? low + step * (f + extra - 1) : tall * f, extras, fine)
          if (!['enrolar', 'vitrine', 'lojaModerna'].includes(shop)) continue
          const w = (length / bays) * 0.86
          if (!style.marquise && roll % 5 < 2) awning(at, dir, n, sill + (low - sill) * 0.74, w, AWNING[(id + (roll % 2)) % 4], extras)
          if (roll % 5 < 3) {
            const s = sign++ % SIGNS.length, v = 1 - (s + 1) / SIGNS.length, z = sill + (low - sill) * 0.775, hh = w * 0.125
            const p = lerp(front, [front[0] - dir[0], front[1] - dir[1]], w / 2), q = lerp(front, [front[0] + dir[0], front[1] + dir[1]], w / 2)
            signs.face([up(p, z), up(q, z), up(q, z + hh), up(p, z + hh)], 0xffffff, [[0, v], [1, v], [1, v + 1 / SIGNS.length], [0, v + 1 / SIGNS.length]])
          }
        }
        if (style.roof === 'platibanda' && length > 6) pediment(a, c, b.h + 0.85, color, extras)
      })
    })

    const open = ring.map((a, i) => covered(a, ring[(i + 1) % ring.length], self) < b.h - 1)
    if (tileRoof) tiled(ring, b.h, open.map((f) => f ? 0.55 : -0.01), 0.52, tiles, solid, near, color)
    else if (quad && floors <= 4 && style.roof === 'platibanda') tiled(ring, b.h, ring.map(() => -0.23), 0.3, tiles, solid, false, color)
    else {
      const shape = new THREE.Shape(ring.map((p) => new THREE.Vector2(...p)))
      shape.holes.push(...b.p.slice(1).map((h) => new THREE.Path(h.map((p) => new THREE.Vector2(...p)))))
      flats.push(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, base + b.h, 0).toNonIndexed())
    }
    if (detail && !tileRoof) {
      parapet(ring, open, b.h, 0.85, color, walls, solid)
      if (style.roof === 'platibanda') band(ring, open, b.h - 0.3, b.h, 0.28, TRIM, solid)
      else band(ring, open, b.h - 0.15, b.h, 0.12, TRIM, solid)
    }
    if (detail && floors > 1 && floors <= 4 && !style.marquise) band(ring, open, tall - 0.1, tall + 0.1, 0.1, TRIM, solid)
    if (floors > 5) { // casa de máquinas e caixa d'água
      const c = ring.reduce((s, p) => [s[0] + p[0] / ring.length, s[1] + p[1] / ring.length] as Point, [0, 0] as Point)
      const e = span(ring[0], ring[1])
      if (inside(c, ring)) solid.box(c[0], c[1], [(ring[1][0] - ring[0][0]) / e, (ring[1][1] - ring[0][1]) / e], 4.5, 3.5, b.h, b.h + 3, 0xcfc8bc)
    }
  }
  for (let i = 0; i < own.length; i++) {
    raise(own[i], i)
    if (i % 3 === 2) yield
  }
  solid.base = 0
  for (const g of flats) {
    const p = g.getAttribute('position').array
    for (let i = 0; i < p.length; i += 9)
      solid.face([0, 3, 6].map((k) => [p[i + k], -p[i + k + 2], p[i + k + 1]] as P3), 0xa39a8e)
  }
  yield

  const paint = once('reboco', () => new THREE.MeshLambertMaterial({ vertexColors: true, name: 'reboco' }))
  const meshes = [walls.mesh(once('fachada', () => facadeMaterial(light))), solid.mesh(paint),
    tiles.mesh(once('telha', () => new THREE.MeshLambertMaterial({ map: roofTile(), vertexColors: true }))), extras.mesh(paint)]
  yield
  scene.add(casters(meshes, 120))
  yield
  // A sombra vem só dos blocos simples acima.
  for (const m of meshes) m.castShadow = false
  const small: THREE.Group[] = []
  for (const m of meshes.slice(0, 3)) {
    scene.add(chunks(m, Infinity))
    yield
  }
  small.push(chunks(meshes[3], 60, 230), chunks(fine.mesh(paint, false), 60, 90),
    chunks(signs.mesh(once('letreiros', () => new THREE.MeshLambertMaterial({ map: signTexture(), vertexColors: true })), false), Infinity, 150))
  scene.add(...small)
  return small
}
