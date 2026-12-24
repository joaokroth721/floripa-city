import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import type { Edge } from '../src/network.ts'
import { byTile, postsOf } from '../src/postes.ts'
import { type TileData, tileAt } from '../src/tiles.ts'
import { type Point, within } from '../src/types.ts'

const read = (path: string) => JSON.parse(readFileSync(new URL(`../src/map/${path}`, import.meta.url), 'utf8'))
const net = read('malha.json') as { roads: Edge[]; paths: Edge[] }, route = read('base.json').route as Point[]
const roads = byTile(net.roads), walks = byTile(net.paths)
const tiles = readdirSync(new URL('../src/map/quadras/', import.meta.url)).map((f) => f.replace('.json', ''))
  .map((key) => { const data = read(`quadras/${key}.json`) as TileData; return { key, data, ...postsOf(key, data, roads.get(key) ?? [], walks.get(key) ?? [], route) } })

test('postes: as ruas têm luz, sem amontoar', () => {
  const all = tiles.flatMap((t) => [...t.street, ...t.walk].map((p) => p.at))
  assert.ok(all.length > 700 && all.length < 2000, `${all.length} postes`)
  for (const t of tiles) {
    const own = [...t.street, ...t.walk].map((p) => p.at)
    own.forEach((a, i) => own.slice(0, i).forEach((b) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) > 12)))
  }
})

test('postes: fora do asfalto, dos prédios, das faixas e do percurso', () => {
  for (const { key, data, street, walk } of tiles) for (const { at: [x, y], to } of [...street, ...walk]) {
    assert.equal(tileAt(x, y), key)
    assert.ok(Math.abs(Math.hypot(...to) - 1) < 1e-6)
    for (const [ring, ...holes] of data.roads) assert.ok(!within(ring, x, y) || holes.some((h) => within(h, x, y)), `no asfalto: ${x}, ${y}`)
    for (const { p } of data.buildings) assert.ok(!within(p[0], x, y), `dentro de prédio: ${x}, ${y}`)
    for (const [a, b, , w] of data.zebras) assert.ok(Math.hypot(a - x, b - y) > w / 2 + 1)
    for (const p of route) assert.ok(Math.hypot(p[0] - x, p[1] - y) > 11)
  }
})

test('postes: o mesmo mapa dá sempre os mesmos lugares', () => {
  const { key, data, street } = tiles.find((t) => t.street.length > 5)!
  assert.deepEqual(postsOf(key, data, roads.get(key)!, walks.get(key) ?? [], route).street, street)
})
