import type { Walls } from './collision.ts'
import { type Edge, type Leg, Network, rise } from './network.ts'
import { height } from './relief.ts'
import type { Point } from './types.ts'

/** j: trecho acrescentado aqui para ligar duas calçadas; x: atravessa uma rua; i: dentro de um lugar. */
interface Joined extends Edge { x?: 1; j?: 1; i?: 1 }
/** Lugar na malha: trecho (no sentido de ida), distância desde o começo dele e distância até o ponto procurado. */
export interface Foot { leg: Leg; s: number; d: number }
/** Caminho calculado: trechos em ordem e onde parar no último. */
export interface Route { legs: Leg[]; at: number; end: number }

const CELL = 16, LINK = 13, WORK = 900
const cellOf = (x: number, y: number) => (Math.floor(x / CELL) + 32768) * 65536 + Math.floor(y / CELL) + 32768

/** Como along, em src/network.ts, mas escreve em out para não criar lixo a cada passo. */
export function walkTo(leg: Leg, distance: number, right: number, out: Point): Point {
  const { points } = leg
  let rest = Math.max(0, Math.min(leg.length, distance))
  for (let i = 1; ; i++) {
    const a = points[i - 1], b = points[i], dx = b[0] - a[0], dy = b[1] - a[1], step = Math.hypot(dx, dy) || 1e-6
    if (rest <= step || i === points.length - 1) {
      out[0] = a[0] + (dx * rest + dy * right) / step
      out[1] = a[1] + (dy * rest - dx * right) / step
      return out
    }
    rest -= step
  }
}

const crossing = (a: Point, b: Point, c: Point, d: Point) => {
  const side = (p: Point, q: Point, r: Point) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0
}

/** Trechos em uma grade, para achar o mais próximo sem percorrer todos. */
class Grid {
  private cells = new Map<number, { edge: number; i: number; from: number }[]>()
  private edges: Edge[]

  constructor(edges: Edge[]) {
    this.edges = edges
    edges.forEach((e, edge) => {
      let from = 0
      for (let i = 1; i < e.p.length; i++) {
        const [a, b] = [e.p[i - 1], e.p[i]], length = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(length / (CELL / 2)))
        const seen = new Set<number>()
        for (let k = 0; k <= n; k++) seen.add(cellOf(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n))
        for (const key of seen) {
          const cell = this.cells.get(key)
          if (cell) cell.push({ edge, i, from })
          else this.cells.set(key, [{ edge, i, from }])
        }
        from += length
      }
    })
  }

  /** Chama use para cada segmento a até r metros (um mesmo segmento pode vir repetido). */
  each(x: number, y: number, r: number, use: (edge: number, s: number, d: number, px: number, py: number) => void) {
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
      for (let j = Math.floor((y - r) / CELL); j <= Math.floor((y + r) / CELL); j++) {
        const cell = this.cells.get((i + 32768) * 65536 + j + 32768)
        if (cell) for (const { edge, i: k, from } of cell) {
          const a = this.edges[edge].p[k - 1], b = this.edges[edge].p[k], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1e-6
          const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (l * l)))
          const px = a[0] + dx * t, py = a[1] + dy * t, d = Math.hypot(x - px, y - py)
          if (d <= r) use(edge, from + t * l, d, px, py)
        }
      }
  }
}

/**
 * Emenda as pontas soltas: as calçadas de cada quadra vêm separadas no mapa, e sem isto ninguém passaria de uma para outra.
 * Cada ponta liga-se a até dois caminhos próximos, nas esquinas; nenhuma ligação corta uma avenida.
 */
