import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { frontage, lookOf } from '../src/buildings.ts'
import { BAYS } from '../src/facades.ts'
import type { Building } from '../src/types.ts'

const DIR = new URL('../src/map/quadras/', import.meta.url)
const buildings = readdirSync(DIR).flatMap((f) => (JSON.parse(readFileSync(new URL(f, DIR), 'utf8')).buildings ?? []) as Building[])

test('só a parede com uma rua logo à frente é fachada de rua', () => {
  // Rua no sentido leste-oeste, 8 m ao sul do prédio.
  const faces = frontage([{ l: [[[-50, -8], [50, -8]]] }])
  assert.equal(faces([0, 0], [10, 0]), true)
  assert.equal(faces([10, 10], [0, 10]), false)
  assert.equal(faces([10, 0], [10, 10]), false)
  assert.equal(faces([0, 40], [10, 40]), false)
})

test('todo prédio tem aparência completa, com vãos que existem', () => {
  assert.ok(buildings.length > 4000)
  for (const b of buildings) {
    const { floors, style, color } = lookOf(Math.abs(Math.round(b.p[0][0][0] * 73.13 + b.p[0][0][1] * 191.7)), b.h, b.p[0][0], b.x)
    assert.ok(floors >= 1 && Number.isInteger(floors) && Number.isInteger(color))
    for (const bay of [...style.upper, ...style.ground.flat()]) assert.ok(BAYS.includes(bay), bay)
  }
})

test('a aparência levantada por foto vale no lugar da sorteada', () => {
  const look = lookOf(7, 20, [0, 0], { andares: 6, cor: 0x123456, janelas: ['varanda', 'janelinha'], terreo: ['portaria', 'garagem'], marquise: false })
  assert.equal(look.floors, 6)
  assert.equal(look.color, 0x123456)
  assert.deepEqual([look.style.upper, look.style.ground, look.style.marquise], [['varanda', 'janelinha'], [['portaria', 'garagem']], false])
  assert.ok(buildings.filter((b) => b.x?.cor !== undefined).length > 400)
})
