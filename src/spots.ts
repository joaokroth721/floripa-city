import type { Walls } from './collision.ts'
import { type Leg, rise } from './network.ts'
import { type Place, roofs } from './places/index.ts'
import type { MapData, Point } from './types.ts'
import { within } from './types.ts'
import { type Ways, walkTo } from './ways.ts'

/**
 * Onde as pessoas param. Nada aqui é escrito à mão: tudo sai dos dados do bairro (bancos, pontos, terminais, tendas,
 * canteiros, vitrines, fichas dos lugares), então um bairro novo já nasce com estes lugares.
 */
export type SpotKind = 'banco' | 'mureta' | 'onibus' | 'vitrine' | 'compras' | 'balcao' | 'foto' | 'conversa' | 'abrigo' | 'visita'

/** Vaga de uma pessoa: onde fica, para onde olha (0 = norte) e, se é para sentar, a altura do assento. */
export interface Slot { x: number; y: number; facing: number; seat: number }
export interface Spot {
  kind: SpotKind
  x: number; y: number
  slots: Slot[]
  /** Quem ocupa cada vaga, pelo número. -1: livre. */
  taken: number[]
  /** Não chove aqui. */
  dry: boolean
  /** Por onde se chega: trecho da malha e distância nele. */
  leg: Leg; s: number
  /** Ainda dá para usar: um banco derrubado não serve. */
  usable(): boolean
  /** Saiu do mapa com o quadrado. */
  gone: boolean
}
/** Banco: meio, para onde se senta olhando, comprimento, altura e se ainda está no lugar. */
export interface Bench { x: number; y: number; facing: number; width: number; tall: number; on?: () => boolean }
export type Source = Pick<MapData, 'stops' | 'canopies' | 'tents' | 'beds' | 'buildings' | 'roads'> & { benches: Bench[] }
interface Draft { kind: SpotKind; x: number; y: number; slots: Slot[]; dry: boolean; reach: number; tight?: number; on?: () => boolean; leg?: Leg; s?: number }

const always = () => true
/** Longe disto de um ponto de encontro de missão ninguém atrapalha. */
const CLEAR = 3.5
/** Quantas ideias de lugar se confere a cada passo do jogo. */
const PER_STEP = 14
const at = (x: number, y: number, facing: number, seat = 0): Slot => ({ x, y, facing, seat })
/** Vagas lado a lado, viradas para o mesmo rumo. */
function row(x: number, y: number, facing: number, n: number, gap: number, seat = 0): Slot[] {
  const rx = Math.cos(facing), ry = -Math.sin(facing)
  return Array.from({ length: n }, (_, i) => { const k = (i - (n - 1) / 2) * gap; return at(x + rx * k, y + ry * k, facing, seat) })
}
const center = (ring: Point[]) => {
  let x = 0, y = 0
  for (const p of ring) { x += p[0]; y += p[1] }
  return [x / ring.length, y / ring.length] as Point
}

