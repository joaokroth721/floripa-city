import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { DURATION, openingKeys, sample } from '../src/path.ts'
import { footing, height } from '../src/relief.ts'
import type { MapData, Point } from '../src/types.ts'

const read = (name: string) => JSON.parse(readFileSync(new URL(`../src/map/${name}.json`, import.meta.url), 'utf8'))
const map: MapData = read('centro'), far = read('abertura')
const [a, b] = map.route
const yaw = Math.atan2(b[0] - a[0], b[1] - a[1])
const keys = openingKeys({
  eye: [a[0] - Math.sin(yaw) * 5, a[1] - Math.cos(yaw) * 5, 2.9], look: [a[0] + Math.sin(yaw) * 2, a[1] + Math.cos(yaw) * 2, 1.4],
})
const path = Array.from({ length: DURATION * 20 + 1 }, (_, i) => ({ t: i / 20, ...sample(keys, i / 20) }))

const inside = (ring: Point[], x: number, y: number) => ring.reduce((hit, p, i) => {
  const q = ring[(i + 1) % ring.length]
  return p[1] > y !== q[1] > y && x < ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]) + p[0] ? !hit : hit
}, false)

test('a câmera não atravessa prédio nem chão', () => {
  const tops = map.buildings.map((c) => footing(c.p[0]).base + c.h)
  for (const { t, eye: [x, y, h] } of path) {
    assert.ok(h - height(x, y) > 1.5, `altura ${h} em ${t}s`)
    // 2,8 m a mais pela casa de máquinas no alto dos prédios.
    const near = map.buildings.find((c, i) => h < tops[i] + (c.h > 16 ? 4.3 : 1.5) && inside(c.p[0], x, y))
    assert.ok(!near, `prédio de ${near?.h} m em ${t}s, câmera a ${h.toFixed(1)} m`)
    for (let i = 0; i < far.boxes.length; i += 6) {
      const [cx, cy, w, d, angle, tall] = far.boxes.slice(i, i + 6), base = height(cx, cy)
      if (h > base + tall + 4.3 || Math.hypot(x - cx, y - cy) > w + d) continue
      const r = (angle * Math.PI) / 180, dx = x - cx, dy = y - cy
      const hit = Math.abs(dx * Math.cos(r) + dy * Math.sin(r)) < w / 2 + 1.5 && Math.abs(dy * Math.cos(r) - dx * Math.sin(r)) < d / 2 + 1.5
      assert.ok(!hit, `prédio distante de ${base + tall} m em ${t}s, câmera a ${h.toFixed(1)} m`)
    }
  }
})

test('cruza a ponte por cima, entre as torres', () => {
  const [p, q] = far.bridge, length = Math.hypot(q[0] - p[0], q[1] - p[1])
  const local = path.map(({ eye: [x, y, h] }) => ({
    s: ((x - p[0]) * (q[0] - p[0]) + (y - p[1]) * (q[1] - p[1])) / length,
    n: ((y - p[1]) * (q[0] - p[0]) - (x - p[0]) * (q[1] - p[1])) / length, h,
  }))
  const over = local.filter((v) => Math.abs(v.n) < 9)
  assert.ok(over.length > 0)
  for (const v of over) {
    assert.ok(v.s > 232 && v.s < 552, `fora do vão: ${v.s}`)
    assert.ok(v.h > 39 + 35 * ((v.s - 392) / 170) ** 2 + 3, `perto da estrutura: ${v.h}`)
  }
})

test('movimento contínuo, terminando parado na câmera do jogo', () => {
  let last = 0
  for (let i = 1; i < path.length; i++) {
    const speed = Math.hypot(...path[i].eye.map((v, k) => v - path[i - 1].eye[k])) * 20
    assert.ok(Math.abs(speed - last) < 12, `tranco em ${path[i].t}s: ${last} para ${speed}`)
    last = speed
  }
  assert.ok(last < 8, `chega a ${last} m/s`)
  assert.deepEqual(path.at(-1)!.eye, keys.at(-1)!.eye)
})
