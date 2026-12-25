import type { Edge } from './network.ts'
import { SIZE, corner, distance, type TileData, tileAt } from './tiles.ts'
import type { Point, Rings } from './types.ts'

/**
 * Iluminação pública: onde ficam os postes que o mapa aberto não traz. Só contas, sem Three.js.
 * Nas ruas residenciais quem ilumina é o poste de fiação, que já vem nos dados do quadrado (tools/objetos.py): aqui só se preenche o resto.
 * Nas ruas com carros, um poste de braço a cada 30 m, alternando de lado; nos calçadões, o poste de globos das fotos.
 * Tudo sai da malha de ruas e do próprio quadrado: bairro novo já nasce iluminado.
 */
export interface Post { at: Point; /** Para onde aponta o braço: a rua. */ to: Point }

const EVERY = { street: 30, walk: 21 }, APART = 13
/** Perto de um poste de fiação a rua já tem luz. */
const WIRED = 25
/** Recuo das divisas oeste e sul: o vizinho não sabe dos postes daqui. A faixa é de quem está do outro lado, e nunca ficam dois juntos. */
const SEAM = APART
const NUDGE = [0, 4, -4, 8, -8, 12, -12]
/** Largura, em metros, a partir da qual um caminho de pedestres é calçadão. */
const PROMENADE = 2

/** Quadrado em pontos de meio metro: o que é asfalto e o que tem de ficar livre. Perguntar por um lugar custa uma leitura. */
const PAVED = 1, TAKEN = 2, FINE = 2, WIDE = SIZE * FINE
class Sheet {
  private cells = new Uint8Array(WIDE * WIDE)
  private west: number
  private south: number
  constructor(west: number, south: number) { this.west = west; this.south = south }
  at(x: number, y: number) {
    const i = Math.floor((x - this.west) * FINE), j = Math.floor((y - this.south) * FINE)
    return i < 0 || j < 0 || i >= WIDE || j >= WIDE ? TAKEN : this.cells[j * WIDE + i]
  }
  /** Área com furos, linha por linha: entre cada par de cruzamentos está dentro. */
  area(rings: Rings, mark: number) {
    let low = Infinity, high = -Infinity
    for (const [, y] of rings[0]) { low = Math.min(low, y); high = Math.max(high, y) }
    for (let j = Math.max(0, Math.floor((low - this.south) * FINE)); j < Math.min(WIDE, (high - this.south) * FINE); j++) {
      const y = this.south + (j + 0.5) / FINE, cuts: number[] = []
      for (const ring of rings) for (let i = 0, k = ring.length - 1; i < ring.length; k = i++) {
        const a = ring[i], b = ring[k]
        if (a[1] > y !== b[1] > y) cuts.push(((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0])
      }
      cuts.sort((p, q) => p - q)
      for (let c = 0; c + 1 < cuts.length; c += 2) {
        const from = Math.max(0, Math.floor((cuts[c] - this.west) * FINE)), to = Math.min(WIDE, Math.ceil((cuts[c + 1] - this.west) * FINE))
        for (let i = from; i < to; i++) this.cells[j * WIDE + i] |= mark
      }
    }
  }
  /** Tudo a até r metros do segmento ab; com a = b, um círculo. */
  near(a: Point, b: Point, r: number) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1, lim = (v: number) => Math.max(0, Math.min(WIDE, Math.floor(v * FINE)))
    const i0 = lim(Math.min(a[0], b[0]) - r - this.west), i1 = lim(Math.max(a[0], b[0]) + r - this.west + 0.5), j0 = lim(Math.min(a[1], b[1]) - r - this.south), j1 = lim(Math.max(a[1], b[1]) + r - this.south + 0.5)
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
      const x = this.west + (i + 0.5) / FINE - a[0], y = this.south + (j + 0.5) / FINE - a[1], t = Math.max(0, Math.min(1, (x * dx + y * dy) / l))
      if ((x - dx * t) ** 2 + (y - dy * t) ** 2 < r * r) this.cells[j * WIDE + i] |= TAKEN
    }
  }
}

/** Trechos por quadrado, para não percorrer a malha inteira a cada um. */
export function byTile(edges: Edge[]): Map<string, Edge[]> {
  const out = new Map<string, Edge[]>(), seen = new Set<string>()
  for (const e of edges) {
    // As duas faixas de uma avenida vêm como trechos iguais: um basta.
    const id = [e.p[0], e.p[e.p.length - 1]].map(String).sort().join()
    if (seen.has(id)) continue
    seen.add(id)
    const keys = new Set<string>()
    e.p.forEach((a, i) => {
      const b = e.p[Math.min(i + 1, e.p.length - 1)], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 40) || 1
      for (let k = 0; k <= n; k++) keys.add(tileAt(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n))
    })
    for (const key of keys) out.set(key, [...out.get(key) ?? [], e])
  }
  return out
}

