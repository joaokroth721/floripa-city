import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as THREE from 'three'
import { drape, outside } from '../src/drape.ts'
import { far, FOLD, footing, ground, height, near, slope } from '../src/relief.ts'
import { FICHAS } from '../src/places/index.ts'
import { RISE, stairs, toe } from '../src/stairs.ts'
import type { Edge } from '../src/network.ts'
import { wholeCity } from './cidade.ts'
import { SIZE } from '../src/tiles.ts'
import { type MapData, type Point, within } from '../src/types.ts'

const read = (name: string) => JSON.parse(readFileSync(new URL(`../src/map/${name}.json`, import.meta.url), 'utf8'))
const TOE = toe(FICHAS.catedral.stairs), map: MapData = wholeCity(), net = read('malha'), opening = read('abertura')
/** Passa por toda a linha, em passos de até um metro. */
function* walk(line: Point[]): Generator<[Point, Point]> {
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]))
    const at = (k: number): Point => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]
    for (let k = 0; k < n; k++) yield [at(k), at(k + 1)]
  }
}
const place = (n: string) => map.buildings.find((b) => b.n?.startsWith(n))!.p[0]

test('o terreno é contínuo, também na divisa entre quadrados e com o entorno', () => {
  const [west, south, east, north] = map.bounds, e = 1e-4
  for (let x = west; x <= east; x += 7.3) for (let y = Math.ceil(south / SIZE) * SIZE; y < north; y += SIZE)
    assert.ok(Math.abs(height(x, y - e) - height(x, y + e)) < 1e-3)
  for (let y = south; y <= north; y += 7.3) for (let x = Math.ceil(west / SIZE) * SIZE; x < east; x += SIZE)
    assert.ok(Math.abs(height(x - e, y) - height(x + e, y)) < 1e-3)
  // Borda da grade fina: de um lado ela responde, do outro a grade aberta do entorno.
  const x1 = near.x + (near.cols - 1) * FOLD, y1 = near.y + (near.rows - 1) * FOLD
  for (let x = near.x + 1; x < x1; x += 3.7) for (const y of [near.y, y1]) assert.ok(Math.abs(height(x, y - e) - height(x, y + e)) < 0.11, `${x},${y}`)
  for (let y = near.y + 1; y < y1; y += 3.7) for (const x of [near.x, x1]) assert.ok(Math.abs(height(x - e, y) - height(x + e, y)) < 0.11, `${x},${y}`)
  assert.equal(SIZE % FOLD, 0)
  assert.equal(far.cell % FOLD, 0)
})

test('slope é a inclinação de height', () => {
  for (let i = 0; i < 400; i++) {
    const x = -1300 + (i * 137.31) % 2000, y = (i * 91.77) % 1500, [gx, gy] = slope(x, y), e = 1e-3
    // Longe das dobras; em cima delas há duas inclinações.
    if ([x, y, x + y].some((v) => Math.abs(v / FOLD - Math.round(v / FOLD)) < 1e-3)) continue
    assert.ok(Math.abs(gx - (height(x + e, y) - height(x - e, y)) / e / 2) < 1e-3 && Math.abs(gy - (height(x, y + e) - height(x, y - e)) / e / 2) < 1e-3)
  }
})

test('nenhuma rua com trânsito nem rua com nome passa de 12,5%', () => {
  const [bx, by] = opening.bridge[1], [cx, cy] = opening.bend[0]
  // Por passagens a rampa é a delas, conferida em tests/passages.test.ts.
  const own = (e: { h?: (number | null)[] }) => !!e.h
  const lines: [string, Point[]][] = [...net.roads.filter((e: Edge) => !own(e)).map((e: { p: Point[] }) => ['malha', e.p]), ...map.streets.filter((s) => !s.n.startsWith('Túnel')).flatMap((s) => s.l.map((l): [string, Point[]] => [s.n, l]))]
  for (const [name, line] of lines) for (const [a, b] of walk(line)) {
    // Na serra da Lagoa a estrada tem perfil próprio, conferido em tests/passages.test.ts.
    if (name === 'Rodovia Admar Gonzaga' && a[0] > 6740 && a[0] < 7455) continue
    // Embaixo da ponte ela segue em corte, com piso próprio.
    if (name === 'Rua Almirante Lamego' && Math.hypot(a[0] - bx, a[1] - by) < 140) continue
    const climb = Math.abs(height(...b) - height(...a)) / Math.hypot(b[0] - a[0], b[1] - a[1])
    // A Fúlvio Aducci, na cabeceira do continente, desce 28 m em pouca distância, como de verdade.
    const cap = Math.hypot(a[0] - cx, a[1] - cy) < 160 ? 0.15 : 0.125
    assert.ok(climb < cap, `${name}: ${(climb * 100).toFixed(1)}% em ${a.map(Math.round)}`)
  }
  for (const e of (net.paths as Edge[]).filter((e) => !own(e))) for (const [a, b] of walk(e.p)) {
    // Barrancos das duas cabeceiras.
    if (Math.hypot(a[0] - bx, a[1] - by) < 140 || Math.hypot(a[0] - cx, a[1] - cy) < 100) continue
    assert.ok(Math.abs(height(...b) - height(...a)) / Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.3, `caminho em ${a.map(Math.round)}`)
  }
})

test('orla, trapiche, terminais e começo do percurso ficam no nível zero', () => {
  for (const line of map.coast) for (const [a] of walk(line)) assert.equal(height(...a), 0)
  const rings = [...map.pier.map((r) => r[0]), ...map.canopies.map((c) => c.p[0]), place('Mercado'), place('Casa da Alfândega')]
  for (const ring of rings) for (const [a] of walk([...ring, ring[0]])) assert.equal(height(...a), 0)
  for (const [[x, y]] of walk(map.route)) for (const [i, j] of [[0, 0], [8, 0], [-8, 0], [0, 8], [0, -8]]) assert.equal(height(x + i, y + j), 0)
})

