import * as THREE from 'three'
import { type Sight, Slots } from '../actors.ts'
import { STRIDE } from '../crowd.ts'
import { ground } from '../relief.ts'
import type { Player } from '../player.ts'
import { type Figure, GENTE } from './elenco.ts'
import { BACK, type Body, Gait, Habit, read, SEAT } from './ler.ts'

/** Toda a gente da cidade e o Davi, quem joga: modelos e movimentos da Microsoft Rocketbox (MIT, LICENSE.txt), preparados por tools/pessoas.mjs. */
const FILES = import.meta.glob<string>('./*.bin', { query: '?url', import: 'default', eager: true })
const SHEETS = import.meta.glob<string>('./*.webp', { query: '?url', import: 'default', eager: true })
/** Cores que tingem a roupa, para dois do mesmo modelo não parecerem gêmeos. */
const TINTS = [[1, 1, 1], [0.7, 0.84, 1.12], [1.14, 0.84, 0.7], [0.76, 1.04, 0.82], [0.62, 0.62, 0.7], [1.12, 1.06, 0.76], [0.98, 0.74, 0.96]]

/** Até onde vai cada versão e a sombra, em metros. No celular as leves entram mais cedo. */
const VIEW = { fine: 11, middle: 32, shadow: 65, last: 300 }, VIEW_LIGHT = { ...VIEW, fine: 6, middle: 20 }

const SKIN = /* glsl */`
  attribute vec3 aBone, aWeight, aStep; uniform sampler2D uMotion;
  mat4 bone(float n, float frame) {
    vec2 size = vec2(textureSize(uMotion, 0));
    float y = (frame + 0.5) / size.y;
    return mat4(texture2D(uMotion, vec2((n * 3.0 + 0.5) / size.x, y)), texture2D(uMotion, vec2((n * 3.0 + 1.5) / size.x, y)), texture2D(uMotion, vec2((n * 3.0 + 2.5) / size.x, y)), vec4(0.0, 0.0, 0.0, 1.0));
  }
  mat4 pose(float frame) { return bone(aBone.x, frame) * aWeight.x + bone(aBone.y, frame) * aWeight.y + bone(aBone.z, frame) * aWeight.z; }
  // Passo e descanso misturados; as linhas da matriz estão nas colunas, por isso o vetor vem antes.
  mat4 body() { return aStep.z > 0.99 ? pose(aStep.x) : aStep.z < 0.01 ? pose(aStep.y) : pose(aStep.y) * (1.0 - aStep.z) + pose(aStep.x) * aStep.z; }`

