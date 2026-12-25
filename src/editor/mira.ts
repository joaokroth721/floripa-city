import * as THREE from 'three'
import { corners, hash, lookOf } from '../buildings.ts'
import { footing } from '../relief.ts'
import { outward } from '../solid.ts'
import type { Building, Point } from '../types.ts'
import { type Block, contains, type Model, type Spot, type Thing } from './modelo.ts'

type P3 = [number, number, number]
/** Raio no mapa: x = leste, y = norte, z = altura. */
export interface Ray { from: P3; to: P3 }
export interface Aim { thing?: Thing; /** Peça que o jogo põe sozinho: não está no arquivo do mapa. */ fixed?: boolean; at: P3; far: number }
type Ground = (x: number, y: number) => number
/** Mobiliário do começo do percurso, de src/props.ts. */
export interface Loose { x: number; y: number; kind: { size: number[] } }

export function rayAt(camera: THREE.PerspectiveCamera, x: number, y: number): Ray {
  camera.updateMatrixWorld()
  const p = new THREE.Vector3(x, y, 0.5).unproject(camera).sub(camera.position).normalize(), o = camera.position
  return { from: [o.x, -o.z, o.y], to: [p.x, -p.z, p.y] }
}

interface Shape { r: number; tall: number; crown?: [height: number, radius: number] }
/** Tamanho aproximado do que se vê, para apontar e para destacar. */
export function shapeOf({ kind, tipo, at }: Spot): Shape {
  if (kind === 'banco') return { r: 1, tall: 1 }
  if (kind === 'poste') return { r: 0.4, tall: tipo === 'orla' ? 8 : 3.9 }
  if (tipo === 'palmeira') return { r: 0.45, tall: 7.5, crown: [8, 2.4] }
  if (tipo === 'imperial') return { r: 0.45, tall: 10, crown: [10.6, 2.4] }
  const size = (0.85 + (hash(at) % 50) / 110) * (tipo === 'alta' ? 2.3 : 1)
  return { r: 0.35 * size, tall: 3.4 * size, crown: [4.6 * size, 2.1 * size] }
}

export const middleOf = (b: Building): Point => {
  const [xs, ys] = [0, 1].map((k) => b.p[0].map((p) => p[k]))
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
}
/** O que se vê acima das paredes, como em src/buildings.ts: platibanda, frontões e a inclinação do telhado. */
interface Outline { base: number; low: number; x: number; y: number; r: number; edge: number; pitch: number; long: [Point, Point][]; crest: Set<Point> }
const outlines = new WeakMap<Building, Outline>()
const span = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])
const half = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]

function outlineOf(b: Building, model: Model): Outline {
  const { route, light } = model
  let o = outlines.get(b)
  if (o) return o
  const [x, y] = middleOf(b), r = Math.max(...b.p[0].map((p) => span(p, [x, y]))), away = (p: Point) => Math.min(...route.map((q) => span(p, q)))
  o = { ...footing(b.p[0]), x, y, r, edge: b.n ? 4 : 0, pitch: 0, long: [], crest: new Set() }
  if (!b.n) {
    const { floors, style: { roof } } = lookOf(hash(b.p[0][0]), b.h, middleOf(b), b.x), ring = corners(b.p[0]), quad = ring.length === 4, tiled = roof === 'telha' && quad && b.p.length === 1
    const next = (p: Point[], i: number) => p[(i + 1) % p.length]
    if (!tiled && (!light || ring.some((p, i) => away(p) < 55 || away(half(p, next(ring, i))) < 55))) o.edge = 0.85
    o.pitch = tiled ? 0.52 : quad && floors <= 4 && roof === 'platibanda' ? 0.3 : 0
    if (o.pitch) {
      const sides = ring.map((p, i): [Point, Point] => [p, next(ring, i)]), size = (i: number) => span(...sides[i])
      o.long = size(0) + size(2) >= size(1) + size(3) ? [sides[0], sides[2]] : [sides[1], sides[3]]
    }
    if (o.edge && roof === 'platibanda') b.p[0].forEach((p, i) => { const q = next(b.p[0], i); const n = outward(p, q), m = half(p, q); if (span(p, q) > 6 && !model.built(m[0] + n[0] * 0.5, m[1] + n[1] * 0.5) && Math.min(away(p), away(q), away(half(p, q))) < 16) o!.crest.add(p) })
  }
  outlines.set(b, o)
  return o
}

