import * as THREE from 'three'
import { createBuildings, type Frontage, frontage } from './buildings.ts'
import { chunks, fade } from './chunks.ts'
import type { Batch, Walls } from './collision.ts'
import { drape } from './drape.ts'
import { createLanes } from './lanes.ts'
import { FarCity } from './longe.ts'
import { type Report, weigh } from './peso.ts'
import { createPassages, footings } from './overpass.ts'
import { passages } from './passages.ts'
import { putObjects } from './objetos/ruas.ts'
import { once } from './shared.ts'
import { Contact, contactMaterial } from './solid.ts'
import { Patch, type Street } from './street.ts'
import { createPosts, createStreetLife } from './streetlife.ts'
import { height } from './relief.ts'
import { corner, distance, type Focus, plan, SIZE, type TileData } from './tiles.ts'
import type { MapData, Rings } from './types.ts'
import { createYards, parkedWalls } from './yards.ts'

/** O que um quadrado montado precisa devolver quando sai de cena. */
interface Tile { group: THREE.Group; small: THREE.Group[]; patch: Patch; walls: Batch | null; data?: TileData; leave?: () => void }
interface Job { key: string; tile: Tile; steps: Generator<void, void> }

export interface Kit {
  base: MapData
  light: boolean
  walls: Walls
  street: Street
  /** Desenha os pisos de um quadrado. */
  floors(data: TileData): Iterable<THREE.Object3D>
  /** Um quadrado entrou ou saiu. */
  entered(group: THREE.Group): void
  left(group: THREE.Group): void
  /** Os dados do quadrado que entrou, com o mobiliário dele, ou null quando sai. */
  lived(key: string, data: TileData | null, patch: Patch): void
}

/** Diz de que parte da cidade são as malhas que acabaram de entrar no grupo; é o nome que aparece no peso do quadrado. */
const label = (group: THREE.Group, part: string) => group.traverse((o) => { o.userData.part ??= part })

/** Dentro desta distância o chão que se pisa está sempre pronto, nem que o quadro atrase. */
const MUST = 40

/** A cidade em quadrados: monta os que estão perto, aos poucos, e solta os que ficaram longe. */
export class City {
  readonly group = new THREE.Group()
  readonly far: FarCity
  private tiles = new Map<string, Tile>()
  private job: Job | null = null
  private queue: string[] = []
  private slowest = 0
  private faces: Frontage

  constructor(private keys: string[], private read: (key: string) => TileData, private kit: Kit) {
    this.faces = frontage(kit.base.streets)
    this.far = new FarCity(kit.light)
    this.group.add(this.far.group)
  }

  /** Decide o que montar e soltar em volta dos pontos dados; os primeiros têm preferência. */
  focus(points: Focus[]) {
    const { load, drop } = plan(this.keys, (key) => this.tiles.has(key), points)
    this.queue = load
    // Um quadrado começado e que já não interessa é abandonado.
    if (this.job && !load.includes(this.job.key)) this.discard(this.job.tile), this.job = null
    for (const key of drop) this.release(key)
  }

  /** Continua a montagem por até ms milissegundos. */
  work(ms: number) {
    const end = performance.now() + ms
    while ((this.job || this.queue.length) && performance.now() < end) this.step()
    this.far.update()
  }

  /** Garante, na hora, o que está em volta de quem anda. */
  ensure(x: number, y: number) {
    for (const key of this.keys) if (!this.tiles.has(key) && distance(key, x, y) <= MUST) {
      if (this.job?.key !== key) {
        if (this.job) this.discard(this.job.tile)
        this.job = this.begin(key)
      }
      while (this.job) this.step()
    }
  }

  /** Tudo o que há a até r metros deste ponto já está montado, com as paredes. */
  ready(x: number, y: number, r: number) { return this.keys.every((key) => this.tiles.has(key) || distance(key, x, y) > r) }

  get busy() { return !!this.job || this.queue.length > 0 }
  info() { return { montados: this.tiles.size, total: this.keys.length, fila: this.queue.length, maiorEtapaMs: Math.round(this.slowest) } }

  /** Esconde os enfeites pequenos demais para se notar de longe. */
  view(eye: THREE.Vector3, reach: number) { for (const { small } of this.tiles.values()) fade(small, eye, reach) }

  /** Peso de um quadrado que está em cena, do jeito que é visto agora; null se não estiver. */
  weight(key: string): Report | null {
    const tile = this.tiles.get(key)
    return tile ? weigh(key, tile.group, tile.patch.lettersBytes) : null
  }

  /** Quantos quadrados estão em cena e a memória de todos, em KB. */
  loaded(): { quadrados: number; memoria: number } {
    let memoria = 0
    for (const key of this.tiles.keys()) memoria += this.weight(key)!.total.memoria
    return { quadrados: this.tiles.size, memoria }
  }

