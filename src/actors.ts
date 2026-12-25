import * as THREE from 'three'
import { level, LIGHT } from './daylight.ts'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { SHADOW } from './chunks.ts'
import { ground, height } from './relief.ts'
import type { Mover, Person as Walker } from './crowd.ts'
import { modelOf, MODELS, paintOf } from './vehicles.ts'

/** O que é preciso para desenhar alguém. */
type Person = Pick<Walker, 'x' | 'y' | 'heading' | 'speed' | 'phase' | 'look' | 'size'> & Partial<Pick<Walker, 'seat' | 'z'>>

/** Até onde se usa o modelo detalhado e até onde há sombra, em metros. */
const PERSON = { fine: 28, shadow: 65 }, CAR_VIEW = { fine: 26, middle: 70, shadow: 80, still: 380 }
/** No celular os carros simplificam mais perto. */
const CAR_LIGHT = { fine: 15, middle: 36, still: 240 }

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
export class Slots {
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
  /** Gira em torno do eixo vertical e devolve a posição ocupada na lista. climb, bank: quanto sobe por metro para a frente e para a direita. */
  add(x: number, y: number, z: number, heading: number, size: number, climb = 0, bank = 0): number {
    const m = this.mesh.instanceMatrix.array, i = this.used++, k = i * 16, c = Math.cos(heading) * size, s = Math.sin(heading) * size
    m[k] = c; m[k + 1] = bank * size; m[k + 2] = s; m[k + 5] = size; m[k + 8] = -s; m[k + 9] = -climb * size; m[k + 10] = c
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
      const floor = p.z ?? ground(p.x, p.y), away = sight.to(p.x, floor + 0.9, -p.y, 2.6)
      if (away > 400) continue
      this.put(away < PERSON.fine ? this.near : this.far, p, floor)
      if (this.shadow && away < PERSON.shadow) this.put(this.shadow, p, floor)
    }
    this.near.end(); this.far.end(); this.shadow?.end()
  }

  private put(slots: Slots, p: Person, floor: number) {
    // Provisório: enquanto não há pose de sentar, quem senta desce até o quadril tocar o assento.
    if (p.seat) floor += p.seat - 0.82
    const effort = Math.min(1, p.speed / 1.3), k = p.look, skin = (k * 7) % 5, top = TOP_AT + (k * 3) % 10
    const i = slots.add(p.x, floor + 0.1 + Math.abs(Math.cos(p.phase)) * 0.03 * effort, -p.y, p.heading, p.size)
    slots.extra[0].setXYZ(i, Math.sin(p.phase) * 0.5 * effort, k % 2, k % 3 ? skin : top)
    slots.extra[1].setXYZW(i, skin, HAIR_AT + (k * 11 + (k >> 2)) % 5, top, k % 4 === 1 ? skin : BOTTOM_AT + (k * 5) % 6)
  }
}

/** Um veículo na rua ou parado no pátio. leg: só quem está no trânsito tem. */
export type Drawn = Pick<Mover, 'x' | 'y' | 'heading' | 'speed' | 'length' | 'tilt'> & { z?: number; look: number; bus?: boolean; taxi?: boolean; leg?: unknown }

/** Lataria e vidro refletem o céu da hora; as rodas giram e as da frente esterçam. */
function bodywork() {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute float aPart; attribute vec3 aAxle; attribute vec4 aPaint; attribute vec2 aRoll; varying float vPart; varying float vBrake;
      vec3 turned(vec3 p) {
        float c = cos(aRoll.x), s = sin(aRoll.x);
        p.yz = vec2(c * p.y + s * p.z, c * p.z - s * p.y);
        float a = aRoll.y * aAxle.z, k = cos(a), n = sin(a);
        p.xz = vec2(k * p.x - n * p.z, k * p.z + n * p.x);
        return p;
      }\n${shader.vertexShader}`
      .replace('#include <color_vertex>', '#include <color_vertex>\nvPart = aPart; vBrake = aPaint.w; if (abs(aPart - 1.0) < 0.5) vColor.rgb *= aPaint.rgb;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nif (aAxle.x > 0.0) objectNormal = turned(objectNormal);')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        if (aAxle.x > 0.0) { vec3 hub = vec3(sign(position.x) * 0.75, aAxle.xy); transformed = hub + turned(position - hub); }`)
    shader.fragmentShader = `${LIGHT} varying float vPart; varying float vBrake;\n${shader.fragmentShader}`
      .replace('#include <opaque_fragment>', `
        // vBrake: -1 com tudo apagado, 0 com as luzes acesas, 1 freando.
        float on = step(-0.5, vBrake);
        if (vPart > 2.5 && vPart < 3.5) outgoingLight = max(outgoingLight, diffuseColor.rgb * mix(0.95 * L_GLOOM, 0.95 + 2.6 * L_LAMPS, on));
        else if (vPart > 3.5 && vPart < 4.5) outgoingLight += tom(1.1, 0.05, 0.04) * (0.045 + on * mix(0.4 * L_LAMPS, 0.955, max(vBrake, 0.0)));
        else if (vPart > 0.5) {
          vec3 eye = normalize(vViewPosition), ray = (vec4(reflect(-eye, normal), 0.0) * viewMatrix).xyz;
          float rim = pow(1.0 - clamp(dot(eye, normal), 0.0, 1.0), 4.0), pane = step(1.5, vPart) * step(vPart, 2.5);
          vec3 sky = mix(L_GLASS_LOW * mix(tom(1.12, 1.24, 1.33), tom(1.0, 1.0, 1.0), L_RAIN), L_GLASS_HIGH * mix(tom(1.7, 1.25, 1.13), tom(1.0, 1.0, 1.0), L_RAIN), smoothstep(0.03, 0.6, ray.y));
          // Abaixo do horizonte o reflexo é a rua, com a borda irregular dos prédios.
          sky = mix(L_GLASS_LOW * tom(0.12, 0.16, 0.25), sky, smoothstep(0.0, 0.12, ray.y - 0.05 - 0.05 * sin(ray.x * 9.0)));
          outgoingLight = mix(outgoingLight, sky, mix(0.05, 0.22, pane) + 0.5 * rim);
        }
        #include <opaque_fragment>`)
  }
  return material
}