function throughBlock({ from: [x, y, z], to: [i, j, k] }: Ray, b: Building, reach: number, model: Model): number {
  const { base, low, x: cx, y: cy, r, edge, pitch, long, crest } = outlineOf(b, model), flat = Math.hypot(i, j)
  // Longe da linha do olhar, nem se calcula.
  if (Math.abs((cx - x) * j - (cy - y) * i) > r * flat || (cx - x) * i + (cy - y) * j < -r * flat) return Infinity
  if (contains(b.p, x, y)) return Infinity
  const top = base + b.h, cuts: number[] = []
  let best = reach
  for (const ring of b.p) for (let n = 0; n < ring.length; n++) {
    const p = ring[n], q = ring[(n + 1) % ring.length], ex = q[0] - p[0], ey = q[1] - p[1], det = i * ey - j * ex
    if (Math.abs(det) < 1e-9) continue
    const t = ((p[0] - x) * ey - (p[1] - y) * ex) / det, u = ((p[0] - x) * j - (p[1] - y) * i) / det
    if (t <= 0 || u < 0 || u > 1) continue
    cuts.push(t)
    const high = top + edge + (crest.has(p) && Math.abs(u - 0.5) * Math.hypot(ex, ey) < 1.8 ? 1 : 0)
    if (t < best && z + k * t < high && z + k * t > low - 1) best = t
  }
  if (!cuts.length) return Infinity
  // Por cima das paredes: a laje, ou o telhado que sobe a partir dos lados compridos.
  const end = Math.min(best, Math.max(...cuts))
  for (let t = Math.min(...cuts); t < end; t += pitch ? 0.4 : end) {
    const s = pitch ? t : (top - z) / k, px = x + i * s, py = y + j * s
    if (s <= 0 || s >= end || !contains(b.p, px, py)) continue
    const rise = pitch ? Math.min(4.5, Math.min(...long.map(([p, q]) => Math.abs((q[0] - p[0]) * (py - p[1]) - (q[1] - p[1]) * (px - p[0])) / span(p, q))) * pitch) : 0.01
    if (z + k * s <= top + rise) { best = s; break }
  }
  return best < reach ? best : Infinity
}

function throughShape({ from: [x, y, z], to: [i, j, k] }: Ray, [px, py]: Point, { r, tall, crown }: Shape, ground: Ground): number {
  const flat = i * i + j * j, dx = px - x, dy = py - y, t = (dx * i + dy * j) / (flat || 1e-9)
  if (t < 0.5) return Infinity
  const side = Math.abs(dx * j - dy * i) / Math.sqrt(flat || 1e-9), base = ground(px, py), h = z + k * t - base
  // De longe um poste é fino demais para o dedo: a folga cresce com a distância.
  if (side < Math.max(r, t * 0.012) && h > -0.3 && h < tall) return t
  if (!crown) return Infinity
  const dz = base + crown[0] - z, along = dx * i + dy * j + dz * k, off = dx * dx + dy * dy + dz * dz - along * along
  return along > 0 && off < crown[1] ** 2 ? along - Math.sqrt(crown[1] ** 2 - off) : Infinity
}

/** O primeiro prédio, árvore, poste, banco ou chão no caminho do olhar. */
export function aim(ray: Ray, model: Model, ground: Ground, fixed: Loose[], reach: number): Aim | null {
  const { from: [x, y, z], to: [i, j, k] } = ray
  let far = reach, thing: Thing | undefined, held = false, hit = false
  const nearest = (t: number, found?: Thing) => { if (t < far) { far = t; thing = found; held = !found; hit = true } }
  const blocks = (list: Block[]) => { for (const b of list) nearest(throughBlock(ray, b.b, reach, model), b) }
  blocks(model.landmarks())
  for (const key of model.near(x, y, reach)) {
    blocks(model.blocks(key))
    for (const s of model.spots(key)) if (Math.hypot(s.at[0] - x, s.at[1] - y) < reach) nearest(throughShape(ray, s.at, shapeOf(s), ground), s)
  }
  for (const { x: px, y: py, kind: { size: [w, d, h] } } of fixed) nearest(throughShape(ray, [px, py], { r: Math.max(w, d) / 2, tall: h }, ground))
  for (let t = 1, last = 0; t < far; last = t, t += Math.max(0.5, t * 0.03)) {
    const under = (s: number) => z + k * s < ground(x + i * s, y + j * s)
    if (!under(t)) continue
    let [a, b] = [last, t]
    for (let n = 0; n < 12; n++) { const m = (a + b) / 2; if (under(m)) b = m; else a = m }
    return { at: [x + i * b, y + j * b, z + k * b], far: b }
  }
  return hit ? { thing, fixed: held, far, at: [x + i * far, y + j * far, z + k * far] } : null
}

