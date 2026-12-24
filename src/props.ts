import * as THREE from 'three'
import { BULB, paintMaterial } from './glow.ts'
import { once } from './shared.ts'
import { Walls } from './collision.ts'
import { hash } from './buildings.ts'
import { chunks } from './chunks.ts'
import { drape } from './drape.ts'
import type { KindName, Patch } from './street.ts'
import { type Contact, inside, type P3, Solid, span } from './solid.ts'
import type { MapData, Point } from './types.ts'

const IRON = 0x26302f, WOOD = 0x9a6238, STONE = 0xc9c0b2
type Maker = (s: Solid, x: number, y: number, dir: Point, look: number) => void

/** Bola irregular de folhas ou flores. */
function bush(s: Solid, x: number, y: number, z: number, r: number, color: number) {
  const g = new THREE.IcosahedronGeometry(r, 0), p = g.getAttribute('position')
  for (let i = 0; i < p.count; i += 3)
    s.face([0, 1, 2].map((k) => [x + p.getX(i + k), y - p.getZ(i + k), z + p.getY(i + k) * 0.8] as P3), color)
}

/** Globo leitoso de poste. */
function globe(s: Solid, x: number, y: number, z: number) {
  const g = new THREE.IcosahedronGeometry(0.19, 1), p = g.getAttribute('position')
  for (let i = 0; i < p.count; i += 3) s.face([0, 1, 2].map((k) => [x + p.getX(i + k), y - p.getZ(i + k), z + p.getY(i + k)] as P3), BULB)
}

export const lamp: Maker = (s, x, y) => {
  s.cone(x, y, 0, 0.25, 0.2, 0.17, 8, IRON)
  s.cone(x, y, 0.25, 0.9, 0.11, 0.07, 8, IRON)
  s.cone(x, y, 0.9, 3.3, 0.05, 0.04, 6, IRON)
  // Quatro globos em braços curvos e um no alto, como na Felipe Schmidt.
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2, dx = Math.cos(a), dy = Math.sin(a)
    s.box(x + dx * 0.24, y + dy * 0.24, [dx, dy], 0.5, 0.05, 3.05, 3.11, IRON)
    s.cone(x + dx * 0.46, y + dy * 0.46, 3.11, 3.2, 0.05, 0.09, 6, IRON)
    globe(s, x + dx * 0.46, y + dy * 0.46, 3.36)
  }
  s.cone(x, y, 3.3, 3.5, 0.05, 0.09, 6, IRON)
  globe(s, x, y, 3.68)
}
const bench: Maker = (s, x, y, d) => {
  const n: Point = [-d[1], d[0]]
  for (const e of [-0.7, 0.7]) s.box(x + d[0] * e, y + d[1] * e, d, 0.08, 0.5, 0, 0.42, IRON)
  for (const t of [-0.17, 0, 0.17]) s.box(x + n[0] * t, y + n[1] * t, d, 1.75, 0.13, 0.42, 0.47, WOOD)
  for (const z of [0.58, 0.76]) s.box(x + n[0] * 0.28, y + n[1] * 0.28, d, 1.75, 0.05, z, z + 0.13, WOOD)
  for (const e of [-0.7, 0.7]) s.box(x + d[0] * e + n[0] * 0.24, y + d[1] * e + n[1] * 0.24, d, 0.06, 0.05, 0.4, 0.9, IRON)
}
const planter: Maker = (s, x, y, d, id) => {
  s.cone(x, y, 0, 0.55, 0.42, 0.56, 8, STONE)
  s.cone(x, y, 0.55, 0.63, 0.61, 0.61, 8, 0xddd5c8)
  bush(s, x, y, 0.9, 0.5, 0x55803f)
  bush(s, x + d[0] * 0.25, y + d[1] * 0.25, 1.05, 0.34, 0x6d9a4a)
  for (let i = 0; i < 6; i++) bush(s, x + Math.cos(i + id) * 0.36, y + Math.sin(i + id) * 0.36, 1.05 + (i % 3) * 0.1, 0.09, [0xd9476a, 0xf0b63a, 0xe9e2d2][id % 3])
}
const bin: Maker = (s, x, y) => {
  s.cone(x, y, 0.08, 0.85, 0.2, 0.25, 9, 0x2f6d5b)
  s.cone(x, y, 0.85, 0.92, 0.28, 0.28, 9, IRON)
}
/** Banca de rua com toldo, sem marca nem títulos de verdade. */
const kiosk: Maker = (s, x, y, d) => {
  const n: Point = [-d[1], d[0]], at = (a: number, b: number): Point => [x + d[0] * a + n[0] * b, y + d[1] * a + n[1] * b]
  s.box(x, y, d, 2.6, 1.7, 0, 2.35, 0x2f6d5b)
  s.box(x, y, d, 3, 2.1, 2.35, 2.5, 0xe9dfca)
  for (const side of [-1, 1]) {
    const f: Point = [d[0] * -side, d[1] * -side], c = at(0, side * 0.86)
    s.box(c[0], c[1], d, 2.2, 0.06, 0.9, 2.1, 0x3a2b22)
    for (let r = 0; r < 3; r++) for (let i = 0; i < 7; i++) {
      const p = at(-0.93 + i * 0.31, side * 0.91)
      s.box(p[0], p[1], d, 0.24, 0.03, 0.96 + r * 0.38, 1.27 + r * 0.38, [0xd9573f, 0xf0e2c4, 0x3f7f8c, 0xe5ab3c, 0x8a5a86][(i * 3 + r * 2) % 5])
    }
    const e: P3[] = [-1.4, 1.4].map((a) => [c[0] + f[0] * a, c[1] + f[1] * a, 2.3])
    const o = e.map(([a, b]): P3 => [a + n[0] * side * 0.8, b + n[1] * side * 0.8, 1.98])
    const front: P3[] = [o[0], o[1], e[1], e[0]]
    s.face(front, 0xd9a13a); s.face([...front].reverse(), 0x9a6a2a)
  }
}

