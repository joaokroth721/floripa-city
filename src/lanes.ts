import * as THREE from 'three'
import net from './map/malha.json'
import { chunks } from './chunks.ts'
import { drape } from './drape.ts'
import { along, type Edge, type Leg, legs, rise } from './network.ts'
import { once } from './shared.ts'
import { Solid } from './solid.ts'
import { tileAt } from './tiles.ts'

interface Dash { leg: Leg; s: number; color: number }

/** Traços de todas as ruas, separados pelo quadrado em que caem. */
function sort(): Map<string, Dash[]> {
  const tiles = new Map<string, Dash[]>(), done = new Set<string>()
  for (const leg of legs(net.roads as Edge[])) {
    const e = leg.edge, twoWay = e.f === 1 && e.r === 1, wide = !twoWay && Math.abs(e.o ?? 0) > 2
    const key = `${Math.min(e.a, e.b)},${Math.max(e.a, e.b)},${Math.round(leg.length)}`
    if ((!twoWay && !wide) || leg.length < 14 || done.has(key)) continue
    done.add(key)
    for (let s = 5; s < leg.length - 7; s += 8) {
      // Em uma passagem a pintura é a do tabuleiro (src/overpass.ts).
      if (rise(leg, s) !== null || rise(leg, s + 3) !== null) continue
      const at = tileAt(...along(leg, s + 1.5, 0)), dash = { leg, s, color: twoWay ? 0xe2b13c : 0xe9e6df }, list = tiles.get(at)
      if (list) list.push(dash)
      else tiles.set(at, [dash])
    }
  }
  return tiles
}

/** Pintura do asfalto em um quadrado: tracejado branco entre faixas e amarelo na mão dupla. */
export function createLanes(tile: string, scene: THREE.Object3D): THREE.Group {
  const paint = new Solid()
  for (const { leg, s, color } of once('faixas', sort).get(tile) ?? []) {
    const [a, b] = [along(leg, s, -0.07), along(leg, s, 0.07)], [d, c] = [along(leg, s + 3, -0.07), along(leg, s + 3, 0.07)]
    paint.face([[b[0], b[1], 0.1], [c[0], c[1], 0.1], [d[0], d[1], 0.1], [a[0], a[1], 0.1]], color)
  }
  const mesh = new THREE.Mesh(drape(paint.geometry()), once('pintura', () => new THREE.MeshLambertMaterial({ vertexColors: true })))
  mesh.receiveShadow = true
  mesh.renderOrder = 0.9
  const group = chunks(mesh, Infinity, 260)
  scene.add(group)
  return group
}
