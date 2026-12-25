import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Walls } from '../src/collision.ts'
import { ABUTMENT, Deck, DECK, HALF, HEAD, LANDING, rise } from '../src/deck.ts'
import { along, rise as legRise, legs, type Edge } from '../src/network.ts'
import { passages } from '../src/passages.ts'
import { ground, height } from '../src/relief.ts'
import { type MapData, within } from '../src/types.ts'

const read = (name: string) => JSON.parse(readFileSync(new URL(`../src/map/${name}.json`, import.meta.url), 'utf8'))
const map: MapData = read('centro'), net = read('malha'), far = read('abertura'), deck = new Deck(far.bridge, far.bend)
const walls = new Walls(map.buildings.flatMap((b) => b.c ?? [b.p])), bridge = deck.passage()
walls.barriers(bridge.walls)
passages.add([bridge])

test('a rampa sobe suave e sem degraus, do alto do morro até o tabuleiro', () => {
  assert.deepEqual(HEAD, far.bridge[1])
  assert.equal(rise(0), LANDING)
  // Na largura toda da cabeceira, a rua e o tabuleiro se encontram na mesma altura.
  for (const side of [-HALF, 0, HALF]) assert.ok(Math.abs(ground(...deck.at(0, side)) - LANDING) < 0.05)
  assert.equal(rise(400), DECK)
  for (let d = 0; d < 400; d++) assert.ok(rise(d + 1) - rise(d) < 0.05)
})

test('entra-se pela cabeceira, não por baixo nem pelo lado', () => {
  // Quem vem da rua sobe; quem está embaixo, na avenida, continua embaixo.
  const [x, y] = deck.at(0.5, 1), [u, v] = deck.at(68, 0)
  assert.equal(passages.on(x, y, ground(x, y, ground(...deck.at(-0.5, 1))))?.id, 'ponte')
  assert.equal(ground(u, v, height(u, v)), height(u, v))
  assert.ok(Math.abs(ground(u, v, rise(68)) - rise(68)) < 0.01)
  // Pelo lado, o guarda-corpo segura.
  const out = deck.at(2, HALF + 1.5), into = deck.at(2, 0), held = walls.move(...out, into[0] - out[0], into[1] - out[1], 0.35)
  assert.ok(Math.abs(deck.local(...held)[1]) > HALF - 0.4)
})

test('em cima, os guarda-corpos seguram; no continente, sai-se na rua', () => {
  for (const left of [30, 100, 400, 700]) for (const way of [1, -1]) {
    let [x, y] = deck.at(left, 0)
    const [tx, ty] = deck.at(left, way * 30)
    for (let i = 0; i < 60; i++) [x, y] = walls.move(x, y, (tx - x) * 0.05, (ty - y) * 0.05, 0.35, 0, rise(left))
    assert.ok(Math.abs(Math.abs(deck.local(x, y)[1]) - (HALF - 0.7)) < 0.2, `a ${left} m parou a ${deck.local(x, y)[1]} m do eixo`)
  }
  const [x, y] = deck.stop, left = deck.local(x, y)[0], out = deck.at(left + 8, 0)
  assert.ok(!passages.closed(bridge, ...out) && bridge.k === 'carro')
  for (const side of [-3, 0, 3]) assert.ok(Math.abs(height(...deck.at(left, side)) - DECK) < 0.4)
  // A rua continua no mesmo nível, dentro da área de passeio.
  assert.equal(passages.on(...out, ground(...out, DECK)), null)
  const whole = read('base')
  assert.ok(within(whole.limit, ...out) && Math.abs(ground(...out, DECK) - DECK) < 1.5)
})

test('a cabeceira está livre e alcança-se a pé a partir da rua', () => {
  const start = deck.at(0.8, 0)
  let [x, y] = deck.at(-22, 0)
  assert.ok(within(map.limit, x, y))
  ;[x, y] = walls.move(x, y, start[0] - x, start[1] - y, 0.35)
  assert.ok(Math.hypot(x - start[0], y - start[1]) < 0.5, `parou a ${Math.hypot(x - start[0], y - start[1])} m`)
})

test('ruas e calçadas passam por baixo só onde há altura', () => {
  let under = 0
  for (const e of [...net.roads, ...net.paths] as Edge[]) {
    const [leg] = legs([e])
    for (let k = 0; k <= leg.length; k++) {
      const [x, y] = along(leg, k, 0), [left, side] = deck.local(x, y)
      if (left < 0.5 || left > deck.local(...deck.stop)[0] - 0.5 || Math.abs(side) > HALF) continue
      // Quem está no próprio tabuleiro.
      if (Math.abs((legRise(leg, k) ?? 0) - rise(left)) < 0.6) continue
      // O vigamento do tabuleiro desce 0,8 m abaixo do piso.
      const room = rise(left) - 0.8 - (legRise(leg, k) ?? height(x, y))
      assert.ok(left > ABUTMENT && room > (net.roads.includes(e) ? 4 : 2.2), `${room} m livres a ${left} m da cabeceira`)
      if (net.roads.includes(e) && left < 25) under++
    }
  }
  assert.ok(under > 5, 'a Rua Almirante Lamego não passa por baixo da cabeceira')
})
