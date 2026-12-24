import type { Lite } from '../overpass.ts'
import { type Bay, BAYS } from '../facades.ts'
import { distance, tileAt, type TileData } from '../tiles.ts'
import { type Building, type Elemento, type Fix as Dress, type Point, type Rings, within } from '../types.ts'

/** Onde cada tipo fica no mapa; igual a KINDS em tools/correcoes.py. */
export const KINDS = {
  arvore: { comum: 'trees', alta: 'shade', imperial: 'royal', palmeira: 'palms' },
  poste: { globo: 'globes', orla: 'lamps' },
  banco: { orla: 'benches' },
} as const
export type Kind = keyof typeof KINDS
/** Peças com volume, como em Elemento (src/types.ts). */
export const PARTS: Elemento[] = ['curva', 'pilotis', 'balanco', 'arcos', 'cunhais', 'balaustrada', 'aletas', 'torre']

/** O que se pode pedir para um prédio, com os nomes de tools/correcoes.toml. */
export interface Aspect {
  altura?: number; andares?: number; cor?: string; telhado?: Dress['telhado']; janelas?: [Bay, Bay]; terreo?: [Bay, Bay]; sem_loja?: boolean; marquise?: boolean; elementos?: Elemento[]
}
/** canto: primeiro vértice do prédio, para um rascunho antigo não acertar outro. Não vai para o arquivo. */
export interface OldFix extends Aspect { kind: 'predio'; ponto: Point; canto: Point; marco?: string; remover?: true }
export interface NewFix extends Aspect { kind: 'novo_predio'; ponto: Point; largura: number; fundo: number; rumo: number }
/** tipo só vai para o arquivo em peça nova. */
export interface SpotFix { kind: Kind; tipo: string; em?: Point; para?: Point; remover?: true; acrescentar?: Point; rumo?: number }
export type Entry = OldFix | NewFix | SpotFix

/** O que se aponta na cena. fix: a correção do rascunho que já existe para ele. */
export interface Block { kind: 'predio'; b: Building; fix?: OldFix | NewFix }
export interface Spot { kind: Kind; tipo: string; at: Point; rumo: number | null; fix?: SpotFix }
export type Thing = Block | Spot

export interface FarTile { boxes: number[]; trees: number[]; looks?: Record<string, Dress>; decks?: Lite[] }
export interface Source {
  keys: string[]
  read(key: string): TileData
  far: Record<string, FarTile>
  /** Marcos, área desenhada e percurso do começo: da base. */
  base: { buildings: Building[]; area: Rings; route: Point[] }
}

/** Arredonda como o Python, que faz o mapa de verdade. */
export const round = (v: number, digits: number) => Number(v.toFixed(digits)) || 0
const whole = (v: number) => { const r = Math.round(v); return Math.abs(v % 1) === 0.5 && r % 2 ? r - 1 : r }
const code = (v: number) => Math.abs(Math.floor(v + 0.5))
/** Sorteio da aparência (src/buildings.ts) e código em src/map/origem.json. */
const luck = (b: Building) => code(b.p[0][0][0] * 73.13 + b.p[0][0][1] * 191.7)
export const origin = (b: Building) => code(b.p[0][0][0] * 731.3 + b.p[0][0][1] * 1917.7)

const box = (ring: Point[]) => {
  let [w, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [x, y] of ring) { w = Math.min(w, x); s = Math.min(s, y); e = Math.max(e, x); n = Math.max(n, y) }
  return [w, s, e, n]
}
const middle = (ring: Point[]): Point => { const [w, s, e, n] = box(ring); return [(w + e) / 2, (s + n) / 2] }
/** Quadrado de que o prédio faz parte. */
export const homeOf = (b: Building) => tileAt(...middle(b.p[0]))
const area = (ring: Point[]) => Math.abs(ring.reduce((t, a, i) => { const b = ring[(i + 1) % ring.length]; return t + a[0] * b[1] - b[0] * a[1] }, 0)) / 2
export const contains = ([outer, ...holes]: Rings, x: number, y: number) => within(outer, x, y) && !holes.some((h) => within(h, x, y))

const toEdge = (a: Point, b: Point, x: number, y: number) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t)
}
const toWall = (rings: Rings, x: number, y: number) => Math.min(...rings.flatMap((r) => r.map((a, i) => toEdge(a, r[(i + 1) % r.length], x, y))))

