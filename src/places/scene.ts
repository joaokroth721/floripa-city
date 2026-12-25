import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { SHADOW } from '../chunks.ts'
import { landmark } from '../landmarks.ts'
import { reveal, tiered } from '../miudezas.ts'
import { Patch } from '../street.ts'
import { type Focus, SLACK } from '../tiles.ts'
import type { Place } from './index.ts'

/** Além desta distância, em metros, um detalhe de um metro ocupa cerca de um ponto da tela. */
export const REACH = 800
/** Até onde se vê o miolo de um lugar pelas portas. */
const INDOOR = 85
const TINY = 1, SMALL = 5
/** A partir daqui o marco é a versão do meio: sem as peças de até MID_TINY e com as de até MID_SMALL trocadas por caixas. De perto, é dela que vem a sombra. */
const MID = 240, MID_TINY = 0.95, MID_SMALL = 3
/** De fora, pelas portas, só se nota o miolo miúdo de quem está bem perto. */
const PEEK = 0.3

/** Versão simples: sem as peças miúdas, com as pequenas trocadas por caixas da mesma cor e as grandes iguais. */
export function plain(mesh: THREE.Mesh, tiny = TINY, most = SMALL): THREE.Mesh {
  const { geometry } = mesh, sizes = geometry.userData.parts as number[]
  const position = geometry.getAttribute('position').array, color = geometry.getAttribute('color').array, normal = geometry.getAttribute('normal').array
  const box = new THREE.Box3(), size = new THREE.Vector3(), mid = new THREE.Vector3(), kept: THREE.BufferGeometry[] = []
  let at = 0
  for (const count of sizes) {
    const from = at * 3, to = (at += count) * 3
    box.setFromArray(position.slice(from, to))
    const reach = box.getSize(size).length()
    if (reach < tiny) continue
    const small = reach < most && count > 36, g = small ? new THREE.BoxGeometry(...size.toArray()).toNonIndexed() : new THREE.BufferGeometry()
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

interface Room { place: Place; room: THREE.Object3D; parts: THREE.Mesh[] }
/** shell: os blocos de perto; mid: a versão do meio; rooms: o que só se vê de dentro. */
interface Model { place: Place; full: THREE.Object3D; far: THREE.Object3D; mid: THREE.Mesh[]; shell: THREE.Mesh[]; rooms: Room[] }

function make(place: Place, street: Patch): Model | null {
  let full = landmark(place, street)
  if (!full) return null
  const far = new THREE.Group(), meshes: THREE.Mesh[] = [], whole = (o: THREE.Object3D) => !!o.userData.whole
  full.traverse((o) => { if (o instanceof THREE.Mesh && !o.userData.indoor && !whole(o)) meshes.push(o) })
  if (meshes.length) far.add(...meshes.map((m) => plain(m)))
  far.position.copy(full.position)
  far.quaternion.copy(full.quaternion)
  far.visible = false
  // Depois de feita a versão de longe, as malhas dão lugar a blocos em que as peças miúdas somem primeiro.
  const list: THREE.Mesh[] = [], mid = meshes.map((m) => plain(m, MID_TINY, MID_SMALL))
  mid.forEach((m, i) => { m.castShadow = meshes[i].castShadow })
  full.traverse((o) => { if (o instanceof THREE.Mesh && o.geometry.userData.parts && !whole(o)) list.push(o) })
  for (const mesh of list) {
    const { parent } = mesh, blocks = tiered(mesh, mesh.userData.indoor ? 45 : 60)
    if (mesh === full) full = blocks
    else parent!.remove(mesh), parent!.add(blocks)
  }
  const shell: THREE.Mesh[] = [], rooms: Room[] = []
  full.traverse((o) => { if (!whole(o)) o.castShadow = false })
  const sort = (o: THREE.Object3D, into: THREE.Mesh[]) => {
    if (o.userData.room) rooms.push({ place, room: o, parts: into = [] })
    else if (o instanceof THREE.Mesh && o.geometry.boundingSphere) into.push(o)
    for (const child of o.children) sort(child, into)
  }
  sort(full, shell)
  if (mid.length) full.add(...mid)
  return { place, full, far, mid, shell, rooms }
}

/** Os marcos em cena: completos perto de quem joga e simples de longe, quando a placa de vídeo esquece o modelo completo. */
export class Landmarks {
  readonly group = new THREE.Group()
  private models: Model[] = []
  /** O que só se vê de dentro. */
  private rooms: Room[] = []

  /** street recebe os corpos dos modelos, que ficam sempre. */
  constructor(places: Place[], street: Patch) {
    for (const place of places) {
      const model = make(place, street)
      if (!model) continue
      this.models.push(model)
      this.rooms.push(...model.rooms)
      this.group.add(model.full, model.far)
    }
  }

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
    this.rooms = [...this.rooms.filter(({ place }) => place !== old.place), ...next.rooms]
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

  /** De longe somem as peças miúdas; o miolo dos lugares só é desenhado de perto e, por inteiro, só para quem está dentro. */
  view(eye: THREE.Vector3, reach = 1) {
    for (const { place: { at }, full, mid, shell } of this.models) if (full.visible) {
      const away = Math.hypot(eye.x - at[0], -eye.z - at[1]) > MID * reach
      if (away) for (const part of shell) part.visible = false
      else reveal(shell, full.worldToLocal(here.copy(eye)), reach)
      for (const m of mid) m.layers.set(away ? 0 : SHADOW)
    }
    for (const { place: { at }, room, parts } of this.rooms) {
      room.visible = Math.hypot(eye.x - at[0], -eye.z - at[1]) < INDOOR
      if (!room.visible) continue
      reveal(parts, room.worldToLocal(here.copy(eye)), inside(room, eye) ? reach : reach * PEEK)
    }
  }

  /** Quem vê está dentro de um lugar? */
  indoors(eye: THREE.Vector3): boolean { return this.rooms.some(({ room }) => inside(room, eye)) }

  info() { return Object.fromEntries(this.models.map(({ place, full }) => [place.id, full.visible ? 'completo' : 'simples'])) }
}

const here = new THREE.Vector3(), spot = new THREE.Vector3()
const inside = (room: THREE.Object3D, eye: THREE.Vector3) => {
  room.worldToLocal(spot.copy(eye))
  return (room.userData.inside as THREE.Box3[]).some((b) => b.containsPoint(spot))
}
