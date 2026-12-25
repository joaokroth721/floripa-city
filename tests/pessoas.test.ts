import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { Walls } from '../src/collision.ts'
import { Crowd } from '../src/crowd.ts'
import { beside } from '../src/network.ts'
import { Gait, moment, pace, read, type Body, type Stance } from '../src/pessoas/ler.ts'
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
  assert.deepEqual([...listed, 'davi'].sort(), ids.sort())
  assert.match(readFileSync(new URL('LICENSE.txt', folder), 'utf8'), /MIT License[\s\S]*Microsoft/)
  for (const id of ids) {
    const b = open(id), sizes = b.levels.map((l) => l.length / 3), most = id === 'davi' ? [6600, 1700] : [3600, 1300, 400], { walk, idle } = b.clips
    assert.ok(sizes.length === most.length && sizes.every((n, i) => n < most[i]), `${id}: ${sizes} triângulos`)
    for (const l of b.levels) assert.ok(l.every((v) => v < b.vertices))
    assert.ok(b.bone.every((v) => v < b.bones))
    for (let f = walk.from; f < idle.from + idle.frames; f += 3) {
      const all = heights(b, f), low = Math.min(...all), high = Math.max(...all)
      assert.ok(low > -0.08 && low < 0.08, `${id}: pés a ${low} m no quadro ${f}`)
      assert.ok(high > 1.5 && high < 2, `${id}: ${high} m de altura no quadro ${f}`)
    }
    // A volta do movimento emenda.
    const n = b.bones * 12
    for (const { from, frames } of Object.values(b.clips)) assert.deepEqual(b.motion.slice(from * n, (from + 1) * n), b.motion.slice((from + frames - 1) * n, (from + frames) * n))
  }
})

test('o passo acompanha o chão e o descanso só entra devagar', () => {
  const b = open('ana'), { walk, idle } = b.clips, own = pace(walk)
  assert.equal(moment(b, 0, own, 0)[0], 0)
  assert.ok(Math.abs(moment(b, walk.stride / 2, own, 0)[0] - (walk.frames - 1) / 2) < 1e-6)
  assert.equal(moment(b, 3, own, 0)[2], 1)
  assert.equal(moment(b, 3, 0, 0)[2], 0)
  for (let t = 0; t < 20; t += 0.37) {
    const [a, c] = moment(b, t, 1, t)
    assert.ok(a >= 0 && a <= walk.frames - 1 && c >= idle.from && c <= idle.from + idle.frames - 1)
  }
})

test('os pedestres detalhados ficam na rua do começo e andam no ritmo do seu passo', () => {
  const map: MapData = json('centro'), street = beside(json('malha').paths, map.route, 9)
  const walls = new Walls(map.buildings.flatMap((b) => b.c ?? [b.p])), crowd = new Crowd(street, walls, 10, ...map.route[0]), walked = crowd.people.map(() => 0)
  for (const p of crowd.people) p.pace = 1
  for (let i = 0; i < 30 * 60; i++) {
    const before = crowd.people.map((p) => [p.x, p.y])
    crowd.update(1 / 30, ...map.route[10], [], { hour: 12.5 })
    crowd.people.forEach((p, k) => { const d = Math.hypot(p.x - before[k][0], p.y - before[k][1]); if (d < 1) walked[k] += d })
  }
  for (const p of crowd.people) if (p.state !== 'fora') assert.ok(map.route.some(([x, y]) => Math.hypot(p.x - x, p.y - y) < 12), `longe da rua: ${p.x}, ${p.y}`)
  assert.ok(crowd.people.every((p) => p.pace === 1))
  assert.ok(walked.filter((d) => d > 20).length >= 8, `poucos andaram: ${walked.map(Math.round)}`)
})

test('o Davi passa de uma postura a outra sem salto', () => {
  const b = open('davi'), gait = new Gait(b.clips as Required<Body['clips']>), n = b.bones * 12
  /** Altura e avanço da mão e do pé esquerdos no quadro misturado. */
  const spots = ([x, y, k]: number[]) => ['mão', 'pé'].flatMap((_, w) => {
    const bone = w ? 12 : 9, i = b.bone.findIndex((v, j) => j % 3 === 0 && v === bone) / 3, [px, py, pz] = b.position.subarray(i * 3, i * 3 + 3)
    const at = (f: number, row: number) => {
      const lo = Math.floor(f), one = (g: number) => { const m = g * n + bone * 12 + row * 4; return b.motion[m] * px + b.motion[m + 1] * py + b.motion[m + 2] * pz + b.motion[m + 3] }
      return one(lo) + (f > lo ? (one(lo + 1) - one(lo)) * (f - lo) : 0)
    }
    return [1, 2].map((row) => at(x, row) * k + at(y, row) * (1 - k))
  })
  const plan: [Stance['kind'], number][] = [['pé', 0], ['pé', 2.6], ['pé', 6.5], ['ar', 6.5], ['pé', 6.5], ['pé', 0], ['sentado', 0], ['pé', 0], ['pedalando', 0], ['pé', 0]]
  let before = spots(gait.update(0, { kind: 'pé', speed: 0, turn: 0 })), speed = 0
  for (const [kind, want] of plan) for (let i = 0; i < 60; i++) {
    speed += (want - speed) * 0.15
    const m = gait.update(1 / 60, { kind, speed, turn: 0 }), now = spots(m)
    assert.ok(m[2] >= 0 && m[2] <= 1 && m[0] >= 0 && m[0] <= b.frames - 1)
    now.forEach((v, k) => assert.ok(Math.abs(v - before[k]) < 0.3, `${kind} a ${speed.toFixed(1)} m/s: pulo de ${(v - before[k]).toFixed(2)} m`))
    before = now
  }
})

test('na bicicleta os pés acompanham os pedais e as mãos ficam no guidão', () => {
  const b = open('davi'), { from, frames } = b.clips.ride!
  const toe = (f: number) => Math.min(...heights(b, f).filter((_, i) => b.bone[i * 3] === 12 || b.bone[i * 3] === 13))
  // Volta zero: o pedal esquerdo está em cima; meia volta: embaixo.
  assert.ok(toe(from) > 0.38 && toe(from) < 0.52, `${toe(from)}`)
  const low = toe(from + (frames - 1) / 2)
  assert.ok(low > 0.04 && low < 0.18, `${low}`)
})