/** Mancha escura debaixo do veículo, que se desfaz nas bordas. */
function underneath([width, length]: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), position: number[] = [], color: number[] = [], index: number[] = []
  const x = [-width / 2 - 0.35, -width / 2 + 0.12, width / 2 - 0.12, width / 2 + 0.35], z = [-length / 2 - 0.35, -length / 2 + 0.15, length / 2 - 0.15, length / 2 + 0.35]
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    position.push(x[i], 0.045, z[j])
    color.push(0.015, 0.012, 0.018, i % 3 && j % 3 ? 0.62 : 0)
    if (i < 3 && j < 3) {
      const a = i * 4 + j
      // A diagonal dos cantos sai do meio, para a borda ficar redonda.
      index.push(...(i === j || i + j !== 2 ? [a, a + 1, a + 5, a, a + 5, a + 4] : [a, a + 1, a + 4, a + 1, a + 5, a + 4]))
    }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 4))
  g.setIndex(index)
  return g
}

/** Facho dos faróis no asfalto: some para a frente e para os lados. */
function beam([width, length]: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), position: number[] = [], color: number[] = [], index: number[] = [], rows = 6, cols = 6
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
    const t = i / rows, s = (j / cols) * 2 - 1
    position.push(s * (width * 0.55 + t * 2.6), 0.06, -length / 2 + 0.3 - t * t * 13)
    // Dois faróis: perto do carro há duas manchas, que logo se juntam.
    const across = (1 - s * s) * (1 - 0.35 * Math.max(0, 1 - t * 4) * (1 - Math.abs(s) * 2) ** 2)
    color.push(1, 0.93, 0.8, Math.max(0, across * Math.min(1, t * 6) * (1 - t) ** 1.5))
    if (i < rows && j < cols) { const a = i * (cols + 1) + j, b = a + cols + 1; index.push(a, a + 1, b, b, a + 1, b + 1) }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 4))
  g.setIndex(index)
  return g
}
function beamMaterial() {
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, name: 'farol' })
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = `${LIGHT}${shader.fragmentShader}`.replace('#include <opaque_fragment>', 'outgoingLight *= 0.42 * L_LAMPS;\n#include <opaque_fragment>')
      // Luz que se soma não pode levar junto a cor da neblina: apenas some nela.
      .replace('#include <fog_fragment>', 'gl_FragColor.a *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);')
  }
  return material
}

/** O que muda no desenho de um veículo que anda. */
interface Motion { x: number; y: number; heading: number; speed: number; roll: number; steer: number; brake: number }
const WHEELBASE = 2.55, RADIUS = 0.33

/** Carros e ônibus: uma malha por modelo e por distância. */
export class CarsView {
  readonly group = new THREE.Group()
  private fleets: { id: number; cars: Drawn[]; levels: Slots[]; blot: Slots; beam: Slots; shadow: Slots | null }[]
  private motion = new Map<Drawn, Motion>()
  private paints: Map<Drawn, THREE.Color>
  private light: boolean