/** Área de um contorno dentro de um retângulo anti-horário. */
function overlap(ring: Point[], rect: Point[]) {
  let left = ring
  rect.forEach((a, i) => {
    const b = rect[(i + 1) % 4], side = (p: Point) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
    const out: Point[] = []
    left.forEach((p, k) => {
      const q = left[(k + 1) % left.length], d = side(p), e = side(q)
      if (d >= 0) out.push(p)
      if (d >= 0 !== e >= 0) out.push([p[0] + (q[0] - p[0]) * d / (d - e), p[1] + (q[1] - p[1]) * d / (d - e)])
    })
    left = out
  })
  return left.length > 2 ? area(left) : 0
}

/** Retângulo de um prédio novo; o mesmo de footprint em tools/correcoes.py. */
export function footprint({ ponto: [x, y], largura, fundo, rumo }: NewFix): Point[] {
  const a = (rumo * Math.PI) / 180, w = largura / 2, d = fundo / 2, [c, s] = [Math.cos(a), Math.sin(a)]
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]): Point => [round(x + i * w * c + j * d * s, 2), round(y - i * w * s + j * d * c, 2)])
}

/** Cópia do prédio com a aparência pedida; o mesmo de dressed em tools/correcoes.py. */
export function dressed(b: Building, f: Aspect): Building {
  const out: Building = { ...b }, x: Dress = { ...b.x }
  if (f.altura !== undefined || f.andares !== undefined) {
    delete x.andares
    out.h = round(f.altura ?? f.andares! * 3.2 + 0.6, 1)
    if (f.altura !== undefined && f.andares !== undefined) x.andares = f.andares
  }
  if (f.cor) x.cor = parseInt(f.cor.slice(1), 16)
  if (f.elementos) x.elementos = f.elementos
  if (f.marquise !== undefined) x.marquise = f.marquise
  if (f.telhado) x.telhado = f.telhado
  if (f.janelas) x.janelas = f.janelas
  if (f.terreo) x.terreo = f.terreo
  if (f.sem_loja) out.s = 1
  else if (f.sem_loja === false) delete out.s
  // Quem fica como estava guarda o mesmo texto, com os campos na mesma ordem, para se saber que nada mudou.
  const text = (v: Dress = {}) => JSON.stringify(Object.entries(v).sort(([p], [q]) => p < q ? -1 : 1))
  if (text(x) !== text(b.x)) { if (Object.keys(x).length) out.x = x; else delete out.x }
  return out
}

const spots = (tile: TileData, kind: Kind, tipo: string): number[][] => {
  const name = (KINDS[kind] as Record<string, string>)[tipo]
  return name in tile.orla ? tile.orla[name as 'lamps'] : tile[name as 'trees']
}
/** Tipos que olham para algum lado. */
export const turns = (kind: Kind, tipo: string) => tipo === 'orla' && kind !== 'arvore'
/** Rumo em graus a partir do norte -> direção no mapa. */
const radians = (rumo = 0) => round((rumo * Math.PI) / 180, 2)
const same = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.06
const isSpot = (f: Entry): f is SpotFix => f.kind in KINDS

class Lost extends Error {}
interface State { tiles: Map<string, TileData>; fixOf: Map<Building, OldFix | NewFix>; from: Map<Building, number> }

/** O mapa com o rascunho por cima. Não desenha nada: diz o que mudou, e gera o texto para tools/correcoes.toml. */
export class Model {
  fixes: Entry[] = []
  /** Celular: os prédios longe do percurso têm menos relevo. */
  light = false
  private source: Source
  private past: Entry[][] = []
  private future: Entry[][] = []
  private read = new Map<string, TileData>()
  private state: State = { tiles: new Map(), fixOf: new Map(), from: new Map() }
  private keys: Set<string>

  constructor(source: Source) {
    this.source = source
    this.keys = new Set(source.keys)
  }

  /** O quadrado como está no jogo, sem o rascunho. */
  original(key: string): TileData {
    let tile = this.read.get(key)
    if (!tile) this.read.set(key, tile = this.source.read(key))
    return tile
  }
  tile(key: string): TileData { return this.state.tiles.get(key) ?? this.original(key) }
  /** Há prédio neste ponto? */
  built(x: number, y: number) { return !!this.at(x, y, (k) => this.tile(k)) }
  get route() { return this.source.base.route }
  near(x: number, y: number, reach: number) { return this.source.keys.filter((k) => distance(k, x, y) <= reach) }

