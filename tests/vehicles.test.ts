import assert from 'node:assert/strict'
import { test } from 'node:test'
import { type Detail, MODELS, modelOf } from '../src/vehicles.ts'

test('modelos cabem no tamanho declarado, apoiam no chão e ficam mais leves de longe', () => {
  MODELS.forEach(({ build, size: [width, length] }, id) => {
    const faces = ([0, 1, 2] as Detail[]).map((detail) => {
      const g = build(detail), p = g.getAttribute('position'), n = g.getAttribute('normal')
      for (const a of Object.values(g.attributes)) assert.ok([...a.array].every(Number.isFinite), `modelo ${id}: número inválido`)
      for (let i = 0; i < n.count; i++) assert.ok(Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) < 0.01, `modelo ${id}: normal solta`)
      g.computeBoundingBox()
      const { min, max } = g.boundingBox!
      assert.ok(Math.abs(min.y) < 0.03, `modelo ${id}: fora do chão`)
      assert.ok(max.z - min.z < length + 0.35 && max.x - min.x < width + 0.4, `modelo ${id}: grande demais`)
      return p.count / 3
    })
    assert.ok(faces[0] < 5000 && faces[1] < faces[0] * 0.6 && faces[2] < 800, `modelo ${id}: pesado, ${faces}`)
  })
})

test('ônibus e carros nunca trocam de modelo entre si', () => {
  for (let look = 0; look < 200; look++) {
    assert.ok(modelOf({ look }) < 5)
    assert.ok(modelOf({ look, bus: true }) >= 5)
  }
})
