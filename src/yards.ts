import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { chunks } from './chunks.ts'
import { type Contact, type P3, Solid } from './solid.ts'
import type { MapData, Point } from './types.ts'

const WHITE = 0xe9e6df, STEEL = 0x8d979c, ROOF = 0xdfe3e2, FLOOR = 0xb9b1a4, DARK = 0x2f3438, GLASS = 0x2b3a44
const PAINTS = [0xf2f2f0, 0xc2c6ca, 0x3a3d42, 0xb8322c, 0x2f5f8f, 0xe9e4d6, 0x7d8288, 0x1f2a38, 0xd9d9d6, 0x8b1f24]

/** Frente (seno, cosseno) e direita de um rumo. */
const axes = (a: number): [Point, Point] => [[Math.sin(a), Math.cos(a)], [Math.cos(a), -Math.sin(a)]]

/** Contorno de um veículo parado, para as paredes de colisão. */
export function footprint([x, y, a]: number[], length: number, width: number): Point[] {
  const [f, r] = axes(a)
  return [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([i, j]): Point =>
    [x + f[0] * i * length / 2 + r[0] * j * width / 2, y + f[1] * i * length / 2 + r[1] * j * width / 2])
}

/** Paredes dos carros, ônibus e colunas parados. */
export function parkedWalls(map: MapData): Point[][][] {
  return [...map.bays.filter((b) => b[3]).map((b) => [footprint(b, 3.9, 1.7)]), ...map.buses.map((b) => [footprint(b, 10.4, 2.4)]),
    ...map.taxis.map((t) => [footprint(t, 3.9, 1.7)]), ...map.tents.map((t) => [footprint(t, 2.4, 2.2)])]
}

/** Carro simples para estacionamentos: poucas faces, lido bem a partir de 5 m. */
export function sedan(s: Solid, x: number, y: number, a: number, paint: number, taxi = false) {
  const [f, r] = axes(a)
  const at = (z: number, side: number, h: number): P3 => [x + f[0] * z + r[0] * side, y + f[1] * z + r[1] * side, h]
  // Perfil: frente positiva. Cada par vira uma faixa de lado a lado.
  const strip = (line: [number, number, number][], color: (i: number) => number) => {
    for (let i = 1; i < line.length; i++) {
      const [z0, h0, w0] = line[i - 1], [z1, h1, w1] = line[i]
      s.face([at(z1, -w1, h1), at(z1, w1, h1), at(z0, w0, h0), at(z0, -w0, h0)], color(i))
    }
  }
  strip([[1.95, 0.3, 0.82], [1.95, 0.72, 0.82], [0.95, 0.92, 0.82], [0.2, 1.42, 0.62], [-1.3, 1.42, 0.62], [-1.8, 0.95, 0.82], [-1.95, 0.3, 0.82]], (i) => i === 3 || i === 5 ? GLASS : taxi && i !== 4 ? 0xd23a34 : paint)
  if (taxi) {
    s.box(x, y, f, 0.5, 0.22, 1.42, 1.56, 0xf4f0dc)
    for (const k of [-1, 1]) for (let i = 0; i < 9; i++) s.box(x + f[0] * (i * 0.4 - 1.6) + r[0] * k * 0.825, y + f[1] * (i * 0.4 - 1.6) + r[1] * k * 0.825, f, 0.2, 0.02, i % 2 ? 0.72 : 0.64, i % 2 ? 0.8 : 0.72, 0x24508f)
  }
  for (const k of [-1, 1]) {
    const body: P3[] = [at(1.95, k * 0.82, 0.3), at(1.95, k * 0.82, 0.72), at(0.95, k * 0.82, 0.92), at(-1.8, k * 0.82, 0.95), at(-1.95, k * 0.82, 0.3)]
    const cabin: P3[] = [at(0.95, k * 0.82, 0.92), at(0.2, k * 0.62, 1.42), at(-1.3, k * 0.62, 1.42), at(-1.8, k * 0.82, 0.95)]
    s.face(k > 0 ? body : body.reverse(), paint)
    s.face(k > 0 ? cabin : cabin.reverse(), GLASS)
    for (const z of [1.22, -1.25]) {
      const wheel = Array.from({ length: 8 }, (_, i): P3 => at(z + Math.cos(i * Math.PI / 4) * 0.31, k * 0.85, 0.31 + Math.sin(i * Math.PI / 4) * 0.31))
      s.face(k > 0 ? wheel : wheel.reverse(), DARK)
    }
    for (const [z, color] of [[1.97, 0xfff2cf], [-1.97, 0xb3202a]]) s.box(...point(at(z, k * 0.6, 0)), r, 0.32, 0.04, 0.62, 0.76, color)
  }
}
const point = (p: P3): [number, number] => [p[0], p[1]]