test('o relevo lembra o de verdade', () => {
  const [figueira, catedral, parque, mar] = [height(...map.fig), height(...TOE), height(-1060, 800), height(-420, 1440)]
  assert.ok(catedral > figueira + 3 && figueira > 2, 'a Catedral fica acima da Praça XV')
  assert.ok(parque > 20 && height(...opening.bridge[1] as Point) > 15, 'Parque da Luz e cabeceira no alto')
  let crest = 0
  for (let y = 380; y < 1400; y += 10) crest = Math.max(crest, height(-420, y))
  assert.ok(crest - mar > 15 && crest < 35, `entre o Centro e a Beira-Mar sobe ${crest} m`)
})

test('a escadaria sobe do terreno sem ficar enterrada', () => {
  const base = height(...TOE)
  assert.equal(ground(TOE[0] - 0.05, TOE[1] - 0.1), height(TOE[0] - 0.05, TOE[1] - 0.1))
  let top = 0
  for (let x = 40; x < 75; x += 0.5) for (let y = 355; y < 378; y += 0.5) if (stairs(x, y) > 0) {
    top = Math.max(top, ground(x, y))
    assert.ok(Math.abs(ground(x, y) - base - stairs(x, y)) < 0.01, `${x},${y}`)
  }
  assert.ok(Math.abs(top - base - RISE) < 1e-6)
})

test('prédio em ladeira: o nível fica dentro do que o chão alcança em volta dele', () => {
  for (const b of map.buildings) {
    const { base, low } = footing(b.p[0])
    for (const p of b.p[0]) assert.ok(height(...p) <= base + 0.701 && height(...p) >= low - 1e-9)
    assert.ok(base >= low)
  }
})

test('o piso assentado coincide com o terreno em qualquer ponto, sem frestas entre triângulos', () => {
  // Um polígono grande e torto, na encosta do Centro para a Beira-Mar.
  const ring: Point[] = [[-610, 700], [-233, 655], [-181, 902], [-402, 1088], [-585, 1010]]
  const shape = new THREE.Shape(ring.map((p) => new THREE.Vector2(...p)))
  shape.holes.push(new THREE.Path([[-450, 800], [-400, 805], [-405, 860]].map((p) => new THREE.Vector2(p[0], p[1]))))
  const flat = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2), sum = (g: THREE.BufferGeometry) => {
    const p = g.getAttribute('position'), ix = g.index!
    let area = 0
    for (let i = 0; i < ix.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => ix.getX(i + k))
      area += ((p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a)) - (p.getX(c) - p.getX(a)) * (p.getZ(b) - p.getZ(a))) / -2
    }
    return area
  }
  const before = sum(flat), g = drape(flat, true), p = g.getAttribute('position'), ix = g.index!
  assert.ok(Math.abs(sum(g) - before) < before * 1e-5, 'a área não muda')
  const edges = new Map<string, number>()
  for (let i = 0; i < ix.count; i += 3) {
    const v = [0, 1, 2].map((k) => ix.getX(i + k))
    for (const w of [[1 / 3, 1 / 3, 1 / 3], [0.5, 0.5, 0], [0.8, 0.1, 0.1], [0, 0.4, 0.6]]) {
      const [x, y, z] = [p.getX, p.getY, p.getZ].map((get) => v.reduce((s, n, k) => s + get.call(p, n) * w[k], 0))
      assert.ok(Math.abs(y - height(x, -z)) < 2e-3, `${y} e ${height(x, -z)} em ${x}, ${-z}`)
    }
    v.forEach((a, k) => { const key = [a, v[(k + 1) % 3]].sort((m, n) => m - n).join(); edges.set(key, (edges.get(key) ?? 0) + 1) })
  }
  // Aresta usada uma vez só é borda: tem de estar no contorno do desenho.
  for (const [key, uses] of edges) if (uses === 1) {
    const [a, b] = key.split(',').map(Number), x = (p.getX(a) + p.getX(b)) / 2, y = -(p.getZ(a) + p.getZ(b)) / 2
    const border = shape.getPoints().concat(shape.getPoints()[0]), hole = shape.holes[0].getPoints()
    const gap = (line: THREE.Vector2[]) => Math.min(...line.map((q, i) => {
      const r = line[(i + 1) % line.length], dx = r.x - q.x, dy = r.y - q.y, t = Math.max(0, Math.min(1, ((x - q.x) * dx + (y - q.y) * dy) / (dx * dx + dy * dy || 1)))
      return Math.hypot(x - q.x - dx * t, y - q.y - dy * t)
    }))
    assert.ok(Math.min(gap(border), gap(hole)) < 0.01, `fresta em ${x}, ${y}`)
  }
})

test('o entorno começa na mesma altura em que a área jogável acaba', () => {
  const area = map.area[0], { position, index } = outside((x, y) => within(area, x, y))
  // Todo triângulo do entorno é o próprio terreno, 30 cm acima de onde ele é desenhado.
  for (let i = 0; i < index.length; i += 303) {
    const v = index.slice(i - (i % 3), i - (i % 3) + 3), mid = [0, 1, 2].map((k) => v.reduce((s, n) => s + position[n * 3 + k], 0) / 3)
    assert.ok(Math.abs(mid[1] - height(mid[0], -mid[2])) < 1e-3)
  }
})