  /** Prédios de um quadrado, com o rascunho. */
  blocks(key: string): Block[] { return this.tile(key).buildings.map((b) => ({ kind: 'predio', b, fix: this.state.fixOf.get(b) })) }
  landmarks(): Block[] {
    return this.source.base.buildings.map((b) => {
      const fix = this.fixes.find((f): f is OldFix => f.kind === 'predio' && f.marco === b.n)
      return { kind: 'predio', b: fix ? dressed(b, fix) : b, fix }
    })
  }
  /** Árvores, postes e bancos de um quadrado, com o rascunho. */
  spots(key: string): Spot[] {
    const tile = this.tile(key)
    return (Object.keys(KINDS) as Kind[]).flatMap((kind) => Object.keys(KINDS[kind]).flatMap((tipo) => spots(tile, kind, tipo).map((v): Spot => {
      const at: Point = [v[0], v[1]]
      return { kind, tipo, at, rumo: turns(kind, tipo) ? Math.round((v[2] * 180) / Math.PI) : null,
        fix: this.fixes.find((f): f is SpotFix => f.kind === kind && !(f as SpotFix).remover && same((f as SpotFix).para ?? (f as SpotFix).acrescentar!, at)) }
    })))
  }

  /** O menor prédio que contém o ponto, como em tools/correcoes.py. */
  private at(x: number, y: number, tile: (key: string) => TileData): Building | null {
    let best: Building | null = null, least = Infinity
    const look = (b: Building) => {
      if (!contains(b.p, x, y)) return
      const size = area(b.p[0]) - b.p.slice(1).reduce((t, h) => t + area(h), 0)
      if (size < least) { least = size; best = b }
    }
    for (const k of this.near(x, y, 200)) tile(k).buildings.forEach(look)
    this.source.base.buildings.forEach(look)
    return best
  }

  /** Um ponto dentro deste prédio e de nenhum menor: é como o arquivo de correções o reconhece. */
  pointIn(b: Building): Point | null {
    const [w, s, e, n] = box(b.p[0]), tile = (k: string) => this.original(k)
    const near = this.near(...middle(b.p[0]), 200).flatMap((k) => tile(k).buildings).filter((o) => { const [a, c, d, f] = box(o.p[0]); return a < e && d > w && c < n && f > s })
    for (const grid of [7, 23, 71]) {
      const found: { p: Point; room: number }[] = []
      for (let i = 1; i < grid; i++) for (let j = 1; j < grid; j++) {
        const p: Point = [round(w + ((e - w) * i) / grid, grid > 23 ? 2 : 1), round(s + ((n - s) * j) / grid, grid > 23 ? 2 : 1)]
        // Longe também das paredes de quem se sobrepõe: ali a dúvida é maior.
        if (contains(b.p, ...p)) found.push({ p, room: Math.min(...near.map((o) => toWall(o.p, ...p))) })
      }
      for (const { p, room } of found.sort((a, c) => c.room - a.room)) if (room > 0.02 && this.at(...p, tile) === b) return p
    }
    return null
  }

