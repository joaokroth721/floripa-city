import * as THREE from 'three'
import { BULB, paintMaterial } from './glow.ts'
import { once } from './shared.ts'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { chunks } from './chunks.ts'
import { drape } from './drape.ts'
import type { Drawn } from './actors.ts'
import { type P3, Solid } from './solid.ts'
import type { Patch } from './street.ts'
import { seam } from './tiles.ts'
import type { MapData, Point } from './types.ts'

const WHITE = 0xe9e6df, STEEL = 0x8d979c, ROOF = 0xdfe3e2, FLOOR = 0xb9b1a4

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

/** Carros e ônibus parados nos pátios; quem desenha é CarsView. */
export function parkedFleet(map: MapData): Drawn[] {
  return [
    ...map.bays.flatMap(([x, y, a, full], i): Drawn[] => full ? [{ x, y, heading: a + (i % 7 === 0 ? Math.PI : 0), speed: 0, length: 4.2, look: i * 7 + (i >> 3) }] : []),
    ...map.taxis.map(([x, y, heading], i): Drawn => ({ x, y, heading, speed: 0, length: 4.2, look: i, taxi: true })),
    ...map.buses.map(([x, y, heading], i): Drawn => ({ x, y, heading, speed: 0, length: 10.4, look: i * 8, bus: true })),
  ]
}

/** Cobertura aberta sobre colunas, como nos terminais de ônibus. */
function canopy(s: Solid, small: Solid, ring: Point[], h: number, street: Patch) {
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
      street.post(x, y, 0.17)
      small.box(x, y, into, 2.4, 0.14, h - 0.35, h - 0.1, STEEL)
      // Calha de luz presa na viga.
      if (k % 2 === 0) {
        small.box(x + into[0] * 1.6, y + into[1] * 1.6, dir, 2.4, 0.16, h - 0.14, h - 0.06, BULB)
        street.light(x + into[0] * 1.6, y + into[1] * 1.6, h - 0.1, 11, 0.8)
      }
      if (length > 20 && k % 2 === 0) {
        const bx = x + into[0] * 1.5, by = y + into[1] * 1.5
        small.box(bx, by, dir, 2.2, 0.45, 0.58, 0.66, 0x0b5d7a)
        street.block(bx, by, dir, 2.2, 0.45, 0.57)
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

/** Pátios: vagas, terminais, faixas de pedestres, pontos e meio-fio. */
export function* createYards(map: MapData, scene: THREE.Object3D, street: Patch): Generator<void, THREE.Group[]> {
  const paint = new Solid(), frame = new Solid(), small = new Solid()
  const line = (x: number, y: number, dir: Point, w: number, d: number, color = WHITE) => {
    const at = (i: number, j: number): P3 => [x + dir[0] * w * i - dir[1] * d * j, y + dir[1] * w * i + dir[0] * d * j, 0.105]
    paint.face([at(-0.5, -0.5), at(0.5, -0.5), at(0.5, 0.5), at(-0.5, 0.5)], color)
  }

  map.bays.forEach(([x, y, a]) => {
    const [f, r] = axes(a)
    for (const k of [-1, 1]) line(x + r[0] * k * 1.3, y + r[1] * k * 1.3, f, 5, 0.1)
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
    street.block(x - f[0] * 0.65, y - f[1] * 0.65, r, 3.6, 0.1)
    street.block(x - f[0] * 0.3, y - f[1] * 0.3, r, 2.6, 0.4, 0.42)
    small.box(x, y, r, 3.8, 1.5, 2.45, 2.55, 0x0b5d7a)
    small.box(x - f[0] * 0.65, y - f[1] * 0.65, r, 3.5, 0.06, 0.35, 2.2, 0x9fb7bf)
    for (const k of [-1.7, 1.7]) small.box(x + r[0] * k - f[0] * 0.65, y + r[1] * k - f[1] * 0.65, r, 0.09, 0.09, 0, 2.45, STEEL)
    small.box(x - f[0] * 0.3, y - f[1] * 0.3, r, 2.6, 0.4, 0.42, 0.5, 0x8a6242)
  }

  // Meio-fio ao longo do asfalto.
  for (const rings of [...map.roads, ...map.parking]) for (const ring of rings) ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], length = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (length < 0.2 || seam(a, b)) return
    const n: Point = [((b[1] - a[1]) / length) * 0.22, (-(b[0] - a[0]) / length) * 0.22]
    paint.face([[a[0], a[1], 0.112], [a[0] + n[0], a[1] + n[1], 0.112], [b[0] + n[0], b[1] + n[1], 0.112], [b[0], b[1], 0.112]], 0xcfc9bd)
  })

  const roofs: THREE.BufferGeometry[] = []
  for (const { p, h } of map.canopies) {
    canopy(frame, small, p[0], h, street)
    roofs.push(plate(p, h + 0.55, ROOF), plate(p, h, 0xc9cfce, true), plate(p, 0.16, FLOOR))
  }

  const material = once('pintura', paintMaterial)
  const add = (geometry: THREE.BufferGeometry, size: number, far: number, shadow: boolean) => {
    const mesh = new THREE.Mesh(drape(geometry), material)
    mesh.castShadow = shadow
    mesh.receiveShadow = true
    const group = chunks(mesh, size, far)
    scene.add(group)
    return group
  }
  if (roofs.length) add(mergeGeometries([frame.geometry(), ...roofs]), 200, 0, true)
  yield
  const lines = add(paint.geometry(), 110, 240, false)
  yield
  return [lines, add(small.geometry(), 90, 260, true)]
}
