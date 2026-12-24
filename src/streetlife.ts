import * as THREE from 'three'
import { once } from './shared.ts'
import { chunks } from './chunks.ts'
import { drape } from './drape.ts'
import { spot } from './places/index.ts'
import { Solid } from './solid.ts'
import { seam } from './tiles.ts'
import type { MapData, Point } from './types.ts'

/** Barco de passeio de dois cascos, atracado no Trapiche. */
function catamaran(s: Solid, x: number, y: number, dir: Point) {
  const side: Point = [-dir[1], dir[0]], white = 0xf1f3f2
  const at = (i: number, j: number): Point => [x + dir[0] * i + side[0] * j, y + dir[1] * i + side[1] * j]
  for (const k of [-2.6, 2.6]) {
    s.box(...at(0, k), dir, 19, 1.9, -2.2, 0.7, white)
    const [a, b, c] = [at(9.5, k - 0.95), at(9.5, k + 0.95), at(12, k)]
    for (const [p, q] of [[a, c], [c, b]]) s.face([[...p, -2.2], [...q, -1.2], [...q, 0.7], [...p, 0.7]], white)
    s.face([[...a, 0.7], [...c, 0.7], [...b, 0.7]], white)
  }
  s.box(...at(-0.5, 0), dir, 17, 6.8, 0.5, 0.9, white)
  s.box(...at(-1, 0), dir, 13, 6, 0.9, 3, 0x2f6f78)
  s.box(...at(-1, 0), dir, 13.6, 6.6, 3, 3.2, white)
  s.box(...at(1.5, 0), dir, 4, 3.4, 3.2, 5, 0x2f6f78)
  s.box(...at(0.5, 0), dir, 8, 5, 5, 5.15, white)
  for (let i = -7; i <= 5; i += 1.5) for (const k of [-3.2, 3.2]) s.box(...at(i, k), dir, 0.06, 0.06, 3.2, 4.2, 0xd6d8d6)
  for (const k of [-3.2, 3.2]) s.box(...at(-1, k), dir, 13, 0.06, 4.15, 4.22, 0xd6d8d6)
}

/** Faixas da ciclovia e o barco do Trapiche. */
export function createStreetLife(map: MapData, scene: THREE.Object3D): THREE.Group {
  const s = new Solid()
  // Faixa branca nas bordas da ciclovia.
  for (const rings of map.cycle) for (const ring of rings) ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], length = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (length < 0.2 || seam(a, b)) return
    const n: Point = [(-(b[1] - a[1]) / length) * 0.16, ((b[0] - a[0]) / length) * 0.16]
    s.face([[a[0], a[1], 0.118], [b[0], b[1], 0.118], [b[0] + n[0], b[1] + n[1], 0.118], [a[0] + n[0], a[1] + n[1], 0.118]], 0xf1eee6)
  })
  if (map.pier.length) {
    const { at, facing } = spot('trapiche', 'atracadouro')
    catamaran(s, ...at, [Math.sin(facing), Math.cos(facing)])
  }
  const mesh = new THREE.Mesh(drape(s.geometry()), once('pintura', () => new THREE.MeshLambertMaterial({ vertexColors: true })))
  mesh.castShadow = mesh.receiveShadow = true
  const group = chunks(mesh, 90, 420)
  scene.add(group)
  return group
}
