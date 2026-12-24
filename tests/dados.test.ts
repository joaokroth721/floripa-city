import assert from 'node:assert/strict'
import test from 'node:test'
import { Walls } from '../src/collision.ts'
import { parkedCars } from '../src/drive.ts'
import { footing } from '../src/relief.ts'
import { distance, essential, group, LEAN, SHADE } from '../src/tiles.ts'
import { type Light, pack, readCity } from '../tools/dados.ts'
import { read, tiles } from './cidade.ts'

const city = readCity(), { files, first, bounds } = pack(city)
const blocks = (place: string) => Object.entries(files).filter(([name]) => name.startsWith(place)).map(([name, text]) => [name.slice(place.length), JSON.parse(text as string) as Record<string, Light>] as const)

test('cada quadrado está em um arquivo, em um bloco leve e em um vulto', () => {
  for (const [place, span] of [['leve/', LEAN], ['vulto/', SHADE]] as const) {
    const found = blocks(place).flatMap(([block, data]) => Object.keys(data).map((key) => { assert.equal(group(key, span), block); return key }))
    assert.deepEqual(found.sort(), Object.keys(city.far).sort())
  }
  for (const key of tiles.keys()) assert.ok(files[`quadra/${key}`])
  for (const name of first) assert.ok(files[name], name)
})

test('de longe o prédio tem o mesmo térreo que de perto', () => {
  let near = 0, moved = 0
  for (const [, data] of blocks('leve/')) for (const [key, { boxes, feet }] of Object.entries(data)) {
    assert.equal(feet!.length, boxes.length / 4)
    const real = tiles.get(key)!.buildings.map((b) => ({ h: b.h, base: footing(b.p[0]).base }))
    for (let i = 0; i < boxes.length; i += 8) if (real.some((b) => b.h === boxes[i + 5] && Math.abs(b.base - feet![i / 4]) < 0.01)) near++; else moved++
  }
  assert.equal(moved, 0, `${moved} prédios mudariam de altura na troca, ${near} certos`)
})

test('o vulto é muito mais leve e guarda as torres e o volume', () => {
  const all = (place: string) => blocks(place).flatMap(([, data]) => Object.values(data)).flatMap(({ boxes }) => Array.from({ length: boxes.length / 8 }, (_, i) => boxes.slice(i * 8, i * 8 + 8)))
  const light = all('leve/'), shape = all('vulto/'), volume = (list: number[][]) => list.reduce((s, b) => s + b[2] * b[3] * b[5], 0)
  assert.ok(shape.length < light.length / 7, `${shape.length} de ${light.length} caixas`)
  assert.ok(shape.length <= tiles.size * 15)
  assert.ok(Math.abs(volume(shape) / volume(light) - 1) < 0.1, `volume ${volume(shape) / volume(light)}`)
  assert.equal(Math.max(...shape.map((b) => b[5])), Math.max(...light.map((b) => b[5])))
})

test('os limites de um quadrado contêm todos os prédios dele', () => {
  for (const [key, tile] of tiles) {
    const [w, s, e, n] = bounds[key]
    for (const b of tile.buildings) for (const [x, y] of b.p[0]) assert.ok(x >= w && x <= e && y >= s && y <= n)
  }
})

test('os quadrados do começo bastam para o percurso e para estacionar os carros', () => {
  const base = read('base.json'), start = base.route[0], keys = essential([...tiles.keys()], start)
  const cars = (use: string[]) => parkedCars(read('malha.json').roads, new Walls(use.flatMap((key) => tiles.get(key)!.buildings.map((b) => b.p))), start, 16)
  assert.deepEqual(cars(keys), cars([...tiles.keys()]))
  for (const key of tiles.keys()) if (base.route.some(([x, y]: [number, number]) => distance(key, x, y) < 12) || distance(key, ...(start as [number, number])) < 60) assert.ok(keys.includes(key), key)
})
