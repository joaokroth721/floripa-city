import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { STANDS } from '../src/bikes.ts'
import { Walls } from '../src/collision.ts'
import { PERSONAGENS } from '../src/missoes/personagens.ts'
import { OBJETOS } from '../src/objetos/catalogo.ts'
import type { Objeto } from '../src/objetos/ficha.ts'
import { putObjects } from '../src/objetos/ruas.ts'
import { height } from '../src/relief.ts'
import { Patch, Street } from '../src/street.ts'
import { type Point, within } from '../src/types.ts'
import { wholeCity } from './cidade.ts'

const map = wholeCity(), book = OBJETOS as Record<string, Objeto>
const meshes = (patch: Patch, id: string) => (patch.group.children as THREE.InstancedMesh[]).filter((m) => m.userData.object === id)
const corners = (g: THREE.BufferGeometry) => g.index?.count ?? g.getAttribute('position').count

test('objeto novo é só uma ficha: aparece, tem corpo, tomba, some de longe e volta', () => {
  book.cone = {
    name: 'cone de trânsito', size: [0.4, 0.4, 0.7], tall: 0.7, speed: 1, slow: 0.98, run: true, sound: 'plastico', shade: 0.3, far: 100,
    model: (s) => s.cone(0, 0, 0, 0.7, 0.2, 0.03, 8, 0xff6a1a), simple: (s) => s.cone(0, 0, 0, 0.7, 0.2, 0, 3, 0xff6a1a), swap: 20,
    light: { z: 0.7, out: 0, reach: 5 },
  }
  try {
    const [x, y] = [-60, 700], street = new Street(), walls = new Walls([])
    // Pelo mesmo caminho dos dados do mapa.
    putObjects({ ...map, trees: [], shade: [], royal: [], globes: [], tents: [], stops: [], beds: [], orla: { lamps: [], benches: [], palms: [] },
      objetos: { cone: [[x, y, 0], [x + 50, y, 0], [x + 500, y, 0]] } }, street)
    street.settle(walls, height)
    assert.equal(street.items.length, 3)
    assert.ok(Math.abs(new THREE.Vector3().setFromMatrixPosition(street.items[0].m).y - height(x, y)) < 1e-6, 'no chão do relevo')
    assert.ok(walls.clearance(x + 0.3, y, 1) < 0.2)
    assert.deepEqual(street.lamps().map((l) => Math.round((l.z - height(l.x, l.y)) * 10) / 10), [0.7, 0.7, 0.7])
    // Um completo, um simples e um longe demais, em dois desenhos e uma sombra.
    street.view(new THREE.Vector3(x, height(x, y) + 1.6, -y + 3), 1)
    assert.deepEqual(meshes(street, 'cone').map((m) => m.count), [1, 1])
    assert.ok(street.bump(x, y - 0.5, 0, 6) && street.sound === 'plastico' && street.items[0].body)
    for (let i = 0; i < 400; i++) street.update(1 / 60, null, [])
    assert.ok(street.items[0].body.asleep && street.lamps().length === 2)
    street.reset()
    assert.equal(street.items[0].body, null)
    assert.deepEqual(street.items[0].m, street.items[0].rest)
  } finally { delete book.cone }
  assert.throws(() => new Patch().stand('cone', 0, 0), /Não há objeto "cone"/)
})

test('catálogo: cada ficha está completa e a versão simples é mesmo mais leve', () => {
  for (const [id, kind] of Object.entries(book)) {
    const patch = new Patch(), looks = kind.looks ?? 1
    // Lugares bastantes para sair cada variação.
    for (let i = 0; i < looks * 30; i++) if (kind.step === undefined) patch.stand(id, 5000 + i * 1.37, 5000, [1, 0], id === 'placa' ? ['Rua A', 'Rua B'] : undefined)
      else patch.line(id, [5000 + i * 1.37, 5000], [5000 + i * 1.37, 5010])
    assert.equal(patch.lots.size, looks, `${id}: variações`)
    patch.build(new Walls([]))
    const parts = meshes(patch, id), size = (plain: boolean) => parts.filter((m) => (m.count === 0) === plain).reduce((n, m) => n + corners(m.geometry) / 3, 0) / looks
    assert.ok(size(false) > 0 && size(false) < 700, `${id}: ${size(false)} triângulos por peça; o combinado é até 700`)
    if (kind.simple) assert.ok(kind.swap && size(true) < size(false) * 0.72, `${id}: a versão simples tem ${size(true)} de ${size(false)} triângulos`)
    for (const m of parts) for (const v of m.geometry.getAttribute('position').array) assert.ok(Number.isFinite(v), id)
    assert.ok(kind.far === undefined || kind.far > (kind.swap ?? 0), `${id}: some antes de trocar`)
    // Tomba quem tem um corpo só, e no que se senta o assento é o topo do corpo.
    if (kind.speed !== undefined) assert.ok(!kind.bodies || kind.bodies.length === 1, id)
    if (kind.seat) assert.ok(kind.seat.high === kind.tall && kind.speed !== undefined, id)
    // O desenho cabe na altura que a ficha diz; o vaso conta sem as flores.
    const box = new THREE.Box3()
    for (const m of parts) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox!) }
    assert.ok(box.max.y <= kind.size[2] + 0.5 && box.min.y > -0.2, `${id}: vai de ${box.min.y} a ${box.max.y} m de altura`)
  }
})

test('mapa: os objetos existem no catálogo, estão na calçada e não fecham nada', () => {
  const things = map.objetos!, street = new Street(), walls = new Walls([...map.buildings.flatMap((b) => b.c ?? [b.p])])
  for (const id of ['placa', 'semaforo', 'posteFiacao', 'fios', 'lixeiraCasa', 'orelhao', 'bicicletario']) assert.ok(things[id]?.length > 5, id)
  const points = Object.entries(things).flatMap(([id, list]) => id === 'fios' ? [] : list.map((p) => ({ id, at: [p[0], p[1]] as Point })))
  for (const { id, at: [x, y] } of points) {
    assert.ok(book[id], id)
    const on = map.roads.some(([ring, ...holes]) => within(ring, x, y) && !holes.some((h) => within(h, x, y)))
    assert.ok(!on, `${id} no asfalto em ${x}, ${y}`)
    // Quem anda (70 cm) passa entre o objeto e a parede; a lixeira de casa fica encostada, e passa-se pela frente.
    if (id !== 'lixeiraCasa') assert.ok(walls.clearance(x, y, 1) > 0.85, `${id} aperta a passagem em ${x}, ${y}`)
    for (const q of map.route) assert.ok(Math.hypot(q[0] - x, q[1] - y) > 7, `${id} no percurso`)
    for (const { name, at } of Object.values(PERSONAGENS)) assert.ok(Math.hypot(at[0] - x, at[1] - y) > 3, `${id} em cima de ${name}`)
    for (const [zx, zy] of map.zebras) assert.ok(Math.hypot(zx - x, zy - y) > 2.2, `${id} na faixa de pedestres`)
  }
  for (const { at, bikes } of STANDS) for (const { id, at: q } of points) assert.ok(Math.hypot(at[0] - q[0], at[1] - q[1]) > bikes * 0.4 + 1, `${id} nas bicicletas`)
  putObjects(map, street)
  assert.equal(street.names.length > 80, true, 'nomes de rua nas placas')
})
