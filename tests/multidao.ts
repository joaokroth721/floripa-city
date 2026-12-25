import * as THREE from 'three'
import { Walls } from '../src/collision.ts'
import { Crowd } from '../src/crowd.ts'
import { landmark } from '../src/landmarks.ts'
import { cathedralPaths } from '../src/cathedral.ts'
import { marketPaths } from '../src/market.ts'
import { FICHAS, locate } from '../src/places/index.ts'
import { createProps } from '../src/props.ts'
import { putObjects } from '../src/objetos/ruas.ts'
import { createSeafront } from '../src/seafront.ts'
import { benches, Street } from '../src/street.ts'
import { distance, tileAt } from '../src/tiles.ts'
import type { MapData, Point } from '../src/types.ts'
import { createYards, parkedWalls } from '../src/yards.ts'
import { read, tiles, wholeCity } from './cidade.ts'

const market = (m: MapData) => m.buildings.find((b) => b.n === FICHAS.mercado.name)!
export const map: MapData = wholeCity(), net = read('malha.json'), places = locate(map)
const indoor = [...marketPaths(market(map)), ...cathedralPaths(FICHAS.catedral.front as { a: Point; b: Point; depth: number })]
/** Cidade inteira com paredes e mobiliário, sem tela. */
const street = new Street(), scene = new THREE.Scene()
for (const place of places) landmark(place, street)
putObjects(map, street)
createProps(map, street)
createSeafront(map, scene, street)
for (const _ of createYards(map, scene, street));
export const walls = new Walls([...parkedWalls(map), ...map.buildings.flatMap((b) => b.c ?? [b.p])])
street.settle(walls, () => 0.09)
export { street }
const seats = benches(street.items)

/** Entrega às pessoas os quadrados em volta, como o jogo faz. */
export function settle(crowd: Crowd, x: number, y: number, held = new Set<string>()) {
  for (const [key, tile] of tiles) {
    const near = distance(key, x, y) < 320
    if (near && !held.has(key)) crowd.feed(key, { ...tile, benches: seats.filter((b) => tileAt(b.x, b.y) === key) }, (a, b) => tileAt(a, b) === key)
    else if (!near && held.has(key)) crowd.forget(key)
    if (near) held.add(key)
    else held.delete(key)
  }
  return held
}

export function crowdAt(x: number, y: number, count = 70) {
  const crowd = new Crowd(net.paths, walls, count, x, y, { roads: net.roads, places, indoor })
  settle(crowd, x, y)
  while (crowd.spots.busy) crowd.spots.step(walls, 200)
  return crowd
}
