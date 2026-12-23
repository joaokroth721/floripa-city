import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { SHADOW } from './chunks.ts'
import type { Mover, Person as Walker } from './crowd.ts'

/** O que é preciso para desenhar alguém. */
type Person = Pick<Walker, 'x' | 'y' | 'heading' | 'speed' | 'phase' | 'look' | 'size'>

/** Até onde se usa o modelo detalhado e até onde há sombra, em metros. */
const PERSON = { fine: 28, shadow: 65 }, CAR_VIEW = { fine: 45, shadow: 80 }

/** Cor por vértice e um número que diz ao shader que peça é aquela. */
function tint(g: THREE.BufferGeometry, color: number, part: number): THREE.BufferGeometry {
  const c = new THREE.Color(color), out = g.index ? g.toNonIndexed() : g, n = out.getAttribute('position').count
  out.deleteAttribute('uv')
  const tints = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) c.toArray(tints, i * 3)
  out.setAttribute('color', new THREE.BufferAttribute(tints, 3))
  out.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(n).fill(part), 1))
  return out
}
type Piece = [THREE.BufferGeometry, number, number]
const join = (parts: Piece[]) => mergeGeometries(parts.map((p) => tint(...p)))

/**
 * Lista compacta de instâncias: a cada quadro entram só as que serão vistas,
 * então a placa de vídeo nem recebe quem está fora da tela.
 */
class Slots {
  readonly mesh: THREE.InstancedMesh
  readonly extra: THREE.InstancedBufferAttribute[]
  private used = 0

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, count: number, extra: Record<string, number>, depth?: THREE.Material) {
    this.mesh = new THREE.InstancedMesh(geometry, material, count)
    this.mesh.frustumCulled = false
    this.extra = Object.entries(extra).map(([name, size]) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(count * size), size)
      geometry.setAttribute(name, a)
      return a
    })
    for (const a of [this.mesh.instanceMatrix, ...this.extra]) a.setUsage(THREE.DynamicDrawUsage)
    if (depth) { // só projeta sombra
      this.mesh.castShadow = true
      this.mesh.layers.set(SHADOW)
      this.mesh.customDepthMaterial = depth
    }
  }
  begin() { this.used = 0 }
  /** Gira em torno do eixo vertical e devolve a posição ocupada na lista. */
  add(x: number, y: number, z: number, heading: number, size: number): number {
    const m = this.mesh.instanceMatrix.array, i = this.used++, k = i * 16, c = Math.cos(heading) * size, s = Math.sin(heading) * size
    m[k] = c; m[k + 2] = s; m[k + 5] = size; m[k + 8] = -s; m[k + 10] = c
    m[k + 12] = x; m[k + 13] = y; m[k + 14] = z; m[k + 15] = 1
    return i
  }
  end() {
    this.mesh.count = this.used
    this.mesh.visible = this.used > 0
    if (!this.used) return
    this.mesh.instanceMatrix.needsUpdate = true
    for (const a of this.extra) a.needsUpdate = true
  }
}

/** O que a câmera alcança, com folga para a sombra de quem está logo fora da tela. */
export class Sight {
  readonly eye = new THREE.Vector3()
  private frustum = new THREE.Frustum(); private m = new THREE.Matrix4(); private ball = new THREE.Sphere()
  aim(camera: THREE.PerspectiveCamera) {
    camera.updateMatrixWorld()
    this.eye.setFromMatrixPosition(camera.matrixWorld)
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
  }
  /** Distância até a câmera, ou infinito se está fora de vista. */
  to(x: number, y: number, z: number, radius: number): number {
    this.ball.center.set(x, y, z)
    this.ball.radius = radius
    return this.frustum.intersectsSphere(this.ball) ? this.ball.center.distanceTo(this.eye) : Infinity
  }
}

const SKINS = [0xf0c8a4, 0xd9a27a, 0xb98561, 0x8a5a3c, 0x5f3d2a], HAIRS = [0x2c1d18, 0x4a3022, 0x8a6238, 0xb9b2a8, 0x1c1a1c]
const TOPS = [0xffffff, 0x3f7fa6, 0xd8584a, 0xe7b93c, 0x3f6b54, 0x2d3440, 0xe58fa0, 0x8fc3b8, 0x7d5a8c, 0xc9c2b4]
const BOTTOMS = [0x2f4562, 0x3a3a40, 0x8a7a62, 0x5a6d86, 0x24303f, 0xb5a78e]

// Paleta única: cada pessoa guarda só as posições das suas cores.
const PALETTE = [...SKINS, ...HAIRS, ...TOPS, ...BOTTOMS].map((c) => new THREE.Color(c))
const HAIR_AT = SKINS.length, TOP_AT = HAIR_AT + HAIRS.length, BOTTOM_AT = TOP_AT + TOPS.length
const TORSO = 0, HEAD = 1, HAIR = 2, LEG = 3, ARM = 5 // esquerda; a direita é a seguinte