  /** still: veículos dos pátios, que nunca saem do lugar; spare: quantos ainda podem entrar com add. */
  constructor(moving: Drawn[], still: Drawn[], shadow: boolean, spare = 0) {
    const material = bodywork(), all = [...moving, ...still]
    const smudge = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })
    const ray = beamMaterial()
    this.light = !shadow
    this.paints = new Map(all.map((v) => [v, paintOf(v)]))
    for (const v of moving) this.follow(v, true)
    this.fleets = MODELS.map((model, id) => ({ id, model, cars: all.filter((v) => modelOf(v) === id) })).filter((f) => f.cars.length + spare).map(({ id, model, cars }) => {
      const slots = (g: THREE.BufferGeometry, paint: THREE.Material, extra: Record<string, number>, depth?: THREE.Material) => {
        const s = new Slots(g, paint, cars.length + spare, extra, depth)
        this.group.add(s.mesh)
        return s
      }
      return {
        id, cars, levels: ([0, 1, 2] as const).map((d) => slots(model.build(d), material, { aPaint: 4, aRoll: 2 })),
        blot: slots(underneath(model.size), smudge, {}), beam: slots(beam(model.size), ray, {}),
        shadow: shadow ? slots(model.build(2), material, {}, new THREE.MeshDepthMaterial()) : null,
      }
    })
  }

  /** Um veículo a mais, dentro do que spare permite. */
  add(v: Drawn) {
    this.paints.set(v, paintOf(v))
    this.follow(v, true)
    this.fleets.find((f) => f.id === modelOf(v))!.cars.push(v)
  }

  remove(v: Drawn) {
    const { cars } = this.fleets.find((f) => f.id === modelOf(v))!
    cars.splice(cars.indexOf(v), 1)
    this.paints.delete(v)
    this.motion.delete(v)
  }

  /** Rodas, volante e luz de freio saem do quanto o veículo andou desde o quadro anterior. fresh: passa a acompanhar. */
  private follow(v: Drawn, fresh = false): Motion | undefined {
    if (fresh) this.motion.set(v, { x: v.x, y: v.y, heading: v.heading, speed: v.speed, roll: 0, steer: 0, brake: 0 })
    const m = this.motion.get(v)
    if (!m) return
    const ahead = (v.x - m.x) * Math.sin(v.heading) + (v.y - m.y) * Math.cos(v.heading)
    const turn = Math.atan2(Math.sin(v.heading - m.heading), Math.cos(v.heading - m.heading))
    if (Math.abs(ahead) > 0.002 && Math.abs(ahead) < 5) {
      m.roll = (m.roll + ahead / (v.bus ? 0.48 : RADIUS)) % (Math.PI * 2)
      m.steer += (Math.max(-0.55, Math.min(0.55, Math.atan((turn * (v.bus ? 5.4 : WHEELBASE)) / ahead))) - m.steer) * 0.2
    }
    const now = Math.abs(v.speed), before = Math.abs(m.speed)
    if (now < 0.05) m.brake = v.leg ? 1 : 0
    else if (now < before - 0.05) m.brake = 1
    else if (now > before) m.brake = 0
    m.x = v.x; m.y = v.y; m.heading = v.heading; m.speed = v.speed
    return m
  }

  /** driving: o carro de quem joga, que tem farol de verdade (src/glow.ts). */
  update(sight: Sight, driving: Drawn | null) {
    const dark = level('LAMPS') > 0
    const { fine, middle, still } = this.light ? CAR_LIGHT : CAR_VIEW
    for (const { cars, levels, blot, beam, shadow } of this.fleets) {
      for (const s of levels) s.begin()
      blot.begin(); beam.begin(); shadow?.begin()
      for (const v of cars) {
        const m = this.follow(v), away = sight.to(v.x, (v.z ?? height(v.x, v.y)) + 1, -v.y, v.length / 2 + 2)
        if (away > (m ? 900 : still)) continue
        // Apoiado nas quatro rodas: a altura de cada ponta e de cada lado dá a inclinação.
        const sin = Math.sin(v.heading), cos = Math.cos(v.heading), axle = v.length * 0.31
        // Em uma passagem a inclinação vem dela, e não do terreno lá embaixo.
        const up = v.tilt !== undefined && v.z !== undefined ? v.tilt * axle : null
        const front = up === null ? height(v.x + sin * axle, v.y + cos * axle) : v.z! + up, back = up === null ? height(v.x - sin * axle, v.y - cos * axle) : v.z! - up
        const bank = up !== null ? 0 : (height(v.x + cos * 0.8, v.y - sin * 0.8) - height(v.x - cos * 0.8, v.y + sin * 0.8)) / 1.6
        const at = [v.x, (front + back) / 2 + 0.08, -v.y, v.heading, 1, (front - back) / axle / 2, bank] as const
        const slots = levels[away < fine ? 0 : away < middle ? 1 : 2]
        const i = slots.add(...at), c = this.paints.get(v)!
        slots.extra[0].setXYZW(i, c.r, c.g, c.b, v.leg || v === driving ? m!.brake : -1)
        slots.extra[1].setXY(i, m?.roll ?? 0, m?.steer ?? 0)
        if (away < 140) blot.add(...at)
        if (dark && v.leg && away < 220) beam.add(...at)
        if (shadow && away < CAR_VIEW.shadow) shadow.add(...at)
      }
      for (const s of levels) s.end()
      blot.end(); beam.end(); shadow?.end()
    }
  }
}
