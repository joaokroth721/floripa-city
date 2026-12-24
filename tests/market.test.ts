import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { Walls } from '../src/collision.ts'
import { clutter, marketPaths, vendors } from '../src/market.ts'
import { FICHAS, furnish, locate } from '../src/places/index.ts'
import { Landmarks } from '../src/places/scene.ts'
import { settle } from '../src/save/place.ts'
import { Street } from '../src/street.ts'
import { type Point, within } from '../src/types.ts'
import { wholeCity } from './cidade.ts'

const map = furnish(wholeCity()), market = map.buildings.find((b) => b.n === FICHAS.mercado.name)!
const street = new Street(), walls = new Walls(map.buildings.flatMap((b) => b.c ?? [b.p]))
clutter(market, street)
for (const { ring, top } of street.fixed) walls.thing(ring, top)

/** Todos os pontos aonde se chega a pé, de meio em meio metro, a partir da rua. */
function reach(from: Point): Set<string> {
  const seen = new Set([from.join()]), queue = [from]
  for (let k = 0; k < queue.length; k++) for (const [i, j] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) {
    const to: Point = [queue[k][0] + i, queue[k][1] + j]
    if (seen.has(to.join()) || Math.hypot(to[0] + 273, to[1] - 296) > 62 || walls.clearance(...to, 0.5) < 0.36) continue
    seen.add(to.join())
    queue.push(to)
  }
  return seen
}

test('da rua entra-se nas duas alas, por todas as portas, sem entrar nas bancas', () => {
  const seen = reach(map.route[4].map(Math.round) as Point), near = ([x, y]: Point) => [0, 0.5, -0.5].some((i) => [0, 0.5, -0.5].some((j) => seen.has([Math.round(x * 2) / 2 + i, Math.round(y * 2) / 2 + j].join())))
  const paths = marketPaths(market)
  assert.ok(paths.length >= 14)
  for (const { p } of paths) for (const point of p) assert.ok(near(point), `não se chega a ${point}`)
  for (const { x, y } of vendors(market)) {
    assert.ok(within(market.p[0], x, y))
    assert.ok(!seen.has([Math.round(x), Math.round(y)].join()), `freguês atrás do balcão em ${x}, ${y}`)
  }
})

test('os caminhos dos fregueses se ligam entre si e não atravessam parede', () => {
  const paths = marketPaths(market), links = new Map<number, number[]>()
  for (const { a, b, p } of paths) {
    links.set(a, [...links.get(a) ?? [], b]); links.set(b, [...links.get(b) ?? [], a])
    for (let i = 1; i < p.length; i++) assert.equal(walls.sight(...p[i - 1], ...p[i]), 1, `parede entre ${p[i - 1]} e ${p[i]}`)
  }
  const seen = new Set([paths[0].a]), queue = [paths[0].a]
  for (const at of queue) for (const to of links.get(at)!) if (!seen.has(to)) { seen.add(to); queue.push(to) }
  assert.equal(seen.size, links.size)
})

test('o miolo do Mercado só é desenhado de perto e não entra na versão simples', () => {
  const places = locate(map), marks = new Landmarks(places.filter((p) => p.id === 'mercado'), new Street()), [x, y] = places.find((p) => p.id === 'mercado')!.at
  const rooms: THREE.Object3D[] = []
  marks.group.traverse((o) => { if (o.userData.room) rooms.push(o) })
  assert.equal(rooms.length, 1)
  marks.view(new THREE.Vector3(x + 20, 2, -y))
  assert.equal(rooms[0].visible, true)
  marks.view(new THREE.Vector3(x + 200, 2, -y))
  assert.equal(rooms[0].visible, false)
  marks.group.updateMatrixWorld()
  const shown = (px: number, py: number) => {
    marks.view(new THREE.Vector3(px, 1.6, -py))
    let triangles = 0
    rooms[0].traverse((o) => { if (o instanceof THREE.Mesh && o.visible) triangles += (o.geometry.index ?? o.geometry.getAttribute('position')).count / 3 })
    return triangles
  }
  // No corredor da ala sul e na Conselheiro Mafra, em frente ao Mercado.
  const inside = shown(-299.3, 291.7), outside = shown(-262, 330)
  assert.ok(inside > 40000 && inside < 110000, `dentro: ${inside} triângulos`)
  assert.ok(outside > 10000 && outside < 60000, `na rua: ${outside} triângulos`)
  assert.equal(shown(-299.3, 291.7), inside, 'quem volta vê tudo de novo')
})

test('jogo salvo dentro do Mercado volta no mesmo corredor, e atrás do balcão volta para onde se anda', () => {
  const solids = map.buildings.filter((b) => Math.hypot(b.p[0][0][0] + 273, b.p[0][0][1] - 296) < 120).flatMap((b) => b.c ?? [b.p])
  for (const { p: [[ax, ay], [bx, by]] } of marketPaths(market)) {
    const from: Point = [(ax + bx) / 2, (ay + by) / 2], to = settle(...from, walls, solids, map.limit)
    assert.ok(to && Math.hypot(to[0] - from[0], to[1] - from[1]) < 0.8, `${from} -> ${to}`)
  }
  const seen = reach(map.route[4].map(Math.round) as Point)
  for (const { x, y } of vendors(market)) {
    const to = settle(x, y, walls, solids, map.limit)!
    assert.ok([-0.5, 0, 0.5].some((i) => [-0.5, 0, 0.5].some((j) => seen.has([Math.round(to[0] * 2) / 2 + i, Math.round(to[1] * 2) / 2 + j].join()))), `preso em ${to}`)
  }
})