  /** Aplica uma lista de correções ao mapa original. */
  private apply(fixes: Entry[]): State {
    const tiles = new Map<string, TileData>(), fixOf: State['fixOf'] = new Map(), from: State['from'] = new Map(), built = new Set<string>()
    const lists = new Map<string, (Building | null)[]>()
    const open = (key: string) => {
      let tile = tiles.get(key)
      if (!tile) {
        const was = this.original(key)
        tiles.set(key, tile = { ...was, buildings: [...was.buildings], trees: [...was.trees], shade: [...was.shade], royal: [...was.royal], globes: [...was.globes],
          orla: { lamps: [...was.orla.lamps], benches: [...was.orla.benches], palms: [...was.orla.palms] } })
        lists.set(key, [...was.buildings])
      }
      return tile
    }
    for (const f of fixes) if (f.kind === 'predio' && !f.marco) {
      const b = this.at(...f.ponto, (k) => this.original(k))
      if (!b || !same(b.p[0][0], f.canto)) throw new Lost()
      const key = homeOf(b)
      open(key)
      built.add(key)
      const i = this.original(key).buildings.indexOf(b), next = f.remover ? null : dressed(b, f)
      lists.get(key)![i] = next
      if (next) { fixOf.set(next, f); from.set(next, i) }
    }
    for (const f of fixes) if (f.kind === 'novo_predio') {
      const b = dressed({ p: [footprint(f)], h: 0, k: 0 }, f), key = homeOf(b)
      if (!this.keys.has(key)) throw new Lost()
      open(key)
      built.add(key)
      lists.get(key)!.push(b)
      fixOf.set(b, f)
    }
    for (const [key, list] of lists) tiles.get(key)!.buildings = list.filter((b) => b !== null)
    // Vizinhos de parede que moram em outro quadrado: decidem onde não há janela.
    const current = (k: string) => tiles.get(k) ?? this.original(k)
    for (const key of new Set([...built].flatMap((k) => this.around(k)))) {
      const rim = this.rim(key, current)
      if (JSON.stringify(rim.map((r) => JSON.stringify(r)).sort()) !== JSON.stringify(this.original(key).rim.map((r) => JSON.stringify(r)).sort())) open(key).rim = rim
    }
    for (const kind of Object.keys(KINDS) as Kind[]) for (const f of fixes) if (isSpot(f) && f.kind === kind) {
      const turn = f.rumo === undefined ? [] : [radians(f.rumo)]
      const put = (tipo: string, spot: number[]) => {
        const key = tileAt(spot[0], spot[1])
        if (!this.keys.has(key)) throw new Lost()
        spots(open(key), kind, tipo).push(spot)
      }
      if (f.acrescentar) {
        const key = tileAt(...f.acrescentar)
        if (this.keys.has(key) && spots(current(key), kind, f.tipo).some((v) => same([v[0], v[1]], f.acrescentar!))) throw new Lost('Já existe uma peça igual neste ponto.')
        put(f.tipo, [...f.acrescentar, ...(turns(kind, f.tipo) || f.tipo === 'palmeira' ? turn.length ? turn : [0] : [])])
        continue
      }
      const key = tileAt(...f.em!), list = this.keys.has(key) ? spots(open(key), kind, f.tipo) : [], i = list.findIndex((v) => same([v[0], v[1]], f.em!))
      if (i < 0) throw new Lost()
      const old = list[i], next = f.para && [...f.para, ...(old.length > 2 && turn.length ? turn : old.slice(2))]
      // No mesmo quadrado troca sem mudar a ordem: o desenho das palmeiras depende dela.
      if (next && tileAt(...f.para!) === key) { list[i] = next; continue }
      list.splice(i, 1)
      if (next) put(f.tipo, next)
    }
    return { tiles, fixOf, from }
  }

  private around(key: string) {
    const [i, j] = key.split('_').map(Number)
    return [-1, 0, 1].flatMap((a) => [-1, 0, 1].map((b) => `${i + a}_${j + b}`)).filter((k) => this.keys.has(k))
  }

  /** Como em cut_map.py: caixas a menos de 0,7 m. */
  rim(key: string, tile: (key: string) => TileData): Building[] {
    const mine = tile(key).buildings.map((b) => box(b.p[0])), found = new Map<string, Building>()
    for (const k of this.around(key)) if (k !== key) for (const b of tile(k).buildings) {
      const [w, s, e, n] = box(b.p[0])
      if (!mine.some((m) => w <= m[2] + 0.7 && e >= m[0] - 0.7 && s <= m[3] + 0.7 && n >= m[1] - 0.7)) continue
      const r = { p: [b.p[0]], h: b.h } as Building
      found.set(JSON.stringify(r), r)
    }
    return [...found.values()]
  }