const SUN = 0xffd23f
/** Destaque em volta do alvo: contorno forte, que aparece até atrás de outra coisa, e um véu amarelo. */
export class Mark {
  readonly group = new THREE.Group()
  private line = new THREE.LineBasicMaterial({ color: SUN, depthTest: false, transparent: true, fog: false })
  private veil: THREE.MeshBasicMaterial
  /** Linhas têm um pixel só: o contorno forte leva também barras. */
  private bar: THREE.MeshBasicMaterial | null = null
  constructor(strong: boolean) {
    if (strong) this.bar = new THREE.MeshBasicMaterial({ color: SUN, depthTest: false, transparent: true, fog: false })
    this.line.opacity = strong ? 1 : 0.75
    this.veil = new THREE.MeshBasicMaterial({ color: SUN, transparent: true, opacity: strong ? 0.1 : 0.2, side: THREE.DoubleSide, depthWrite: false, fog: false })
    this.group.renderOrder = 20
  }
  clear() {
    for (const o of this.group.children) {
      (o as THREE.Mesh).geometry.dispose()
      if (o instanceof THREE.InstancedMesh) o.dispose()
    }
    this.group.clear()
  }
  private add(ring: Point[], base: number, top: number) {
    const line: number[] = [], veil: number[] = [], at = (p: Point, z: number) => [p[0], z, -p[1]]
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length]
      line.push(...at(a, base), ...at(b, base), ...at(a, top), ...at(b, top), ...(ring.length < 12 ? [...at(a, base), ...at(a, top)] : []))
      veil.push(...at(a, base), ...at(b, base), ...at(b, top), ...at(a, base), ...at(b, top), ...at(a, top))
    })
    const make = (v: number[]) => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3))
    const lines = new THREE.LineSegments(make(line), this.line), mesh = new THREE.Mesh(make(veil), this.veil)
    lines.renderOrder = mesh.renderOrder = 20
    this.group.add(mesh, lines)
    if (!this.bar || ring.length > 60) return
    const one = new THREE.BoxGeometry(1, 0.09, 0.09), side = new THREE.Vector3(1, 0, 0)
    const bars = new THREE.InstancedMesh(one, this.bar, line.length / 6), a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Quaternion()
    for (let i = 0; i < bars.count; i++) {
      a.fromArray(line, i * 6)
      b.fromArray(line, i * 6 + 3).sub(a)
      const long = b.length()
      bars.setMatrixAt(i, new THREE.Matrix4().compose(a.addScaledVector(b, 0.5), q.setFromUnitVectors(side, b.normalize()), new THREE.Vector3(long || 0.01, 1, 1)))
    }
    bars.frustumCulled = false
    bars.renderOrder = 20
    this.group.add(bars)
  }
  /** Seta no chão para onde a peça olha. */
  private arrow([x, y]: Point, rumo: number, from: number, z: number) {
    const a = (rumo * Math.PI) / 180, f: Point = [Math.sin(a), Math.cos(a)], r: Point = [f[1], -f[0]]
    const at = (i: number, j: number): Point => [x + f[0] * (from + i) + r[0] * j, y + f[1] * (from + i) + r[1] * j]
    this.add([at(0.3, -0.5), at(0.3, 0.5), at(1.5, 0)], z + 0.1, z + 0.12)
  }
  show(thing: Thing, ground: Ground) {
    this.clear()
    if (thing.kind === 'predio') {
      const { b, fix } = thing, [cx, cy] = middleOf(b), { base, low } = footing(b.p[0])
      // Um pouco para fora, para o véu não brigar com a parede.
      const grow = (p: Point): Point => { const d = Math.hypot(p[0] - cx, p[1] - cy) || 1; return [p[0] + ((p[0] - cx) / d) * 0.12, p[1] + ((p[1] - cy) / d) * 0.12] }
      this.add(b.p[0].map(grow), Math.min(base, low) + 0.12, base + b.h + 0.1)
      if (fix?.kind === 'novo_predio') this.arrow([cx, cy], fix.rumo, fix.fundo / 2, ground(cx + Math.sin(fix.rumo * Math.PI / 180) * (fix.fundo / 2 + 1), cy + Math.cos(fix.rumo * Math.PI / 180) * (fix.fundo / 2 + 1)))
      return
    }
    const { r, tall, crown } = shapeOf(thing), z = ground(...thing.at), round = Math.max(0.6, r)
    this.spot(thing.at, z, round, crown ? crown[0] + crown[1] : tall)
    if (thing.rumo !== null) this.arrow(thing.at, thing.rumo, round, z)
  }
  /** Anel em volta de um ponto do chão. */
  spot([x, y]: Point, z: number, r: number, tall: number) {
    this.add(Array.from({ length: 20 }, (_, i): Point => [x + Math.cos(i * 0.314159) * r, y + Math.sin(i * 0.314159) * r]), z + 0.05, z + tall)
  }
}
