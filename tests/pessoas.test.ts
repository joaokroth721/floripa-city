import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { Walls } from '../src/collision.ts'
import { Crowd } from '../src/crowd.ts'
import { beside } from '../src/network.ts'
import { moment, read } from '../src/pessoas/ler.ts'
import type { MapData } from '../src/types.ts'

const folder = new URL('../src/pessoas/', import.meta.url), json = (name: string) => JSON.parse(readFileSync(new URL(`../src/map/${name}.json`, import.meta.url), 'utf8'))
const ids = readdirSync(folder).filter((f) => f.endsWith('.bin')).map((f) => f.slice(0, -4))
const open = (id: string) => { const b = readFileSync(new URL(`${id}.bin`, folder)); return read(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer) }

/** Altura de cada vértice em um quadro, com a mesma conta da placa de vídeo. */
function heights(b: ReturnType<typeof read>, frame: number) {
  return Array.from({ length: b.vertices }, (_, i) => [0, 1, 2].reduce((sum, k) => {
    const m = (frame * b.bones + b.bone[i * 3 + k]) * 12 + 4, [x, y, z] = b.position.subarray(i * 3, i * 3 + 3)
    return sum + (b.weight[i * 3 + k] / 255) * (b.motion[m] * x + b.motion[m + 1] * y + b.motion[m + 2] * z + b.motion[m + 3])
  }, 0))
}

test('cada pessoa detalhada tem arquivos coerentes, tamanho de gente e pés no chão', () => {
  const listed = readFileSync(new URL('index.ts', folder), 'utf8').match(/GENTE = \[(.*)\]/)![1].match(/\w+/g)!
  assert.deepEqual([...listed].sort(), ids.sort())
  assert.match(readFileSync(new URL('LICENSE.txt', folder), 'utf8'), /MIT License[\s\S]*Microsoft/)
  for (const id of ids) {
    const b = open(id), [fine, middle, far] = b.levels.map((l) => l.length / 3)
    assert.ok(fine < 3600 && middle < 1300 && far < 400, `${id}: ${fine}, ${middle}, ${far} triângulos`)
    for (const l of b.levels) assert.ok(l.every((v) => v < b.vertices))
    assert.ok(b.bone.every((v) => v < b.bones))
    for (let f = 0; f < b.walk + b.idle; f += 3) {
      const all = heights(b, f), low = Math.min(...all), high = Math.max(...all)
      assert.ok(low > -0.08 && low < 0.08, `${id}: pés a ${low} m no quadro ${f}`)
      assert.ok(high > 1.5 && high < 2, `${id}: ${high} m de altura no quadro ${f}`)
    }
    // A volta do movimento emenda.
    const n = b.bones * 12
    assert.deepEqual(b.motion.slice(0, n), b.motion.slice((b.walk - 1) * n, b.walk * n))
  }
})

test('o passo acompanha o chão e o descanso só entra devagar', () => {
  const b = open(ids[0])
  assert.equal(moment(b, 0, b.pace, 0)[0], 0)
  assert.ok(Math.abs(moment(b, b.stride / 2, b.pace, 0)[0] - (b.walk - 1) / 2) < 1e-6)
  assert.equal(moment(b, 3, b.pace, 0)[2], 1)
  assert.equal(moment(b, 3, 0, 0)[2], 0)
  for (let t = 0; t < 20; t += 0.37) {
    const [walk, idle] = moment(b, t, 1, t)
    assert.ok(walk >= 0 && walk <= b.walk - 1 && idle >= b.walk && idle <= b.walk + b.idle - 1)
  }
})

test('os pedestres detalhados ficam na rua do começo e andam no ritmo do seu passo', () => {
  const map: MapData = json('centro'), street = beside(json('malha').paths, map.route, 9)
  const walls = new Walls(map.buildings.flatMap((b) => b.c ?? [b.p])), crowd = new Crowd(street, walls, 10, ...map.route[0]), walked = crowd.people.map(() => 0)
  crowd.people.forEach((p, i) => { p.pace = crowd.paces[i] = 1 })
  for (let i = 0; i < 30 * 60; i++) {
    const before = crowd.people.map((p) => [p.x, p.y])
    crowd.update(1 / 30, ...map.route[10], [])
    crowd.people.forEach((p, k) => { walked[k] += Math.hypot(p.x - before[k][0], p.y - before[k][1]) })
  }
  for (const p of crowd.people) assert.ok(map.route.some(([x, y]) => Math.hypot(p.x - x, p.y - y) < 12), `longe da rua: ${p.x}, ${p.y}`)
  assert.ok(crowd.people.every((p) => p.pace === 1))
  assert.ok(walked.filter((d) => d > 20).length >= 8, `poucos andaram: ${walked.map(Math.round)}`)
})