function moving<T extends THREE.Material>(material: T, motion: THREE.Texture, lit: boolean): T {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uMotion = { value: motion }
    shader.vertexShader = `${SKIN}\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', `${lit ? '' : 'mat4 now = body();'}\nvec3 transformed = (vec4(position, 1.0) * now).xyz;`)
    if (lit) shader.vertexShader = shader.vertexShader
      .replace('#include <beginnormal_vertex>', 'mat4 now = body();\nvec3 objectNormal = (vec4(normal, 0.0) * now).xyz;')
  }
  return material
}

/** Tinge a roupa; a pele e o cabelo ficam como são. A folha guarda em 0,8 de transparência a pele que está entre as roupas. */
function dyed(material: THREE.Material) {
  const before = material.onBeforeCompile
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer)
    shader.vertexShader = `attribute vec3 aTint; varying vec3 vTint;\n${shader.vertexShader}`.replace('#include <uv_vertex>', '#include <uv_vertex>\nvTint = aTint;')
    shader.fragmentShader = `varying vec3 vTint;\n${shader.fragmentShader}`
      .replace('#include <map_fragment>', '#include <map_fragment>\nif (vMapUv.x < 0.6667) diffuseColor.rgb *= mix(vec3(1.0), vTint, smoothstep(0.84, 0.96, diffuseColor.a));')
  }
  return material
}

function motionTexture({ motion, bones, frames }: Body): THREE.DataTexture {
  const half = Uint16Array.from(motion, (v) => THREE.DataUtils.toHalfFloat(v))
  const t = new THREE.DataTexture(half, bones * 3, frames, THREE.RGBAFormat, THREE.HalfFloatType)
  // Entre dois quadros a própria placa interpola.
  t.magFilter = t.minFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

interface Model { body: Body; levels: Slots[]; shadow: Slots | null; depth: THREE.Material }

/** Conteúdo de um arquivo. Embutido no HTML ele já está na mão: páginas publicadas proíbem fetch até disso. */
async function bytes(url: string): Promise<ArrayBuffer> {
  const [, inside] = url.match(/^data:[^,]*;base64,(.*)$/s) ?? []
  return inside === undefined ? (await fetch(url)).arrayBuffer() : Uint8Array.from(atob(inside), (c) => c.charCodeAt(0)).buffer
}

/** tinted: a roupa muda de cor de uma pessoa para outra. */
async function load(id: string, count: number, shadow: boolean, tinted: boolean): Promise<Model> {
  const [file, map] = await Promise.all([bytes(FILES[`./${id}.bin`]), new THREE.TextureLoader().loadAsync(SHEETS[`./${id}.webp`])])
  const body = read(file), motion = motionTexture(body)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  const shared = {
    position: new THREE.BufferAttribute(body.position, 3), normal: new THREE.BufferAttribute(body.normal, 3, true), uv: new THREE.BufferAttribute(body.uv, 2, true),
    aBone: new THREE.BufferAttribute(body.bone, 3), aWeight: new THREE.BufferAttribute(body.weight, 3, true),
  }
  const shape = (level: number) => {
    const g = new THREE.BufferGeometry()
    for (const [name, a] of Object.entries(shared)) g.setAttribute(name, a)
    return g.setIndex(new THREE.BufferAttribute(body.levels[level], 1))
  }
  // Mechas de cabelo são recortadas na textura e têm um lado só.
  const material = moving(new THREE.MeshLambertMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide }), motion, true)
  if (tinted) dyed(material)
  const extra = { aStep: 3, ...(tinted && { aTint: 3 }) }, depth = moving(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }), motion, false)
  return {
    body, depth, levels: body.levels.map((_, level) => new Slots(shape(level), material, count, extra)),
    shadow: shadow ? new Slots(shape(body.levels.length - 1), depth, count, { aStep: 3 }, depth) : null,
  }
}

/** Desenha as pessoas. Cada modelo aparece quando termina de carregar. */
export class PeopleView {
  readonly group = new THREE.Group()
  /** Termina quando todos os modelos carregaram, ou falha com o primeiro que não carregar. */
  readonly loaded: Promise<unknown>
  private sets: { people: { figure: Figure; habit: Habit; tint: number[]; shift: number }[]; model?: Model; warm?: boolean }[]
  private reach
  private clock = 0
  private light: boolean

  constructor(people: Figure[], light: boolean) {
    this.light = light
    this.reach = light ? VIEW_LIGHT : VIEW
    const used = GENTE.map((id) => ({ id, people: people.filter((p) => p.who === id) })).filter((s) => s.people.length)
    this.sets = used.map((s) => ({ people: s.people.map((figure, i) => ({ figure, habit: new Habit(), tint: TINTS[i % TINTS.length], shift: i * 1.7 })) }))
    this.loaded = Promise.all(used.map(async ({ id, people }, i) => {
      const model = this.sets[i].model = await load(id, people.length, !this.light, true)
      for (const s of [...model.levels, model.shadow]) if (s) this.group.add(s.mesh)
    }))
    this.loaded.catch((e) => console.error('Uma pessoa não carregou:', e))
  }

  /** dt: segundos desde o último desenho. */
  update(dt: number, sight: Sight) {
    const { fine, middle, shadow, last } = this.reach
    this.clock += dt
    for (const set of this.sets) {
      const { people, model } = set
      if (!model) continue
      const all = [...model.levels, model.shadow]
      for (const s of all) s?.begin()
      for (const { figure: p, habit, tint, shift } of people) {
        let floor = p.z ?? ground(p.x, p.y), x = p.x, y = p.y
        const away = sight.to(x, floor + 0.9, -y, 2.6)
        if (away > Math.min(last, p.far ?? last)) continue
        const step = habit.update(model.body, p.seat ? 'sentado' : p.move === 'sentado' ? 'parado' : p.move, p.phase / STRIDE, p.speed, this.clock + shift, dt)
        if (p.seat) {
          floor += p.seat - SEAT
          x -= Math.sin(p.heading) * BACK
          y -= Math.cos(p.heading) * BACK
        }
        const put = (s: Slots) => { const i = s.add(x, floor + 0.09, -y, p.heading, p.size); s.extra[0].setXYZ(i, ...step); return i }
        const near = model.levels[away < fine ? 0 : away < middle ? 1 : 2]
        near.extra[1].setXYZ(put(near), tint[0], tint[1], tint[2])
        if (model.shadow && away < shadow) put(model.shadow)
      }
      for (const s of all) s?.end()
      // No primeiro quadro tudo vai para a placa de vídeo, mesmo sem ninguém à vista: depois não há tranco quando alguém aparece.
      if (!set.warm) for (const s of all) if (s) s.mesh.visible = true
      set.warm = true
    }
  }
}

/** O corpo do Davi, dentro do grupo que o jogo já move (player.body). */
export class Davi {
  readonly loaded: Promise<unknown>
  private model?: Model
  private gait?: Gait

  constructor(private player: Player) {
    this.loaded = load('davi', 1, false, false).then((model) => {
      const [near] = model.levels, { mesh } = near
      this.model = model
      this.gait = new Gait(model.body.clips)
      mesh.castShadow = mesh.receiveShadow = true
      mesh.customDepthMaterial = model.depth
      near.begin(); near.add(0, 0, 0, 0, 1); near.end()
      player.body.add(mesh)
    })
    this.loaded.catch((e) => console.error('O personagem não carregou:', e))
  }

  update(dt: number) {
    if (!this.model) return
    const [step] = this.model.levels[0].extra
    step.setXYZ(0, ...this.gait!.update(dt, this.player.stance))
    step.needsUpdate = true
  }
}
