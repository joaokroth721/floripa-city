import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { landmark } from '../landmarks.ts'
import { Patch } from '../street.ts'
import { type Focus, SLACK } from '../tiles.ts'
import type { Place } from './index.ts'

/** Além desta distância, em metros, um detalhe de um metro ocupa cerca de um ponto da tela. */
export const REACH = 800
/** Até onde se vê o miolo de um lugar pelas portas. */
const INDOOR = 85
const TINY = 1, SMALL = 5

/** Versão simples: sem as peças miúdas, com as pequenas trocadas por caixas da mesma cor e as grandes iguais. */
export function plain(mesh: THREE.Mesh): THREE.Mesh {
  const { geometry } = mesh, sizes = geometry.userData.parts as number[]
  const position = geometry.getAttribute('position').array, color = geometry.getAttribute('color').array, normal = geometry.getAttribute('normal').array
  const box = new THREE.Box3(), size = new THREE.Vector3(), mid = new THREE.Vector3(), kept: THREE.BufferGeometry[] = []
  let at = 0
  for (const count of sizes) {
    const from = at * 3, to = (at += count) * 3
    box.setFromArray(position.slice(from, to))
    const reach = box.getSize(size).length()
    if (reach < TINY) continue
    const small = reach < SMALL && count > 36, g = small ? new THREE.BoxGeometry(...size.toArray()).toNonIndexed() : new THREE.BufferGeometry()
    if (small) {
      g.translate(...box.getCenter(mid).toArray()).deleteAttribute('uv')
      g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: 108 }, (_, i) => color[from + (i % 3)]), 3))
    } else for (const [name, all] of [['position', position], ['normal', normal], ['color', color]] as const)
      g.setAttribute(name, new THREE.Float32BufferAttribute(all.slice(from, to), 3))
    kept.push(g)
  }
  const far = new THREE.Mesh(mergeGeometries(kept), mesh.material)
  far.castShadow = far.receiveShadow = true
  return far
}

interface Model { place: Place; full: THREE.Object3D; far: THREE.Object3D }

function make(place: Place, street: Patch): Model | null {
  const full = landmark(place, street)
  if (!full) return null
  const far = new THREE.Group(), meshes: THREE.Mesh[] = []
  full.traverse((o) => { if (o instanceof THREE.Mesh && !o.userData.indoor) meshes.push(o) })
  far.add(...meshes.map(plain))
  far.position.copy(full.position)
  far.quaternion.copy(full.quaternion)
  far.visible = false
  return { place, full, far }
}

/** Os marcos em cena: completos perto de quem joga e simples de longe, quando a placa de vídeo esquece o modelo completo. */
export class Landmarks {
  readonly group = new THREE.Group()
  private models: Model[] = []
  /** O que só se vê de dentro. */
  private rooms: { place: Place; room: THREE.Object3D }[] = []

  /** street recebe os corpos dos modelos, que ficam sempre. */
  constructor(places: Place[], street: Patch) {
    for (const place of places) {
      const model = make(place, street)
      if (!model) continue
      this.models.push(model)
      this.group.add(model.full, model.far)
      this.enter(model)
    }
  }

  private enter({ place, full }: Model) { full.traverse((o) => { if (o.userData.room) this.rooms.push({ place, room: o }) }) }

  /** Muda a altura de um marco, para o editor mostrar. Os corpos na rua são os de antes. changed: o que entrou (true) e o que saiu. */
  resize(name: string, h: number, changed: (o: THREE.Object3D, entered: boolean) => void) {
    const i = this.models.findIndex(({ place }) => place.name === name), old = this.models[i], building = old?.place.building
    const next = building && make({ ...old.place, building: { ...building, h } }, new Patch())
    if (!next) return
    for (const [o, was] of [[next.full, old.full], [next.far, old.far]]) {
      o.visible = was.visible
      changed(was, false)
      was.removeFromParent()
      was.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose() })
      this.group.add(o)
      changed(o, true)
    }
    this.models[i] = next
    this.rooms = this.rooms.filter(({ place }) => place !== old.place)
    this.enter(next)
  }

  /** Pontos em volta dos quais tudo precisa estar completo: quem joga e, na abertura, o voo. */
  focus(points: Pick<Focus, 'x' | 'y'>[]) {
    for (const { place: { at }, full, far } of this.models) {
      const d = Math.min(...points.map(({ x, y }) => Math.hypot(x - at[0], y - at[1])))
      // A folga evita trocar sem parar na divisa.
      const near = d < (full.visible ? REACH + SLACK : REACH)
      if (near === full.visible) continue
      full.visible = near
      far.visible = !near
      ;(near ? far : full).traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose() })
    }
  }

  /** De fora e de longe, o miolo dos lugares não é desenhado. */
  view(eye: THREE.Vector3) {
    for (const { place: { at }, room } of this.rooms) room.visible = Math.hypot(eye.x - at[0], -eye.z - at[1]) < INDOOR
  }

  info() { return Object.fromEntries(this.models.map(({ place, full }) => [place.id, full.visible ? 'completo' : 'simples'])) }
}
