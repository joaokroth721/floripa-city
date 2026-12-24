import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { around, covered, KEEP, place, Recent, SCALE, SIDE, SMALL_BUDGET, smallSide, useSmall } from '../src/chart.ts'
import { SIZE, tileAt } from '../src/tiles.ts'

test('ladrilhos vizinhos se encostam em qualquer zoom, sem fresta nem sobreposição', () => {
  for (const density of [0.31, 0.777, 1, 1.5, 2.13, 4.37, 9.99, 15]) for (const left of [0, 0.5, 333.3, -1234.567]) {
    const [x, y, w, h] = place('-3_2', density, left, left * 0.7)
    const [right] = place('-2_2', density, left, left * 0.7), [, above, , tall] = place('-3_3', density, left, left * 0.7)
    assert.equal(x + w, right)
    assert.equal(above + tall, y)
    for (const v of [x, y, w, h]) assert.ok(Number.isInteger(v))
    assert.ok(Math.abs(w - SIZE * density) <= 1 && Math.abs(h - SIZE * density) <= 1)
  }
  assert.ok(Number.isInteger(SIDE), 'o corte entre quadrados precisa cair na divisa de um pixel')
})

test('a caixa à vista vira a lista de quadrados, do centro para fora', () => {
  assert.deepEqual(covered([10, 10, 20, 20]), ['0_0'])
  assert.deepEqual(covered([0, 0, SIZE, SIZE]), ['0_0'])
  const list = covered([-300, 100, 500, 700])
  assert.equal(list.length, 5 * 3)
  assert.equal(list[0], tileAt(100, 400))
  assert.equal(new Set(around('-1_0')).size, 9)
  assert.equal(around('-1_0')[0], '-1_0')
})

test('guarda só os mais recentes e devolve o que saiu para reaproveitar', () => {
  const r = new Recent<string>(2)
  r.set('a', 'A'); r.set('b', 'B')
  assert.equal(r.get('a'), 'A')
  assert.equal(r.spare(), 'B')
  r.set('c', 'C')
  assert.equal(r.size, 2)
  assert.equal(r.peek('b'), undefined)
  // Espiar não conta como uso.
  r.peek('a')
  assert.equal(r.spare(), 'A')
  assert.equal(r.spare(), undefined)
})

test('a versão reduzida entra de longe e nunca passa do teto, nem com a cidade maior', () => {
  for (const [columns, rows] of [[1, 1], [10, 9], [14, 13], [30, 30]]) {
    const side = smallSide(columns, rows)
    assert.ok(Number.isInteger(side) && side <= SIDE / 2 && side * side * columns * rows <= SMALL_BUDGET)
  }
  const side = smallSide(10, 9)
  assert.ok(useSmall(side / SIZE, side, 4, KEEP.touch), 'um ponto por pixel já basta')
  assert.ok(!useSmall(SCALE, side, 12, KEEP.touch))
  assert.ok(useSmall(SCALE, side, KEEP.touch + 1, KEEP.touch), 'mais ladrilhos à vista do que cabem na memória')
})

test('os ladrilhos que faltariam para prédios na borda não existem: só água fica de fora', () => {
  const at = new URL('../src/map/quadras/', import.meta.url), files = readdirSync(at)
  const keys = new Set(files.map((f) => f.replace('.json', '')))
  let lost = 0
  for (const f of files) for (const b of JSON.parse(readFileSync(new URL(f, at), 'utf8')).buildings) for (const [x, y] of b.p[0]) if (!keys.has(tileAt(x, y))) lost++
  assert.ok(lost < 20, `${lost} cantos de prédio caem em quadrados sem arquivo e sumiriam do mapa`)
})