function bus(s: Solid, x: number, y: number, a: number, id: number) {
  const [f, r] = axes(a), stripe = [0x1a4f96, 0xe9e9e6, 0x1a4f96][id % 3]
  s.box(x, y, f, 10.4, 2.4, 0.4, 1.35, 0x1f6fc4)
  s.box(x, y, f, 10.42, 2.42, 0.7, 0.95, stripe)
  s.box(x, y, f, 10.3, 2.32, 1.35, 2.45, GLASS)
  s.box(x, y, f, 10.4, 2.4, 2.45, 2.95, 0xf2f2f0)
  for (let i = -3; i <= 3; i++) s.box(x + f[0] * i * 1.5, y + f[1] * i * 1.5, f, 0.12, 2.42, 1.35, 2.45, 0xe9e9e6)
  for (const z of [-3, 3.2]) for (const k of [-1, 1]) s.box(x + f[0] * z + r[0] * k * 1.1, y + f[1] * z + r[1] * k * 1.1, f, 0.9, 0.26, 0, 0.9, DARK)
}

/** Cobertura aberta sobre colunas, como nos terminais de ônibus. */
function canopy(s: Solid, small: Solid, ring: Point[], h: number) {
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], length = Math.hypot(b[0] - a[0], b[1] - a[1])
    const side = (low: number, high: number, color: number) => s.face([[a[0], a[1], low], [b[0], b[1], low], [b[0], b[1], high], [a[0], a[1], high]], color)
    side(h, h + 0.55, 0x0b5d7a)
    side(0, 0.16, 0xe2c14a)
    if (length < 1) return
    const dir: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length], into: Point = [-dir[1], dir[0]]
    const n = Math.max(1, Math.round(length / 9))
    for (let k = 0; k < n; k++) {
      const t = (length * (k + 0.5)) / n, x = a[0] + dir[0] * t + into[0] * 1.6, y = a[1] + dir[1] * t + into[1] * 1.6
      small.cone(x, y, 0.16, h, 0.16, 0.16, 8, STEEL)
      small.box(x, y, into, 2.4, 0.14, h - 0.35, h - 0.1, STEEL)
      if (length > 20 && k % 2 === 0) {
        const bx = x + into[0] * 1.5, by = y + into[1] * 1.5
        small.box(bx, by, dir, 2.2, 0.45, 0.58, 0.66, 0x0b5d7a)
        for (const e of [-0.9, 0.9]) small.box(bx + dir[0] * e, by + dir[1] * e, dir, 0.08, 0.4, 0.16, 0.58, STEEL)
      }
    }
  })
}

const plate = (rings: Point[][], y: number, color: number, down = false) => {
  const shape = new THREE.Shape(rings[0].map((p) => new THREE.Vector2(...p)))
  shape.holes.push(...rings.slice(1).map((h) => new THREE.Path(h.map((p) => new THREE.Vector2(...p)))))
  const g = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, y, 0).toNonIndexed()
  if (down) { // virado para baixo: troca a ordem de cada triângulo
    const p = g.getAttribute('position')
    for (let i = 0; i < p.count; i += 3) {
      const [x, h, z] = [p.getX(i), p.getY(i), p.getZ(i)]
      p.setXYZ(i, p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1))
      p.setXYZ(i + 1, x, h, z)
    }
    g.computeVertexNormals()
  }
  g.deleteAttribute('uv')
  const c = new THREE.Color(color), n = g.getAttribute('position').count
  g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3))
  return g
}

