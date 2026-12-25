import * as THREE from 'three'
import { type Sight, Slots } from '../actors.ts'
import { type Person, STRIDE } from '../crowd.ts'
import { ground } from '../relief.ts'
import { carga } from '../baixados.ts'
import type { Player } from '../player.ts'
import { type Body, Gait, moment, pace, read } from './ler.ts'

/** Pedestres detalhados e o Davi, quem joga: modelos e movimentos da Microsoft Rocketbox (MIT, LICENSE.txt), preparados por tools/pessoas.mjs. Os arquivos chegam pela carga, depois do começo do mapa. */
export const GENTE = ['ana', 'fabio', 'bia', 'gil', 'carla', 'helio', 'dora', 'ivo', 'elisa', 'jorge']

/** Vez na fila da carga: depois da cidade em volta e do mapa da tela. */
const AFTER = 700

/** Até onde vai cada versão e a sombra, em metros. No celular as leves entram mais cedo. */
const VIEW = { fine: 11, middle: 32, shadow: 65, last: 400 }, VIEW_LIGHT = { ...VIEW, fine: 6, middle: 20 }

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

function motionTexture({ motion, bones, frames }: Body): THREE.DataTexture {
  const half = Uint16Array.from(motion, (v) => THREE.DataUtils.toHalfFloat(v))
  const t = new THREE.DataTexture(half, bones * 3, frames, THREE.RGBAFormat, THREE.HalfFloatType)
  // Entre dois quadros a própria placa interpola.
  t.magFilter = t.minFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

interface Model { body: Body; levels: Slots[]; shadow: Slots | null; depth: THREE.Material }

/** rank: vez na fila da carga; o Davi vem logo, e os pedestres, depois das ruas em volta. */
async function load(id: string, count: number, shadow: boolean, rank?: number): Promise<Model> {
  const [file, map] = await Promise.all([carga().bytes(`gente/${id}`, rank), carga().ready(`rosto/${id}`, rank).then(() => new THREE.TextureLoader().loadAsync(carga().url(`rosto/${id}`)))])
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
  const depth = moving(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }), motion, false)
  return {
    body, depth, levels: body.levels.map((_, level) => new Slots(shape(level), material, count, { aStep: 3 })),
    shadow: shadow ? new Slots(shape(body.levels.length - 1), depth, count, { aStep: 3 }, depth) : null,
  }
}

/** Desenha as pessoas detalhadas; a de número i usa o modelo i de GENTE. Cada modelo aparece quando termina de carregar. */
export class DetailedView {
  readonly group = new THREE.Group()
  /** Termina quando todos os modelos carregaram, ou falha com o primeiro que não carregar. */
  readonly loaded: Promise<unknown>
  private models: (Model | undefined)[] = []
  private reach

  /** paced: avisa a velocidade natural de cada modelo, para a pessoa andar no ritmo do seu passo. */
  constructor(count: number, light: boolean, paced: (model: number, pace: number) => void) {
    this.reach = light ? VIEW_LIGHT : VIEW
    this.loaded = Promise.all(GENTE.map(async (id, i) => {
      const model = this.models[i] = await load(id, Math.ceil(count / GENTE.length), !light, AFTER)
      for (const s of [...model.levels, model.shadow]) if (s) this.group.add(s.mesh)
      paced(i, pace(model.body.clips.walk))
    }))
    this.loaded.catch((e) => console.error('Pedestre detalhado não carregou:', e))
  }

  update(people: Person[], sight: Sight, clock: number) {
    const { fine, middle, shadow, last } = this.reach
    this.models.forEach((model, m) => {
      if (!model) return
      const all = [...model.levels, model.shadow]
      for (const s of all) s?.begin()
      for (let i = m; i < people.length; i += GENTE.length) {
        const p = people[i], floor = p.z ?? ground(p.x, p.y), away = sight.to(p.x, floor + 0.9, -p.y, 2.6)
        if (away > last) continue
        const step = moment(model.body, p.phase / STRIDE, p.speed, clock + i * 1.7)
        const put = (s: Slots) => s.extra[0].setXYZ(s.add(p.x, floor + 0.09, -p.y, p.heading, p.size), ...step)
        put(model.levels[away < fine ? 0 : away < middle ? 1 : 2])
        if (model.shadow && away < shadow) put(model.shadow)
      }
      for (const s of all) s?.end()
    })
  }
}

/** O corpo do Davi, dentro do grupo que o jogo já move (player.body). */
export class Davi {
  readonly loaded: Promise<unknown>
  private model?: Model
  private gait?: Gait

  constructor(private player: Player) {
    this.loaded = load('davi', 1, false).then((model) => {
      const [near] = model.levels, { mesh } = near
      this.model = model
      this.gait = new Gait(model.body.clips as Required<Body['clips']>)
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
