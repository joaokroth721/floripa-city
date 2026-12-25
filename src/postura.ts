import * as THREE from 'three'
import type { Davi } from './pessoas/index.ts'
import type { Player } from './player.ts'

// Posturas a mais do Davi, feitas em cima dos movimentos dele (src/pessoas): mudam os braços e, de cócoras, também o quadril e as pernas.
// Nas medidas do corpo: x = direita, y = altura, -z = para a frente, em metros.

/** Ordem dos ossos em tools/pessoas.mjs. */
const TRUNK = [1, 2, 3, 4, 5, 6, 7, 8, 9, 14, 15, 16, 17], HEAD = [5], SIDES = [{ out: -1, arm: [6, 7, 8, 9], leg: [10, 11, 12, 13] }, { out: 1, arm: [14, 15, 16, 17], leg: [18, 19, 20, 21] }]

type Pose = THREE.Matrix4[]
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/** Os quadros de todos os movimentos, lidos da textura: três pontos por osso, uma linha por quadro. */
function poses({ image: { data, width, height } }: THREE.DataTexture): Pose[] {
  const m = Float32Array.from(data as Uint16Array, THREE.DataUtils.fromHalfFloat)
  return Array.from({ length: height }, (_, f) => Array.from({ length: width / 3 }, (_, b) => {
    const at = (f * width + b * 3) * 4
    return new THREE.Matrix4().set(m[at], m[at + 1], m[at + 2], m[at + 3], m[at + 4], m[at + 5], m[at + 6], m[at + 7], m[at + 8], m[at + 9], m[at + 10], m[at + 11], 0, 0, 0, 1)
  }))
}

/** Onde dois ossos se juntam, no corpo parado: o único ponto que os dois levam sempre ao mesmo lugar. */
function joint(all: Pose[], a: number, b: number): THREE.Vector3 {
  const sum = new Array<number>(9).fill(0), side = [0, 0, 0]
  for (const pose of all) {
    const p = pose[a].elements, q = pose[b].elements
    for (let r = 0; r < 3; r++) {
      const d = [0, 4, 8].map((k) => p[k + r] - q[k + r]), t = q[12 + r] - p[12 + r]
      for (let i = 0; i < 3; i++) {
        side[i] += d[i] * t
        for (let j = 0; j < 3; j++) sum[i * 3 + j] += d[i] * d[j]
      }
    }
  }
  return v(side[0], side[1], side[2]).applyMatrix3(new THREE.Matrix3().fromArray(sum).invert())
}

/** Gira estes ossos em torno de um ponto. */
function turn(pose: Pose, which: number[], at: THREE.Vector3, by: THREE.Quaternion) {
  const m = new THREE.Matrix4().makeTranslation(at).multiply(new THREE.Matrix4().makeRotationFromQuaternion(by)).multiply(new THREE.Matrix4().makeTranslation(at.clone().negate()))
  for (const b of which) pose[b].premultiply(m)
}

/** Leva a ponta de um membro até o alvo. joints: ombro, cotovelo e punho no corpo parado; bend: para onde aponta o cotovelo. */
function reach(pose: Pose, [upper, lower, ...end]: number[], joints: THREE.Vector3[], target: THREE.Vector3, bend: THREE.Vector3) {
  const [a, b, c] = joints.map((j, i) => j.clone().applyMatrix4(pose[[upper, lower, end[0]][i]])), one = a.distanceTo(b), two = b.distanceTo(c)
  const way = target.clone().sub(a), far = Math.min(way.length(), (one + two) * 0.995)
  way.normalize()
  const along = (one ** 2 - two ** 2 + far ** 2) / (2 * far), out = bend.clone().addScaledVector(way, -bend.dot(way)).normalize()
  const elbow = a.clone().addScaledVector(way, along).addScaledVector(out, Math.sqrt(Math.max(0, one ** 2 - along ** 2))), hand = a.clone().addScaledVector(way, far)
  const swing = (from: THREE.Vector3, to: THREE.Vector3) => new THREE.Quaternion().setFromUnitVectors(from.normalize(), to.normalize())
  turn(pose, [upper, lower, ...end], a, swing(b.clone().sub(a), elbow.clone().sub(a)))
  const wrist = joints[2].clone().applyMatrix4(pose[end[0]])
  turn(pose, [lower, ...end], elbow, swing(wrist.sub(elbow), hand.sub(elbow)))
}

/** Os movimentos de quem leva um caixote: as mãos seguram as pontas dele. */
function carrying(all: Pose[]): Pose[] {
  const arms = SIDES.map(({ arm: [c, u, f, h] }) => [joint(all, c, u), joint(all, u, f), joint(all, f, h)])
  return all.map((from) => {
    const pose = from.map((m) => m.clone())
    SIDES.forEach(({ out, arm }, i) => reach(pose, arm.slice(1), arms[i], v(out * 0.37, 1.04, -0.31), v(out * 0.5, -1, 0.5)))
    return pose
  })
}