/** Lugares possíveis de um pedaço da cidade; cada um ainda será conferido contra as paredes. */
export function* drafts(data: Source, ways: Ways, inside: (x: number, y: number) => boolean, covers: Point[][], fair: Point[][], halls: Point[][]): Generator<Draft, void> {
  for (const b of data.benches) yield { kind: 'banco', x: b.x, y: b.y, dry: false, reach: 14, on: b.on, slots: row(b.x, b.y, b.facing, Math.max(1, Math.round(b.width / 0.9)), 0.8, b.tall) }
  for (const [x, y, a] of data.stops) {
    const f: Point = [Math.sin(a), Math.cos(a)], r: Point = [f[1], -f[0]]
    // O banco do ponto fica recuado; dos dois lados se espera em pé.
    const side = (k: number) => at(x + r[0] * k + f[0] * 0.1, y + r[1] * k + f[1] * 0.1, a)
    yield { kind: 'onibus', x, y, dry: true, reach: 12, slots: [...row(x - f[0] * 0.3, y - f[1] * 0.3, a, 3, 0.8, 0.46), side(-2.2), side(2.2), side(-3), side(3)] }
  }
  for (const { p: [ring] } of data.canopies) {
    const [cx, cy] = center(ring)
    let far = 0, turn = 0
    ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > far) [far, turn] = [l, Math.atan2(b[0] - a[0], b[1] - a[1])] })
    // Filas ao longo da plataforma, viradas para o lado em que o ônibus encosta.
    const along: Point = [Math.sin(turn), Math.cos(turn)], out: Point = [along[1], -along[0]]
    for (let i = -far / 2; i < far / 2; i += 5) for (let j = -40; j <= 40; j += 4) {
      const x = cx + along[0] * i + out[0] * j, y = cy + along[1] * i + out[1] * j
      if (within(ring, x, y)) yield { kind: 'onibus', x, y, dry: true, reach: 16, slots: row(x, y, turn + (j > 0 ? 1 : -1) * Math.PI / 2, 3, 0.9) }
    }
  }
  for (const [x, y, a] of data.tents) for (const way of [0, Math.PI]) {
    const f: Point = [Math.sin(a + way), Math.cos(a + way)], px = x + f[0] * 1.75, py = y + f[1] * 1.75
    yield { kind: way ? 'balcao' : 'compras', x: px, y: py, dry: false, reach: 12, slots: row(px, py, a + way + Math.PI, way ? 1 : 2, 0.8) }
  }
  // Mureta baixa dos canteiros: senta-se nela virado para o caminho.
  for (const [ring] of data.beds) for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (l < 1.6) continue
    const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, n: Point = [(b[1] - a[1]) / l, (a[0] - b[0]) / l], k = within(ring, x + n[0] * 0.4, y + n[1] * 0.4) ? -1 : 1
    yield { kind: 'mureta', x, y, dry: false, reach: 9, slots: row(x, y, Math.atan2(n[0] * k, n[1] * k), l > 2.6 ? 3 : 2, 0.75, 0.3) }
  }
  // Rodas de conversa ao lado dos caminhos, e o que fica embaixo de uma cobertura.
  const [[west, south, east, north]] = [bounds(data)], p: Point = [0, 0]
  for (const leg of ways.around((west + east) / 2, (south + north) / 2, Math.max(east - west, north - south) / 2)) {
    const [mx, my] = leg.points[leg.points.length >> 1], w = leg.edge.w ?? 1
    if (!inside(mx, my) || leg.length < 9) continue
    for (let s = 4.5, k = 0; s < leg.length - 3; s += 13, k++) {
      if (rise(leg, s) !== null) continue
      walkTo(leg, s, 0, p)
      const [ax, ay] = p, roof = covers.some((c) => within(c, ax, ay)), stalls = roof && fair.some((c) => within(c, ax, ay)), hall = roof && halls.some((c) => within(c, ax, ay))
      for (const side of [1, -1]) {
        const reach = w + (roof ? 0.5 : 1.3)
        walkTo(leg, s, side * reach, p)
        const [x, y] = p, facing = Math.atan2(ax - x, ay - y)
        if (roof) yield { kind: hall ? 'visita' : stalls && k % 2 ? 'compras' : 'abrigo', x, y, dry: true, reach: reach + 1, leg, s, slots: row(x, y, hall ? Math.atan2(leg.points[leg.points.length - 1][0] - ax, leg.points[leg.points.length - 1][1] - ay) : facing + (stalls && k % 2 ? Math.PI : 0), 2, 0.8) }
        else yield { kind: 'conversa', x, y, dry: false, reach: reach + 1, leg, s, slots: Array.from({ length: 4 }, (_, i) => { const t = facing + (i + 0.5) * Math.PI / 2; return at(x + Math.sin(t) * 0.55, y + Math.cos(t) * 0.55, t + Math.PI) }) }
      }
    }
  }
  // Vitrines: um passo para fora da parede, de frente para ela, debaixo do toldo.
  for (const b of data.buildings) if (!b.s) for (const outline of b.c ?? [b.p]) {
    const [ring] = outline
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], c = ring[(i + 1) % ring.length], l = Math.hypot(c[0] - a[0], c[1] - a[1])
      if (l < 4) continue
      const n: Point = [(c[1] - a[1]) / l, (a[0] - c[0]) / l], k = within(ring, (a[0] + c[0]) / 2 + n[0] * 0.3, (a[1] + c[1]) / 2 + n[1] * 0.3) ? -1 : 1
      for (let t = 2; t < l - 1.5; t += 8) {
        const x = a[0] + ((c[0] - a[0]) * t) / l + n[0] * k * 0.8, y = a[1] + ((c[1] - a[1]) * t) / l + n[1] * k * 0.8
        yield { kind: 'vitrine', x, y, dry: true, reach: 5.5, slots: row(x, y, Math.atan2(-n[0] * k, -n[1] * k), 2, 0.85) }
      }
    }
  }
}

