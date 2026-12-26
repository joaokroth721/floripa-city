// A cidade é uma só: pela mão das ruas, o trânsito vai e volta entre todos os bairros.
import assert from 'node:assert/strict'
import test from 'node:test'
import { along, type Edge, legs, rise } from '../src/network.ts'
import type { Point } from '../src/types.ts'
import { read } from './cidade.ts'

const roads = read('malha.json').roads as Edge[], all = legs(roads)
const PLACES: Record<string, Point> = {
  Mercado: [-183, 200], 'Beira-Mar': [-400, 1400], 'Mauro Ramos': [690, 1000], 'Hercílio Luz': [-1167, 768], 'Pedro Ivo': [-2079, 198], 'Beira-Mar Continental': [-1890, 640],
  Trindade: [2700, 1500], UFSC: [2950, 100], 'Madre Benvenuta': [4400, 1400], Centrinho: [8300, -200], Rendeiras: [9900, -1040],
  Joaquina: [10060, -3000], Dunas: [9940, -2400], 'Praia Mole': [11300, -250],
  'José Mendes': [190, -940], 'Saco dos Limões': [1500, -860], Carvoeira: [1910, -800], Pantanal: [2700, -1050],
}

test('de qualquer bairro se chega a qualquer outro, sem contramão', () => {
  const next = new Map<number, number[]>(), at = new Map<number, Point>()
  for (const leg of all) {
    next.set(leg.from, [...next.get(leg.from) ?? [], leg.to])
    at.set(leg.from, leg.points[0])
  }
  const near = ([x, y]: Point) => [...at].reduce((a, b) => Math.hypot(a[1][0] - x, a[1][1] - y) <= Math.hypot(b[1][0] - x, b[1][1] - y) ? a : b)[0]
  const ids = Object.entries(PLACES).map(([name, p]) => [name, near(p)] as const)
  for (const [from, start] of ids) {
    const seen = new Set([start]), queue = [start]
    while (queue.length) for (const n of next.get(queue.pop()!) ?? []) if (!seen.has(n)) { seen.add(n); queue.push(n) }
    for (const [to, id] of ids) assert.ok(seen.has(id), `de ${from} não se chega a ${to}`)
  }
})

test('Centro e Saco dos Limões se ligam pelo túnel, nos dois sentidos', () => {
  const inside = ([x0, x1]: number[]) => all.filter((leg) => leg.heights && leg.length > 800 && Math.min(leg.points[0][0], leg.points.at(-1)![0]) > x0 && Math.max(leg.points[0][0], leg.points.at(-1)![0]) < x1)
  const tubes = inside([0, 1400])
  assert.equal(tubes.length, 4, 'duas galerias de duas faixas')
  assert.equal(tubes.filter((leg) => leg.points[0][0] < leg.points.at(-1)![0]).length, 2, 'metade para cada lado')
})

test('as três pontes têm trânsito de ponta a ponta, sem degrau', () => {
  const long = all.filter((leg) => leg.heights && leg.length > 800 && leg.points[0][0] < 0)
  // Hercílio Luz nos dois sentidos; Pedro Ivo e Colombo Salles com quatro faixas cada.
  assert.equal(long.length, 10)
  for (const leg of long) for (let s = 2; s < leg.length - 12; s += 5) {
    const a = rise(leg, s), b = rise(leg, s + 5)
    if (a !== null && b !== null) assert.ok(Math.abs(b - a) < 0.5, `${along(leg, s, 0)}`)
  }
})
