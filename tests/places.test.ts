import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import * as THREE from 'three'
import { PERSONAGENS } from '../src/missoes/personagens.ts'
import { earshot, type Ficha, FICHAS, type Fichas, furnish, locate, roofs, signOf, spot, taken, trunks } from '../src/places/index.ts'
import { Landmarks, REACH } from '../src/places/scene.ts'
import { flightsOf, stairs } from '../src/stairs.ts'
import { Street } from '../src/street.ts'
import type { MapData } from '../src/types.ts'

const read = (name: string) => JSON.parse(readFileSync(new URL(`../src/map/${name}.json`, import.meta.url), 'utf8'))
const base: MapData = read('base'), places = locate(base), of = (id: string) => places.find((p) => p.id === id)!

test('lugares: fichas e mapa combinam', () => {
  // Prédio com nome no mapa sai dos quadrados: sem ficha com modelo, ele sumiria.
  for (const { n } of base.buildings) assert.ok(places.some((p) => p.name === n && p.model), `${n} não tem ficha com modelo`)
  for (const p of places) if (p.plot) assert.ok(p.model, `${p.id}: plot pede model`)
  assert.deepEqual(of('figueira').at, base.fig)
  const [west, head] = read('abertura').bridge
  assert.ok(Math.hypot(of('ponte').at[0] - (head[0] * 0.8 + west[0] * 0.2), of('ponte').at[1] - (head[1] * 0.8 + west[1] * 0.2)) < 0.05)
})

test('lugares: valem o mesmo que antes das fichas', () => {
  assert.deepEqual(places.filter((p) => p.map).map((p) => p.short), ['Mercado Público', 'Casa da Alfândega', 'Palácio Cruz e Sousa', 'Catedral', 'Teatro (TAC)', 'Ponte Hercílio Luz', 'Rodoviária', 'CentroSul', 'Assembleia', 'Beiramar Shopping', 'Igreja da Lagoa', 'Joaquina', 'Praia Mole', 'Dunas', 'Mirante da Mole', 'Mirante da Lagoa'])
  assert.deepEqual(['mercado', 'alfandega', 'palacio', 'catedral', 'teatro', 'ponte', 'figueira', 'trajano', 'trapiche'].map((id) => signOf(of(id))), [20, 18.5, 19.5, 37, 20, null, null, null, null])
  assert.deepEqual(roofs(places), [of('mercado').building!.p[0], of('catedral').building!.p[0]])
  // A figueira e a torre-d'água do CIC.
  assert.deepEqual(trunks(places), [{ at: base.fig, r: 1.7 }, { at: [2333, 2418.5], r: 2 }])
  assert.ok(earshot(places, 'feira', -273.285, 295.955) < 0.01)
  assert.deepEqual(Object.values(PERSONAGENS).map((c) => [c.at, c.facing]), [[[-97.9, 289.5], -1.01], [[-271.4, 298.8], 2.6], [[-186, 246], 0.55], [[22, 263.5], -0.6], [[50, 359.5], 3.55],
    [[-171.8, 197.2], 0.58], [[-426.9, 390.3], 0.59], [[278.1, 729.3], -1.22], [[-272.2, 1453.2], -0.33], [[-271.2, 1453.5], -0.5], [[-283, 309.6], -2.55], [[72.2, 332], -2.606], [[43.6, 518.4], -2.673], [[-163.5, 190.2], 0.58], [[-1169.9, 766.5], 1.34]])
  assert.deepEqual(Object.values(PERSONAGENS).map((c) => `${c.place}/${c.meet}`), ['trajano/porta', 'mercado/vao', 'alfandega/largo', 'figueira/banco', 'catedral/frente',
    'pontotaxi/calcada', 'tolentino/parada', 'ouropreto/parada', 'beiramar/parada', 'beiramar/parada2', 'mercado/valmor', 'tendas/frente', 'rosario/entrada', 'pontotaxi/carona', 'ponte/largada'])
  assert.deepEqual(spot('mercado', 'caixotes').at, [-268.6, 296.85])
})

