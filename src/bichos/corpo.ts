import * as THREE from 'three'
import { once } from '../shared.ts'
import { corpo, OSSOS, PATAS } from './modelo.ts'

// O corpo do bicho em cena: cada postura é uma lista de medidas, e as patas procuram o chão sozinhas.

export type Gesto = 'parado' | 'sentado' | 'deitado' | 'cheirando' | 'comendo' | 'arranhando' | 'afago'

/**
 * Metros e radianos. y, z: lugar do quadril; tilt: quanto ele aponta para cima; bend, neck, head: o mesmo, de cada parte em relação à anterior; tail: rabo;
 * wag: quanto o rabo abana; ear: orelhas para trás; fz, fa, hz, ha: onde ficam as patas da frente e de trás, e quanto estão deitadas; wide: patas de trás abertas.
 */
interface Medidas { y: number; z: number; tilt: number; bend: number; neck: number; head: number; tail: number; wag: number; ear: number; fz: number; fa: number; hz: number; ha: number; wide: number }
const EM_PE: Medidas = { y: 0.45, z: 0.2, tilt: 0, bend: 0, neck: 0, head: 0, tail: 0, wag: 0.12, ear: 0, fz: PATAS.mao[2], fa: 0, hz: PATAS.pe[2], ha: 0, wide: 0 }
const SENTADO: Medidas = { ...EM_PE, y: 0.155, z: 0.17, tilt: 0.95, bend: -0.1, neck: -0.2, head: -0.6, tail: -0.1, wag: 0.25, fz: -0.115, hz: -0.03, ha: 1.1, wide: 0.045 }
const GESTOS: Record<Gesto, Medidas> = {
  parado: EM_PE,
  sentado: SENTADO,
  deitado: { ...EM_PE, y: 0.155, z: 0.17, bend: 0.28, neck: -0.75, head: 0.35, tail: -0.9, wag: 0.05, ear: 0.2, fz: -0.4, fa: 1.05, hz: 0.05, ha: 1.1, wide: 0.06 },
  cheirando: { ...EM_PE, bend: 0.06, neck: 0.3, head: 0.25, tail: 0.15, wag: 0.4, fz: -0.2 },
  comendo: { ...EM_PE, y: 0.43, bend: -0.26, neck: -1.4, head: 0.4, wag: 0.3, fz: -0.23 },
  arranhando: { ...EM_PE, tilt: 0.06, bend: 0.06, neck: -0.25, head: 0.1, tail: -1, wag: 0, ear: 0.4 },
  afago: { ...SENTADO, neck: -0.05, head: -0.35, wag: 0.55, ear: 0.6 },
}

/** O que muda de fora, a cada quadro. look: para que lado vira a cabeça; bark: 1 no começo de um latido, caindo a 0; climb: quanto o chão sobe por metro. */
export interface Estado { x: number; y: number; z: number; heading: number; speed: number; gesto: Gesto; look: number; bark: number; climb: number }

const at = new Map(OSSOS.map(([name, , p]) => [name, new THREE.Vector3(...p)])), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0)
const spin = (axis: THREE.Vector3, angle: number) => new THREE.Quaternion().setFromAxisAngle(axis, angle)
const part = (v: number) => Math.max(0, Math.min(1, v)), smooth = (v: number) => { const t = part(v); return t * t * (3 - 2 * t) }
/** Quando cada pata pisa, na volta do passo: trotando (em diagonal) e correndo (as da frente, depois as de trás). */
const PATA = [
  { name: 'e', side: -1, front: true, trot: 0, gallop: 0 }, { name: 'd', side: 1, front: true, trot: 0.5, gallop: 0.12 },
  { name: 'e', side: -1, front: false, trot: 0.5, gallop: 0.5 }, { name: 'd', side: 1, front: false, trot: 1, gallop: 0.62 },
]

export class Corpo {
  readonly group = new THREE.Group()
  private bones: Map<string, THREE.Bone>
  private levels: THREE.SkinnedMesh[]
  private now: Medidas = { ...EM_PE }
  private clock = 0
  private cycle = 0
  private pitch = 0
  private look = 0

