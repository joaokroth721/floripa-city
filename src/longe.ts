import * as THREE from 'three'
import { lookOf } from './buildings.ts'
import { carga } from './baixados.ts'
import type { Wish } from './carga.ts'
import { Dissolve, dissolving } from './dissolver.ts'
import { LONGER } from './kits.ts'
import { crownShape, faces, hip, makeWall, matrix, plan, roofMaterial, unitBox, wallMaterial } from './outskirts.ts'
import { type Lite, liteMaterial, liteSpots } from './overpass.ts'
import { taken } from './places/index.ts'
import { footing, height } from './relief.ts'
import { once } from './shared.ts'
import { distance, type Focus, group, LEAN, SHADE, SIZE, SLACK } from './tiles.ts'
import type { Fix } from './types.ts'

/** Um quadrado na versão leve. looks: aparência corrigida à mão, pela ordem da caixa. feet: térreo e chão mais baixo de cada caixa. */
export interface Light { boxes: number[]; trees: number[]; looks?: Record<string, Fix>; feet?: number[]; decks?: Lite[] }
export type Far = Record<string, Light>
/** Peças iguais prontas para a placa de vídeo. */
export interface Part { n: number; at: Float32Array; tint: Float32Array; look?: Float32Array }
/** Caixas, telhados, copas e viadutos, nesta ordem. */
type Parts = (Part | null)[]
interface Sheet { mesh: THREE.InstancedMesh; kind: number; stale: boolean }
interface Block { tiles: Map<string, Parts>; sheets: Sheet[]; hidden: Set<string> }

/** Como um quadrado aparece: completo, leve ou em vulto. */
const FULL = 0, LIGHT = 1, SHAPE = 2
const PLACE = ['', 'leve', 'vulto'], SPAN = [1, LEAN, SHADE]
/** Até onde vai a versão leve e até onde vai o vulto, em metros. */
export const RANGE = { touch: [0, 900, 4000], desk: [0, 1300, 6000] }

class Pile {
  private at: number[] = []; private tint: number[] = []; private look: number[] = []
  add(at: THREE.Matrix4, tint: number, look?: number[]) {
    this.at.push(...at.elements)
    this.tint.push(...once('cor de apoio', () => new THREE.Color()).set(tint).toArray())
    if (look) this.look.push(...look)
  }
  done(): Part | null {
    return this.at.length ? { n: this.at.length / 16, at: new Float32Array(this.at), tint: new Float32Array(this.tint), ...this.look.length && { look: new Float32Array(this.look) } } : null
  }
}

/** Caixas com a mesma cor, fachada, altura e nível do térreo dos prédios de verdade, e copas simples. */
function parts({ boxes, trees, looks, feet, decks }: Light): Parts {
  const blocks = new Pile(), roofs = new Pile(), crowns = new Pile(), spans = new Pile()
  for (let i = 0; i < boxes.length; i += 8) {
    if (taken([boxes[i], boxes[i + 1]])) continue
    const [x, y, w, d, degrees, h, luck, plain] = boxes.slice(i, i + 8)
    const { floors, style, color } = lookOf(luck, h, [x, y], looks?.[i / 8]), angle = (degrees * Math.PI) / 180
    const { base, low } = feet ? { base: feet[i / 4], low: feet[i / 4 + 1] } : footing(plan(x, y, angle, w, d)), foot = Math.min(base - 3, low - 1)
    // Prédio comprido: as laterais são as faces estreitas, como nos quadrados completos.
    const side = style.side && Math.max(w, d) >= LONGER * Math.min(w, d) ? style.side : style.upper
    blocks.add(matrix(x, y, foot, angle, w, base + h - foot, d), color, [...(w >= d ? faces(style.upper, side) : faces(side, style.upper)), (luck % 97) / 97, style.period])
    if (plain && (style.roof === 'telha' || (floors <= 4 && style.roof === 'platibanda'))) {
      const long = w >= d, [a, b] = long ? [w, d] : [d, w], eave = style.roof === 'telha' ? 1.1 : -0.4
      roofs.add(matrix(x, y, base + h - 0.05, long ? angle : angle + Math.PI / 2, a + eave, Math.min(4.5, b * (style.roof === 'telha' ? 0.27 : 0.15)), b + eave), [0xffffff, 0xf0ded2, 0xe2cfc6][luck % 3])
    }
  }
  // Em mata fechada, de longe, uma copa em cada três se perde entre as vizinhas: as outras crescem um pouco no lugar dela.
  const dense = trees.length > 120
  for (let i = 0; i < trees.length; i += 2) {
    const [x, y] = [trees[i], trees[i + 1]], id = Math.abs(x * 7 + y * 13), s = (2.1 + (id % 5) * 0.15) * (dense ? 1.15 : 1)
    if (dense && id % 3 === 0) continue
    crowns.add(matrix(x, y, height(x, y) + 3.2, id, s, s, s), [0x7faa50, 0x6b9a4c, 0x94ad55, 0x5f8e4c][id % 4])
  }
  for (const { at, tint } of (decks ?? []).flatMap(liteSpots)) spans.add(at, tint)
  return [blocks.done(), roofs.done(), crowns.done(), spans.done()]
}

