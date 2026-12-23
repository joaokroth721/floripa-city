import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Walls } from '../src/collision.ts'
import type { MapData, Point } from '../src/types.ts'

const square: Point[] = [[0, 0], [10, 0], [10, 10], [0, 10]]
const map: MapData = JSON.parse(readFileSync(new URL('../src/map/centro.json', import.meta.url), 'utf8'))

test('parede segura quem vem de frente, mesmo em passo grande', () => {
  const [x, y] = new Walls([[square]]).move(-3, 5, 20, 0, 0.35)
  assert.ok(Math.abs(x + 0.35) < 0.01 && y === 5, `${x}, ${y}`)
})

test('na diagonal, desliza ao longo da parede', () => {
  const [x, y] = new Walls([[square]]).move(-1, 2, 3, 3, 0.35)
  assert.ok(x < -0.34 && y > 4.5, `${x}, ${y}`)
})

test('visão é cortada por parede', () => {
  const walls = new Walls([[square]])
  assert.ok(Math.abs(walls.sight(-5, 5, 5, 5) - 0.5) < 1e-6)
  assert.equal(walls.sight(-5, 5, -1, 5), 1)
})

const inside = (ring: Point[], x: number, y: number) => {
  let hit = false
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit
  })
  return hit
}

test('a rota do Mercado à Alfândega está livre', () => {
  const walls = new Walls(map.buildings.map((b) => b.p))
  for (const [x, y] of map.route) assert.ok(walls.clearance(x, y, 1) > 0.6, `${x}, ${y}`)
})

test('caminhada aleatória nunca entra em prédio', () => {
  const walls = new Walls(map.buildings.map((b) => b.p))
  let seed = 42
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let walk = 0; walk < 12; walk++) {
    let [x, y] = map.route[walk % map.route.length]
    let angle = random() * 7
    for (let i = 0; i < 1500; i++) {
      if (i % 40 === 0) angle += random() * 3 - 1.5
      ;[x, y] = walls.move(x, y, Math.sin(angle) * 0.33, Math.cos(angle) * 0.33, 0.35)
      if (i % 5 === 0) {
        const bad = map.buildings.find((b) => inside(b.p[0], x, y) && !b.p.slice(1).some((h) => inside(h, x, y)))
        assert.ok(!bad, `dentro de prédio em ${x}, ${y}`)
      }
    }
  }
})
