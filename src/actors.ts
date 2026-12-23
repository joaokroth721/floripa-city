import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Mover, Person as Walker } from './crowd.ts'

/** O que é preciso para desenhar alguém. */
type Person = Pick<Walker, 'x' | 'y' | 'heading' | 'speed' | 'phase' | 'look' | 'size'>

const UP = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3(1, 0, 0)

function tint(g: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  const c = new THREE.Color(color), out = g.index ? g.toNonIndexed() : g
  out.deleteAttribute('uv')
  out.setAttribute('color', new THREE.Float32BufferAttribute(
    Array.from({ length: out.getAttribute('position').count }, () => [c.r, c.g, c.b]).flat(), 3))
  return out
}

function instanced(parts: [THREE.BufferGeometry, number][], count: number, shadow: boolean, material = new THREE.MeshLambertMaterial({ vertexColors: true })) {
  const mesh = new THREE.InstancedMesh(mergeGeometries(parts.map(([g, c]) => tint(g, c))), material, count)
  mesh.castShadow = shadow
  mesh.frustumCulled = false
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  return mesh
}

const pill = (r: number, h: number) => new THREE.CapsuleGeometry(r, h, 2, 7)
const SKINS = [0xf0c8a4, 0xd9a27a, 0xb98561, 0x8a5a3c, 0x5f3d2a], HAIRS = [0x2c1d18, 0x4a3022, 0x8a6238, 0xb9b2a8, 0x1c1a1c]
const TOPS = [0xffffff, 0x3f7fa6, 0xd8584a, 0xe7b93c, 0x3f6b54, 0x2d3440, 0xe58fa0, 0x8fc3b8, 0x7d5a8c, 0xc9c2b4]
const BOTTOMS = [0x2f4562, 0x3a3a40, 0x8a7a62, 0x5a6d86, 0x24303f, 0xb5a78e]

/** Todos os pedestres em poucas malhas instanciadas, com roupas variadas. */
export class PeopleView {
  readonly group = new THREE.Group()
  private torso; private head; private hair; private leg; private arm
  private m = new THREE.Matrix4(); private base = new THREE.Matrix4(); private q = new THREE.Quaternion()

  constructor(people: Person[], shadow: boolean) {
    const n = people.length, W = 0xffffff
    this.torso = instanced([[pill(0.17, 0.34).scale(1.12, 1, 0.72).translate(0, 1.2, 0), W]], n, shadow)
    this.head = instanced([
      [new THREE.SphereGeometry(0.125, 10, 8).scale(0.92, 1.12, 1).translate(0, 1.64, 0), W],
      [new THREE.CylinderGeometry(0.05, 0.06, 0.12, 6).translate(0, 1.49, 0), W],
      [new THREE.SphereGeometry(0.02, 5, 4).translate(0, 1.62, -0.125), W],
    ], n, false)
    // Cabelo curto ou comprido: a parte de trás desce conforme a escala da instância.
    this.hair = instanced([[new THREE.SphereGeometry(0.137, 10, 7, 0, Math.PI * 2, 0, 1.75).translate(0, 0.02, 0.022), W]], n, false)
    this.leg = instanced([
      [pill(0.078, 0.62).translate(0, -0.4, 0), W], [new THREE.BoxGeometry(0.1, 0.08, 0.25).translate(0, -0.84, -0.04), 0x55504c],
    ], n * 2, shadow)
    this.arm = instanced([[pill(0.05, 0.44).translate(0, -0.28, 0), W]], n * 2, false)
    this.group.add(this.torso, this.head, this.hair, this.leg, this.arm)
    const c = new THREE.Color()
    people.forEach((p, i) => {
      const k = p.look, skin = SKINS[(k * 7) % 5]
      this.torso.setColorAt(i, c.set(TOPS[(k * 3) % 10]))
      this.head.setColorAt(i, c.set(skin))
      this.hair.setColorAt(i, c.set(HAIRS[(k * 11 + (k >> 2)) % 5]))
      for (const side of [0, 1]) {
        this.leg.setColorAt(i * 2 + side, c.set(k % 4 === 1 ? skin : BOTTOMS[(k * 5) % 6]))
        this.arm.setColorAt(i * 2 + side, c.set(k % 3 ? skin : TOPS[(k * 3) % 10]))
      }
    })
  }

  update(people: Person[]) {
    const place = (mesh: THREE.InstancedMesh, i: number, x: number, y: number, turn: number, sy = 1) => {
      this.m.makeRotationAxis(RIGHT, turn).setPosition(x, y, 0)
      if (sy !== 1) this.m.scale(new THREE.Vector3(1.04, sy, 1.05))
      mesh.setMatrixAt(i, this.m.premultiply(this.base))
    }
    people.forEach((p, i) => {
      const effort = Math.min(1, p.speed / 1.3), swing = Math.sin(p.phase) * 0.5 * effort
      this.q.setFromAxisAngle(UP, -p.heading)
      this.base.compose(new THREE.Vector3(p.x, 0.1 + Math.abs(Math.cos(p.phase)) * 0.03 * effort, -p.y), this.q, new THREE.Vector3(p.size, p.size, p.size))
      place(this.torso, i, 0, 0, 0)
      place(this.head, i, 0, 0, 0)
      place(this.hair, i, 0, p.look % 2 ? 1.62 : 1.66, 0, p.look % 2 ? 1.75 : 1)
      place(this.leg, i * 2, -0.09, 0.9, swing)
      place(this.leg, i * 2 + 1, 0.09, 0.9, -swing)
      place(this.arm, i * 2, -0.235, 1.4, -swing * 0.8)
      place(this.arm, i * 2 + 1, 0.235, 1.4, swing * 0.8)
    })
    for (const mesh of [this.torso, this.head, this.hair, this.leg, this.arm]) mesh.instanceMatrix.needsUpdate = true
  }
}

