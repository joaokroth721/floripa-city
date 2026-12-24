import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Walls } from '../src/collision.ts'
import { Crates } from '../src/oranges.ts'
import { spot } from '../src/places/index.ts'
import type { MapData } from '../src/types.ts'
import { SPELL, Weather } from '../src/weather.ts'

const run = (w: Weather, seconds: number) => { for (let t = 0; t < seconds; t += 0.05) w.update(0.05) }

test('tempo variável: começa seco, chove, para e seca', () => {
  const w = new Weather()
  run(w, SPELL.first - 1)
  assert.deepEqual([w.rain, w.wet], [0, 0])
  run(w, 30)
  assert.deepEqual([w.rain, w.wet], [1, 1])
  run(w, SPELL.rain)
  assert.equal(w.rain, 0)
  run(w, 40)
  assert.equal(w.wet, 0)
})

test('tempo escolhido: chega aos poucos e fica', () => {
  const w = new Weather()
  w.mode = 'chuva'
  run(w, 1)
  assert.ok(w.rain > 0 && w.rain < 0.3 && w.wet === 0)
  run(w, 600)
  assert.equal(w.rain, 1)
  w.mode = 'sol'
  run(w, 60)
  assert.deepEqual([w.rain, w.wet], [0, 0])
})

test('laranjas: caem só com um esbarrão, ficam no Mercado e param', () => {
  const map: MapData = JSON.parse(readFileSync(new URL('../src/map/centro.json', import.meta.url), 'utf8'))
  const walls = new Walls(map.buildings.flatMap((b) => b.c ?? [b.p])), { at } = spot('mercado', 'caixotes')
  assert.ok(walls.clearance(...at, 2) >= 1, 'o caixote fica longe das paredes')
  const crates = new Crates(at, 0.55, walls, () => 0.09), { oranges } = crates
  assert.equal(crates.step(1 / 60, at[0] - 3, at[1], 0.3), false)
  assert.equal(oranges.count, 0)
  assert.equal(crates.step(1 / 60, at[0] - 0.6, at[1], 0.3), true)
  assert.equal(oranges.count, oranges.max)
  let slowest = 0
  for (let i = 0; i < 3600; i++) {
    const t = performance.now()
    crates.step(1 / 60, at[0] - 0.6, at[1], 0.3)
    if (i > 600) slowest = performance.now() - t
  }
  const p: Float32Array = Reflect.get(oranges, 'p')
  for (let i = 0; i < oranges.count; i++) {
    assert.ok(p[i * 3 + 1] > 0.12 && p[i * 3 + 1] < 1, 'nem no ar, nem debaixo do chão')
    assert.ok(Math.hypot(p[i * 3] - at[0], p[i * 3 + 2] - at[1]) < 40)
  }
  assert.ok(Reflect.get(oranges, 'still') > 1, 'todas pararam')
  assert.ok(slowest < 1)
  crates.reset()
  assert.equal(oranges.count, 0)
})