  /** Monta um quadrado à parte, só para medir, e joga fora. reach: visto do meio dele, com este alcance; null: tudo completo. */
  measure(key: string, reach: number | null): Report {
    const { tile, steps } = this.begin(key), [west, south] = corner(key), x = west + SIZE / 2, y = south + SIZE / 2
    const walls = () => tile.walls ? new Set([...tile.walls.values()].flat()).size : 0
    let done = 0, worst = 0
    for (let end = false; !end;) {
      end = !!steps.next().done
      const work = weigh(key, tile.group).total.montagem + walls()
      worst = Math.max(worst, work - done)
      done = work
    }
    if (reach !== null) {
      const eye = new THREE.Vector3(x, height(x, y) + 2.5, -y)
      tile.patch.arrange(eye, reach)
      fade(tile.small, eye, reach)
    }
    const report = weigh(key, tile.group, tile.patch.lettersBytes)
    report.total.montagem = done
    report.total.etapa = worst
    this.discard(tile)
    return report
  }

  private step() {
    this.job ??= this.begin(this.queue.shift()!)
    const from = performance.now(), { key, tile, steps } = this.job
    if (steps.next().done) {
      this.job = null
      this.queue = this.queue.filter((k) => k !== key)
      this.mount(key, tile)
    }
    this.slowest = Math.max(this.slowest, performance.now() - from)
  }

  private mount(key: string, tile: Tile) {
    this.tiles.set(key, tile)
    this.group.add(tile.group)
    this.kit.street.open(tile.patch)
    this.far.toggle(key, false)
    this.kit.entered(tile.group)
    this.kit.lived(key, tile.data!, tile.patch)
    tile.data = undefined
  }

  /** Remonta na hora um quadrado que o editor mudou; o antigo só sai quando o novo está pronto. */
  refresh(key: string) {
    if (this.job?.key === key) {
      this.discard(this.job.tile)
      this.job = null
      this.queue.unshift(key)
    }
    if (!this.tiles.has(key)) return
    const { tile, steps } = this.begin(key)
    while (!steps.next().done);
    this.release(key)
    this.mount(key, tile)
  }

  private begin(key: string): Job {
    const tile: Tile = { group: new THREE.Group(), small: [], patch: new Patch(), walls: null }
    return { key, tile, steps: this.build(key, tile) }
  }

  private *build(key: string, tile: Tile): Generator<void, void> {
    const { base, light, walls, floors } = this.kit, { group, small, patch } = tile, contact = new Contact()
    const data = this.read(key)
    // O quadrado tem o formato do mapa; o que é da cidade inteira fica com a base.
    const map = { ...data, area: base.area, route: base.route, coast: [], pier: [] } as unknown as MapData
    yield
    for (const floor of floors(data)) {
      group.add(floor)
      yield
    }
    if (data.passages) {
      group.add(...createPassages(data.passages))
      yield
    }
    label(group, 'piso')
    small.push(...yield* createBuildings(data.buildings, data.rim, base.route, group, light, contact, this.faces))
    label(group, 'prédios')
    yield
    small.push(createLanes(key, group))
    small.push(createStreetLife(map, group))
    label(group, 'piso')
    putObjects(map, patch)
    yield
    createPosts(key, data, base.route, patch)
    yield
    small.push(...yield* createYards(map, group, patch))
    label(group, 'pátios e meio-fio')
    yield
    const shade = new THREE.Mesh(drape(contact.geometry()), once('contato', contactMaterial))
    shade.renderOrder = 1
    group.add(chunks(shade, Infinity))
    label(group, 'sombras')
    group.add(patch.group)
    yield
    tile.walls = walls.collect(() => {
      walls.solid([...parkedWalls(map), ...data.buildings.map((b) => b.p as Rings)])
      patch.build(walls)
      for (const p of data.passages ?? []) {
        walls.barriers(p.walls)
        for (const { ring, low, high } of footings(p)) walls.pillar(ring, low, high)
      }
    })
    tile.data = data
    if (data.passages) tile.leave = passages.add(data.passages)
  }

  private release(key: string) {
    const tile = this.tiles.get(key)!
    this.tiles.delete(key)
    this.group.remove(tile.group)
    this.kit.street.close(tile.patch)
    this.kit.left(tile.group)
    this.kit.lived(key, null, tile.patch)
    this.far.toggle(key, true)
    this.discard(tile)
  }

  /** Devolve a memória, menos a do que toda a cidade divide. */
  private discard({ group, walls, patch, leave }: Tile) {
    patch.dispose()
    leave?.()
    if (walls) this.kit.walls.remove(walls)
    group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      if (!o.geometry.userData.shared) o.geometry.dispose()
      if (o instanceof THREE.InstancedMesh) o.dispose()
    })
  }
}
