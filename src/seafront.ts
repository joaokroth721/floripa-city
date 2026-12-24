import * as THREE from 'three'
import { BULB, paintMaterial } from './glow.ts'
import { once } from './shared.ts'
import { chunks } from './chunks.ts'
import { drape } from './drape.ts'
import { type Contact, Solid } from './solid.ts'
import type { Patch } from './street.ts'
import type { MapData, Point } from './types.ts'

const STONE = 0x9d958a, WOOD = 0x8a6242, STEEL = 0xd6d8d6, DARK = 0x3b4045, WHITE = 0xe9ebe8, BLUE = 0x2f7fc0, BARK = 0x8d7458
const LEAF = [0x5f8e4c, 0x6f9c50, 0x54803f]

/** Folhas em arco: três segmentos que caem para fora. */
export function palm(s: Solid, x: number, y: number, id: number, royal = false) {
  const tall = royal ? 9.5 + (id % 4) * 0.7 : 6.5 + (id % 5) * 0.55, lean = royal ? 0.1 : 0.5 + (id % 3) * 0.25, turn = id * 1.7
  const at = (k: number): Point => [x + Math.cos(turn) * lean * k * k, y + Math.sin(turn) * lean * k * k]
  for (let i = 0; i < 8; i++) {
    const [a, b] = [at(i / 8), at((i + 1) / 8)]
    s.cone((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (tall * i) / 8, (tall * (i + 1)) / 8 + 0.05, (royal ? 0.28 : 0.2) - i * 0.01, (royal ? 0.275 : 0.19) - i * 0.01, 6, royal ? 0xc3bcae : BARK)
  }
  const top = at(1)
  // Na imperial, o palmito verde fica entre o tronco e as folhas.
  if (royal) s.cone(top[0], top[1], tall - 1.1, tall + 0.2, 0.2, 0.12, 6, 0x7fa350)
  for (let i = 0; i < 11; i++) {
    const a = turn + (i * Math.PI * 2) / 11, dx = Math.cos(a), dy = Math.sin(a), low = i % 2 ? 0.7 : 0
    const line: [number, number][] = [[0, tall], [1.2, tall + 0.7 - low * 0.6], [2.4, tall + 0.3 - low], [3.2, tall - 0.9 - low]]
    for (let k = 0; k < 3; k++) {
      const w0 = [0.12, 0.34, 0.28][k], w1 = [0.34, 0.28, 0.03][k], [r0, h0] = line[k], [r1, h1] = line[k + 1]
      const p = (r: number, w: number, h: number): [number, number, number] => [top[0] + dx * r - dy * w, top[1] + dy * r + dx * w, h]
      s.face([p(r0, -w0, h0), p(r0, w0, h0), p(r1, w1, h1), p(r1, -w1, h1)], LEAF[(id + i) % 3])
      s.face([p(r1, -w1, h1), p(r1, w1, h1), p(r0, w0, h0), p(r0, -w0, h0)], LEAF[(id + i) % 3])
    }
  }
}

/** Muro de arrimo, trapiche e mobiliário da Beira-Mar. Devolve o que pode sumir de longe. */
export function createSeafront(map: MapData, scene: THREE.Object3D, contact: Contact, street: Patch): THREE.Group {
  const edge = new Solid(), small = new Solid()
  const wall = (a: Point, b: Point, low: number, high: number, color: number) => {
    edge.face([[a[0], a[1], low], [b[0], b[1], low], [b[0], b[1], high], [a[0], a[1], high]], color)
    edge.face([[b[0], b[1], low], [a[0], a[1], low], [a[0], a[1], high], [b[0], b[1], high]], color)
  }
  for (const line of map.coast) for (let i = 1; i < line.length; i++) wall(line[i - 1], line[i], -2.6, 0.02, STONE)

  for (const [ring] of map.pier) {
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length], length = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(length / 2.2))
      // Sem guarda-corpo onde o trapiche encosta em terra.
      const mid: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
      const wet = map.coast.some((line) => line.some((p, k) => k && near(mid, line[k - 1], p) < 1.2))
      wall(a, b, -0.45, 0.13, 0x6f4e36)
      if (!wet || length < 1) return
      const dir: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length]
      street.block(mid[0], mid[1], dir, length, 0.1, 1.16)
      for (const h of [0.35, 0.72, 1.1]) small.box(mid[0], mid[1], dir, length, 0.06, h, h + 0.06, STEEL)
      for (let k = 0; k <= n; k++) {
        const x = a[0] + dir[0] * (length * k) / n, y = a[1] + dir[1] * (length * k) / n
        small.box(x, y, dir, 0.16, 0.16, 0.1, 1.24, BLUE)
        if (k % 6 === 3) street.light(x, y, 1.5, 8, 0.8)
        if (k % 6 === 3) small.box(x, y, dir, 0.2, 0.2, 1.24, 1.42, BULB)
        if (k % 3 === 0) edge.cone(x, y, -3, 0, 0.22, 0.22, 6, 0x6f6a62)
      }
    })
  }

  for (const [x, y, sea] of map.orla.lamps) {
    const out: Point = [Math.sin(sea), Math.cos(sea)]
    street.stand('posteOrla', x, y, out, (s) => {
      s.cone(0, 0, 0, 0.5, 0.17, 0.12, 6, WHITE)
      s.cone(0, 0, 0.5, 8, 0.1, 0.065, 6, WHITE)
      s.box(0, 0, [1, 0], 2.6, 0.08, 7.9, 8, WHITE)
      for (const k of [-1, 1]) s.box(k * 1.3, 0, [1, 0], 0.62, 0.24, 7.8, 7.92, BULB)
    })
  }
  for (const [x, y, sea] of map.orla.benches) {
    const along: Point = [Math.cos(sea), -Math.sin(sea)], east: Point = [1, 0]
    // O encosto fica do lado de terra.
    street.stand('bancoOrla', x, y, along, (s) => {
      s.box(0, 0, east, 1.8, 0.45, 0.42, 0.5, WOOD)
      s.box(0, -0.25, east, 1.8, 0.07, 0.55, 0.95, WOOD)
      for (const k of [-0.7, 0.7]) s.box(k, 0, east, 0.1, 0.42, 0, 0.42, DARK)
    })
  }
  map.orla.palms.forEach(([x, y], i) => {
    palm(small, x, y, i * 7 + Math.abs(Math.round(x)))
    contact.spot(x, y, 0.9, 0.45)
    street.post(x, y, 0.22)
  })

  const material = once('pintura', paintMaterial)
  const solidEdge = new THREE.Mesh(edge.geometry(), material)
  solidEdge.receiveShadow = true
  scene.add(chunks(solidEdge, 200))
  const things = new THREE.Mesh(drape(small.geometry()), material)
  things.castShadow = true
  const group = chunks(things, 90, 420)
  scene.add(group)
  return group
}

function near(p: Point, a: Point, b: Point) {
  const dx = b[0] - a[0], dy = b[1] - a[1]
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t)
}
