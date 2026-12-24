import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Crowd, MapView, MAX_SCALE, streetLabels } from '../src/mapview.ts'
import { defaults, load, parse, save } from '../src/settings.ts'
import type { MapData, Point } from '../src/types.ts'

const map: MapData = JSON.parse(readFileSync(new URL('../src/map/centro.json', import.meta.url), 'utf8'))
const close = (a: Point, b: Point) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6, `${a} / ${b}`)
const make = () => {
  const view = new MapView([-455, 50, 5, 510], [[-455, 50], [5, 50], [5, 510], [-455, 510]])
  view.resize(960, 540)
  view.look([-300, 350], 2)
  return view
}

test('opções: guarda o que é válido e corrige o resto', () => {
  const good = { volume: 0, sensitivity: 1.4, invertY: true, quality: 'baixa', weather: 'chuva', time: 'noite', minimap: false, fps: true }
  assert.deepEqual(parse(JSON.stringify(good)), good)
  for (const quality of ['auto', 'baixa', 'media', 'alta']) assert.equal(parse(JSON.stringify({ quality })).quality, quality)
  assert.equal(defaults().quality, 'auto')
  assert.deepEqual(parse('{"volume":-3,"sensitivity":99,"quality":"toString","weather":"neve","time":"eclipse","fps":"sim","outra":1}'), { ...defaults(), volume: 0, sensitivity: 2.5 })
  for (const raw of [null, '', '{', 'null', '3', '[]']) assert.deepEqual(parse(raw), defaults())
})

test('opções: funciona com localStorage bloqueado', () => {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('bloqueado') } })
  try {
    assert.deepEqual(load(), defaults())
    save(defaults())
  } finally {
    if (before) Object.defineProperty(globalThis, 'localStorage', before)
    else delete (globalThis as { localStorage?: unknown }).localStorage
  }
})

test('mapa: tela e metros vão e voltam, com o norte para cima', () => {
  const view = make()
  close(view.toMap(...view.toScreen([-280, 333])), [-280, 333])
  assert.ok(view.toScreen([-300, 360])[1] < view.toScreen([-300, 340])[1])
})

test('mapa: o zoom mantém o ponto sob o cursor e respeita os limites', () => {
  const view = make(), under = view.toMap(500, 200)
  view.zoom(1.5, 500, 200)
  close(view.toMap(500, 200), under)
  view.zoom(1000)
  assert.equal(view.scale, MAX_SCALE)
  view.zoom(1e-6)
  assert.ok(view.scale * 460 < 540, 'a área toda cabe')
})

test('mapa: arrastar acompanha o dedo e não foge do Centro', () => {
  const view = make(), held = view.toMap(100, 100)
  view.pan(30, -20)
  close(view.toMap(130, 80), held)
  view.pan(1e6, 1e6)
  assert.ok(view.walkable([-300, 280]) && !view.walkable([20, 280]) && view.x === -455 && view.y === 510)
})

test('nomes de rua: texto nunca de ponta-cabeça, em cima da própria rua', () => {
  const labels = streetLabels(map.streets)
  assert.equal(labels.length, map.streets.length)
  for (const { anchors } of labels) for (const { angle, at } of anchors) {
    assert.ok(Math.abs(angle) <= Math.PI / 2 + 1e-9)
    assert.ok(at.every(Number.isFinite))
  }
  const [only] = streetLabels([{ n: 'Rua', l: [[[10, 0], [0, 0]]] }])
  close(only.anchors[0].at, [5, 0])
  assert.ok(Math.abs(only.anchors[0].angle) < 1e-9)
})

test('nomes de rua não se sobrepõem', () => {
  const crowd = new Crowd()
  assert.ok(crowd.claim(100, 100, 0, 120, 16))
  assert.ok(!crowd.claim(150, 105, 0, 120, 16))
  assert.ok(!crowd.claim(100, 100, Math.PI / 2, 120, 16))
  assert.ok(crowd.claim(100, 130, 0, 120, 16))
})