/** Quadros de uma volta do carinho: os mesmos do Davi parado, para a volta emendar. */
const STROKE = 16
/** De cócoras, com uma mão no cachorro à frente e a outra no joelho. */
function petting(all: Pose[]): Pose[] {
  const arms = SIDES.map(({ arm: [c, u, f, h] }) => [joint(all, c, u), joint(all, u, f), joint(all, f, h)]), legs = SIDES.map(({ leg: [t, c, f] }) => [joint(all, 0, t), joint(all, t, c), joint(all, c, f)])
  const waist = joint(all, 0, 1), neck = joint(all, 4, 5), down = new THREE.Matrix4().makeTranslation(0, -0.4, 0.16), tilt = (angle: number) => new THREE.Quaternion().setFromAxisAngle(v(1, 0, 0), angle)
  return all.map((from, f) => {
    const pose = from.map((m) => m.clone()), feet = SIDES.map(({ leg }, i) => legs[i][2].clone().applyMatrix4(pose[leg[2]])), round = (f / STROKE) * Math.PI * 2
    for (const m of pose) m.premultiply(down)
    turn(pose, TRUNK, waist.clone().applyMatrix4(pose[0]), tilt(-0.62))
    turn(pose, HEAD, neck.clone().applyMatrix4(pose[4]), tilt(0.12))
    SIDES.forEach(({ out, arm, leg }, i) => {
      // Os pés ficam onde estavam, um pouco abertos; o calcanhar de trás sai do chão.
      const [, calf, ...foot] = leg, ankle = feet[i].clone().add(v(out * 0.05, out < 0 ? 0.05 : 0, out < 0 ? 0.16 : -0.12)), flat = foot.map((b) => pose[b].clone())
      reach(pose, leg, legs[i], ankle, v(out * 0.35, 0.2, -1))
      const now = legs[i][2].clone().applyMatrix4(pose[foot[0]])
      foot.forEach((b, k) => { pose[b].copy(flat[k]).premultiply(new THREE.Matrix4().makeTranslation(now.clone().sub(legs[i][2].clone().applyMatrix4(flat[0])))) })
      const knee = legs[i][1].clone().applyMatrix4(pose[calf])
      const hand = out > 0 ? v(0.05 + 0.025 * Math.cos(round), 0.72 + 0.02 * Math.sin(round), -0.5 - 0.045 * Math.sin(round)) : knee.add(v(0.02, 0.07, 0.03))
      reach(pose, arm.slice(1), arms[i], hand, v(out * 0.8, -0.5, 0.4))
    })
    return pose
  })
}

function texture(all: Pose[], { image: { width, height } }: THREE.DataTexture): THREE.DataTexture {
  const data = Uint16Array.from(all.flatMap((pose) => pose.flatMap(({ elements: e }) => [0, 4, 8, 12, 1, 5, 9, 13, 2, 6, 10, 14].map((k) => THREE.DataUtils.toHalfFloat(e[k])))))
  const t = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.HalfFloatType)
  t.magFilter = t.minFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

const MAKE = { carregando: carrying, afagando: petting }
export type Postura = keyof typeof MAKE

/** Troca os movimentos guardados do Davi pelos de outra postura. Cada uma é feita na primeira vez que faz falta. */
export class Posturas {
  private motion = { value: null as THREE.DataTexture | null }
  private usual: THREE.DataTexture | null = null
  private made: Partial<Record<Postura, THREE.DataTexture>> = {}

  constructor(davi: Davi, player: Player) {
    void davi.loaded.then(() => {
      // A textura dos movimentos é uma só para o corpo e para a sombra: basta trocá-la.
      const { material, customDepthMaterial } = player.body.children.find((o) => o instanceof THREE.InstancedMesh) as THREE.InstancedMesh<THREE.BufferGeometry, THREE.Material>
      for (const m of [material, customDepthMaterial!]) {
        const before = m.onBeforeCompile
        m.onBeforeCompile = (shader, renderer) => {
          before.call(m, shader, renderer)
          this.motion.value ??= this.usual = shader.uniforms.uMotion.value
          shader.uniforms.uMotion = this.motion
        }
        m.needsUpdate = true
      }
    }, () => {})
  }

  /** null: a de sempre. */
  set(kind: Postura | null) {
    const { usual } = this
    if (usual) this.motion.value = kind ? this.made[kind] ??= texture(MAKE[kind](poses(usual)), usual) : usual
  }
}