export function stitch(edges: Edge[], roads: Edge[] = []): Joined[] {
  const degree = new Map<number, number>(), grid = new Grid(edges), streets = new Grid(roads), cuts = new Map<number, { s: number; node: number; at: Point }[]>()
  let node = 0
  for (const e of edges) for (const n of [e.a, e.b]) {
    degree.set(n, (degree.get(n) ?? 0) + 1)
    node = Math.max(node, n + 1)
  }
  const joins: Joined[] = [], made = new Set<string>()
  edges.forEach((e, self) => {
    for (const [n, at, from] of [[e.a, e.p[0], e.p[1]], [e.b, e.p[e.p.length - 1], e.p[e.p.length - 2]]] as [number, Point, Point][]) {
      if (degree.get(n) !== 1) continue
      const best = new Map<number, { edge: number; s: number; d: number; to: Point }>()
      grid.each(at[0], at[1], LINK, (edge, s, d, px, py) => {
        if (edge !== self && !(best.get(edge)?.d! <= d)) best.set(edge, { edge, s, d, to: [px, py] })
      })
      const taken: number[] = []
      for (const { edge, s, d, to } of [...best.values()].sort((a, b) => a.d - b.d)) {
        if (taken.length > 1) break
        const angle = Math.atan2(to[0] - at[0], to[1] - at[1])
        // Voltar por cima do próprio caminho ou repetir a direção não acrescenta nada.
        const back = Math.atan2(from[0] - at[0], from[1] - at[1]), apart = (b: number) => Math.abs(Math.atan2(Math.sin(angle - b), Math.cos(angle - b)))
        if (d > 0.5 && (apart(back) < 0.6 || taken.some((t) => apart(t) < 0.9))) continue
        const other = edges[edge], length = other.p.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - other.p[i][0], p[1] - other.p[i][1]), 0)
        // A ponta de uma passarela não se liga à calçada que passa embaixo dela.
        const mine = e.h?.[at === e.p[0] ? 0 : e.p.length - 1] ?? null, its = rise({ points: other.p, heights: other.h, length }, s)
        if ((mine !== null || its !== null) && Math.abs((mine ?? height(...at)) - (its ?? height(...to))) > 0.6) continue
        // Chega a uma ponta, a um corte que já existe ou corta o caminho ali.
        const list = cuts.get(edge) ?? [], near = list.find((c) => Math.abs(c.s - s) < 1)
        const end = s < 1 ? other.a : s > length - 1 ? other.b : near ? near.node : node
        const goal = s < 1 ? other.p[0] : s > length - 1 ? other.p[other.p.length - 1] : near ? near.at : to
        let wide = false, street = false
        streets.each((at[0] + goal[0]) / 2, (at[1] + goal[1]) / 2, d / 2 + 2, (k) => {
          const { p, v = 8 } = roads[k]
          for (let i = 1; i < p.length; i++) if (crossing(at, goal, p[i - 1], p[i])) {
            street = true
            if (v >= 11) wide = true
          }
        })
        if (wide) continue
        if (end === node) {
          node++
          cuts.set(edge, list)
          list.push({ s, node: end, at: to })
        }
        const key = n < end ? `${n} ${end}` : `${end} ${n}`
        taken.push(angle)
        if (n === end || made.has(key)) continue
        made.add(key)
        joins.push({ a: n, b: end, p: [at, goal], w: 0.6, j: 1, ...(street ? { x: 1 as const } : {}) })
      }
    }
  })
  // Onde uma ligação chega no meio de um caminho, ele vira dois.
  const whole = edges.flatMap((e, i): Joined[] => {
    const list = cuts.get(i)?.sort((a, b) => a.s - b.s)
    if (!list) return [e]
    const out: Joined[] = []
    const total = e.p.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - e.p[i][0], p[1] - e.p[i][1]), 0), lift = (s: number) => rise({ points: e.p, heights: e.h, length: total }, s)
    let piece: Point[] = [e.p[0]], up = [e.h?.[0] ?? null], first = e.a, walked = 0, k = 0
    const cut = (h: (number | null)[]) => e.h ? { h } : {}
    for (let j = 1; j < e.p.length; j++) {
      const length = Math.hypot(e.p[j][0] - e.p[j - 1][0], e.p[j][1] - e.p[j - 1][1])
      while (k < list.length && list[k].s <= walked + length) {
        out.push({ ...e, a: first, b: list[k].node, p: [...piece, list[k].at], ...cut([...up, lift(list[k].s)]) })
        piece = [list[k].at]
        up = [lift(list[k].s)]
        first = list[k++].node
      }
      piece.push(e.p[j])
      up.push(e.h?.[j] ?? null)
      walked += length
    }
    return [...out, { ...e, a: first, p: piece, ...cut(up) }]
  })
  return [...whole, ...joins].filter((e) => Math.hypot(e.p[0][0] - e.p[1][0], e.p[0][1] - e.p[1][1]) > 0.01 || e.p.length > 2)
}

/** A malha dos pedestres, com o caminho mais curto entre dois lugares dela. */
export class Ways {
  readonly net: Network
  private grid: Grid
  /** Ligações já conferidas contra as paredes (1) e as que batem em uma delas (2). */
  private checked: Uint8Array
  private index = new Map<number, number>()
  private out: number[][] = []
  private cost: Float64Array
  private via: Int32Array
  private stamp: Uint32Array
  private turn = 0
  private heap: number[] = []
  private rank: number[] = []

  constructor(paths: Edge[], roads: Edge[] = []) {
    const edges = stitch(paths, roads)
    this.net = new Network(edges)
    this.grid = new Grid(edges)
    this.checked = new Uint8Array(edges.length)
    const id = (n: number) => {
      let i = this.index.get(n)
      if (i === undefined) this.index.set(n, i = this.out.push([]) - 1)
      return i
    }
    // Cada trecho rende dois sentidos seguidos: o par de l é l ^ 1.
    this.net.legs.forEach((leg, l) => { this.out[id(leg.from)].push(l); id(leg.to) })
    this.cost = new Float64Array(this.out.length)
    this.via = new Int32Array(this.out.length)
    this.stamp = new Uint32Array(this.out.length)
  }

  crosses(leg: Leg) { return (leg.edge as Joined).x === 1 }
  indoor(leg: Leg) { return (leg.edge as Joined).i === 1 }
  back(leg: Leg) { const [a, b] = [this.net.legs[leg.id * 2], this.net.legs[leg.id * 2 + 1]]; return a === leg ? b : a }

