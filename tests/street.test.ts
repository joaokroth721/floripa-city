import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as THREE from 'three'
import { Body } from '../src/bodies.ts'
import { Walls } from '../src/collision.ts'
import { drive } from '../src/drive.ts'
import { landmark } from '../src/landmarks.ts'
import { Crowd } from '../src/crowd.ts'
import { CLIENTS, NILO } from '../src/mission.ts'
import type { Edge } from '../src/network.ts'
import { locate, spot } from '../src/places/index.ts'
import { createProps } from '../src/props.ts'
import { createSeafront } from '../src/seafront.ts'
import { Contact } from '../src/solid.ts'
import { Street } from '../src/street.ts'
import { createGrove, createTrees } from '../src/trees.ts'
import type { MapData, Point } from '../src/types.ts'
import { createStreetLife } from '../src/streetlife.ts'
import { createYards, parkedWalls } from '../src/yards.ts'

const read = (name: string) => JSON.parse(readFileSync(new URL(`../src/map/${name}.json`, import.meta.url), 'utf8'))
const map: MapData = read('centro'), net: { paths: Edge[] } = read('malha')

/** A cidade inteira, sem tela. */
function city() {
  const street = new Street(), scene = new THREE.Scene(), contact = new Contact()
  for (const place of locate(map)) landmark(place, street)
  createTrees(map.trees, map.route, scene, contact, street)
  createGrove(map.shade, scene, contact, street)
  createStreetLife(map, scene, contact, street)
  createProps(map, scene, contact, street)
  createSeafront(map, scene, contact, street)
  createYards(map, scene, street)
  const walls = new Walls([...parkedWalls(map), ...map.buildings.flatMap((b) => b.c ?? [b.p])])
  street.settle(walls, () => 0.09)
  return { street, walls }
}
const { street, walls } = city()
const some = (tall: number) => street.items.filter((i) => i.kind.tall === tall)

test('rua: tudo o que se vê tem corpo', () => {
  assert.ok(street.items.length > 80)
  for (const { x, y } of street.items) assert.ok(walls.clearance(x, y, 1) < 0.9, `${x}, ${y}`)
  for (const [x, y] of [...map.trees, ...map.orla.palms, ...map.shade, ...map.royal]) assert.ok(walls.clearance(x, y, 1) < 0.62)
})

test('rua: ninguém a pé atravessa banco, poste ou lixeira', () => {
  for (const item of street.items) for (let a = 0; a < 6; a++) {
    const sx = item.x + Math.cos(a) * 2, sy = item.y + Math.sin(a) * 2
    if (walls.clearance(sx, sy, 0.5) < 0.4) continue
    let [x, y] = [sx, sy]
    for (let i = 0; i < 60; i++) {
      ;[x, y] = walls.move(x, y, -Math.cos(a) * 0.11, -Math.sin(a) * 0.11, 0.35)
      assert.ok(walls.clearance(x, y, 0.35) > 0.29, `dentro de algo em ${x}, ${y}`)
    }
  }
})

test('rua: percurso, missão e caixotes ficam livres', () => {
  for (const [x, y] of map.route) assert.ok(walls.clearance(x, y, 1) > 0.6, `rota em ${x}, ${y}`)
  for (const { name, at } of [NILO, ...CLIENTS]) assert.ok(walls.clearance(...at, 1) > 0.2, name)
  const [, hole] = locate(map).find((p) => p.id === 'mercado')!.building!.p, { at: CRATES } = spot('mercado', 'caixotes')
  const box = new THREE.Box2().setFromPoints(hole.map((p) => new THREE.Vector2(...p)))
  assert.ok(box.containsPoint(new THREE.Vector2(...CRATES)) && walls.clearance(...CRATES, 2) >= 1 && walls.sight(...NILO.at, ...CRATES) === 1)
})

test('banco: barra quem anda, aguenta quem pula em cima', () => {
  const w = new Walls([]), ring: Point[] = [[-0.9, -0.3], [0.9, -0.3], [0.9, 0.3], [-0.9, 0.3]]
  const seat = w.thing(ring, 0.47)
  assert.ok(w.move(0, -2, 0, 3, 0.35)[1] <= -0.64)
  assert.ok(w.move(0, -2, 0, 2, 0.35, 0.6)[1] > -0.01)
  assert.equal(w.support(0, 0, 0.6), 0.47)
  assert.equal(w.support(0, 0, 0.1), 0)
  assert.equal(w.sight(0, -2, 0, 2), 1, 'a câmera não é empurrada')
  assert.ok(Math.abs(w.move(0, 0.1, 0, 0, 0.35)[1]) > 0.6, 'quem está dentro sai')
  seat.on = false
  assert.equal(w.move(0, -2, 0, 3, 0.35)[1], 1)
})

test('batida: devagar o carro para, rápido o poste cai, assenta e volta no recomeço', () => {
  for (const [tall, speed] of [[3.7, 12], [8, 13], [0.47, 9], [1.2, 9], [0.92, 8]] as const) {
    const item = some(tall)[0]
    for (const v of [item.kind.speed * 0.6, speed]) {
      const a = 0.7, car = { x: item.x - Math.sin(a) * 4, y: item.y - Math.cos(a) * 4, heading: a, speed: v, length: 4 }
      let hit = 0
      for (let i = 0; i < 60; i++) {
        hit = Math.max(hit, street.strike(car, 1 / 60))
        drive(car, 0.3, 0, 1 / 60, { move: (x: number, y: number) => [x, y], sight: () => 1 } as unknown as Walls, [])
        street.update(1 / 60, null, [car])
      }
      if (v < item.kind.speed && hit === 0) { assert.equal(item.body, null); continue }
      assert.ok(item.body, `altura ${tall} devia cair`)
      for (let i = 0; i < 900; i++) street.update(1 / 60, null, [])
      const { p, asleep } = item.body
      assert.ok(asleep, `altura ${tall} não parou`)
      assert.ok(p.every(Number.isFinite) && p[2] > 0.09 && p[2] < 1.2, `altura ${tall} parou em ${p}`)
      assert.ok(Math.hypot(p[0] - item.x, p[1] - item.y) < 30)
      street.reset()
      assert.equal(item.body, null)
    }
  }
})

test('corpo rígido: uma caixa largada torta assenta deitada, sem afundar nem ganhar energia', () => {
  const b = new Body(0, 0, 2, 0.4, [0.5, 0.5, 1.6])
  b.push([1, 0.5, 0], [0, 0, 0.7])
  let top = 0
  for (let i = 0; i < 900 && !b.asleep; i++) { b.step(1 / 60, { ground: () => 0, clear: (x, y) => [x, y] }); top = Math.max(top, b.p[2]) }
  assert.ok(b.asleep && top < 3 && b.p[2] > 0.2 && b.p[2] < 0.85, `${b.p}`)
})

test('pedestres contornam a rua sem ficar presos', () => {
  const crowd = new Crowd(net.paths, walls, 70, ...map.route[0])
  let stuck = 0
  for (let i = 0; i < 1800; i++) {
    crowd.update(1 / 30, ...map.route[0], [])
    if (i % 30 === 0) stuck = Math.max(stuck, ...crowd.people.map((p) => p.stuck))
  }
  assert.ok(stuck < 9, `alguém preso por ${stuck} s`)
})