/** Peças de uma pessoa; de longe bastam menos lados. */
function figure(fine: boolean): Piece[] {
  const W = 0xffffff, pill = (r: number, h: number) => new THREE.CapsuleGeometry(r, h, fine ? 2 : 1, fine ? 7 : 5)
  const ball = (r: number, ...rest: number[]) => new THREE.SphereGeometry(r, fine ? 10 : 6, fine ? 8 : 5, ...rest)
  return [
    [pill(0.17, 0.34).scale(1.12, 1, 0.72).translate(0, 1.2, 0), W, TORSO],
    ...[-1, 1].flatMap((side): Piece[] => {
      const part = LEG + (side > 0 ? 1 : 0)
      return [
        [pill(0.078, 0.62).translate(side * 0.09, 0.5, 0), W, part],
        [new THREE.BoxGeometry(0.1, 0.08, 0.25).translate(side * 0.09, 0.06, -0.04), 0x55504c, part],
      ]
    }),
    [ball(0.125).scale(0.92, 1.12, 1).translate(0, 1.64, 0), W, HEAD],
    [new THREE.CylinderGeometry(0.05, 0.06, 0.12, fine ? 6 : 4, 1, !fine).translate(0, 1.49, 0), W, HEAD],
    ...(fine ? [[new THREE.SphereGeometry(0.02, 5, 4).translate(0, 1.62, -0.125), W, HEAD] as Piece] : []),
    // Cabelo curto ou comprido: a parte de trás desce conforme a altura pedida pela pessoa.
    [ball(0.137, 0, Math.PI * 2, 0, 1.75).translate(0, 0.02, 0.022), W, HAIR],
    ...[-1, 1].map((side): Piece => [pill(0.05, 0.44).translate(side * 0.235, 1.12, 0), W, ARM + (side > 0 ? 1 : 0)]),
  ]
}

/** O passo é calculado na placa de vídeo: uma malha só por pessoa, em vez de sete peças soltas. */
const STEP = /* glsl */`
  attribute float aPart; attribute vec3 aMove; attribute vec4 aLook;
  vec3 joint(vec3 p, float pivot) {
    if (aPart < 2.5) return p;
    float turn = aMove.x * (mod(aPart, 2.0) > 0.5 ? 1.0 : -1.0) * (aPart < 4.5 ? 1.0 : -0.8), c = cos(turn), s = sin(turn);
    p.y -= pivot;
    p.yz = vec2(p.y * c - p.z * s, p.y * s + p.z * c);
    p.y += pivot;
    return p;
  }`
const BEND = /* glsl */`
  if (aPart > 1.5 && aPart < 2.5) transformed = aMove.y > 0.5 ? transformed * vec3(1.04, 1.75, 1.05) + vec3(0.0, 1.62, 0.0) : transformed + vec3(0.0, 1.66, 0.0);
  transformed = joint(transformed, aPart < 4.5 ? 0.9 : 1.4);`
function walker<T extends THREE.Material>(material: T, colors: boolean): T {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uPalette = { value: PALETTE }
    shader.vertexShader = `${STEP}\nuniform vec3 uPalette[${PALETTE.length}];\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${BEND}`)
    if (colors) shader.vertexShader = shader.vertexShader
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = joint(objectNormal, 0.0);')
      .replace('#include <color_vertex>', `#include <color_vertex>
        vColor.rgb *= uPalette[int((aPart < 0.5 ? aLook.z : aPart < 1.5 ? aLook.x : aPart < 2.5 ? aLook.y : aPart < 4.5 ? aLook.w : aMove.z) + 0.5)];`)
  }
  return material
}

/** Todos os pedestres em duas malhas, de perto e de longe, com roupas variadas. */
export class PeopleView {
  readonly group = new THREE.Group()
  private near; private far; private shadow: Slots | null = null

  constructor(people: Person[], shadow: boolean) {
    const n = people.length, extra = { aMove: 3, aLook: 4 }
    const material = walker(new THREE.MeshLambertMaterial({ vertexColors: true }), true)
    this.near = new Slots(join(figure(true)), material, n, extra)
    this.far = new Slots(join(figure(false)), material, n, extra)
    // A sombra é de tronco e pernas.
    if (shadow) this.shadow = new Slots(join(figure(false).filter(([, , part]) => part === TORSO || part === LEG || part === LEG + 1)),
      new THREE.MeshBasicMaterial(), n, extra, walker(new THREE.MeshDepthMaterial(), false))
    for (const s of [this.near, this.far, this.shadow]) if (s) this.group.add(s.mesh)
  }

  update(people: Person[], sight: Sight) {
    this.near.begin(); this.far.begin(); this.shadow?.begin()
    for (const p of people) {
      const away = sight.to(p.x, 0.9, -p.y, 2.6)
      if (away > 400) continue
      this.put(away < PERSON.fine ? this.near : this.far, p)
      if (this.shadow && away < PERSON.shadow) this.put(this.shadow, p)
    }
    this.near.end(); this.far.end(); this.shadow?.end()
  }

