import * as THREE from 'three'
import data from './map/longe.json'
import { lookOf } from './buildings.ts'
import { layer } from './facades.ts'
import { crownShape, hip, matrix, plan, roofMaterial, type Spot, unitBox, wallMaterial } from './outskirts.ts'
import { type Lite, liteSpots, liteMaterial } from './overpass.ts'
import { taken } from './places/index.ts'
import { footing, height } from './relief.ts'
import { once } from './shared.ts'
import { corner, SIZE } from './tiles.ts'
import type { Fix } from './types.ts'

/** Quadrados por lado em cada malha: menos malhas, menos ordens de desenho. */
const SPAN = 3

/** looks: aparência corrigida à mão, pela ordem da caixa. */
type Far = Record<string, { boxes: number[]; trees: number[]; looks?: Record<string, Fix>; decks?: Lite[] }>
interface Sheet { mesh: THREE.InstancedMesh; tiles: Map<string, Spot[]>; stale: boolean }

/** Caixas com a mesma cor, fachada e altura dos prédios de verdade, e copas simples. */
function spots({ boxes, trees, looks, decks }: Far[string]): Spot[][] {
  const blocks: Spot[] = [], roofs: Spot[] = [], crowns: Spot[] = []
  for (let i = 0; i < boxes.length; i += 8) {
    if (taken([boxes[i], boxes[i + 1]])) continue
    const [x, y, w, d, degrees, h, luck, plain] = boxes.slice(i, i + 8)
    const { floors, style, color } = lookOf(luck, h, [x, y], looks?.[i / 8]), angle = (degrees * Math.PI) / 180
    const { base, low } = footing(plan(x, y, angle, w, d)), foot = Math.min(base - 3, low - 1)
    blocks.push({ at: matrix(x, y, foot, angle, w, base + h - foot, d), tint: color, look: [layer(style.upper[0]), layer(style.upper[1]), (luck % 97) / 97, style.period] })
    if (plain && (style.roof === 'telha' || (floors <= 4 && style.roof === 'platibanda'))) {
      const long = w >= d, [a, b] = long ? [w, d] : [d, w], eave = style.roof === 'telha' ? 1.1 : -0.4
      roofs.push({ at: matrix(x, y, base + h - 0.05, long ? angle : angle + Math.PI / 2, a + eave, Math.min(4.5, b * (style.roof === 'telha' ? 0.27 : 0.15)), b + eave), tint: [0xffffff, 0xf0ded2, 0xe2cfc6][luck % 3] })
    }
  }
  for (let i = 0; i < trees.length; i += 2) {
    const [x, y] = [trees[i], trees[i + 1]], id = Math.abs(x * 7 + y * 13), s = 2.1 + (id % 5) * 0.15
    crowns.push({ at: matrix(x, y, height(x, y) + 3.2, id, s, s, s), tint: [0x7faa50, 0x6b9a4c, 0x94ad55, 0x5f8e4c][id % 4] })
  }
  return [blocks, roofs, crowns, (decks ?? []).flatMap(liteSpots)]
}

/** Versão leve da cidade: aparece onde o quadrado completo não está montado. */
export class FarCity {
  readonly group = new THREE.Group()
  private sheets: Sheet[] = []
  private hidden = new Set<string>()

  constructor(light: boolean) {
    const shapes = [unitBox(), hip(), crownShape(1), new THREE.BoxGeometry()]
    const materials = [wallMaterial(light), roofMaterial(1), once('copas ao longe', () => new THREE.MeshLambertMaterial({ vertexColors: true })), liteMaterial()]
    const cells = new Map<string, Map<string, Spot[]>[]>()
    for (const [key, value] of Object.entries(data as unknown as Far)) {
      const [x, y] = corner(key), cell = `${Math.floor(x / SIZE / SPAN)}_${Math.floor(y / SIZE / SPAN)}`
      if (!cells.has(cell)) cells.set(cell, shapes.map(() => new Map()))
      spots(value).forEach((list, i) => list.length && cells.get(cell)![i].set(key, list))
    }
    for (const kinds of cells.values()) kinds.forEach((tiles, i) => {
      const total = [...tiles.values()].reduce((n, list) => n + list.length, 0)
      if (!total) return
      const shape = i ? shapes[i] : shapes[i].clone()
      if (!i) shape.setAttribute('aLook', new THREE.InstancedBufferAttribute(new Float32Array(total * 4), 4))
      const mesh = new THREE.InstancedMesh(shape, materials[i], total)
      mesh.setColorAt(0, new THREE.Color())
      mesh.receiveShadow = true
      const sheet = { mesh, tiles, stale: false }
      this.fill(sheet)
      mesh.computeBoundingSphere() // com tudo dentro: vale para qualquer parte
      this.sheets.push(sheet)
      this.group.add(mesh)
    })
  }

  private fill({ mesh, tiles }: Sheet) {
    const look = mesh.geometry.getAttribute('aLook') as THREE.InstancedBufferAttribute | undefined, color = new THREE.Color()
    let n = 0
    for (const [key, list] of tiles) if (!this.hidden.has(key)) for (const spot of list) {
      mesh.setMatrixAt(n, spot.at)
      mesh.setColorAt(n, color.set(spot.tint))
      look?.set(spot.look!, n * 4)
      n++
    }
    mesh.count = n
    mesh.visible = n > 0
    mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = true
    if (look) look.needsUpdate = true
  }

  /** Esconde a versão leve de um quadrado enquanto a completa está em cena. */
  toggle(key: string, shown: boolean) {
    if (shown) this.hidden.delete(key)
    else this.hidden.add(key)
    for (const sheet of this.sheets) if (sheet.tiles.has(key)) sheet.stale = true
  }

  update() {
    for (const sheet of this.sheets) if (sheet.stale) {
      this.fill(sheet)
      sheet.stale = false
    }
  }

  cast(on: boolean) { for (const { mesh } of this.sheets) mesh.castShadow = on }
}
