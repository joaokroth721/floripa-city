import assert from 'node:assert/strict'
import { existsSync, readdirSync } from 'node:fs'
import test from 'node:test'
import { CUT } from '../src/passages.ts'
import { Walls } from '../src/collision.ts'
import { corner, distance, plan, seam, SIZE, SLACK, tileAt } from '../src/tiles.ts'
import type { Building, MapData, Rings } from '../src/types.ts'
import { read, tiles } from './cidade.ts'

const extra = new URL('../src/map/bairros/', import.meta.url)
/** Um arquivo por bairro, antes das correções à mão. */
const cities: MapData[] = [read('centro.json'), ...(existsSync(extra) ? readdirSync(extra).map((f) => read(`bairros/${f}`)) : [])]
const all = [...tiles.values()]

test('os quadrados somam a cidade inteira, sem falta nem repetição', () => {
  const area = (list: Rings[]) => list.reduce((sum, rings) => sum + rings.reduce((s, r) =>
    s + r.reduce((t, a, i) => { const b = r[(i + 1) % r.length]; return t + (a[0] * b[1] - b[0] * a[1]) / 2 }, 0), 0), 0)
  for (const name of ['water', 'green', 'parking', 'sand', 'roads', 'paved', 'cobble', 'blocks', 'cycle'] as const) {
    // A rua em corte abre o chão: o piso dela vem com a passagem.
    const open = all.flatMap((t) => t.passages ?? []).reduce((sum, p) => sum + p.f.reduce((n, f, i) => n + (f & CUT ? Math.hypot(p.s[i + 1][0] - p.s[i][0], p.s[i + 1][1] - p.s[i][1]) * p.w : 0), 0), 0)
    const cut = name === 'roads' || name === 'green' || name === 'paved' ? open * 1.1 : 0
    const whole = area(cities.flatMap((c) => c[name])), sum = area(all.flatMap((t) => t[name]))
    assert.ok(Math.abs(whole - sum) < 20 + whole * 0.002 + cut, `${name}: ${whole} m² no mapa, ${sum} m² nos quadrados. Rode tools/cut_map.py`)
  }
  // Prédios, árvores e postes podem ter correções à mão: a conta deles está em tools/test_mapa.py.
  for (const name of ['bays', 'zebras', 'tents', 'taxis', 'buses'] as const)
    assert.equal(all.reduce((n, t) => n + t[name].length, 0), cities.reduce((n, c) => n + c[name].length, 0), name)
  const outline = (b: Building) => JSON.stringify(b.p[0]), buildings = all.flatMap((t) => t.buildings.map(outline))
  assert.ok(buildings.length > 1000 && new Set(buildings).size === buildings.length, 'prédio em dois quadrados')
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
