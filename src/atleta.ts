import * as THREE from 'three'
import { carga } from './baixados.ts'
import { STRIDE } from './crowd.ts'
import type { Figure } from './pessoas/elenco.ts'
import { type Body, Habit, read } from './pessoas/ler.ts'
import { ground } from './relief.ts'

/** Até onde se desenha, em metros, e a vez na fila da carga: a das outras pessoas. */
const LAST = 300, AFTER = 700

/** O corpo com a corrida do Davi no lugar do passo. O esqueleto de todos os homens adultos da biblioteca é um só. */
function running(body: Body, { clips: { run }, motion, bones }: Body): Body {
  const all = new Float32Array(body.motion.length + run!.frames * bones * 12)
  all.set(body.motion)
  all.set(motion.subarray(run!.from * bones * 12, (run!.from + run!.frames) * bones * 12), body.motion.length)
  return { ...body, motion: all, clips: { ...body.clips, walk: { ...run!, from: body.frames } } }
}

/** Alguém das missões que corre de verdade. Sai do desenho comum das pessoas, que só têm o passo. */
export class Atleta {
  readonly mesh = new THREE.SkinnedMesh()
  readonly loaded: Promise<unknown>
  private body?: Body
  private habit = new Habit()
  private clock = 0
  private figure: Figure

  constructor(figure: Figure, light: boolean) {
    this.figure = figure
    this.mesh.visible = false
    this.loaded = this.load(light)
    this.loaded.catch((e) => console.error('Uma pessoa não carregou:', e))
  }

  private async load(light: boolean) {
    const { who } = this.figure, face = `rosto/${who}`
    const [own, davi, map] = await Promise.all([carga().bytes(`gente/${who}`, AFTER), carga().bytes('gente/davi', AFTER), carga().ready(face, AFTER).then(() => new THREE.TextureLoader().loadAsync(carga().url(face)))])
    const body = running(read(own), read(davi)), { mesh } = this, geometry = new THREE.BufferGeometry()
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 4
    // Três ossos por vértice; a placa espera quatro.
    const four = (from: Uint8Array) => Uint8Array.from({ length: body.vertices * 4 }, (_, i) => i % 4 < 3 ? from[(i >> 2) * 3 + i % 4] : 0)
    geometry.setAttribute('position', new THREE.BufferAttribute(body.position, 3))
    geometry.setAttribute('normal', new THREE.BufferAttribute(body.normal, 3, true))
    geometry.setAttribute('uv', new THREE.BufferAttribute(body.uv, 2, true))
    geometry.setAttribute('skinIndex', new THREE.BufferAttribute(four(body.bone), 4))
    geometry.setAttribute('skinWeight', new THREE.BufferAttribute(four(body.weight), 4, true))
    mesh.geometry = geometry.setIndex(new THREE.BufferAttribute(body.levels[0], 1))
    mesh.material = new THREE.MeshLambertMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide })
    mesh.castShadow = !light
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.4)
    // As matrizes já vêm prontas do arquivo, em relação ao corpo.
    mesh.bindMode = THREE.DetachedBindMode
    const bones = Array.from({ length: body.bones }, () => new THREE.Bone())
    mesh.bind(new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4())), new THREE.Matrix4())
    this.body = body
  }

  /** Uma vez por quadro. x, y: quem joga. */
  update(dt: number, x: number, y: number) {
    const { body, figure: f, mesh } = this
    this.clock += dt
    if (!body || !(mesh.visible = Math.hypot(f.x - x, f.y - y) < (f.far ?? LAST))) return
    mesh.position.set(f.x, (f.z ?? ground(f.x, f.y)) + 0.09, -f.y)
    mesh.rotation.y = -f.heading
    const [a, b, part] = this.habit.update(body, f.move, f.phase / STRIDE, f.speed, this.clock, dt), { motion } = body
    for (const [n, bone] of mesh.skeleton.bones.entries()) {
      const to = bone.matrixWorld.elements
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
        const at = (n * 3 + r) * 4 + c
        const pose = (frame: number) => { const k = Math.floor(frame), t = frame - k, i = k * body.bones * 12 + at; return t ? motion[i] * (1 - t) + motion[i + body.bones * 12] * t : motion[i] }
        to[c * 4 + r] = pose(a) * part + pose(b) * (1 - part)
      }
    }
  }
}
