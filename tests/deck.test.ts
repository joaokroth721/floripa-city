import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Walls } from '../src/collision.ts'
import { Deck, DECK, HALF, HEAD, LANDING, rise } from '../src/deck.ts'
import { ground, height } from '../src/relief.ts'
import { type MapData, type Point, within } from '../src/types.ts'

const read = (name: string) => JSON.parse(readFileSync(new URL(`../src/map/${name}.json`, import.meta.url), 'utf8'))
const map: MapData = read('centro'), net = read('malha'), far = read('abertura'), deck = new Deck(far.bridge, far.bend)
const walls = new Walls([...map.buildings.flatMap((b) => b.c ?? [b.p]), [deck.walls()]])

test('a rampa sobe suave e sem degraus, do alto do morro até o tabuleiro', () => {
  assert.deepEqual(HEAD, far.bridge[1])
  assert.equal(rise(0), LANDING)
  // Na largura toda da cabeceira, a rua e o tabuleiro se encontram na mesma altura.
  for (const side of [-HALF, 0, HALF]) assert.ok(Math.abs(ground(...deck.at(0, side)) - LANDING) < 0.05)
  assert.equal(rise(400), DECK)
  for (let d = 0; d < 400; d++) assert.ok(rise(d + 1) - rise(d) < 0.05)
})

test('entra-se pela cabeceira, não por baixo nem pelo lado', () => {
  assert.ok(deck.enters(deck.at(0.3, 1), deck.at(0.6, 1)) && deck.enters(deck.at(-0.1, 0), deck.at(0.1, 0)))
  assert.ok(!deck.enters(deck.at(60, -9), deck.at(60, 0)))
  assert.ok(!deck.enters(deck.at(1, HALF + 1), deck.at(1, HALF)))
})

test('em cima, os guarda-corpos seguram; na cabeceira, volta-se ao chão', () => {
  const { at, end } = deck.hold(...deck.at(100, 20)), [left, side] = deck.local(...at)
  assert.ok(!end && Math.abs(left - 100) < 1e-6 && Math.abs(side) < HALF)
  assert.ok(deck.hold(...deck.at(5000, 0)).end)
  assert.equal(deck.floor(...deck.at(-0.5, 0)), null)
})

test('a cabeceira está livre e alcança-se a pé a partir da rua', () => {
  const start = deck.at(0.8, 0)
  let [x, y] = deck.at(-22, 0)
  assert.ok(within(map.limit, x, y))
  ;[x, y] = walls.move(x, y, start[0] - x, start[1] - y, 0.35)
  assert.ok(Math.hypot(x - start[0], y - start[1]) < 0.5, `parou a ${Math.hypot(x - start[0], y - start[1])} m`)
})

test('ruas e calçadas passam por baixo só onde há altura', () => {
  for (const e of [...net.roads, ...net.paths] as { p: Point[] }[]) for (let i = 1; i < e.p.length; i++) {
    const [a, b] = [e.p[i - 1], e.p[i]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]))
    for (let k = 0; k <= n; k++) {
      const [x, y] = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n], [left, side] = deck.local(x, y), room = rise(left) - height(x, y)
      if (left > 0.5 && Math.abs(side) < HALF) assert.ok(left > 20, `a ${left} m da cabeceira`)
      if (net.roads.includes(e) && left > 0.5 && Math.abs(side) < HALF) assert.ok(room - 1 > 3.4, `carro sob ${room} m, a ${left} m`)
    }
  }
})
