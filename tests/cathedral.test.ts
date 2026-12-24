import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { cathedralPaths, furniture } from '../src/cathedral.ts'
import { Walls } from '../src/collision.ts'
import { FICHAS, furnish, locate } from '../src/places/index.ts'
import { Landmarks } from '../src/places/scene.ts'
import { ground, height } from '../src/relief.ts'
import { toe } from '../src/stairs.ts'
import { Street } from '../src/street.ts'
import type { Point } from '../src/types.ts'
import { wholeCity } from './cidade.ts'

const map = furnish(wholeCity()), { front, stairs, floor } = FICHAS.catedral, level = height(...toe(stairs as Parameters<typeof toe>[0])) + floor
const street = new Street(), walls = new Walls(map.buildings.flatMap((b) => b.c ?? [b.p]))
furniture(front as { a: Point; b: Point; depth: number }, street)
for (const { ring, top } of street.fixed) walls.thing(ring, top)
/** Ponto a tantos metros para dentro da fachada e para o lado. */
const at = (inside: number, side = 0): Point => {
  const l = Math.hypot(front.b[0] - front.a[0], front.b[1] - front.a[1]), c = (front.b[0] - front.a[0]) / l, s = (front.b[1] - front.a[1]) / l
  return [(front.a[0] + front.b[0]) / 2 + side * c - inside * s, (front.a[1] + front.b[1]) / 2 + side * s + inside * c]
}

test('do largo entra-se na Catedral e anda-se até a capela-mor, sem degrau alto', () => {
  let [x, y] = at(-13), last = ground(x, y)
  for (const [inside, side] of [[-3, 0], [3, 0], [27.2, 0], [30.5, 0], [27.2, 0], [27.2, 9.2], [21, 14], [27.2, 9.2], [10.9, 9.2], [10.9, 0]]) {
    const to = at(inside, side)
    for (let k = 0; k < 400 && Math.hypot(to[0] - x, to[1] - y) > 0.15; k++) {
      const d = Math.hypot(to[0] - x, to[1] - y), step = Math.min(0.1, d)
      ;[x, y] = walls.move(x, y, ((to[0] - x) / d) * step, ((to[1] - y) / d) * step, 0.35)
      const now = ground(x, y, last)
      assert.ok(Math.abs(now - last) < 0.31, `degrau de ${now - last} em ${x}, ${y}`)
      last = now
    }
    assert.ok(Math.hypot(to[0] - x, to[1] - y) < 0.2, `parou em ${x}, ${y}, a caminho de ${inside} m`)
  }
  assert.ok(Math.abs(last - level) < 0.01)
})

test('o terreno não aparece acima do piso da igreja', () => {
  for (let inside = 0; inside < 38; inside += 1) for (let side = -16; side <= 16; side += 1) assert.ok(height(...at(inside, side)) < level - 0.1, `${inside}, ${side}`)
})

test('bancos e altares barram, e os caminhos dos visitantes ficam livres', () => {
  assert.ok(walls.clearance(...at(18, 5), 1) < 0.35)
  assert.ok(walls.clearance(...at(32, 0), 1) < 0.6)
  for (const { p } of cathedralPaths(front as { a: Point; b: Point; depth: number })) for (let k = 1; k < p.length; k++) for (let t = 0; t <= 1; t += 0.05) {
    const [x, y] = [p[k - 1][0] + (p[k][0] - p[k - 1][0]) * t, p[k - 1][1] + (p[k][1] - p[k - 1][1]) * t]
    assert.ok(walls.clearance(x, y, 1) > 0.3, `obstáculo em ${x}, ${y}`)
  }
})

test('o miolo da Catedral só é desenhado de perto', () => {
  const marks = new Landmarks(locate(map).filter((p) => p.id === 'catedral'), new Street()), rooms: THREE.Object3D[] = [], [x, y] = at(20)
  marks.group.traverse((o) => { if (o.userData.room) rooms.push(o) })
  assert.equal(rooms.length, 1)
  marks.view(new THREE.Vector3(x, 14, -y))
  assert.equal(rooms[0].visible, true)
  marks.view(new THREE.Vector3(x + 200, 14, -y))
  assert.equal(rooms[0].visible, false)
  let triangles = 0
  rooms[0].traverse((o) => { if (o instanceof THREE.Mesh) triangles += (o.geometry.index ?? o.geometry.getAttribute('position')).count / 3 })
  assert.ok(triangles > 10000 && triangles < 90000, `${triangles} triângulos`)
})