  /** O ponto da malha mais próximo, no nível da rua; ok pode recusar. */
  nearest(x: number, y: number, r: number, ok?: (px: number, py: number) => boolean): Foot | null {
    let best = r, found = -1, at = 0
    this.grid.each(x, y, r, (edge, s, d, px, py) => {
      if (d < best && !(this.net.legs[edge * 2].edge as Joined).j && rise(this.net.legs[edge * 2], s) === null && (!ok || ok(px, py))) [best, found, at] = [d, edge, s]
    })
    return found < 0 ? null : { leg: this.net.legs[found * 2], s: at, d: best }
  }

  /** Trechos que passam a até r metros, uma vez cada; sem as ligações das esquinas. */
  around(x: number, y: number, r: number): Leg[] {
    const seen = new Set<number>()
    this.grid.each(x, y, r, (edge) => seen.add(edge))
    return [...seen].map((e) => this.net.legs[e * 2]).filter((l) => !(l.edge as Joined).j)
  }

  private push(node: number, rank: number) {
    const { heap, rank: ranks } = this
    let i = heap.push(node) - 1
    ranks.push(rank)
    while (i) {
      const up = (i - 1) >> 1
      if (ranks[up] <= rank) break
      heap[i] = heap[up]; ranks[i] = ranks[up]
      i = up
    }
    heap[i] = node; ranks[i] = rank
  }
  private pop(): number {
    const { heap, rank: ranks } = this, top = heap[0], node = heap.pop()!, rank = ranks.pop()!, n = heap.length
    if (!n) return top
    let i = 0
    for (;;) {
      let k = i * 2 + 1
      if (k >= n) break
      if (k + 1 < n && ranks[k + 1] < ranks[k]) k++
      if (ranks[k] >= rank) break
      heap[i] = heap[k]; ranks[i] = ranks[k]
      i = k
    }
    heap[i] = node; ranks[i] = rank
    return top
  }

  /** Caminho de quem está em from, na distância s, até to, na distância at (no sentido de to). Escreve em route; false se não houver. */
  plan(from: Leg, s: number, to: Leg, at: number, route: Route, walls: Walls): boolean {
    const { legs } = this.net, { cost, via, stamp, index, out } = this, turn = ++this.turn
    if (from.id === to.id) {
      const same = from === to ? at : to.length - at, ahead = same >= s
      route.legs.length = 0
      route.legs.push(ahead ? from : this.back(from))
      route.at = 0
      route.end = ahead ? same : from.length - same
      return true
    }
    this.heap.length = this.rank.length = 0
    const goal = to.points[0], a = index.get(to.from)!, b = index.get(to.to)!
    const open = (n: number, c: number, l: number, [x, y]: Point) => {
      if (stamp[n] === turn && cost[n] <= c) return
      stamp[n] = turn
      cost[n] = c
      via[n] = l
      this.push(n, c + Math.max(0, Math.hypot(x - goal[0], y - goal[1]) - to.length))
    }
    const l0 = legs.indexOf(from, from.id * 2)
    open(index.get(from.to)!, from.length - s, -1 - l0, from.points[from.points.length - 1])
    open(index.get(from.from)!, s, -1 - (l0 ^ 1), from.points[0])
    let total = Infinity, last = -1, done = 0
    while (this.heap.length && done++ < WORK) {
      if (this.rank[0] >= total) break
      const n = this.pop(), c = cost[n]
      if (n === a && c + at < total) [total, last] = [c + at, n]
      if (n === b && c + to.length - at < total) [total, last] = [c + to.length - at, n]
      for (const l of out[n]) {
        const leg = legs[l]
        // Esquina atravessada na rua custa mais: quem pode, segue pela calçada.
        if (this.checked[leg.id] < 2) open(index.get(leg.to)!, c + leg.length * (this.crosses(leg) ? 2 : 1), l, leg.points[leg.points.length - 1])
      }
    }
    if (last < 0) return false
    const list = route.legs
    list.length = 0
    list.push(last === a && (a !== b || at <= to.length / 2) ? to : this.back(to))
    for (let n = last, l = via[n]; ; l = via[n]) {
      const leg = legs[l < 0 ? -1 - l : l]
      list.push(leg)
      if (l < 0) break
      n = index.get(leg.from)!
    }
    list.reverse()
    route.at = 0
    route.end = list[list.length - 1] === to ? at : to.length - at
    // As paredes de cada bairro só existem com ele por perto: as ligações são conferidas quando alguém vai usá-las.
    for (const leg of list) if ((leg.edge as Joined).j && !this.checked[leg.id]) {
      const [p, q] = leg.points
      this.checked[leg.id] = walls.sight(p[0], p[1], q[0], q[1]) < 1 ? 2 : 1
      if (this.checked[leg.id] === 2) return false
    }
    return true
  }
}
