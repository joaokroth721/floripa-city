import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { hash } from './buildings.ts'
import { lean } from './drape.ts'
import { height, slope } from './relief.ts'
import { type Contact, Solid } from './solid.ts'
import { keep, once } from './shared.ts'
import type { Patch } from './street.ts'
import type { Point } from './types.ts'

/** Tufo de folhas irregular: escuro embaixo e por dentro, claro no alto. */
function tuft(r: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, 1)
  const p = g.getAttribute('position'), v = new THREE.Vector3(), color: number[] = []
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    const bump = 1 + 0.16 * Math.sin(v.x * 4.1 + x * 9) * Math.sin(v.y * 3.7 + z * 7) + 0.12 * Math.sin(v.z * 5.3 + y)
    v.multiplyScalar(bump)
    v.y *= 0.78
    p.setXYZ(i, v.x + x, v.y + y, v.z + z)
    const lit = THREE.MathUtils.smoothstep(v.y + y, 2.6, 5.8), inner = 0.55 + 0.7 * lit
    color.push(inner * (0.92 + 0.2 * lit), inner, inner * 0.8)
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  g.deleteAttribute('uv')
  g.computeVertexNormals()
  return g
}

/** Tronco com três galhos abertos até a copa. */
const trunk = () => once('tronco', () => keep(makeTrunk()))
function makeTrunk(): THREE.BufferGeometry {
  const wood = new Solid(), bark = 0x7a6350
  wood.cone(0, 0, 0, 0.35, 0.34, 0.2, 7, bark)
  wood.cone(0, 0, 0.35, 2.6, 0.2, 0.13, 7, bark)
  for (const [dx, dy] of [[0.9, -0.3], [-0.8, 0.5], [0.1, 0.8]]) for (const s of [0, 1]) {
    const w = 0.09, side: Point = s ? [-w, w] : [w, w]
    wood.face([[-side[0], -side[1], 2.3], [side[0], side[1], 2.3], [dx + side[0] / 2, dy + side[1] / 2, 3.9], [dx - side[0] / 2, dy - side[1] / 2, 3.9]], bark)
  }
  return wood.geometry()
}
const crown = () => once('copa', () => keep(mergeGeometries([tuft(1.75, 0, 4.9, 0), tuft(1.35, 1.35, 4.1, 0.5), tuft(1.3, -1.1, 4.2, -0.8)])))
const barkMaterial = () => once('casca', () => new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }))
const leafMaterial = () => once('folhas', () => new THREE.MeshLambertMaterial({ vertexColors: true, name: 'folhas' }))

/** Bosque da Praça XV: copas altas e escuras que se tocam, com passagem livre por baixo. */
export function createGrove(points: Point[], scene: THREE.Object3D, contact: Contact, street: Patch) {
  for (const [x, y] of points) street.post(x, y, 0.6)
  if (points.length) plant(points, trunk(), barkMaterial(), crown(), leafMaterial(), true, scene, contact, 2.3, [0x4f7d3e, 0x456f38, 0x5a8843, 0x3f6635])
}

export function createTrees(points: Point[], route: Point[], scene: THREE.Object3D, contact: Contact, street: Patch) {
  for (const [x, y] of points) street.post(x, y, 0.27)
  const trunks = trunk(), bare = barkMaterial()
  const leaves = leafMaterial(), full = crown()
  const simple = once('copa simples', () => keep(tuft(2.3, 0, 4.7, 0)))
  // Longe da rua a copa é um tufo só e não projeta sombra.
  const close = (p: Point) => route.some((r) => Math.hypot(p[0] - r[0], p[1] - r[1]) < 75)
  const near = points.filter(close), far = new Map<string, Point[]>()
  if (near.length) plant(near, trunks, bare, full, leaves, true, scene, contact)
  // As distantes vão em grupos por região, para só desenhar os que estão à vista.
  for (const p of points) if (!close(p)) {
    const cell = `${p.map((v) => Math.floor(v / 300))}`
    far.set(cell, [...far.get(cell) ?? [], p])
  }
  for (const group of far.values()) plant(group, trunks, bare, simple, leaves, false, scene, contact)
}

function plant(points: Point[], wood: THREE.BufferGeometry, bare: THREE.Material, tufts: THREE.BufferGeometry, leaves: THREE.Material, near: boolean, scene: THREE.Object3D, contact: Contact, scale = 1, greens = [0x7faa50, 0x6b9a4c, 0x94ad55, 0x5f8e4c]) {
  const trunk = new THREE.InstancedMesh(wood, bare, points.length), crown = new THREE.InstancedMesh(tufts, leaves, points.length)
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color()
  points.forEach((p, i) => {
    const id = hash(p), size = (0.85 + (id % 50) / 110) * scale
    m.compose(new THREE.Vector3(p[0], height(...p), -p[1]), q.setFromAxisAngle(up, id), new THREE.Vector3(size, size * (0.92 + (id % 7) / 30), size))
    lean(m, ...slope(...p))
    trunk.setMatrixAt(i, m)
    crown.setMatrixAt(i, m)
    crown.setColorAt(i, c.set(greens[id % 4]))
    contact.spot(p[0], p[1], 1.1, 0.5)
  })
  trunk.castShadow = crown.castShadow = near
  scene.add(trunk, crown)
}
