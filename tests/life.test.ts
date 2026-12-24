import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Walls } from '../src/collision.ts'
import { Crowd } from '../src/crowd.ts'
import { drive, exitSpot, pushFromCars } from '../src/drive.ts'
import { Traffic } from '../src/traffic.ts'
import { Parking } from '../src/vagas.ts'
import type { MapData, Point, Rings } from '../src/types.ts'

const read = (name: string) => JSON.parse(readFileSync(new URL(`../src/map/${name}.json`, import.meta.url), 'utf8'))
const map: MapData = read('centro'), net = read('malha')
const solids: Rings[] = map.buildings.flatMap((b) => b.c ?? [b.p]), walls = new Walls(solids)
const [sx, sy] = map.route[0]
const inside = (ring: Point[], x: number, y: number) => ring.reduce((hit, p, i) => {
  const q = ring[(i + 1) % ring.length]
  return p[1] > y !== q[1] > y && x < ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]) + p[0] ? !hit : hit
}, false)
const inBuilding = (x: number, y: number) => solids.some((p) => inside(p[0], x, y) && !p.slice(1).some((h) => inside(h, x, y)))

test('pedestres andam, ficam por perto e nunca entram em prédio', () => {
  const crowd = new Crowd(net.paths, walls, 60, sx, sy)
  const walked = crowd.people.map(() => 0)
  for (let i = 0; i < 30 * 60; i++) {
    const before = crowd.people.map((p) => [p.x, p.y])
    crowd.update(1 / 30, sx, sy, [])
    crowd.people.forEach((p, k) => {
      const d = Math.hypot(p.x - before[k][0], p.y - before[k][1])
      if (d < 1) walked[k] += d
    })
    if (i % 60 === 0) for (const p of crowd.people) assert.ok(!inBuilding(p.x, p.y), `pessoa dentro de prédio em ${p.x}, ${p.y}`)
  }
  assert.ok(crowd.people.filter((p) => Math.hypot(p.x - sx, p.y - sy) < 130).length > 55)
  assert.ok(walked.filter((d) => d > 20).length > 50, `poucos andaram: ${walked.map(Math.round)}`)
})

test('trânsito flui, sem sobrepor carros nem travar', () => {
  const traffic = new Traffic(net.roads, 24, sx, sy)
  let overlaps = 0, checks = 0
  const moved = traffic.cars.map(() => 0)
  for (let i = 0; i < 30 * 120; i++) {
    traffic.update(1 / 30, sx, sy, [])
    traffic.cars.forEach((c, k) => { moved[k] += c.speed / 30 })
    if (i > 300 && i % 30 === 0) for (const a of traffic.cars) for (const b of traffic.cars) if (a.look < b.look) {
      checks++
      if (Math.hypot(a.x - b.x, a.y - b.y) < 1.8) overlaps++
    }
    if (i % 60 === 0) for (const c of traffic.cars) assert.ok(!inBuilding(c.x, c.y), `carro dentro de prédio em ${c.x}, ${c.y}`)
  }
  assert.ok(moved.every((d) => d > 120), `parados: ${moved.map(Math.round)}`)
  assert.ok(overlaps / checks < 0.001, `${overlaps} sobreposições em ${checks}`)
})

test('carro do trânsito para antes de quem está na frente', () => {
  const traffic = new Traffic(net.roads, 1, sx, sy), car = traffic.cars[0]
  for (let i = 0; i < 60; i++) traffic.update(1 / 30, car.x, car.y, [])
  const me = { x: car.x + Math.sin(car.heading) * 11, y: car.y + Math.cos(car.heading) * 11 }
  for (let i = 0; i < 150; i++) traffic.update(1 / 30, me.x, me.y, [me])
  const gap = Math.hypot(car.x - me.x, car.y - me.y)
  assert.ok(car.speed < 0.3 && gap > 2.4, `velocidade ${car.speed}, distância ${gap}`)
})

test('dirigir ao acaso não atravessa prédios e dá para descer', () => {
  const parking = new Parking(net.roads, false, walls, () => true, () => {})
  parking.update(1, sx, sy, [])
  const cars = parking.cars.slice(0, 6)
  assert.equal(cars.length, 6)
  let seed = 9
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (const car of cars) {
    assert.ok(exitSpot(car, walls), 'sem lugar para descer')
    let gas = 1, wheel = 0
    for (let i = 0; i < 1800; i++) {
      if (i % 45 === 0) [gas, wheel] = [random() > 0.2 ? 1 : -1, random() * 2 - 1]
      drive(car, gas, wheel, 1 / 30, walls, [])
      assert.ok(!inBuilding(car.x, car.y), `carro dentro de prédio em ${car.x}, ${car.y}`)
    }
  }
})

test('quem anda a pé não atravessa carro', () => {
  const [dx, dy] = pushFromCars(0.4, 0, 0.35, [{ x: 0, y: 0, heading: 0, speed: 0, length: 4 }])
  assert.ok(Math.abs(0.4 + dx - 1.3) < 0.01 && Math.abs(dy) < 1e-9)
})