  /** O que impede esta lista de valer, com as regras de tools/correcoes.py; null se está tudo certo. */
  private problem(fixes: Entry[], state: State): string | null {
    const { base } = this.source, tile = (k: string) => state.tiles.get(k) ?? this.original(k)
    for (const [b, f] of state.fixOf) if (f.kind === 'novo_predio') {
      const rect = b.p[0]
      if (![...rect, f.ponto].every((p) => contains(base.area, ...p))) return 'O prédio ficaria fora da área desenhada.'
      const others = [...this.near(...f.ponto, 200).flatMap((k) => tile(k).buildings), ...base.buildings]
      if (others.some((o) => o !== b && overlap(o.p[0], rect) - o.p.slice(1).reduce((t, h) => t + overlap(h, rect), 0) > 0.9)) return 'Aí já existe outro prédio. Remova-o antes ou escolha outro lugar.'
      const { route } = base
      for (let i = 1; i < route.length; i++) {
        const steps = Math.ceil(Math.hypot(route[i][0] - route[i - 1][0], route[i][1] - route[i - 1][1]) / 0.25)
        for (let k = 0; k <= steps; k++) {
          const p: Point = [route[i - 1][0] + ((route[i][0] - route[i - 1][0]) * k) / steps, route[i - 1][1] + ((route[i][1] - route[i - 1][1]) * k) / steps]
          if (contains([rect], ...p) || toWall([rect], ...p) < 0.8) return 'O prédio fecharia o percurso do começo do jogo.'
        }
      }
    }
    for (const f of fixes) if (isSpot(f)) {
      const at = f.para ?? f.acrescentar
      if (!at) continue
      if (!contains(base.area, ...at)) return 'Aí fica fora da área desenhada.'
      const others = [...this.near(...at, 200).flatMap((k) => tile(k).buildings), ...base.buildings]
      if (others.some((b) => contains(b.p, ...at) || toWall(b.p, ...at) < 0.01)) return 'Aí fica dentro de um prédio.'
    }
    return null
  }

  /** Troca a lista de correções. Devolve os quadrados que mudaram, ou o motivo de não poder. */
  private swap(fixes: Entry[]): string[] | string {
    let next: State
    try { next = this.apply(fixes) } catch (e) {
      if (e instanceof Lost) return e.message || 'Não achei o alvo desta correção.'
      throw e
    }
    const problem = this.problem(fixes, next)
    if (problem) return problem
    const before = this.state, text = (s: State, k: string) => JSON.stringify(s.tiles.get(k) ?? this.original(k))
    const changed = [...new Set([...before.tiles.keys(), ...next.tiles.keys()])].filter((k) => text(before, k) !== text(next, k))
    this.fixes = fixes
    this.state = next
    return changed
  }

  /** Acrescenta, troca (put no lugar de old) ou retira uma correção. */
  change(old: Entry | undefined, put: Entry | null): string[] | string {
    const at = old ? this.fixes.indexOf(old) : -1, list = [...this.fixes]
    if (at < 0) { if (put) list.push(put) }
    else list.splice(at, 1, ...(put ? [put] : []))
    const was = this.fixes, result = this.swap(list)
    if (typeof result !== 'string') { this.past.push(was); this.future = [] }
    return result
  }
  clear() {
    const was = this.fixes, result = this.swap([])
    if (was.length) { this.past.push(was); this.future = [] }
    return result as string[]
  }
  undo() { return this.travel(this.past, this.future) }
  redo() { return this.travel(this.future, this.past) }
  get canUndo() { return this.past.length > 0 }
  get canRedo() { return this.future.length > 0 }
  private travel(from: Entry[][], to: Entry[][]): string[] {
    const list = from.pop()
    if (!list) return []
    to.push(this.fixes)
    return this.swap(list) as string[]
  }

  /** Volta com um rascunho guardado. dropped: quantas já estão no mapa ou perderam o alvo. */
  restore(list: unknown): { changed: string[]; dropped: number } {
    const changed = new Set<string>()
    let dropped = 0
    for (const f of Array.isArray(list) ? list : []) {
      const was = this.fixes, result = valid(f) ? this.swap([...was, f]) : ''
      const marco = valid(f) && f.kind === 'predio' && f.marco
      if (typeof result === 'string' || !(result.length || (marco && this.source.base.buildings.some((b) => b.n === marco && b.h !== (f as OldFix).altura)))) {
        dropped++
        this.swap(was)
      } else result.forEach((k) => changed.add(k))
    }
    return { changed: [...changed], dropped }
  }