/**
 * A cidade vista de longe. Cada quadrado aparece de um só jeito por vez: completo (src/city.ts), leve, com uma caixa por prédio,
 * ou em vulto, com os prédios juntados. Os dois últimos vêm em blocos de quadrados, baixados e soltos conforme a distância,
 * e a troca de um pelo outro é um pontilhado de poucos décimos de segundo.
 */
export class FarCity {
  readonly group = new THREE.Group()
  /** Algo mudou: as sombras do voo precisam ser refeitas. */
  fresh = false
  private shapes: THREE.BufferGeometry[]
  private materials: THREE.Material[]
  private fades: Dissolve
  /** Blocos em cena e os que existem, por jeito. */
  private blocks: Map<string, Block>[] = [new Map(), new Map(), new Map()]
  private names: string[][]
  private full = new Set<string>()
  private level = new Map<string, number>()
  private near: string[][] = [[], [], []]
  private range: number[]
  private casting = false
  private files = carga()
  /** Quadrados mudados pelo editor nesta visita. */
  private edited = new Map<string, Light>()

  constructor(light: boolean) {
    this.range = light ? RANGE.touch : RANGE.desk
    // No celular a copa ao longe tem oito faces: a mais de 200 m, em tela pequena, não se nota.
    this.shapes = [unitBox(), hip(), crownShape(1, light), new THREE.BoxGeometry()]
    this.materials = [wallMaterial(light), roofMaterial(1), once('copas ao longe', () => new THREE.MeshLambertMaterial({ vertexColors: true })), liteMaterial()]
    this.fades = new Dissolve(this.shapes, [makeWall(light), roofMaterial(1), new THREE.MeshLambertMaterial({ vertexColors: true }), new THREE.MeshLambertMaterial({ name: 'viaduto' })].map(dissolving))
    this.group.add(this.fades.group)
    this.names = PLACE.map((place) => place ? this.files.list(place) : [])
  }

  /** Decide que blocos baixar, montar e soltar em volta dos pontos dados. */
  focus(points: Focus[]) {
    const wishes: Wish[] = []
    for (const kind of [SHAPE, LIGHT]) {
      const side = SIZE * SPAN[kind], reach = this.range[kind], found: { key: string; rank: number }[] = []
      for (const key of this.names[kind]) {
        const d = Math.min(...points.map(({ x, y }) => distance(key, x, y, side))), held = this.blocks[kind].has(key)
        if (held) { if (d > reach + SLACK) this.drop(kind, key) }
        else if (d <= reach) found.push({ key, rank: d })
      }
      found.sort((a, b) => a.rank - b.rank)
      this.near[kind] = found.map((v) => v.key)
      // Depois do chão que se pisa, antes dos quadrados completos mais distantes.
      wishes.push(...found.map(({ key, rank }) => ({ name: `${PLACE[kind]}/${key}`, rank: (kind === SHAPE ? 60 : 120) + rank / 10 })))
    }
    this.files.wish('longe', wishes)
  }

  /** Há bloco que já chegou e ainda não foi montado? */
  get ready() { return [SHAPE, LIGHT].some((kind) => this.near[kind].some((key) => this.files.has(`${PLACE[kind]}/${key}`))) }
  get waiting() { return this.near[LIGHT].length + this.near[SHAPE].length }
  /** Há troca em andamento? */
  get fading() { return this.fades.busy }

  /** Monta um bloco que chegou. */
  step() {
    for (const kind of [SHAPE, LIGHT]) {
      const key = this.near[kind].find((k) => this.files.has(`${PLACE[kind]}/${k}`))
      if (!key) continue
      this.near[kind] = this.near[kind].filter((k) => k !== key)
      this.raise(kind, key, JSON.parse(this.files.read(`${PLACE[kind]}/${key}`)))
      return
    }
  }

  private raise(kind: number, key: string, data: Far) {
    const block: Block = { tiles: new Map(Object.entries(data).map(([k, v]) => [k, parts(this.edited.get(k) ?? v)])), sheets: [], hidden: new Set() }
    this.blocks[kind].set(key, block)
    this.build(block)
    // O vulto entra direto: antes dele não havia nada ali.
    for (const tile of block.tiles.keys()) {
      block.hidden.add(tile)
      this.settle(tile)
    }
  }

