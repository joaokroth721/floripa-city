import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Walls } from '../src/collision.ts'
import { BOTTOM, RISE, stairs, STEP } from '../src/stairs.ts'
import type { MapData, Point, Rings } from '../src/types.ts'

const square: Point[] = [[0, 0], [10, 0], [10, 10], [0, 10]]
const map: MapData = JSON.parse(readFileSync(new URL('../src/map/centro.json', import.meta.url), 'utf8'))
const solids: Rings[] = map.buildings.flatMap((b) => b.c ?? [b.p])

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

test('a rota do Mercado à Alfândega está livre, também de tendas e táxis', () => {
  const walls = new Walls(solids)
  for (const p of map.route) for (const t of [...map.tents, ...map.taxis]) assert.ok(Math.hypot(p[0] - t[0], p[1] - t[1]) > 3.8, `obstáculo em ${t}`)
  for (const [x, y] of map.route) assert.ok(walls.clearance(x, y, 1) > 0.6, `${x}, ${y}`)
})

test('caminhada aleatória nunca entra em prédio', () => {
  const walls = new Walls(solids)
  let seed = 42
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let walk = 0; walk < 12; walk++) {
    let [x, y] = map.route[walk % map.route.length]
    let angle = random() * 7
    for (let i = 0; i < 1500; i++) {
      if (i % 40 === 0) angle += random() * 3 - 1.5
      ;[x, y] = walls.move(x, y, Math.sin(angle) * 0.33, Math.cos(angle) * 0.33, 0.35)
      if (i % 5 === 0) {
        const bad = solids.find((p) => inside(p[0], x, y) && !p.slice(1).some((h) => inside(h, x, y)))
        assert.ok(!bad, `dentro de prédio em ${x}, ${y}`)
      }
    }
  }
})

test('do Mercado chega-se a pé ao teatro, à Praça Getúlio Vargas, ao IEE e à Mauro Ramos', () => {
  const walls = new Walls(solids), start = map.route[0].map(Math.round)
  const seen = new Set([start.join()]), queue = [start]
  for (let k = 0; k < queue.length; k++) {
    const [x, y] = queue[k]
    for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const to = [x + i, y + j]
      if (seen.has(to.join()) || !inside(map.limit, to[0], to[1]) || walls.clearance(to[0], to[1], 0.5) < 0.4) continue
      seen.add(to.join())
      queue.push(to)
    }
  }
  const spots = { teatro: [142, 455], praça: [345, 740], hercílio: [505, 640], iee: [262, 105], ifsc: [690, 690], 'mauro ramos': [650, 500],
    'cabeceira da ponte': [-1143, 773], 'parque da luz': [-1060, 800], mirante: [-1290, 1000], 'rita maria': [-969, 596] }
  for (const [name, at] of Object.entries(spots)) assert.ok(seen.has(at.join()), name)
})

test('dá para atravessar o vão central do Mercado', () => {
  const walls = new Walls(solids)
  const [a, b, c, d] = map.buildings.find((v) => v.n?.startsWith('Mercado'))!.p[0]
  const middle = (p: Point, q: Point): Point => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]
  const ends = Math.hypot(a[0] - b[0], a[1] - b[1]) < Math.hypot(b[0] - c[0], b[1] - c[1]) ? [middle(a, b), middle(c, d)] : [middle(b, c), middle(d, a)]
  // Um pilar divide cada boca: passa-se por um dos lados.
  const long = Math.hypot(ends[1][0] - ends[0][0], ends[1][1] - ends[0][1]), dx = (ends[1][0] - ends[0][0]) / long, dy = (ends[1][1] - ends[0][1]) / long
  for (const p of ends) { p[0] -= dy * 3; p[1] += dx * 3 }
  const [x, y] = walls.move(...ends[0], ends[1][0] - ends[0][0], ends[1][1] - ends[0][1], 0.35)
  assert.ok(Math.hypot(x - ends[1][0], y - ends[1][1]) < 0.5, `parou em ${x}, ${y}`)
})

test('a escadaria da Catedral sobe em degraus baixos até a porta', () => {
  let last = 0
  for (let d = BOTTOM + 1; d > 0.4; d -= 0.05) {
    const h = stairs(57.8 - 0.41 * d, 372.5 - 0.912 * d)
    assert.ok(h >= last - 1e-9 && h - last <= STEP + 1e-9, `${last} para ${h} a ${d} m`)
    last = h
  }
  assert.ok(Math.abs(last - RISE) < 1e-9)
  // Porta adentro o piso segue no nível do patamar, sobe dois degraus na capela-mor e acaba nos fundos.
  const inside = (d: number) => stairs(57.8 + 0.41 * d, 372.5 + 0.912 * d)
  assert.deepEqual([3, 20, 29, 34, 45].map((d) => Math.round((inside(d) - RISE) * 100) / 100), [0, 0, 0.15, 0.3, -RISE])
})
