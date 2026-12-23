import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { Walls } from '../src/collision.ts'
import { corner, distance, plan, seam, SIZE, SLACK, tileAt, type TileData } from '../src/tiles.ts'
import type { MapData, Rings } from '../src/types.ts'

const at = (path: string) => new URL(`../src/map/${path}`, import.meta.url)
const read = (path: string) => JSON.parse(readFileSync(at(path), 'utf8'))
const city: MapData = read('centro.json')
const tiles = new Map<string, TileData>(readdirSync(at('quadras')).map((f) => [f.replace('.json', ''), read(`quadras/${f}`)]))
const all = [...tiles.values()]

test('os quadrados somam a cidade inteira, sem falta nem repetição', () => {
  const area = (list: Rings[]) => list.reduce((sum, rings) => sum + rings.reduce((s, r) =>
    s + r.reduce((t, a, i) => { const b = r[(i + 1) % r.length]; return t + (a[0] * b[1] - b[0] * a[1]) / 2 }, 0), 0), 0)
  for (const name of ['water', 'green', 'parking', 'sand', 'roads', 'paved', 'cobble', 'blocks', 'cycle'] as const) {
    const whole = area(city[name]), sum = area(all.flatMap((t) => t[name]))
    assert.ok(Math.abs(whole - sum) < 20 + whole * 0.002, `${name}: ${whole} m² no mapa, ${sum} m² nos quadrados. Rode tools/cut_map.py`)
  }
  assert.equal(all.reduce((n, t) => n + t.buildings.length, 0), city.buildings.filter((b) => !b.n).length)
  for (const name of ['trees', 'bays', 'zebras', 'tents', 'taxis', 'buses', 'globes', 'royal', 'shade'] as const)
    assert.equal(all.reduce((n, t) => n + t[name].length, 0), city[name].length, name)
  for (const [key, t] of tiles) for (const [x, y] of t.trees) assert.equal(tileAt(x, y), key)
})

test('monta primeiro o mais perto e só solta com folga', () => {
  const keys = [...tiles.keys()], none = () => false, me = { x: -313, y: 361, reach: 320 }
  const { load } = plan(keys, none, [me])
  assert.equal(load[0], tileAt(me.x, me.y))
  assert.ok(load.length > 4 && load.length < keys.length / 2, `${load.length} quadrados`)
  for (let i = 1; i < load.length; i++) assert.ok(distance(load[i], me.x, me.y) >= distance(load[i - 1], me.x, me.y))
  // O primeiro ponto vem antes do segundo, mesmo com quadrados mais distantes dele.
  const first = plan(keys, none, [{ x: 100, y: 1500, reach: 100 }, me]).load
  assert.ok(distance(first[0], 100, 1500) === 0)

  const held = new Set(load), is = (k: string) => held.has(k)
  assert.deepEqual(plan(keys, is, [me]).drop, [])
  // Um vaivém menor que a folga não solta nada; ir embora solta tudo.
  assert.deepEqual(plan(keys, is, [{ ...me, x: me.x + SLACK - 1 }]).drop, [])
  assert.equal(plan(keys, is, [{ x: 5000, y: 5000, reach: 320 }]).drop.length, load.length)
})

test('arestas do corte não viram meio-fio', () => {
  assert.ok(seam([SIZE, 10], [SIZE, 30]) && seam([5, -SIZE], [9, -SIZE]))
  assert.ok(!seam([SIZE, 10], [SIZE + 1, 30]) && !seam([7, 10], [7, 30]))
})

test('paredes de um quadrado saem inteiras e não levam as do vizinho', () => {
  const box = (x: number): Rings => [[[x, 0], [x + 10, 0], [x + 10, 10], [x, 10]]]
  const walls = new Walls([box(0)])
  const batch = walls.collect(() => { walls.solid([box(10)]); walls.thing([[30, 0], [31, 0], [31, 1], [30, 1]], 1) })
  assert.ok(walls.clearance(20.2, 5, 1) < 0.3 && walls.clearance(30.5, -0.2, 1) < 0.3)
  walls.remove(batch)
  assert.equal(walls.clearance(20.2, 5, 1), 1)
  assert.equal(walls.clearance(30.5, -0.2, 1), 1)
  assert.ok(walls.clearance(10.2, 5, 1) < 0.3)
  assert.deepEqual(corner('-2_3'), [-2 * SIZE, 3 * SIZE])
})