function bounds(data: Source): [number, number, number, number] {
  const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity]
  const add = ([x, y]: Point) => { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y) }
  for (const b of data.buildings) add(b.p[0][0])
  for (const [ring] of data.roads) ring.forEach(add)
  for (const [ring] of data.beds) add(ring[0])
  return box
}

/** De onde se fotografa um lugar: junto a um caminho, com ele inteiro à vista. Quem posa fica na frente. */
function* views(place: Place, ways: Ways): Generator<Draft, void> {
  const [x, y] = place.at, size = place.building ? Math.sqrt(place.building.p[0].reduce((s, p) => Math.max(s, (p[0] - x) ** 2 + (p[1] - y) ** 2), 0)) : 3
  for (let k = 0; k < 24; k++) {
    const a = k * 2.4, r = size + 9 + (k % 4) * 5, foot = ways.nearest(x + Math.sin(a) * r, y + Math.cos(a) * r, 9)
    if (!foot) continue
    const p = walkTo(foot.leg, foot.s, (k % 2 ? 1 : -1) * ((foot.leg.edge.w ?? 1) + 0.9), [0, 0]), look = Math.atan2(x - p[0], y - p[1]), n: Point = [Math.sin(look), Math.cos(look)]
    yield { kind: 'foto', x: p[0], y: p[1], dry: false, reach: 6, leg: foot.leg, s: foot.s,
      slots: [at(p[0], p[1], look), at(p[0] + n[0] * 2.6 - n[1] * 0.45, p[1] + n[1] * 2.6 + n[0] * 0.45, look + Math.PI), at(p[0] + n[0] * 2.6 + n[1] * 0.45, p[1] + n[1] * 2.6 - n[0] * 0.45, look + Math.PI)] }
  }
}

/** Lugares de parar que estão carregados, por tipo. */
export class Spots {
  readonly kinds: Record<SpotKind, Spot[]> = { banco: [], mureta: [], onibus: [], vitrine: [], compras: [], balcao: [], foto: [], conversa: [], abrigo: [], visita: [] }
  /** Quantos lugares há em cada trecho: é onde há mais gente. */
  readonly pull = new Map<number, number>()
  private queue: { key: string; steps: Iterator<Draft, void> }[] = []
  private tiles = new Map<string, { spots: Spot[]; roads: Point[][][]; inside: (x: number, y: number) => boolean }>()
  private ways: Ways
  private places: Place[]
  private meets: Point[]
  /** Chamado com cada lugar que deixou de existir e tinha gente. */
  lost: (spot: Spot) => void = () => {}

  constructor(ways: Ways, places: Place[] = []) {
    this.ways = ways
    this.places = places
    this.meets = places.flatMap((p) => Object.values(p.spots ?? {}).map((s) => s.at))
  }

  get busy() { return this.queue.length > 0 }

  /** Entrou um pedaço da cidade. inside: o ponto é dele? As ideias são conferidas aos poucos, em step. */
  feed(key: string, data: Source, inside: (x: number, y: number) => boolean = () => true) {
    this.forget(key)
    const mine = this.places.filter((p) => inside(...p.at)), covers = [...roofs(this.places), ...data.canopies.map(({ p }) => p[0])]
    const fair = roofs(this.places.filter((p) => p.sound === 'feira')), halls = roofs(this.places.filter((p) => p.stairs?.hall))
    this.tiles.set(key, { spots: [], roads: data.roads, inside })
    this.queue.push({ key, steps: drafts(data, this.ways, inside, covers, fair, halls) })
    for (const place of mine) if (place.map || place.model) this.queue.push({ key, steps: views(place, this.ways) })
  }