test('lugares: um lugar novo é só uma ficha', () => {
  // Fictício, em cima de um prédio comum que já existe no Centro.
  const old = read('centro').buildings.find((b: MapData['buildings'][0]) => !b.n && b.p[0].length === 4 && b.h < 12)!
  const coreto: Ficha = {
    name: 'Coreto de Mentira', short: 'Coreto', plot: { p: old.p, h: 9 }, model: 'alfandega', floor: 1, map: true, cover: true, sound: 'feira',
    stairs: { at: [5000, 5000], out: [0, 1], step: 0.2, top: 2, bottom: 6, reach: 1 },
    spots: { porta: { at: [1, 2], facing: 0, text: 'no Coreto' } },
  }
  // E outro que é só um ponto com nome.
  const fichas: Fichas = { ...FICHAS, coreto, mirante: { name: 'Mirante', short: 'Mirante', at: [10, 20], map: true, sign: 12 } }
  const map = furnish(base, fichas), list = locate(map, fichas), novo = list.find((p) => p.id === 'coreto')!
  assert.equal(map.buildings.length, furnish(base).buildings.length + 1, 'entra nas paredes e no mapa da tela')
  assert.equal(signOf(novo), 18)
  assert.equal(signOf(list.at(-1)!), 12)
  assert.deepEqual(list.filter((p) => p.map).slice(-2).map((p) => p.short), ['Coreto', 'Mirante'])
  assert.equal(roofs(list).length, 3)
  assert.equal(earshot(list, 'feira', ...novo.at), 0)
  assert.ok(taken(novo.at, fichas) && !taken(novo.at), 'o prédio comum dá lugar ao novo')
  assert.equal(stairs(5000, 5001, flightsOf(fichas)), 1)
  assert.equal(stairs(57.4, 371.6, flightsOf(fichas)), stairs(57.4, 371.6))
  const scene = new Landmarks(list, new Street()), before = new Landmarks(places, new Street())
  assert.equal(scene.group.children.length, before.group.children.length + 2)
  assert.equal(scene.info().coreto, 'completo')
  assert.ok(Math.hypot(scene.group.children.at(-2)!.position.x - novo.at[0], -scene.group.children.at(-2)!.position.z - novo.at[1]) < 1)
})

test('lugares: ficha errada é recusada com o motivo', () => {
  assert.throws(() => locate(base, { x: { name: 'Nada', short: 'Nada' } }), /precisa de at ou plot/)
  assert.throws(() => new Landmarks(locate(base, { x: { name: 'Nada', short: 'Nada', at: [0, 0], model: 'castelo' } }), new Street()), /castelo/)
})

test('marcos: completos de perto, simples de longe, sem piscar na divisa', () => {
  const marks = new Landmarks(places, new Street()), [x, y] = of('mercado').at, state = () => marks.info().mercado
  marks.focus([{ x: x + REACH + 50, y }])
  assert.equal(state(), 'completo', 'a folga segura quem já está completo')
  marks.focus([{ x: x + REACH + 120, y }])
  assert.equal(state(), 'simples')
  marks.focus([{ x: x + REACH + 50, y }])
  assert.equal(state(), 'simples')
  marks.focus([{ x: 9999, y: 0 }, { x, y }])
  assert.equal(state(), 'completo', 'basta um ponto perto, como no voo')
  const count = (o: THREE.Object3D) => { let n = 0; o.traverse((m) => { if (m instanceof THREE.Mesh) n += m.geometry.getAttribute('position').count / 3 }); return n }
  const [full, far] = marks.group.children, size = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o)
  assert.ok(count(far) < count(full) / 2, `${count(far)} de ${count(full)} triângulos`)
  assert.ok(size(full).min.distanceTo(size(far).min) < 0.5 && size(full).max.distanceTo(size(far).max) < 0.5, 'mesma silhueta')
  console.log(`# de longe: ${marks.group.children.reduce((n, o, i) => n + (i % 2 ? count(o) : 0), 0)} de ${marks.group.children.reduce((n, o, i) => n + (i % 2 ? 0 : count(o)), 0)} triângulos`)
})

test('nenhum lugar é procurado pelo começo do nome', () => {
  const src = new URL('../src/', import.meta.url)
  for (const file of readdirSync(src, { recursive: true, encoding: 'utf8' })) if (file.endsWith('.ts'))
    assert.ok(!/startsWith\(|map\.fig\b/.test(readFileSync(new URL(file, src), 'utf8')), file)
})