/** Postes de um quadrado. tight: ruas estreitas onde nenhum coube. route: o percurso do começo, que já tem mobiliário próprio; clear: lugares sem poste, com o raio de cada um. */
export function postsOf(key: string, data: TileData, roads: Edge[], walks: Edge[], route: Point[], clear: [Point, number][] = []): { street: Post[]; walk: Post[]; tight: Point[] } {
  const [west, south] = corner(key), sheet = new Sheet(west, south), used: Point[] = [], street: Post[] = [], walk: Post[] = [], tight: Point[] = []
  const lit: Point[] = [...data.globes, ...data.orla.lamps.map(([x, y]): Point => [x, y])]
  const things = data.objetos ?? {}, around = [...(things.posteFiacao ?? []).map(([x, y]) => [x, y, WIRED]), ...data.nearby ?? []] as number[][]
  const alone = ([x, y]: Point) => around.every(([a, b, r]) => Math.hypot(a - x, b - y) >= r)
  for (const area of [...data.roads, ...data.parking]) sheet.area(area, PAVED)
  for (const area of [...data.water, ...data.sand, ...data.cycle, ...data.beds]) sheet.area(area, TAKEN)
  for (const { p } of [...data.buildings, ...data.canopies]) {
    sheet.area(p, TAKEN)
    for (const ring of p) ring.forEach((a, i) => sheet.near(a, ring[(i + 1) % ring.length], 0.7))
  }
  const spots = (list: number[][], r: number) => { for (const [x, y] of list) sheet.near([x, y], [x, y], r) }
  spots([...data.trees, ...data.royal, ...data.orla.palms], 1.1); spots(data.shade, 1.6)
  spots([...data.stops, ...data.tents, ...data.orla.benches], 3); spots([...data.taxis, ...data.bays], 2.9); spots(data.buses, 6.5)
  for (const [id, r] of [['placa', 1], ['semaforo', 1.4], ['orelhao', 1.4], ['lixeiraCasa', 1.1], ['bicicletario', 2.6], ['posteFiacao', 1]] as const) spots((things[id] ?? []) as number[][], r)
  spots(route, 12) // ali o mobiliário já tem os dele
  for (const [p, r] of clear) sheet.near(p, p, r)
  for (const [x, y, , w] of data.zebras) sheet.near([x, y], [x, y], w / 2 + 1.6)
  const lines = (list: Edge[], r: (e: Edge) => number) => { for (const e of list) for (let i = 1; i < e.p.length; i++) sheet.near(e.p[i - 1], e.p[i], r(e)) }
  lines(walks, ({ w = 1 }) => w * 0.75 + 0.55)
  lines(roads, ({ o = 0 }) => Math.abs(o) + 1.6)

  const far = (p: Point, list: Point[], r: number) => list.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) >= r)
  const fits = ([x, y]: Point, p: Point = [x, y]) => [-0.4, 0, 0.4].every((i) => [-0.4, 0, 0.4].every((j) => !sheet.at(x + i, y + j))) && far(p, lit, APART + 3) && far(p, used, APART) && alone(p) && tileAt(x, y) === key && Math.min(x - west, y - south) >= SEAM

  const along = (list: Edge[], every: number, place: (at: Point, side: Point, e: Edge) => boolean, lost?: Point[]) => {
    for (const e of list) {
      const { p } = e
      let left = every * 0.4, turn = 1
      for (let i = 1; i < p.length; i++) {
        const [a, b] = [p[i - 1], p[i]], length = Math.hypot(b[0] - a[0], b[1] - a[1])
        if (!length) continue
        const way: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length]
        let s = left
        for (; s < length; s += every) {
          if (distance(key, a[0] + way[0] * s, a[1] + way[1] * s) > 22) continue
          const side: Point = [-way[1] * turn, way[0] * turn]
          // Onde não cabe, um pouco antes ou depois, de um lado ou do outro.
          const placed = NUDGE.some((d) => {
            const at: Point = [a[0] + way[0] * (s + d), a[1] + way[1] * (s + d)]
            return place(at, side, e) || place(at, [-side[0], -side[1]], e)
          })
          if (!placed) lost?.push([a[0] + way[0] * s, a[1] + way[1] * s])
          turn = -turn
        }
        left = s - length
      }
    }
  }
  along(roads, EVERY.street, (at, side) => {
    // Do eixo para fora, até passar do meio-fio.
    let d = 2
    while (d < 15 && sheet.at(at[0] + side[0] * d, at[1] + side[1] * d) & PAVED) d += 0.4
    if (d === 2 || d >= 15) return false
    const p: Point = [at[0] + side[0] * (d + 0.6), at[1] + side[1] * (d + 0.6)]
    if (!fits(p)) return false
    used.push(p)
    street.push({ at: p, to: [-side[0], -side[1]] })
    return true
  }, tight)
  // Calçadões e as alamedas embaixo das árvores da praça.
  const shaded = ({ p }: Edge) => { const [x, y] = p[p.length >> 1]; return data.shade.some((q) => Math.hypot(q[0] - x, q[1] - y) < 12) }
  along(walks.filter((e) => (e.w ?? 0) >= PROMENADE || shaded(e)), EVERY.walk, (at, side, { w = 1 }) => {
    // Logo depois da faixa em que as pessoas andam.
    const d = w * 0.75 + 1.3
    const p: Point = [at[0] + side[0] * d, at[1] + side[1] * d]
    if (!fits(p)) return false
    used.push(p)
    walk.push({ at: p, to: [-side[0], -side[1]] })
    return true
  })
  return { street, walk, tight: tight.filter((p) => far(p, [...lit, ...used], 20) && alone(p)) }
}