/** Pátios: vagas, carros e ônibus parados, terminais, faixas de pedestres, pontos e meio-fio. */
export function createYards(map: MapData, scene: THREE.Scene, contact: Contact): THREE.Group[] {
  const paint = new Solid(), fleet = new Solid(), frame = new Solid(), small = new Solid()
  const line = (x: number, y: number, dir: Point, w: number, d: number, color = WHITE) => {
    const at = (i: number, j: number): P3 => [x + dir[0] * w * i - dir[1] * d * j, y + dir[1] * w * i + dir[0] * d * j, 0.105]
    paint.face([at(-0.5, -0.5), at(0.5, -0.5), at(0.5, 0.5), at(-0.5, 0.5)], color)
  }

  map.bays.forEach(([x, y, a, full], i) => {
    const [f, r] = axes(a)
    for (const k of [-1, 1]) line(x + r[0] * k * 1.3, y + r[1] * k * 1.3, f, 5, 0.1)
    if (full) {
      sedan(fleet, x, y, a + (i % 7 === 0 ? Math.PI : 0), PAINTS[(i * 7 + (i >> 3)) % PAINTS.length])
      contact.spot(x, y, 2.3, 0.45)
    }
  })
  map.buses.forEach(([x, y, a], i) => {
    bus(fleet, x, y, a, i)
    contact.spot(x, y, 3.4, 0.45)
  })
  for (const [x, y, a, width] of map.zebras) {
    const [f, r] = axes(a), n = Math.floor((width - 0.6) / 1)
    for (let k = 0; k < n; k++) {
      const t = (k - (n - 1) / 2) * 1
      line(x + r[0] * t, y + r[1] * t, f, 3, 0.5)
    }
  }
  for (const [x, y, a] of map.stops) {
    const [f, r] = axes(a)
    small.box(x, y, r, 3.8, 1.5, 2.45, 2.55, 0x0b5d7a)
    small.box(x - f[0] * 0.65, y - f[1] * 0.65, r, 3.5, 0.06, 0.35, 2.2, 0x9fb7bf)
    for (const k of [-1.7, 1.7]) small.box(x + r[0] * k - f[0] * 0.65, y + r[1] * k - f[1] * 0.65, r, 0.09, 0.09, 0, 2.45, STEEL)
    small.box(x - f[0] * 0.3, y - f[1] * 0.3, r, 2.6, 0.4, 0.42, 0.5, 0x8a6242)
  }

  // Meio-fio ao longo do asfalto.
  for (const rings of [...map.roads, ...map.parking]) for (const ring of rings) ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], length = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (length < 0.2) return
    const n: Point = [((b[1] - a[1]) / length) * 0.22, (-(b[0] - a[0]) / length) * 0.22]
    paint.face([[a[0], a[1], 0.112], [a[0] + n[0], a[1] + n[1], 0.112], [b[0] + n[0], b[1] + n[1], 0.112], [b[0], b[1], 0.112]], 0xcfc9bd)
  })

  const roofs: THREE.BufferGeometry[] = []
  for (const { p, h } of map.canopies) {
    canopy(frame, small, p[0], h)
    roofs.push(plate(p, h + 0.55, ROOF), plate(p, h, 0xc9cfce, true), plate(p, 0.16, FLOOR))
  }

  const material = new THREE.MeshLambertMaterial({ vertexColors: true })
  const add = (geometry: THREE.BufferGeometry, size: number, far: number, shadow: boolean) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.castShadow = shadow
    mesh.receiveShadow = true
    const group = chunks(mesh, size, far)
    scene.add(group)
    return group
  }
  if (roofs.length) add(mergeGeometries([frame.geometry(), ...roofs]), 200, 0, true)
  return [add(paint.geometry(), 110, 240, false), add(fleet.geometry(), 80, 380, true), add(small.geometry(), 90, 260, true)]
}
