import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { Walls } from '../src/collision.ts'
import { complaints, LIMITS, type Measure, weigh } from '../src/peso.ts'
import { Patch } from '../src/street.ts'

test('peso: conta o que está desenhado, uma vez por peça, e separa por parte', () => {
  const group = new THREE.Group(), patch = new Patch(), box = new THREE.Mesh(new THREE.BoxGeometry())
  box.userData.part = 'prédios'
  for (let i = 0; i < 5; i++) patch.stand('lixeira', 5000 + i * 3, 5000)
  patch.build(new Walls([]))
  group.add(box, patch.group)
  const { total, parts } = weigh('0_0', group)
  assert.equal(parts['prédios'].triangulos, 12)
  assert.equal(parts['prédios'].desenhos, 1)
  // A forma da lixeira é da cidade toda: só as posições contam na memória.
  assert.equal(parts.lixeira.memoria, (5 * 64) / 1024)
  assert.equal(parts.lixeira.triangulos % 5, 0)
  assert.equal(total.triangulos, 12 + parts.lixeira.triangulos + parts.sombras.triangulos)
  box.visible = false
  assert.equal(weigh('0_0', group).parts['prédios'].triangulos, 0)
  assert.ok(weigh('0_0', group).parts['prédios'].memoria > 0, 'escondido, continua na memória')
})

test('peso: o aviso diz qual quadrado, em quê, quanto e por causa de quê', () => {
  const small = { triangulos: 0, vertices: 0, desenhos: 0, memoria: 0, montagem: 0, etapa: 0 }
  const report = { key: '-2_5', total: { ...small, triangulos: 200000, desenhos: 10 }, parts: { 'prédios': { ...small, triangulos: 150000 }, 'árvore': { ...small, triangulos: 50000 } } }
  const limits = { triangulos: 160000, vertices: 1, desenhos: 10, memoria: 1, montagem: 1, etapa: 1 }
  assert.deepEqual(complaints(report, 'pc', limits),
    ['Quadrado -2_5, no PC: triângulos acima do teto, 200 mil para 160 mil (25% a mais). O que mais pesa: prédios 75%, árvore 25%.'])
  assert.deepEqual(complaints({ ...report, total: small }, 'celular'), [])
})

test('peso: o celular nunca tem teto maior que o PC', () => {
  for (const m of Object.keys(LIMITS.pc) as Measure[]) assert.ok(LIMITS.celular[m] > 0 && LIMITS.celular[m] <= LIMITS.pc[m], m)
})