  forget(key: string) {
    this.queue = this.queue.filter((q) => q.key !== key)
    for (const spot of this.tiles.get(key)?.spots ?? []) {
      spot.gone = true
      const list = this.kinds[spot.kind], i = list.indexOf(spot)
      list[i] = list[list.length - 1]
      list.pop()
      this.pull.set(spot.leg.id, (this.pull.get(spot.leg.id) ?? 1) - 1)
      if (spot.taken.some((t) => t >= 0)) this.lost(spot)
    }
    this.tiles.delete(key)
  }

  step(walls: Walls, n = PER_STEP) {
    while (n-- > 0 && this.queue.length) {
      const { key, steps } = this.queue[0], next = steps.next()
      if (next.done) { this.queue.shift(); continue }
      const spot = this.check(next.value, walls)
      if (!spot) continue
      this.kinds[spot.kind].push(spot)
      this.tiles.get(key)!.spots.push(spot)
      this.pull.set(spot.leg.id, (this.pull.get(spot.leg.id) ?? 0) + 1)
    }
  }

  /** É asfalto, ou de um pedaço que ainda não chegou? Na dúvida ninguém para ali. */
  private road(x: number, y: number) {
    for (const { roads, inside } of this.tiles.values()) if (inside(x, y)) return roads.some((rings) => within(rings[0], x, y) && !rings.slice(1).some((h) => within(h, x, y)))
    return true
  }

  /** Aceita a ideia se der para chegar sem atravessar parede nem rua, com espaço para ficar e sem atrapalhar missão nem quem passa. */
  private check(d: Draft, walls: Walls): Spot | null {
    if (this.meets.some(([x, y]) => Math.hypot(d.x - x, d.y - y) < CLEAR)) return null
    const foot = d.leg ? { leg: d.leg, s: d.s! } : this.ways.nearest(d.x, d.y, d.reach, (px, py) => walls.sight(px, py, d.x, d.y) === 1)
    if (!foot) return null
    const [px, py] = walkTo(foot.leg, foot.s, 0, [0, 0]), away = Math.hypot(d.x - px, d.y - py), near = this.kinds[d.kind]
    if (walls.sight(px, py, d.x, d.y) < 1) return null
    // Vitrine em cada porta encheria a calçada: um lugar a cada tantos metros basta.
    const apart = d.kind === 'vitrine' || d.kind === 'conversa' || d.kind === 'foto' ? 6 : 1.2
    if (near.some((o) => Math.abs(o.x - d.x) < apart && Math.abs(o.y - d.y) < apart)) return null
    for (let t = 1; t <= away; t++) {
      if (this.road(px + ((d.x - px) * t) / away, py + ((d.y - py) * t) / away)) return null
    }
    const slots = d.slots.filter((s) => {
      // Sentado, o que precisa estar livre é o lugar dos pés.
      const x = s.x + (s.seat ? Math.sin(s.facing) * 0.62 : 0), y = s.y + (s.seat ? Math.cos(s.facing) * 0.62 : 0)
      return walls.clearance(x, y, 0.3) > 0.27 && walls.sight(d.x, d.y, x, y) === 1 && !this.road(s.x, s.y) && !this.road(x, y)
    })
    if (!slots.length || (d.kind === 'foto' && slots[0] !== d.slots[0]) || (d.kind === 'conversa' && slots.length < 3)) return null
    // Quem conversa não fica no meio de outro caminho.
    if (d.kind === 'conversa' && this.ways.around(d.x, d.y, 1.1).some((l) => l.id !== foot.leg.id)) return null
    if (d.kind === 'foto') {
      const p = this.places.reduce((a, b) => Math.hypot(a.at[0] - d.x, a.at[1] - d.y) < Math.hypot(b.at[0] - d.x, b.at[1] - d.y) ? a : b)
      const free = walls.sight(d.x, d.y, ...p.at), x = d.x + (p.at[0] - d.x) * free, y = d.y + (p.at[1] - d.y) * free
      if (free < 1 && !(p.building && p.building.p[0].some((a, i, ring) => reach(a, ring[(i + 1) % ring.length], x, y) < 0.6))) return null
    }
    return { kind: d.kind, x: d.x, y: d.y, slots, taken: slots.map(() => -1), dry: d.dry, leg: foot.leg, s: foot.s, usable: d.on ?? always, gone: false }
  }
}

function reach(a: Point, b: Point, x: number, y: number) {
  const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t)
}