  /** Versão leve de um quadrado, no formato de longe.json. */
  far(key: string): FarTile {
    const was = this.source.far[key] ?? { boxes: [], trees: [] }, tile = this.tile(key), out: FarTile = { boxes: [], trees: [], ...(was.decks ? { decks: was.decks } : {}) }
    // Prédio minúsculo não tem caixa: as que há seguem a ordem dos prédios.
    const boxOf = new Map<number, number[]>()
    let j = 0
    this.original(key).buildings.forEach((b, i) => {
      // Pode haver caixa a mais: a do prédio que deu lugar ao de uma ficha.
      for (let k = j; k < was.boxes.length; k += 8) if (was.boxes[k + 6] === luck(b) && was.boxes[k + 5] === b.h) {
        boxOf.set(i, was.boxes.slice(k, k + 8))
        j = k + 8
        break
      }
    })
    for (const b of tile.buildings) {
      const f = this.state.fixOf.get(b), i = f ? this.state.from.get(b) : this.original(key).buildings.indexOf(b)
      let one = i === undefined ? undefined : boxOf.get(i)
      if (f?.kind === 'novo_predio') one = [round(f.ponto[0], 1), round(f.ponto[1], 1), f.largura, f.fundo, ((Math.round(-f.rumo) % 180) + 180) % 180, b.h, luck(b), 1]
      if (!one) continue
      if (b.x) (out.looks ??= {})[out.boxes.length / 8] = b.x
      out.boxes.push(...one.slice(0, 5), b.h, ...one.slice(6))
    }
    for (const [x, y] of [...tile.trees, ...tile.shade, ...tile.royal]) out.trees.push(whole(x), whole(y))
    return out
  }

  /** Os blocos para colar no fim de tools/correcoes.toml. */
  toml(): string {
    const order = ['predio', 'novo_predio', ...Object.keys(KINDS)]
    return [...this.fixes].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)).map(written).join('\n')
  }
}

const say = (v: unknown): string => Array.isArray(v) ? `[${v.map(say).join(', ')}]` : typeof v === 'string' ? JSON.stringify(v) : String(v)
const ORDER = ['marco', 'ponto', 'em', 'para', 'acrescentar', 'tipo', 'largura', 'fundo', 'rumo', 'altura', 'andares', 'cor', 'telhado', 'janelas', 'terreo', 'marquise', 'elementos', 'sem_loja', 'remover']
function written(f: Entry): string {
  const skip = (k: string) => (k === 'ponto' && 'marco' in f && f.marco) || (k === 'tipo' && !('acrescentar' in f && f.acrescentar))
  return [`[[${f.kind}]]`, ...ORDER.filter((k) => (f as unknown as Record<string, unknown>)[k] !== undefined && !skip(k))
    .map((k) => `${k} = ${say((f as unknown as Record<string, unknown>)[k])}`)].join('\n') + '\n'
}

const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v)
const pt = (v: unknown) => Array.isArray(v) && v.length === 2 && v.every(num)
const opt = (v: unknown, ok: (v: unknown) => boolean) => v === undefined || ok(v)
/** O rascunho vem do navegador: só entra o que tem a forma certa. */
function valid(f: unknown): f is Entry {
  if (!f || typeof f !== 'object') return false
  const v = f as Record<string, unknown>, pair = (k: unknown) => Array.isArray(k) && k.length === 2 && k.every((b) => BAYS.includes(b))
  const look = opt(v.altura, (h) => num(h) && (h as number) >= 1 && (h as number) <= 300) && opt(v.andares, (n) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 90)
    && opt(v.cor, (c) => /^#[0-9a-f]{6}$/i.test(String(c))) && opt(v.telhado, (t) => ['telha', 'platibanda', 'laje'].includes(String(t))) && opt(v.janelas, pair) && opt(v.terreo, pair) && opt(v.marquise, (m) => typeof m === 'boolean')
    && opt(v.elementos, (e) => Array.isArray(e) && e.every((p) => PARTS.includes(p)))
  if (v.kind === 'predio') return look && pt(v.ponto) && pt(v.canto) && opt(v.marco, (m) => typeof m === 'string')
  if (v.kind === 'novo_predio') return look && pt(v.ponto) && [v.largura, v.fundo, v.rumo].every(num) && (num(v.altura) || num(v.andares))
  if (!(String(v.kind) in KINDS) || !(String(v.tipo) in KINDS[v.kind as Kind]) || !opt(v.rumo, num)) return false
  return v.acrescentar ? pt(v.acrescentar) : pt(v.em) && (v.remover === true || pt(v.para))
}