  private put(slots: Slots, p: Person) {
    const effort = Math.min(1, p.speed / 1.3), k = p.look, skin = (k * 7) % 5, top = TOP_AT + (k * 3) % 10
    const i = slots.add(p.x, 0.1 + Math.abs(Math.cos(p.phase)) * 0.03 * effort, -p.y, p.heading, p.size)
    slots.extra[0].setXYZ(i, Math.sin(p.phase) * 0.5 * effort, k % 2, k % 3 ? skin : top)
    slots.extra[1].setXYZW(i, skin, HAIR_AT + (k * 11 + (k >> 2)) % 5, top, k % 4 === 1 ? skin : BOTTOM_AT + (k * 5) % 6)
  }
}

/** Perfil lateral (frente em -z) extrudado na largura. */
function profile(points: [number, number][], width: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)))
  return new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false }).translate(0, 0, -width / 2).rotateY(-Math.PI / 2)
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z)
const wheel = (x: number, z: number, r: number, fine: boolean): [THREE.BufferGeometry, number][] => [
  [new THREE.CylinderGeometry(r, r, 0.2, fine ? 12 : 8).rotateZ(Math.PI / 2).translate(x, r, z), 0x202124],
  [new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.22, fine ? 8 : 5).rotateZ(Math.PI / 2).translate(x, r, z), 0xb9bcc0],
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
  rest: (fine: boolean): [THREE.BufferGeometry, number][] => [
    [profile([[-1, 0.92], [-0.2, 1.4], [1.45, 1.4], [1.86, 0.96]], 1.38), GLASS],
    ...[-0.76, 0.76].flatMap((x) => [...wheel(x, -1.24, 0.31, fine), ...wheel(x, 1.24, 0.31, fine)]),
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
  rest: (fine: boolean): [THREE.BufferGeometry, number][] => [
    [box(2.34, 1.1, 10.3, 0, 2, 0), GLASS],
    ...Array.from({ length: 7 }, (_, i): [THREE.BufferGeometry, number] => [box(2.41, 1.1, 0.12, 0, 2, -4.4 + i * 1.5), 0xe9e9e6]),
    [box(2.42, 0.22, 10.42, 0, 0.72, 0), 0x0b5d7a],
    ...[-1.08, 1.08].flatMap((x) => [...wheel(x, -3.2, 0.46, fine), ...wheel(x, 3, 0.46, fine)]),
    ...[-0.85, 0.85].flatMap((x): [THREE.BufferGeometry, number][] => [[box(0.4, 0.18, 0.06, x, 0.85, -5.22), LAMP], [box(0.3, 0.3, 0.06, x, 1.1, 5.22), BRAKE]]),
  ],
}

export type Drawn = Mover & { look: number; bus?: boolean }

/** A cor da lataria só vale para as peças pintadas. */
function bodywork() {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute float aPart; attribute vec3 aPaint;\n${shader.vertexShader}`
      .replace('#include <color_vertex>', '#include <color_vertex>\nif (aPart > 0.5) vColor.rgb *= aPaint;')
  }
  return material
}

/** Carros e ônibus: uma malha por tipo e por distância. */
export class CarsView {
  readonly group = new THREE.Group()
  private fleets: { cars: Drawn[]; near: Slots; far: Slots; shadow: Slots | null }[]
  private paints = PAINTS.map((c) => new THREE.Color(c)); private white = new THREE.Color(0xf2f2f0)

  constructor(cars: Drawn[], shadow: boolean) {
    const material = bodywork()
    this.fleets = [{ kind: CAR, cars: cars.filter((v) => !v.bus) }, { kind: BUS, cars: cars.filter((v) => v.bus) }]
      .filter((f) => f.cars.length).map(({ kind, cars: list }) => {
        const model = (fine: boolean) => join([
          ...kind.paint().map((g): Piece => [g, 0xffffff, 1]), ...kind.rest(fine).map(([g, c]): Piece => [g, c, 0])])
        const slots = (g: THREE.BufferGeometry, depth?: THREE.Material) => {
          const s = new Slots(g, material, list.length, { aPaint: 3 }, depth)
          this.group.add(s.mesh)
          return s
        }
        return { cars: list, near: slots(model(true)), far: slots(model(false)), shadow: shadow ? slots(model(false), new THREE.MeshDepthMaterial()) : null }
      })
  }

  update(sight: Sight) {
    for (const { cars, near, far, shadow } of this.fleets) {
      near.begin(); far.begin(); shadow?.begin()
      for (const v of cars) {
        const away = sight.to(v.x, 1, -v.y, v.length / 2 + 2)
        if (away > 900) continue
        const slots = away < CAR_VIEW.fine ? near : far, c = v.bus ? this.white : this.paints[v.look % PAINTS.length]
        slots.extra[0].setXYZ(slots.add(v.x, 0.08, -v.y, v.heading, 1), c.r, c.g, c.b)
        if (shadow && away < CAR_VIEW.shadow) shadow.add(v.x, 0.08, -v.y, v.heading, 1)
      }
      near.end(); far.end(); shadow?.end()
    }
  }
}
