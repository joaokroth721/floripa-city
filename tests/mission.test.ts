import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Walls } from '../src/collision.ts'
import { CLIENTS, Mission, NILO, TIME } from '../src/mission.ts'
import type { MapData } from '../src/types.ts'

const map: MapData = JSON.parse(readFileSync(new URL('../src/map/centro.json', import.meta.url), 'utf8'))

test('missão completa: três entregas e a volta, com recorde', () => {
  const m = new Mission()
  assert.equal(m.target, NILO)
  m.talk(NILO)
  for (const c of CLIENTS) {
    assert.equal(m.target, c)
    m.update(30)
    m.talk(c)
  }
  assert.equal(m.state, 'voltando')
  assert.equal(m.update(999), null, 'o relógio para depois da última entrega')
  m.talk(NILO)
  assert.equal(m.state, 'feita')
  assert.equal(m.best, 90)
  m.talk(NILO)
  assert.ok(m.running && m.left === TIME && m.step === 0, 'dá para repetir')
})

test('entregar fora de ordem não conta e o gelo derrete', () => {
  const m = new Mission()
  m.talk(NILO)
  m.talk(CLIENTS[2])
  assert.equal(m.step, 0)
  assert.equal(m.update(TIME + 1), 'falhou')
  assert.equal(m.state, 'livre')
})

test('personagens em lugar livre, alcançáveis a pé e dentro do tempo', () => {
  const walls = new Walls(map.buildings.flatMap((b) => b.c ?? [b.p]))
  for (const c of [NILO, ...CLIENTS]) assert.ok(walls.clearance(...c.at, 1.5) > 0.9, `${c.name}: ${walls.clearance(...c.at, 1.5)}`)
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
  const total = seconds(NILO.at, CLIENTS[0].at) + seconds(CLIENTS[0].at, CLIENTS[1].at) + seconds(CLIENTS[1].at, CLIENTS[2].at)
  assert.ok(total < TIME * 0.6, `correndo leva ${total.toFixed(0)} s`)
  assert.ok(Number.isFinite(seconds(CLIENTS[2].at, NILO.at)))
  console.log(`# entregas correndo: ${total.toFixed(0)} s de ${TIME}`)
})