  private build(block: Block) {
    this.shapes.forEach((_, kind) => {
      const total = [...block.tiles.values()].reduce((n, p) => n + (p[kind]?.n ?? 0), 0)
      if (!total) return
      const shape = kind ? this.shapes[kind] : this.shapes[kind].clone()
      if (!kind) shape.setAttribute('aLook', new THREE.InstancedBufferAttribute(new Float32Array(total * 4), 4))
      const mesh = new THREE.InstancedMesh(shape, this.materials[kind], total)
      mesh.setColorAt(0, new THREE.Color())
      mesh.receiveShadow = true
      mesh.castShadow = this.casting
      const sheet = { mesh, kind, stale: true }
      this.fill(block, sheet, true)
      mesh.computeBoundingSphere() // com tudo dentro: vale para qualquer parte
      block.sheets.push(sheet)
      this.group.add(mesh)
    })
  }

  private clear({ sheets }: Block) {
    for (const { mesh, kind } of sheets) {
      this.group.remove(mesh)
      if (!kind) mesh.geometry.dispose()
      mesh.dispose()
    }
  }

  private drop(kind: number, key: string) {
    const block = this.blocks[kind].get(key)!
    this.blocks[kind].delete(key)
    for (const tile of block.tiles.keys()) this.settle(tile, block)
    this.clear(block)
  }

  private find(kind: number, tile: string) { return this.blocks[kind].get(group(tile, SPAN[kind])) }

  /** Escolhe como o quadrado aparece agora e, se mudou, começa a troca. leaving: bloco que está sendo solto. */
  private settle(tile: string, leaving?: Block) {
    const now = this.full.has(tile) ? FULL : [LIGHT, SHAPE].find((kind) => this.find(kind, tile)?.tiles.has(tile)), before = this.level.get(tile)
    if (now === before) return
    this.fades.finish(tile)
    if (before) {
      const block = this.find(before, tile) ?? leaving
      if (block) {
        this.hide(block, tile, true)
        this.fades.start(tile, block.tiles.get(tile)!, false, this.casting)
      }
    }
    if (now === undefined) return void this.level.delete(tile)
    this.level.set(tile, now)
    if (!now) return
    const block = this.find(now, tile)!
    // O que aparece onde não havia nada (o começo) não precisa de efeito.
    if (before === undefined) return this.hide(block, tile, false)
    this.fades.start(tile, block.tiles.get(tile)!, true, this.casting, () => {
      if (this.level.get(tile) === now) this.hide(block, tile, false)
    })
  }

  private hide(block: Block, tile: string, hidden: boolean) {
    if (hidden) block.hidden.add(tile)
    else block.hidden.delete(tile)
    for (const sheet of block.sheets) sheet.stale = true
  }

  private fill({ tiles, hidden }: Block, sheet: Sheet, all = false) {
    const { mesh, kind } = sheet, look = mesh.geometry.getAttribute('aLook') as THREE.InstancedBufferAttribute | undefined
    let n = 0
    for (const [key, list] of tiles) {
      const part = list[kind]
      if (!part || (hidden.has(key) && !all)) continue
      mesh.instanceMatrix.array.set(part.at, n * 16)
      mesh.instanceColor!.array.set(part.tint, n * 3)
      look?.array.set(part.look!, n * 4)
      n += part.n
    }
    mesh.count = n
    mesh.visible = n > 0
    mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = true
    if (look) look.needsUpdate = true
    sheet.stale = all
  }

  /** Esconde a versão leve de um quadrado enquanto a completa está em cena. */
  toggle(key: string, shown: boolean) {
    if (shown) this.full.delete(key)
    else this.full.add(key)
    this.settle(key)
  }

  /** Troca o conteúdo de um quadrado que o editor mudou. */
  replace(key: string, value: Light) {
    this.edited.set(key, value)
    const block = this.find(LIGHT, key)
    if (!block) return
    block.tiles.set(key, parts(value))
    this.clear(block)
    block.sheets = []
    this.build(block)
  }

  /** now: relógio, em ms. */
  update(now = performance.now()) {
    this.fades.update(now)
    for (const kind of [LIGHT, SHAPE]) for (const block of this.blocks[kind].values()) for (const sheet of block.sheets) if (sheet.stale) {
      this.fill(block, sheet)
      this.fresh = true
    }
  }

  cast(on: boolean) {
    if (on === this.casting) return
    this.casting = on
    for (const kind of [LIGHT, SHAPE]) for (const { sheets } of this.blocks[kind].values()) for (const { mesh } of sheets) mesh.castShadow = on
  }

  info() {
    const count = (kind: number) => [...this.blocks[kind].values()].flatMap((b) => [...b.tiles.values()]).reduce((n, p) => n + (p[0]?.n ?? 0), 0)
    return { leves: this.blocks[LIGHT].size, vultos: this.blocks[SHAPE].size, caixasLeves: count(LIGHT), caixasVulto: count(SHAPE), trocas: this.fades.busy }
  }
}
