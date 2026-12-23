import * as THREE from 'three'
import net from './map/malha.json'
import { chunks } from './chunks.ts'
import { along, type Edge, legs } from './network.ts'
import { Solid } from './solid.ts'

/** Pintura do asfalto: tracejado branco entre faixas e amarelo na mão dupla. */
export function createLanes(scene: THREE.Scene) {
  const paint = new Solid(), done = new Set<string>()
  for (const leg of legs(net.roads as Edge[])) {
    const e = leg.edge, twoWay = e.f === 1 && e.r === 1, wide = !twoWay && Math.abs(e.o ?? 0) > 2
    const key = `${Math.min(e.a, e.b)},${Math.max(e.a, e.b)},${Math.round(leg.length)}`
    if ((!twoWay && !wide) || leg.length < 14 || done.has(key)) continue
    done.add(key)
    for (let s = 5; s < leg.length - 7; s += 8) {
      const [a, b] = [along(leg, s, -0.07), along(leg, s, 0.07)], [d, c] = [along(leg, s + 3, -0.07), along(leg, s + 3, 0.07)]
      paint.face([[b[0], b[1], 0.1], [c[0], c[1], 0.1], [d[0], d[1], 0.1], [a[0], a[1], 0.1]], twoWay ? 0xe2b13c : 0xe9e6df)
    }
  }
  const mesh = new THREE.Mesh(paint.geometry(), new THREE.MeshLambertMaterial({ vertexColors: true }))
  mesh.receiveShadow = true
  mesh.renderOrder = 0.9
  scene.add(chunks(mesh, 150, 260))
}
