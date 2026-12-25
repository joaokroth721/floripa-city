import assert from 'node:assert/strict'
import test from 'node:test'
import { Walls } from '../src/collision.ts'
import { ENTREGAS } from '../src/missoes/entregas.ts'
import { Missions } from '../src/missoes/motor.ts'
import { PERSONAGENS } from '../src/missoes/personagens.ts'
import { texto } from '../src/textos/index.ts'
import { wholeCity } from './cidade.ts'

const { nilo: NILO, zenaide, didi, marlene } = PERSONAGENS, CLIENTS = [zenaide, didi, marlene], TIME = ENTREGAS.relogio!.segundos

const map = wholeCity(), START = map.route[0] as [number, number]

test('missão completa: três entregas e a volta, com recorde', () => {
  const m = new Missions([ENTREGAS])
  assert.equal(m.target, NILO)
  m.talk(NILO)
  for (const c of CLIENTS) {
    assert.equal(m.target, c)
    m.update(30)
    m.talk(c)
  }
  assert.equal(m.now.roteiro.passos[m.now.step].id, 'volta')
  assert.equal(m.update(999), null, 'o relógio para depois da última entrega')
  m.talk(NILO)
  assert.equal(m.now.state, 'feita')
  assert.equal(m.now.best, 90)
  m.talk(NILO)
  assert.ok(m.running && m.now.left === TIME && m.target === zenaide, 'dá para repetir')
})

test('entregar fora de ordem não conta e o gelo derrete', () => {
  const m = new Missions([ENTREGAS])
  m.talk(NILO)
  m.talk(CLIENTS[2])
  assert.equal(m.target, zenaide)
  assert.equal(m.update(TIME + 1), texto('entregas.derreteu'))
  assert.equal(m.now.state, 'livre')
})

test('personagens em lugar livre, alcançáveis a pé e dentro do tempo', () => {
  const walls = new Walls(map.buildings.flatMap((b) => b.c ?? [b.p]))
  for (const c of Object.values(PERSONAGENS)) assert.ok(walls.clearance(...c.at, 1.5) > 0.9, `${c.name}: ${walls.clearance(...c.at, 1.5)}`)
  // Busca em grade de 1 m, com a folga do corpo.
  const seconds = (a: [number, number], b: [number, number]) => {
    const start = [Math.round(a[0]), Math.round(a[1])], seen = new Set([start.join()])
    let edge = [start]
    for (let d = 0; edge.length && d < 1500; d++) {
      const next: number[][] = []
      for (const [x, y] of edge) {
        if (Math.hypot(x - b[0], y - b[1]) < 1.5) return (d * 1.0) / 6.5
        for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const key = `${x + i},${y + j}`
          if (seen.has(key) || walls.clearance(x + i, y + j, 0.5) < 0.4) continue
          seen.add(key)
          next.push([x + i, y + j])
        }
      }
      edge = next
    }
    return Infinity
  }
  for (const [quem, { at }] of Object.entries(PERSONAGENS)) assert.ok(Number.isFinite(seconds(START, at)), `${quem}: não se chega do começo do jogo`)
  const andando = seconds(START, PERSONAGENS.duda.at)
  assert.ok(andando < 75, `até a Rua Trajano, correndo, ${andando.toFixed(0)} s`)
  const total = seconds(NILO.at, CLIENTS[0].at) + seconds(CLIENTS[0].at, CLIENTS[1].at) + seconds(CLIENTS[1].at, CLIENTS[2].at)
  assert.ok(total < TIME * 0.6, `correndo leva ${total.toFixed(0)} s`)
  assert.ok(Number.isFinite(seconds(CLIENTS[2].at, NILO.at)))
  console.log(`# entregas correndo: ${total.toFixed(0)} s de ${TIME}`)
})