  /** light: celular, com menos triângulos. */
  constructor(light: boolean) {
    const bones = OSSOS.map(([name]) => Object.assign(new THREE.Bone(), { name }))
    this.bones = new Map(bones.map((b) => [b.name, b]))
    OSSOS.forEach(([name, from], i) => {
      bones[i].position.copy(at.get(name)!)
      if (!from) return
      bones[i].position.sub(at.get(from)!)
      this.bones.get(from)!.add(bones[i])
    })
    bones[0].updateMatrixWorld(true)
    const material = new THREE.MeshLambertMaterial({ vertexColors: true }), skeleton = new THREE.Skeleton(bones)
    material.onBeforeCompile = (shader) => {
      // Pelo: riscos finos ao longo do corpo, que somem de longe.
      shader.vertexShader = `varying vec3 vFur;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFur = position;')
      shader.fragmentShader = `varying vec3 vFur;\n${shader.fragmentShader}`.replace('#include <color_fragment>', `#include <color_fragment>
        float hair = fract(sin(dot(floor(vFur * vec3(330.0, 260.0, 70.0)), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        diffuseColor.rgb *= 1.0 + (hair - 0.5) * 0.3 * smoothstep(6.0, 1.5, length(vViewPosition));`)
    }
    this.levels = [light ? 0.02 : 0.016, 0.034].map((cell, i) => {
      const mesh = new THREE.SkinnedMesh(once(`bicho ${cell}`, () => corpo(cell)), material)
      if (!i) mesh.add(bones[0])
      mesh.bind(skeleton, new THREE.Matrix4())
      mesh.frustumCulled = false
      mesh.castShadow = mesh.receiveShadow = true
      this.group.add(mesh)
      return mesh
    })
    this.group.rotation.order = 'YXZ'
  }

  /** Fica no lugar e na postura do estado. away: distância até a câmera. */
  update(dt: number, s: Estado, away: number) {
    const { group, now } = this, goal = GESTOS[s.speed > 0.25 ? 'parado' : s.gesto], ease = 1 - Math.exp(-dt * (s.gesto === 'deitado' ? 4 : 8))
    for (const k in now) now[k as keyof Medidas] += (goal[k as keyof Medidas] - now[k as keyof Medidas]) * ease
    this.levels.forEach((m, i) => { m.visible = i === (away > 9 ? 1 : 0) })
    this.clock += dt
    this.pitch += (Math.atan(s.climb) - this.pitch) * Math.min(1, dt * 8)
    this.look += (Math.max(-1.1, Math.min(1.1, s.look)) - this.look) * Math.min(1, dt * 6)
    group.position.set(s.x, s.z + 0.09, -s.y)
    group.rotation.set(this.pitch, -s.heading, 0)
    this.pose(dt, s)
  }

  private pose(dt: number, { speed, gesto, bark }: Estado) {
    const { now, clock } = this, v = Math.abs(speed), go = smooth(v / 0.5), run = smooth((v - 2.8) / 1.6), stride = 0.42 + 0.17 * v, duty = 0.55 - 0.22 * run
    this.cycle = (this.cycle + (v * dt) / stride) % 1
    const beat = this.cycle * Math.PI * 2, breath = Math.sin(clock * 2.6) * 0.006 * (1 - go), nose = gesto === 'cheirando' || gesto === 'comendo' ? Math.sin(clock * 11) * 0.05 * (1 - go) : 0
    const set = (name: string, q: THREE.Quaternion) => this.bones.get(name)!.quaternion.copy(q)

    const hips = new THREE.Vector3(0, now.y - go * (0.03 + 0.012 * run) + go * Math.sin(beat * (2 - run)) * (0.008 + 0.016 * run), now.z)
    const back = spin(X, now.tilt + go * run * 0.1 * Math.sin(beat)), chest = spin(X, now.bend + breath * 2 - go * run * 0.17 * Math.sin(beat)), front = back.clone().multiply(chest)
    const shoulders = at.get('peito')!.clone().sub(at.get('quadril')!).applyQuaternion(back).add(hips)
    this.bones.get('quadril')!.position.copy(hips)
    set('quadril', back)
    set('peito', chest)
    set('pescoco', spin(Y, this.look * 0.45).multiply(spin(X, now.neck + nose + bark * 0.12 - go * (0.12 + 0.2 * run))))
    set('cabeca', spin(Y, this.look * 0.55).multiply(spin(X, now.head + nose + bark * 0.22 + go * (0.1 + 0.18 * run))))
    // De boca aberta ao correr e ao latir.
    set('boca', spin(X, -0.04 - bark * 0.5 - run * (0.22 + 0.05 * Math.sin(clock * 14))))
    const wag = Math.sin(clock * (7 + now.wag * 9)) * (now.wag + go * 0.12)
    set('rabo1', spin(X, -now.tail - run * 0.35).premultiply(spin(Y, wag)))
    set('rabo2', spin(X, -now.tail * 0.3).premultiply(spin(Y, wag * 0.6)))
    set('rabo3', spin(X, -now.tail * 0.2).premultiply(spin(Y, wag * 0.6)))
    const flap = go * Math.sin(beat * 2) * 0.16 * (0.4 + run)
    for (const [k, side] of [['e', -1], ['d', 1]] as const) set(`orelha${k}`, spin(Y, side * now.ear * 0.5).multiply(spin(X, flap - now.ear * 0.35)))

    for (const { name, side, front: fore, trot, gallop } of PATA) {
      const step = (this.cycle + trot + (gallop - trot) * run) % 1, reach = (stride * duty) / 2, air = step > duty ? (step - duty) / (1 - duty) : 0
      let z = fore ? now.fz : now.hz, up = 0, bent = fore ? now.fa : now.ha
      z += go * (air ? reach - 2 * reach * smooth(air) : -reach + (2 * reach * step) / duty)
      up += go * Math.sin(air * Math.PI) * (0.05 + 0.06 * run)
      bent -= go * Math.sin(air * Math.PI) * 0.9
      // Uma pata raspa a porta, depois a outra.
      if (fore && gesto === 'arranhando' && !go) {
        const turn = (clock * 0.55 + (side > 0 ? 0.5 : 0)) % 1, raise = turn < 0.5 ? smooth(turn * 8) * smooth((0.5 - turn) * 8) : 0
        up += raise * (0.23 + 0.05 * Math.sin(clock * 17))
        z -= raise * 0.13
        bent += raise * 0.7
      }
      const toe = new THREE.Vector3((fore ? PATAS.mao[0] : PATAS.pe[0] + now.wide) * side, PATAS.mao[1] + up, z)
      this.leg(fore ? [`ombro${name}`, `braco${name}`, `mao${name}`] : [`coxa${name}`, `canela${name}`, `pe${name}`], fore ? 'peito' : 'quadril', fore ? shoulders : hips, fore ? front : back, toe, bent, fore)
    }
  }

  /** Dobra uma perna de três ossos até a ponta da pata chegar a toe. bent: quanto o pé gira para a frente. */
  private leg([upper, lower, foot]: string[], from: string, origin: THREE.Vector3, turn: THREE.Quaternion, toe: THREE.Vector3, bent: number, fore: boolean) {
    const [a0, b0, c0] = [upper, lower, foot].map((n) => at.get(n)!), side = Math.sign(a0.x), rest = new THREE.Vector3(...(fore ? PATAS.mao : PATAS.pe))
    rest.x *= side
    const paw = spin(X, bent), a = a0.clone().sub(at.get(from)!).applyQuaternion(turn).add(origin), c = toe.clone().sub(rest.sub(c0).applyQuaternion(paw))
    const u = b0.clone().sub(a0), l = c0.clone().sub(b0), one = u.length(), two = l.length(), way = c.sub(a), far = Math.max(Math.abs(one - two) + 0.004, Math.min(way.length(), (one + two) * 0.998))
    way.normalize()
    // Cotovelo para trás, joelho para a frente.
    const bend = new THREE.Vector3(side * 0.12, fore ? -0.35 : 0.35, fore ? 1 : -1), along = (one * one - two * two + far * far) / (2 * far)
    bend.addScaledVector(way, -bend.dot(way)).normalize()
    const joint = way.clone().multiplyScalar(along).addScaledVector(bend, Math.sqrt(Math.max(0, one * one - along * along))), end = way.multiplyScalar(far)
    const high = new THREE.Quaternion().setFromUnitVectors(u.normalize(), joint.clone().normalize()), low = new THREE.Quaternion().setFromUnitVectors(l.normalize(), end.sub(joint).normalize())
    this.bones.get(upper)!.quaternion.copy(turn).invert().multiply(high)
    this.bones.get(lower)!.quaternion.copy(high).invert().multiply(low)
    this.bones.get(foot)!.quaternion.copy(low).invert().multiply(paw)
  }
}