/** Mobiliário nas laterais do percurso, fora do caminho principal. */
export function createProps(map: MapData, scene: THREE.Object3D, contact: Contact, street: Patch): THREE.Group {
  const solid = new Solid(), walls = new Walls(map.buildings.map((b) => b.p)), { route } = map
  // O contorno inteiro barra as peças no vão do Mercado; os portões, nos lados curtos, também ficam livres.
  const gates = map.buildings.filter((b) => b.c).flatMap(({ p: [r] }) => r.map((a, i): [number, Point] => {
    const b = r[(i + 1) % r.length]
    return [span(a, b), [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]]
  }).sort((a, b) => a[0] - b[0]).slice(0, 2).map(([, mid]) => mid))
  type Put = (p: Point, dir: Point) => void
  const stand = (name: KindName, make: Maker, looks = 1): Put => (p, dir) => {
    const look = hash(p) % looks
    street.stand(name, p[0], p[1], dir, (s) => make(s, 0, 0, [1, 0], look), look)
  }
  const post = stand('poste', lamp), pot = stand('vaso', planter, 3), seat = stand('banco', bench), waste = stand('lixeira', bin)
  const stall: Put = (p, dir) => {
    kiosk(solid, p[0], p[1], dir, 0)
    street.block(p[0], p[1], dir, 2.6, 1.7)
    contact.spot(p[0], p[1], 2, 0.55)
  }
  const order: [Put, number][] = [[post, 0.6], [pot, 0.9], [seat, 0.9], [post, 0.6], [waste, 0.5], [seat, 0.9], [pot, 0.9]]
  // De 3,4 m do eixo para fora: os pedestres usam até 3 m de cada lado.
  const used: Point[] = map.trees.slice()
  const place = (put: Put, i: number, side: number, need: number, min: number, max: number): boolean => {
    const a = route[i], b = route[Math.min(i + 1, route.length - 1)], l = span(a, b) || 1
    const dir: Point = [((b[0] - a[0]) / l) * side, ((b[1] - a[1]) / l) * side], n: Point = [-dir[1], dir[0]]
    for (let d = max; d >= min; d -= 0.2) {
      const p: Point = [a[0] + n[0] * d, a[1] + n[1] * d]
      if (walls.sight(a[0], a[1], p[0], p[1]) < 1 || walls.clearance(p[0], p[1], need) < need) continue
      if (map.roads.some(([ring, ...holes]) => inside(p, ring) && !holes.some((h) => inside(p, h)))) continue
      if (gates.some((q) => span(p, q) < 8)) continue
      if (used.some((q) => span(p, q) < need + 1.2)) continue
      put(p, dir)
      used.push(p)
      return true
    }
    return false
  }
  for (const [i, side] of [[4, 1], [19, -1]]) place(stall, i, side, 1.9, 5, 7)
  let k = 0
  for (let i = 1; i < route.length - 2; i++) for (const side of [-1, 1]) {
    if ((i + (side > 0 ? 1 : 0)) % 2) continue
    const [put, need] = order[k % order.length]
    if (place(put, i, side, need, 3.4, 4.6)) k++
  }
  // As lojas do percurso clareiam o calçadão de ponta a ponta.
  for (let i = 0; i < route.length; i += 2) street.light(route[i][0], route[i][1], 3.2, 13, 0.32, true)
  const mesh = new THREE.Mesh(drape(solid.geometry()), once('pintura', paintMaterial))
  mesh.castShadow = mesh.receiveShadow = true
  const all = chunks(mesh, 60, 200)
  scene.add(all)
  return all
}
