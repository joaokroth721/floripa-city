import assert from 'node:assert/strict'
import test from 'node:test'
import { Governor, ladder } from '../src/quality.ts'

/** Roda por alguns segundos num aparelho em que cada degrau tem o seu tempo de quadro. */
const run = (g: Governor, seconds: number, cost: (level: number) => number) => {
  let changes = 0
  for (let t = 0; t < seconds * 1000; t += cost(g.level)) if (g.frame(cost(g.level))) changes++
  return changes
}

test('qualidade automática: aparelho rápido não muda nada', () => {
  const g = new Governor(5)
  assert.equal(run(g, 120, () => 16.7), 0)
  assert.equal(g.level, 0)
})

test('qualidade automática: desce só até ficar bom', () => {
  const g = new Governor(5)
  run(g, 60, (l) => [60, 40, 24, 20, 17][l])
  assert.equal(g.level, 2)
})

test('qualidade automática: volta a subir com cuidado e não fica oscilando', () => {
  const g = new Governor(5)
  run(g, 30, (l) => [60, 50, 45, 40, 30][l])
  assert.ok(g.level > 1)
  // O degrau 0 continua pesado: uma tentativa e fica no 1.
  const cost = (l: number) => l ? 16.7 : 40
  run(g, 120, cost)
  assert.equal(g.level, 1)
  assert.equal(run(g, 300, cost), 0)
})

test('qualidade automática: se nada ajuda, fica com o melhor visual', () => {
  const g = new Governor(5)
  run(g, 60, () => 33.3)
  assert.equal(g.level, 0)
  assert.equal(run(g, 60, () => 33.3), 0)
})

test('qualidade automática: aba parada e pausa não contam', () => {
  const g = new Governor(5)
  for (let i = 0; i < 50; i++) g.frame(5000)
  for (let i = 0; i < 50; i++) { for (let k = 0; k < 40; k++) g.frame(40); g.rest() }
  assert.equal(g.level, 0)
})

test('qualidade automática: degraus só ficam mais leves', () => {
  for (const [touch, screen] of [[true, 3], [false, 1], [false, 2]] as const) {
    const l = ladder(touch, screen)
    l.slice(1).forEach((b, i) => assert.ok(b.ratio <= l[i].ratio && b.shadow <= l[i].shadow && b.reach <= l[i].reach && [b.fine, b.mirror, b.screen].every((on, k) => !on || [l[i].fine, l[i].mirror, l[i].screen][k])))
    assert.equal(l[0].screen, !touch)
    assert.ok(l.every((b) => b.ratio <= screen && b.ratio >= 0.6))
  }
})

test('qualidade automática: aparelho muito lento fica no degrau mais leve, mesmo que a cena pese mais com o tempo', () => {
  const g = new Governor(5)
  // No voo, do mar para a cidade: a comparação só vale depois, na rua.
  for (let t = 0; t < 25000; t += 60 + t / 200) g.frame((60 + t / 200) * [1, 0.8, 0.7, 0.5, 0.4][g.level], false)
  g.rest()
  run(g, 60, (l) => [200, 160, 140, 100, 80][l])
  assert.equal(g.level, 4)
  assert.equal(run(g, 120, (l) => [200, 160, 140, 100, 80][l]), 0)
})