/** Perfil lateral (frente em -z) extrudado na largura. */
function profile(points: [number, number][], width: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)))
  return new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false }).translate(0, 0, -width / 2).rotateY(-Math.PI / 2)
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z)
const wheel = (x: number, z: number, r: number): [THREE.BufferGeometry, number][] => [
  [new THREE.CylinderGeometry(r, r, 0.2, 12).rotateZ(Math.PI / 2).translate(x, r, z), 0x202124],
  [new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.22, 8).rotateZ(Math.PI / 2).translate(x, r, z), 0xb9bcc0],
]
const GLASS = 0x27343d, LAMP = 0xfff2cf, BRAKE = 0xb3202a, PLASTIC = 0x2a2b2e
const PAINTS = [0xf2f2f0, 0xc2c6ca, 0x3a3d42, 0xb8322c, 0x2f5f8f, 0xe9e4d6, 0x7d8288, 0x1f2a38, 0xd9d9d6, 0x8b1f24]

const CAR = {
  paint: () => [
    // Carroceria de um hatch compacto genérico; o teto é uma peça à parte.
    profile([[-1.98, 0.32], [-2, 0.62], [-1.85, 0.8], [-0.95, 0.94], [1.75, 0.98], [1.98, 0.88], [2, 0.34]], 1.68),
    profile([[-0.2, 1.42], [0.1, 1.49], [1.2, 1.48], [1.5, 1.4], [1.45, 1.38], [-0.15, 1.38]], 1.36),
    ...[-0.66, 0.66].flatMap((x) => [box(0.06, 0.46, 0.09, x, 1.18, 0.5)]),
  ],
  rest: (): [THREE.BufferGeometry, number][] => [
    [profile([[-1, 0.92], [-0.2, 1.4], [1.45, 1.4], [1.86, 0.96]], 1.38), GLASS],
    ...[-0.76, 0.76].flatMap((x) => [...wheel(x, -1.24, 0.31), ...wheel(x, 1.24, 0.31)]),
    [box(1.6, 0.16, 0.06, 0, 0.42, -2), PLASTIC], [box(1.6, 0.16, 0.06, 0, 0.42, 2), PLASTIC],
    ...[-0.62, 0.62].flatMap((x): [THREE.BufferGeometry, number][] => [
      [box(0.34, 0.13, 0.08, x, 0.68, -1.96), LAMP], [box(0.28, 0.16, 0.06, x, 0.76, 1.98), BRAKE],
      [box(0.16, 0.12, 0.1, x * 1.45, 1.0, -0.72), PLASTIC],
    ]),
    [box(0.4, 0.12, 0.04, 0, 0.5, -2.03), 0xe8e8e4], [box(0.4, 0.12, 0.04, 0, 0.62, 2.02), 0xe8e8e4],
  ],
}
const BUS = {
  paint: () => [box(2.4, 1.05, 10.4, 0, 0.95, 0), box(2.4, 0.5, 10.4, 0, 2.75, 0), box(1.6, 0.18, 2.4, 0, 3.06, 1.2)],
  rest: (): [THREE.BufferGeometry, number][] => [
    [box(2.34, 1.1, 10.3, 0, 2, 0), GLASS],
    ...Array.from({ length: 7 }, (_, i): [THREE.BufferGeometry, number] => [box(2.41, 1.1, 0.12, 0, 2, -4.4 + i * 1.5), 0xe9e9e6]),
    [box(2.42, 0.22, 10.42, 0, 0.72, 0), 0x0b5d7a],
    ...[-1.08, 1.08].flatMap((x) => [...wheel(x, -3.2, 0.46), ...wheel(x, 3, 0.46)]),
    ...[-0.85, 0.85].flatMap((x): [THREE.BufferGeometry, number][] => [[box(0.4, 0.18, 0.06, x, 0.85, -5.22), LAMP], [box(0.3, 0.3, 0.06, x, 1.1, 5.22), BRAKE]]),
  ],
}

export type Drawn = Mover & { look: number; bus?: boolean }

/** Carros e ônibus: uma malha com a cor da lataria e outra com o resto, por tipo. */
export class CarsView {
  readonly group = new THREE.Group()
  private fleets: { cars: Drawn[]; meshes: THREE.InstancedMesh[] }[]
  private m = new THREE.Matrix4()

  constructor(cars: Drawn[], shadow: boolean) {
    const c = new THREE.Color()
    this.fleets = [{ kind: CAR, cars: cars.filter((v) => !v.bus) }, { kind: BUS, cars: cars.filter((v) => v.bus) }]
      .filter((f) => f.cars.length).map(({ kind, cars: list }) => {
        const paint = instanced(kind.paint().map((g) => [g, 0xffffff]), list.length, shadow)
        list.forEach((v, i) => paint.setColorAt(i, c.set(v.bus ? 0xf2f2f0 : PAINTS[v.look % PAINTS.length])))
        const meshes = [paint, instanced(kind.rest(), list.length, shadow)]
        this.group.add(...meshes)
        return { cars: list, meshes }
      })
  }

  update() {
    for (const { cars, meshes } of this.fleets) {
      cars.forEach((v, i) => {
        this.m.makeRotationY(-v.heading).setPosition(v.x, 0.08, -v.y)
        for (const mesh of meshes) mesh.setMatrixAt(i, this.m)
      })
      for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true
    }
  }
}
