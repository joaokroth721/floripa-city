import * as THREE from 'three'
import { BULB, paintMaterial } from './glow.ts'
import { once } from './shared.ts'
import { chunks } from './chunks.ts'
import { Solid } from './solid.ts'
import type { Patch } from './street.ts'
import type { MapData, Point } from './types.ts'

const STONE = 0x9d958a

/** Muro de arrimo e trapiche. */
export function createSeafront(map: MapData, scene: THREE.Object3D, street: Patch) {
  const edge = new Solid()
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
      street.line('guardaCorpo', a, b)
      // Estacas, uma a cada três postes.
      for (let k = 0; k <= n; k += 3) {
        const x = a[0] + dir[0] * (length * k) / n, y = a[1] + dir[1] * (length * k) / n
        edge.cone(x, y, -3, 0, 0.22, 0.22, 6, 0x6f6a62)
        // E uma lâmpada no alto de um poste sim, outro não.
        if (k % 6 !== 3) continue
        edge.box(x, y, dir, 0.2, 0.2, 1.24, 1.42, BULB)
        street.light(x, y, 1.5, 8, 0.8)
      }
    })
  }

  const material = once('pintura', paintMaterial)
  const solidEdge = new THREE.Mesh(edge.geometry(), material)
  solidEdge.receiveShadow = true
  scene.add(chunks(solidEdge, 200))
}

function near(p: Point, a: Point, b: Point) {
  const dx = b[0] - a[0], dy = b[1] - a[1]
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t)
}
