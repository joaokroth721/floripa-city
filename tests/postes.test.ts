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

test('postes: as ruas têm luz, sem poste repetido nem colado em outro, nem na divisa dos quadrados', () => {
  const own = tiles.flatMap((t) => [...t.street, ...t.walk].map((p) => p.at)), wired = tiles.flatMap((t) => (t.data.objetos?.posteFiacao ?? []).map(([x, y]) => [x, y] as Point))
  const map = tiles.flatMap((t) => [...t.data.globes, ...t.data.orla.lamps].map(([x, y]) => [x, y] as Point)), gap = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])
  // De 12 a 26 por quilômetro de rua.
  const long = net.roads.reduce((sum, e) => sum + e.p.slice(1).reduce((d, p, i) => d + Math.hypot(p[0] - e.p[i][0], p[1] - e.p[i][1]), 0), 0) / 1000, each = (own.length + wired.length) / long
  assert.ok(each > 12 && each < 26, `${own.length} sem fio e ${wired.length} com fio em ${long} km`)
  own.forEach((a, i) => own.slice(0, i).forEach((b) => assert.ok(gap(a, b) > 12, `${a} e ${b}`)))
  wired.forEach((a, i) => wired.slice(0, i).forEach((b) => assert.ok(gap(a, b) > 12, `com fio: ${a} e ${b}`)))
  // Onde passa a fiação, é ela que ilumina: o outro poste só entra depois.
  for (const a of own) { for (const b of wired) assert.ok(gap(a, b) > 24.5, `${a} perto do de fiação em ${b}`); for (const b of map) assert.ok(gap(a, b) > 12, `${a} e ${b}`) }
  for (const a of wired) for (const b of map) assert.ok(gap(a, b) > 6, `com fio ${a} e ${b}`)
  // Poste dentro de placa, semáforo ou orelhão, nunca.
  for (const t of tiles) for (const id of ['placa', 'semaforo', 'orelhao', 'bicicletario']) for (const [x, y] of t.data.objetos?.[id] ?? [])
    for (const a of [...own, ...wired]) assert.ok(gap(a, [x as number, y as number]) > 0.6, `${a} em ${id}`)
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
