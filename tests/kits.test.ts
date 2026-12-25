import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { hash, lookOf } from '../src/buildings.ts'
import { BAYS } from '../src/facades.ts'
import { COMMON, family, fronts, kitAt, KITS } from '../src/kits.ts'
import { middle } from '../src/places/index.ts'
import type { Point } from '../src/types.ts'
import { WINDOWS } from '../src/vitrines.ts'
import { read, tiles } from './cidade.ts'

const source = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const number = (name: string) => KITS.findIndex((k) => k.name === name)
const box = (w: number, d: number): Point[] => [[0, 0], [w, 0], [w, d], [0, d]]

test('os kits do jogo são os das ferramentas do mapa, na mesma ordem', () => {
  assert.deepEqual(source('../tools/regioes.py').match(/^KITS = \((.*)\)$/m)![1].match(/[\w-]+/g), KITS.map((k) => k.name))
  assert.equal(KITS[COMMON].name, 'geral')
})

test('as chances de cada kit somam 20 e os vãos existem', () => {
  for (const kit of KITS) for (const draw of [kit.low, kit.tall]) {
    assert.equal(draw.reduce((sum, [chance]) => sum + chance, 0), 20, kit.name)
    for (let luck = 0; luck < 20; luck++) for (const style of family(draw, luck))
      for (const bay of [...style.ground.flat(), ...style.upper, ...style.side ?? []]) assert.ok(BAYS.includes(bay), bay)
  }
})

test('cada bairro tem a sua cara', () => {
  const at = (x: number, y: number) => KITS[kitAt([x, y])].name
  assert.equal(at(-240, 316), 'centro-antigo')
  assert.equal(at(-450, 690), 'centro-moderno')
  assert.equal(at(-200, 1455), 'orla')
  assert.equal(at(-305, 1050), 'residencial')
  assert.equal(at(5000, 5000), 'geral')
  // Entre os prédios sem foto: sacada na torre da orla, telha nas ruas de moradia.
  const share = { orla: [0, 0], residencial: [0, 0] }
  for (const { buildings } of tiles.values()) for (const b of buildings) if (b.x?.cor === undefined) {
    const { floors, style, kit } = lookOf(hash(b.p[0][0]), b.h, middle(b.p[0]), b.x)
    if (kit.name === 'orla' && floors > 4) { share.orla[0]++; if (style.upper[0].startsWith('varanda')) share.orla[1]++ }
    if (kit.name === 'residencial' && floors < 4) { share.residencial[0]++; if (style.roof === 'telha') share.residencial[1]++ }
  }
  assert.ok(share.orla[1] / share.orla[0] > 0.6, `orla: ${share.orla}`)
  assert.ok(share.residencial[1] / share.residencial[0] > 0.25, `residencial: ${share.residencial}`)
})

test('o levantamento por foto não depende do kit', () => {
  const fix = { cor: 0x123456, andares: 12 }, look = (at: Point) => { const { kit, pick: _, ...rest } = lookOf(77, 40, at, fix); return { ...rest, name: kit.name } }
  assert.deepEqual(look([-200, 1455]), look([-450, 690]))
  assert.equal(look([-200, 1455]).name, 'geral')
  // Correção parcial (sem cor) fica no kit, e o que ela diz vale.
  const part = lookOf(77, 40, [-200, 1455], { janelas: ['arco', 'arco'] })
  assert.deepEqual([part.kit.name, part.style.upper, part.style.side], ['orla', ['arco', 'arco'], undefined])
})

test('prédio comprido tem frente e lateral; quadrado, só frente', () => {
  assert.deepEqual(fronts(box(30, 12)), [true, false, true, false])
  assert.deepEqual(fronts(box(12, 30)), [false, true, false, true])
  assert.deepEqual(fronts(box(12, 14)), [true, true, true, true])
})

test('cada letreiro tem a sua vitrine, na mesma ordem', () => {
  const signs = source('../src/buildings.ts').match(/^const SIGNS = \[(.*)\]$/m)![1].match(/[\p{L}]+/gu)!
  const plain = signs.map((s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase())
  assert.deepEqual(plain, Object.keys(WINDOWS))
  assert.deepEqual(BAYS.slice(BAYS.indexOf('padaria')), Object.keys(WINDOWS))
})

test('de perto e de longe, quase todo prédio cai no mesmo kit', () => {
  const far = read('longe.json') as Record<string, { boxes: number[] }>
  let all = 0, apart = 0
  for (const [key, { buildings }] of tiles) for (const b of buildings) {
    const [x, y] = middle(b.p[0]), boxes = far[key]?.boxes ?? []
    for (let i = 0; i < boxes.length; i += 8) if (boxes[i + 6] === hash(b.p[0][0]) && Math.hypot(boxes[i] - x, boxes[i + 1] - y) < 30) {
      all++
      if (kitAt([x, y]) !== kitAt([boxes[i], boxes[i + 1]])) apart++
      break
    }
  }
  assert.ok(all > 4000 && apart / all < 0.01, `${apart} de ${all}`)
})
