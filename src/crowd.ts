import type { Walls } from './collision.ts'
import { dice, rise, wrap, type Edge, type Leg } from './network.ts'
import type { Place } from './places/index.ts'
import { ground, height } from './relief.ts'
import { ACTIVITIES, type Activity, DUSK, favor, type Move, presence, PROFILES, type Profile } from './routines.ts'
import { LINES, type Moment, suits, TALKED } from './speech.ts'
import { type Slot, type Source, type Spot, Spots } from './spots.ts'
import type { Point } from './types.ts'
import { type Route, walkTo, Ways } from './ways.ts'

/**
 * Pessoas em volta de quem joga até FAR; além de KEEP reaparecem em outro lugar.
 * SHOWN: até aqui, sem parede no meio, se nota alguém surgindo ou sumindo.
 */
const FAR = 120, KEEP = 125, LOST = 175, SHOWN = 105
/** Onde ficam os que não estão na rua: longe de tudo, fora do desenho. */
const AWAY = 1e6
/** Afastamento do assento em que se fica em pé antes de sentar. */
const FEET = 0.62
/** Passo mais rápido de um pedestre com pressa, em m/s. */
const HURRY = 2.7
/** Mais curto que isto é bicicleta, em metros. */
const BIKE = 2.5
/** Quantas frases outras precisam passar antes de uma se repetir, e até onde de um lugar se fala dele, em metros. */
const FRESH = 8, NEAR = 45
/** Quanto a fase do passo avança por metro andado. */
export const STRIDE = 3.6

type Phase = 'caminho' | 'chegando' | 'ficando' | 'levantando' | 'fora'

export interface Person {
  /** z: altura do piso. */
  x: number; y: number; z: number; heading: number; speed: number; phase: number; look: number; size: number
  /** O que o desenho deve mostrar e, sentado, a altura do assento sobre o chão (0 em pé). */
  move: Move; seat: number
  profile: Profile
  activity: Activity
  leg: Leg; s: number; pace: number; side: number
  /** Tempo parado diante de um obstáculo, e quanto ainda falta para contorná-lo. */
  stuck: number; dodge: number
  id: number
  /** Quem anda junto; o primeiro decide por todos. */
  party: Person[]
  state: Phase
  spot: Spot | null; slot: number
  /** Quanto falta: do que se está fazendo, para pensar de novo, para trocar de movimento, do susto e da olhada. */
  left: number; think: number; shift: number; scare: number; stare: number
  route: Route; bound: boolean
  retry: number
  /** Distância até onde devia estar, espaço livre à direita e quando medir de novo. */
  gap: number; room: number; look2: number
  /** Há quanto tempo não chega mais perto de onde devia estar, e o mais perto que chegou. */
  jam: number; best: number
  /** Contornando um carro parado: por mais este tempo o caminho segue adiante, para o destino não ficar embaixo dele. */
  detour: number; way: number
  /** Embalo do susto e empurrão dos vizinhos. */
  vx: number; vy: number; nx: number; ny: number
  /** O que se olha de longe e quanto falta até poder levar outro susto. */
  tx: number; ty: number; calm: number
  /** Segundos até reagir à chuva; negativo quando já reagiu. */
  nerve: number
}
/**
 * z: altura do piso. tilt: em uma passagem, quanto ela sobe por metro para a frente; fora delas quem manda é o terreno.
 * width em metros e mass em toneladas; sem eles, vale um carro comum. horn: buzinando.
 */
export interface Mover { x: number; y: number; z: number; tilt?: number; heading: number; speed: number; length: number; width?: number; mass?: number; horn?: boolean }
/** Um em cima do viaduto e o outro embaixo? */
export const apart = (a: { z: number }, b: { z: number }) => Math.abs(a.z - b.z) > 2.2
/** O que o mundo diz às pessoas a cada passo. */
export interface Scene {
  /** Hora do dia, de 0 a 24, e força da chuva, de 0 a 1. */
  hour?: number; rain?: number
  /** Carro ou bicicleta de quem joga, que também está em cars: assusta mais que o trânsito, que freia. */
  mine?: Mover | null
  /** Quem joga não está na calçada: vai sobre rodas. */
  absent?: boolean
  /** Quem joga está sentado em um banco. */
  seated?: boolean
}
/** Uma frase no ar. */
export interface Voice { who: Person | null; text: string; left: number }

const NOTHING: Scene = {}, target: Point = [0, 0], center: Point = [0, 0]

/** A linha de quem anda até o destino passa por dentro da caixa de um carro? Visto dele: a = para a frente, b = para a direita. */
export function blocks(a: number, b: number, ta: number, tb: number, long: number, wide: number): boolean {
  let from = 0, to = 1
  for (let k = 0; k < 2; k++) {
    const p = k ? b : a, d = (k ? tb : ta) - p, half = (k ? wide : long) - 0.02
    if (Math.abs(d) < 1e-6) { if (Math.abs(p) > half) return false; continue }
    const u = (-half - p) / d, v = (half - p) / d
    from = Math.max(from, Math.min(u, v))
    to = Math.min(to, Math.max(u, v))
  }
  return from < to
}

/** Pedestres com rotina, em volta de quem joga. */
export class Crowd {
  readonly people: Person[] = []
  readonly ways: Ways
  readonly spots: Spots
  readonly voices: Voice[] = [{ who: null, text: '', left: 0 }, { who: null, text: '', left: 0 }]
  private random = dice(2026)
  private walls: Walls
  private leaders: Person[]
  /** Quantos estão dentro dos lugares, ou a caminho: o resto fica para a rua. */
  private indoors = 0
  private horn = false
  private close: Person[] = []
  private legs: Leg[] = []
  private legsAt: Point = [Infinity, Infinity]
  private heaviest = 1
  private me = { x: 0, y: 0, z: 0, speed: 0 }
  private hour = DUSK
  private rain = 0
  private wet = false
  private budget = 0
  private census = 0
  private quiet = 6
  private chatter = 12
  /** As últimas frases ditas, e quanto falta para alguém comentar que a chuva parou. */
  private recent: string[] = []
  private cleared = 0
  private seated = false
  private places: Place[]

  constructor(paths: Edge[], walls: Walls, count: number, x: number, y: number, { roads = [], places = [], indoor = [] }: { roads?: Edge[]; places?: Place[]; indoor?: Edge[] } = {}) {
    this.ways = new Ways([...paths, ...indoor.map((e) => ({ ...e, i: 1 }))], roads)
    this.spots = new Spots(this.ways, places)
    this.spots.lost = (spot) => { for (const id of [...spot.taken]) if (id >= 0) this.drop(this.people[id].party[0]) }
    this.walls = walls
    this.places = places.filter((p) => (TALKED as readonly string[]).includes(p.id))
    this.me.x = x
    this.me.y = y
    this.me.z = height(x, y)
    const names = Object.keys(PROFILES) as Profile[], due = names.map(() => 0)
    while (this.people.length < count) {
      // Os perfis entram em rodízio, na proporção de cada um; o sorteio só decide quem anda junto.
      names.forEach((n, i) => { due[i] += PROFILES[n].share })
      const best = due.indexOf(Math.max(...due)), profile = names[best], { pace, company } = PROFILES[profile]
      const n = Math.min(count - this.people.length, this.random() < company ? this.random() < 0.3 ? 3 : 2 : 1), party: Person[] = []
      due[best] -= names.reduce((sum, k) => sum + PROFILES[k].share, 0) * n
      const speed = pace[0] + this.random() * (pace[1] - pace[0])
      for (let k = 0; k < n; k++) {
        const id = this.people.length, p: Person = {
          x: AWAY, y: AWAY, z: 0, heading: 0, speed: 0, phase: this.random() * 6, look: id, size: 0.92 + this.random() * 0.14,
          move: 'andar', seat: 0, profile, activity: 'passeio', leg: this.ways.net.legs[0], s: 0, pace: speed, side: 0, stuck: 0, dodge: 0,
          id, party, state: 'fora', spot: null, slot: 0, left: 0, think: 0, shift: 0, scare: 0, stare: 0,
          route: { legs: [], at: 0, end: 0 }, bound: false, retry: 0, gap: 0, room: 0, look2: 0, jam: 0, best: 0, detour: 0, way: 1, vx: 0, vy: 0, nx: 0, ny: 0, tx: 0, ty: 0, calm: 0, nerve: -1,
        }
        party.push(p)
        this.people.push(p)
      }
    }
    this.leaders = this.people.filter((p) => p.party[0] === p)
    for (const p of this.leaders) this.place(p, 4, true)
  }

  /** Entrou um pedaço da cidade: dali saem os lugares em que se senta, espera, compra e conversa. */
  feed(key: string, data: Source, inside?: (x: number, y: number) => boolean) { this.spots.feed(key, data, inside) }
  forget(key: string) { this.spots.forget(key) }

  /** Vagas de sentar ocupadas, ou já prometidas, a até r metros. */
  sitting(x: number, y: number, r: number): Point[] {
    return this.people.flatMap((p): Point[] => {
      const slot = p.spot?.slots[p.slot]
      return slot?.seat && Math.hypot(slot.x - x, slot.y - y) < r && Math.hypot(p.x - slot.x, p.y - slot.y) < 3 ? [[slot.x, slot.y]] : []
    })
  }

  // ---- o que acontece em volta

  /** Algo chamou a atenção: tombo, laranjas. Quem está em cima pula; quem está perto olha. */
  event(kind: Moment, x: number, y: number) {
    let voice: Person | null = null, best = 14
    for (const p of this.people) {
      const d = Math.hypot(p.x - x, p.y - y)
      if (d > 14 || p.state === 'fora' || apart(p, this.me)) continue
      if (d < 2.5) this.startle(p, p.x - x, p.y - y, 2.4)
      else if (!p.seat && !this.ways.crosses(p.party[0].leg) && this.random() < 0.75) p.stare = 1.6 + this.random() * 2.4
      p.tx = x
      p.ty = y
      if (d < best && this.line(p, kind)) [voice, best] = [p, d]
    }
    if (!voice) return
    // Pelo menos o mais próximo olha.
    if (voice.scare <= 0 && !voice.seat) voice.stare = Math.max(voice.stare, 2)
    this.say(voice, kind, 3)
  }

  /** Quem está mais perto comenta o que vê passar, sem susto. */
  remark(kind: Moment, x: number, y: number) {
    let voice: Person | null = null, best = 6
    for (const p of this.people) {
      const d = Math.hypot(p.x - x, p.y - y)
      if (d < best && p.state !== 'fora' && !apart(p, this.me)) [voice, best] = [p, d]
    }
    if (voice) this.say(voice, kind, 5)
  }

  /** Quem joga, andando neste rumo, encostou em alguém que já estava parado? Quem vem andando desvia sozinho e não conta. */
  bumped(heading: number) {
    const { me } = this, sin = Math.sin(heading), cos = Math.cos(heading)
    return this.people.some((p) => {
      const dx = p.x - me.x, dy = p.y - me.y, d = Math.hypot(dx, dy)
      return d < 0.6 && p.state === 'ficando' && !p.seat && !apart(p, me) && dx * sin + dy * cos > d * 0.6
    })
  }

  /** Buzina: quem está na frente do carro sai do caminho. */
  honk(car: Mover) {
    const sin = Math.sin(car.heading), cos = Math.cos(car.heading)
    let first: Person | null = null, best = 22
    for (const p of this.people) {
      const dx = p.x - car.x, dy = p.y - car.y, ahead = dx * sin + dy * cos, side = dx * cos - dy * sin
      if (ahead < 0 || ahead > 22 || Math.abs(side) > 2.2 || p.seat || apart(p, car)) continue
      this.startle(p, cos * (side < 0 ? -1 : 1), -sin * (side < 0 ? -1 : 1), 3)
      if (ahead < best) [first, best] = [p, ahead]
    }
    if (first) this.say(first, car.length < BIKE ? 'bicicleta' : 'buzina', 3)
  }

  private startle(p: Person, dx: number, dy: number, speed: number) {
    const d = Math.hypot(dx, dy) || 1
    p.vx = (dx / d) * speed
    p.vy = (dy / d) * speed
    p.scare = 0.9
    p.calm = 3
    p.stare = 0
    if (p.seat) this.drop(p.party[0])
    p.seat = 0
  }

  /** O que esta pessoa diria agora; undefined se tudo o que combina com ela foi dito há pouco. */
  private line({ profile }: Person, moment: Moment): string | undefined {
    const lines = LINES[moment].filter((text) => suits(text, profile) && !this.recent.includes(text))
    return lines[Math.floor(this.random() * lines.length)]
  }

  /** Solta uma frase, se há quem escute e se já faz tempo da última. pause: silêncio mínimo desde a anterior, em segundos. Devolve se falou. */
  private say(p: Person, moment: Moment, pause = 0): boolean {
    if (this.quiet > pause || Math.hypot(p.x - this.me.x, p.y - this.me.y) > 14) return false
    const voice = this.voices.find((v) => v.left <= 0)
    if (!voice || this.voices.some((v) => v.left > 0 && v.who === p)) return false
    const text = this.line(p, moment)
    if (!text) return false
    this.recent = [text, ...this.recent].slice(0, FRESH)
    voice.who = p
    voice.text = text
    voice.left = 1.6 + text.length * 0.055
    this.quiet = 9 + this.random() * 7
    return true
  }

  // ---- onde se nasce e se some

  /** Daqui ninguém nota alguém surgindo. */
  private hidden(x: number, y: number) {
    const d = Math.hypot(x - this.me.x, y - this.me.y)
    if (d > SHOWN || d < 12) return d > SHOWN
    // O corpo inteiro atrás da parede, e não só o meio dele: uma fresta entre dois prédios já o mostra.
    const ox = ((y - this.me.y) / d) * 0.25, oy = ((this.me.x - x) / d) * 0.25
    for (let k = -2; k < 3; k++) if (this.walls.sight(this.me.x, this.me.y, x + ox * k, y + oy * k) === 1) return false
    return true
  }

  /** Já há gente que chegue dentro dos lugares; na chuva cabe mais. */
  private get full() { return this.indoors > this.people.length * (this.rain > 0.3 ? 0.4 : 0.22) }

  /** Caminhos em volta de quem joga. */
  private survey() {
    const { me, legsAt } = this
    if (this.legs.length && Math.hypot(me.x - legsAt[0], me.y - legsAt[1]) < 25) return
    const found = this.ways.around(me.x, me.y, FAR * 0.9)
    this.legsAt = [me.x, me.y]
    this.legs = found.length ? found : this.legs
    this.heaviest = Math.max(1, ...this.legs.map((l) => this.weight(l)))
  }
  /** Um calçadão com bancos e vitrines atrai mais que uma calçada vazia. */
  private weight(leg: Leg) { return this.ways.indoor(leg) ? this.full ? 0 : leg.length * 0.3 : leg.length * Math.max(1, leg.edge.w ?? 1) * (1 + Math.min(4, this.spots.pull.get(leg.id) ?? 0) * 0.6) }
  private someLeg(): Leg | null {
    this.survey()
    for (let i = 0; i < 12; i++) {
      const leg = this.legs[Math.floor(this.random() * this.legs.length)]
      if (leg && (i === 11 || this.random() * this.heaviest < this.weight(leg))) return this.random() < 0.5 ? leg : this.ways.back(leg)
    }
    return null
  }

  /** Põe o grupo na rua: já fazendo alguma coisa em um lugar, ou andando. Sem lugar escondido, fica para depois. */
  private place(p: Person, near: number, open: boolean): boolean {
    const { me } = this
    for (let i = open ? 40 : 6; i > 0; i--) {
      if (this.random() < 0.5) {
        const activity = this.pick(p), spot = this.choose(p, activity, me.x, me.y, FAR)
        if (!spot || Math.hypot(spot.x - me.x, spot.y - me.y) < near || !(open || spot.slots.every((s) => this.hidden(s.x, s.y)))) continue
        this.vacate(p)
        this.reserve(p, activity, spot)
        p.left = this.between(ACTIVITIES[activity].stay) * (0.3 + this.random() * 0.7)
        for (const m of p.party) {
          const slot = spot.slots[m.slot]
          this.renew(m, slot.x, slot.y, slot.facing)
          m.leg = spot.leg
          m.s = spot.s
          m.state = 'ficando'
          m.seat = slot.seat
          m.move = slot.seat ? 'sentado' : 'parado'
        }
        return true
      }
      const leg = this.someLeg()
      if (!leg) continue
      const s = this.random() * leg.length
      walkTo(leg, s, 0, center)
      const d = Math.hypot(center[0] - me.x, center[1] - me.y)
      if (d < near || d > FAR || !(open || this.hidden(center[0], center[1]))) continue
      this.vacate(p)
      const [x, y] = center
      walkTo(leg, s + 1, 0, target)
      walkTo(leg, s - 1, 0, center)
      const heading = Math.atan2(target[0] - center[0], target[1] - center[1])
      const side = (this.random() * 0.9 + 0.1) * (leg.edge.w ?? 1)
      p.party.forEach((m) => {
        this.renew(m, x, y, heading)
        m.leg = leg
        m.s = s
        m.z = rise(leg, s) ?? m.z
        m.side = side
        m.state = 'caminho'
        m.speed = m.pace
      })
      return true
    }
    return false
  }
  private renew(p: Person, x: number, y: number, heading: number) {
    p.x = x; p.y = y; p.z = ground(x, y); p.heading = heading
    p.bound = false
    p.seat = p.speed = p.think = p.shift = p.scare = p.stare = p.stuck = p.dodge = p.jam = p.best = p.detour = p.gap = p.look2 = p.vx = p.vy = p.nx = p.ny = 0
    p.nerve = -1
  }
  private remove(p: Person) {
    this.vacate(p)
    for (const m of p.party) { m.x = m.y = AWAY; m.state = 'fora'; m.seat = m.speed = 0 }
  }

  /** De tempos em tempos confere se há gente demais ou de menos para a hora e o tempo. */
  private count() {
    const want = Math.round(this.people.length * presence(this.hour, this.rain))
    let out = 0
    this.indoors = 0
    for (const p of this.people) if (p.state !== 'fora') {
      out++
      if (this.ways.indoor(p.spot?.leg ?? p.party[0].leg)) this.indoors++
    }
    const start = Math.floor(this.random() * this.leaders.length)
    for (let i = 0; i < this.leaders.length; i++) {
      const p = this.leaders[(start + i) % this.leaders.length], here = p.state !== 'fora'
      if (here && out - p.party.length >= want && p.party.every((m) => this.hidden(m.x, m.y))) return this.remove(p)
      if (!here && out + p.party.length <= want + 1) return void this.place(p, 12, false)
    }
  }

  // ---- decisões

  private between([a, b]: [number, number]) { return a + this.random() * (b - a) }

  private pick(p: Person): Activity {
    const { likes } = PROFILES[p.profile], shy = this.rain > 0.3
    if (shy && this.random() < 0.7) return 'abrigo'
    let sum = 0, found: Activity = 'passeio'
    for (const name in likes) {
      const a = name as Activity, r = ACTIVITIES[a], w = p.party.length < (r.least ?? 1) ? 0 : likes[a]! * favor(a, this.hour)
      sum += w
      if (this.random() * sum < w) found = a
    }
    return found
  }

  /** Um lugar com vaga para todos, nem sempre o mais perto. */
  private choose(p: Person, activity: Activity, x: number, y: number, far: number): Spot | null {
    const { at } = ACTIVITIES[activity], { kinds } = this.spots, { me } = this
    let best = Infinity, found: Spot | null = null
    for (let i = 0; i < 14 && at.length; i++) {
      const list = kinds[at[Math.floor(this.random() * at.length)]], spot = list[Math.floor(this.random() * list.length)]
      if (!spot || (this.rain > 0.3 && !spot.dry) || !spot.usable() || (this.full && this.ways.indoor(spot.leg))) continue
      const d = Math.hypot(spot.x - x, spot.y - y), score = d + this.random() * 45
      if (score >= best || d > far || Math.hypot(spot.x - me.x, spot.y - me.y) > FAR * 0.92) continue
      let free = 0
      for (let k = 0; k < spot.taken.length; k++) if (this.open(spot, k)) free++
      if (free < p.party.length) continue
      // Roda de conversa e foto são de um grupo só.
      if ((spot.kind === 'conversa' || spot.kind === 'foto') && free < spot.taken.length) continue
      best = score
      found = spot
    }
    return found
  }
  /** Vaga livre, e sem quem joga nela. */
  private open(spot: Spot, k: number) { return spot.taken[k] < 0 && Math.hypot(spot.slots[k].x - this.me.x, spot.slots[k].y - this.me.y) > 0.8 }
  private reserve(p: Person, activity: Activity, spot: Spot | null) {
    for (const m of p.party) {
      m.activity = activity
      m.spot = spot
      if (!spot) continue
      m.slot = spot.taken.findIndex((_, k) => this.open(spot, k))
      spot.taken[m.slot] = m.id
    }
  }
  private vacate(p: Person) {
    for (const m of p.party) {
      if (m.spot) m.spot.taken[m.slot] = -1
      m.spot = null
    }
  }

  /** Larga o que o grupo estava fazendo e volta para o caminho. */
  private drop(p: Person) {
    const { spot } = p
    this.vacate(p)
    p.bound = false
    p.think = this.random() * 0.6
    for (const m of p.party) {
      if (m.state === 'fora' || m.state === 'caminho') continue
      if (spot) { m.leg = spot.leg; m.s = spot.s }
      m.state = m.seat ? 'levantando' : 'caminho'
      m.left = 0.7
      m.gap = 0
      m.side = Math.min(1, spot?.leg.edge.w ?? 1) * 0.8
      m.look2 = 0
    }
  }

  /** Escolhe o que fazer e calcula o caminho até lá. */
  private decide(p: Person) {
    const activity = this.pick(p), { at, far } = ACTIVITIES[activity], { me } = this
    let leg: Leg | null = null, s = 0, spot: Spot | null = null
    if (at.length) {
      spot = this.choose(p, activity, p.x, p.y, far)
      if (spot) { leg = spot.leg; s = spot.s }
    } else for (let i = 0; i < 6 && !leg; i++) {
      const some = this.someLeg()
      if (!some) break
      s = some.length * (0.2 + this.random() * 0.6)
      walkTo(some, s, 0, center)
      const d = Math.hypot(center[0] - p.x, center[1] - p.y)
      if (d > 35 && d < far && Math.hypot(center[0] - me.x, center[1] - me.y) < FAR * 0.92) leg = some
    }
    if (!leg || !this.ways.plan(p.leg, p.s, leg, s, p.route, this.walls)) {
      p.think = 0.4 + this.random()
      return
    }
    this.reserve(p, activity, spot)
    const first = p.route.legs[0]
    if (first !== p.leg) p.s = p.leg.length - p.s
    p.leg = first
    p.bound = true
    p.think = 0
    p.nerve = -1
  }

  /** O grupo chegou aonde ia. */
  private arrive(p: Person) {
    p.bound = false
    if (!p.spot) return
    if (p.spot.gone || !p.spot.usable()) return this.drop(p)
    for (const m of p.party) { m.state = 'chegando'; m.left = 14; m.stuck = 0 }
  }

  // ---- um passo

  /** x, y, z: quem joga. */
  update(dt: number, x: number, y: number, cars: Mover[], { hour = DUSK, rain = 0, mine = null, absent = false, seated = false }: Scene = NOTHING, z = height(x, y)) {
    const { me, people, random } = this, hop = Math.hypot(x - me.x, y - me.y)
    me.speed = hop > 30 ? 0 : me.speed + (hop / Math.max(dt, 1e-3) - me.speed) * Math.min(1, dt * 12)
    me.x = x
    me.y = y
    me.z = z
    this.hour = hour
    this.rain = rain
    this.seated = seated
    this.cars = cars
    this.budget = 1
    this.quiet -= dt
    if (mine?.horn && !this.horn) this.honk(mine)
    this.horn = !!mine?.horn
    this.spots.step(this.walls)
    if (rain > 0.3 !== this.wet) {
      this.wet = rain > 0.3
      // Cada um percebe a chuva a seu tempo.
      if (this.wet) for (const p of this.leaders) p.nerve = random() * 7
      else this.cleared = 12
    }
    if ((this.census -= dt) <= 0) {
      this.census = 0.25
      this.count()
    }
    for (const v of this.voices) if (v.left > 0 && (v.left -= dt) <= 0) v.who = null

    // Só quem está perto se incomoda com o vizinho; de longe não se nota.
    const { close } = this
    close.length = 0
    for (const p of people) {
      p.nx = p.ny = 0
      if (Math.abs(p.x - x) + Math.abs(p.y - y) < 60) close.push(p)
    }
    for (let i = 0; i < close.length; i++) for (let j = i + 1; j < close.length; j++) {
      const a = close[i], b = close[j], dx = a.x - b.x, dy = a.y - b.y
      if (dx > 0.6 || dx < -0.6 || dy > 0.6 || dy < -0.6) continue
      const d = Math.hypot(dx, dy)
      if (d > 0.6 || d < 1e-4 || apart(a, b)) continue
      const k = (0.6 - d) / d
      a.nx += dx * k; a.ny += dy * k; b.nx -= dx * k; b.ny -= dy * k
    }

    for (const p of this.leaders) {
      if (p.state === 'fora') continue
      this.lead(p, dt, hop > 30)
      for (const m of p.party) this.step(m, dt, cars, mine, absent)
    }
    // Parou de chover: alguém por perto comenta, assim que houver silêncio.
    if (this.cleared > 0 && ((this.cleared -= dt) <= 0 || close.some((p) => p.state !== 'fora' && !apart(p, me) && this.say(p, 'estiagem', 3)))) this.cleared = 0
    this.gossip(dt)
  }

  /** O que só quem decide pelo grupo faz. */
  private lead(p: Person, dt: number, jumped: boolean) {
    const { me } = this, away = Math.hypot(p.x - me.x, p.y - me.y)
    if (away > KEEP && (jumped || (p.retry -= dt) <= 0)) {
      p.retry = 0.8 + this.random() * 0.8
      if ((jumped || away > LOST || p.party.every((m) => this.hidden(m.x, m.y))) ) this.place(p, jumped ? 6 : 12, jumped)
    }
    if (p.nerve >= 0 && (p.nerve -= dt) < 0 && !p.spot?.dry) {
      this.drop(p)
      p.think = 0
      this.say(p, 'chuva', 4)
    }
    if (p.state === 'ficando' && (p.left -= dt) < 0) this.drop(p)
    if (p.spot && (p.spot.gone || !p.spot.usable())) this.drop(p)
    if (p.state !== 'caminho' || p.scare > 0 || p.stare > 0) return

    if (!p.bound && (p.think -= dt) <= 0 && this.budget > 0) {
      this.budget--
      this.decide(p)
    }
    // Espera quem ficou para trás; não avança enquanto não estiver no próprio caminho.
    let lag = 0
    for (const m of p.party) if (m.state === 'caminho') lag = Math.max(lag, m.gap)
    p.s += this.stride(p) * dt * (p.gap > (p.detour > 0 ? 6.5 : p.jam > 2 ? 4.5 : 1.8) ? 0 : lag > 3 ? 0.35 : 1)
    if (p.bound && p.route.at === p.route.legs.length - 1 && p.s >= p.route.end) {
      p.s = p.route.end
      return this.arrive(p)
    }
    if (p.s <= p.leg.length) return
    const { route } = p, next = p.bound ? route.legs[route.at + 1] : this.ways.net.next(p.leg, this.random, true)
    if (!next) { p.s = p.leg.length; p.leg = this.ways.back(p.leg); p.s = 0; return }
    // Antes de pisar na rua, deixa o carro passar; ninguém espera para sempre.
    if (this.ways.crosses(next) && p.think < 6 && this.coming(next)) {
      p.s = p.leg.length
      p.think = p.bound ? p.think + dt : p.think
      return
    }
    if (p.bound) { route.at++; p.think = 0 }
    p.s -= p.leg.length
    p.leg = next
    p.side = Math.min(p.side, next.edge.w ?? 1)
    p.look2 = 0
  }

  private cars: Mover[] = []
  /** Vem carro para esta travessia? */
  private coming(leg: Leg) {
    const [a, b] = [leg.points[0], leg.points[leg.points.length - 1]], x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, floor = { z: ground(x, y) }
    for (const c of this.cars) {
      const dx = x - c.x, dy = y - c.y
      if (Math.abs(dx) + Math.abs(dy) > 34 || Math.abs(c.speed) < 1 || apart(c, floor)) continue
      const sin = Math.sin(c.heading), cos = Math.cos(c.heading), ahead = dx * sin + dy * cos, side = Math.abs(dx * cos - dy * sin)
      if (ahead > -3 && ahead < c.length / 2 + Math.abs(c.speed) * 2.2 && side < 5) return true
    }
    return false
  }

  private stride(p: Person) {
    const v = p.pace * (p.bound ? ACTIVITIES[p.activity].haste : 1) * (1 + 0.5 * this.rain)
    return Math.min(HURRY, v)
  }

  private step(p: Person, dt: number, cars: Mover[], mine: Mover | null, absent: boolean) {
    const lead = p.party[0], { me } = this
    // De cima do viaduto ninguém empurra quem passa embaixo.
    absent ||= apart(p, me)
    p.calm -= dt
    p.detour -= dt
    const slot = p.spot?.slots[p.slot], ax = p.x - me.x, ay = p.y - me.y, d = Math.hypot(ax, ay)
    let tx = p.x, ty = p.y, far = 0, top = this.stride(lead), free = false
    if (p.state === 'caminho') {
      this.track(p, lead)
      tx = target[0]
      ty = target[1]
      far = Math.hypot(tx - p.x, ty - p.y)
    } else if (p.state === 'levantando') {
      // Um passo à frente do assento, para onde já se olhava.
      tx = p.x + Math.sin(p.heading) * 0.5
      ty = p.y + Math.cos(p.heading) * 0.5
      p.seat = 0
      free = true
      if ((p.left -= dt) < 0) p.state = 'caminho'
    } else if (slot) {
      if (p.state === 'chegando') {
        const reach = slot.seat ? FEET : 0
        tx = slot.x + Math.sin(slot.facing) * reach
        ty = slot.y + Math.cos(slot.facing) * reach
        // Quem joga chegou antes: escolhe outra coisa.
        if (!absent && Math.hypot(slot.x - me.x, slot.y - me.y) < 0.55) return this.drop(lead)
        if (Math.hypot(tx - p.x, ty - p.y) < 0.3) this.settle(p)
        else if ((p.left -= dt) < 0) return this.drop(lead)
      } else {
        tx = slot.x
        ty = slot.y
        free = slot.seat > 0
        if (free && p.shift > 0 && p.seat > 0 && p.scare <= 0) {
          this.idle(p, slot, dt)
          p.speed = 0
          if (!(mine && Math.abs(mine.speed) > 3)) return
        } else this.idle(p, slot, dt)
      }
    }

    // Olhada: para onde está, se não houver carro por perto.
    if (p.stare > 0) {
      p.stare -= dt
      tx = p.x
      ty = p.y
    }
    if (!absent && !p.seat) {
      const reach = 1.1
      if (d < reach && d > 1e-3) {
        tx += (ax / d) * (reach - d) * 1.6
        ty += (ay / d) * (reach - d) * 1.6
        if (d < 0.8 && me.speed > 4 && p.calm <= 0) {
          this.startle(p, ax, ay, 2.6)
          this.say(p, 'esbarrao', 2)
        }
      } else if (d < 2.2 && me.speed > 4 && p.calm <= 0) this.say(p, 'correndo', 2)
    }
    if (!p.seat) { tx += p.nx * 0.8; ty += p.ny * 0.8 }
    let ox = 0, oy = 0, nearest = Infinity, cx = 0, cy = 0
    for (const c of cars) {
      const rx = p.x - c.x, ry = p.y - c.y
      if (rx > 26 || rx < -26 || ry > 26 || ry < -26 || apart(p, c)) continue
      const sin = Math.sin(c.heading), cos = Math.cos(c.heading), way = c.speed < 0 ? -1 : 1
      const ahead = (rx * sin + ry * cos) * way, lateral = rx * cos - ry * sin, fast = Math.abs(c.speed), side = lateral >= 0 ? 1 : -1, half = c.length / 2
      if (lateral > 2.2 || lateral < -2.2 || ahead < -half - 0.6) continue
      // Espremido entre carros parados, passa de lado; em último caso, por cima da quina de um deles.
      if (fast < 1 && p.jam > 14 && p.jam % 5 < 2.5) continue
      const tight = p.jam > 7 ? 0.25 : 0, wide = (c.width ?? 1.8) / 2 + 0.3 - tight, long = half + 0.3 - tight
      if (fast < 1) {
        const a = ahead * way, ta = (tx - c.x) * sin + (ty - c.y) * cos, tb = (tx - c.x) * cos - (ty - c.y) * sin, away = Math.hypot(rx, ry)
        if (away < nearest && blocks(a, lateral, ta, tb, long, wide)) {
          // Dá a volta sempre para o mesmo lado, de quina em quina; se não der certo, tenta o outro.
          const turn = Math.atan2(lateral / wide, a / long), goal = wrap(Math.atan2(tb / wide, ta / long) - turn)
          if (p.detour <= 0) p.way = goal > 0 ? 1 : -1
          const round = p.way * (Math.floor(p.jam / 4) % 2 ? -1 : 1)
          // Quinas a 45, 135, 225 e 315 graus: a primeira que vem pela frente, no sentido da volta.
          const quarter = Math.PI / 2, next = quarter * (round > 0 ? Math.ceil((turn + 0.06) / quarter - 0.5) + 0.5 : Math.floor((turn - 0.06) / quarter - 0.5) + 0.5)
          const x = (Math.cos(next) > 0 ? 1 : -1) * (long + 0.15), y = (Math.sin(next) > 0 ? 1 : -1) * (wide + 0.15)
          nearest = away
          cx = c.x + sin * x + cos * y
          cy = c.y + cos * x - sin * y
        }
      } else if (ahead < half + 0.5 + fast * 0.8 && Math.abs(lateral) < 1.7) {
        // Sai da frente, para o lado em que já está.
        const push = side * (2.1 - Math.abs(lateral)) * 2
        tx += cos * push
        ty -= sin * push
        p.stare = 0
        if (p.state !== 'caminho' && fast > 2) this.drop(lead)
      }
      const time = (ahead - half) / Math.max(fast, 0.1)
      if (fast > 4.5 && ahead > 0 && p.calm <= 0 && time < (c === mine ? 1 : 0.45) && Math.abs(lateral) < (c === mine ? 1.7 : 1.3)) {
        this.startle(p, cos * side, -sin * side, 3.8)
        p.tx = c.x
        p.ty = c.y
        this.say(p, c.length < BIKE ? 'bicicleta' : 'carro', 2)
      }
      // Ninguém fica dentro de um carro.
      const inside = wide - Math.abs(lateral), deep = long - Math.abs(ahead)
      if (inside > 0 && deep > 0) {
        // Sai pelo lado mais curto; de um carro andando, sempre pela lateral.
        const out = Math.min(fast < 1 ? Math.min(inside, deep) : inside, 6 * dt)
        if (fast < 1 && deep < inside) {
          const end = (ahead > 0 ? 1 : -1) * way * out
          ox += sin * end
          oy += cos * end
        } else {
          ox += cos * out * side
          oy -= sin * out * side
        }
      }
    }

    if (nearest < Infinity) {
      tx = cx
      ty = cy
      p.stare = 0
      p.detour = 0.8
    }
    // Contorna bancos e postes andando de lado; se nada resolver, passa por cima.
    if ((p.dodge -= dt) > 0) {
      const hx = tx - p.x, hy = ty - p.y, turn = (p.look + Math.floor(p.jam / 4)) % 2 ? 1 : -1
      tx = p.x + hx * 0.3 - hy * turn
      ty = p.y + hy * 0.3 + hx * turn
    }
    const dx = tx - p.x, dy = ty - p.y, gap = Math.hypot(dx, dy)
    // Quem ficou para trás aperta o passo.
    const speed = p.state === 'caminho' ? Math.min(HURRY, Math.max(top * 1.15, gap * 1.6)) : free ? 0.9 : Math.min(top, 0.4 + gap * 1.5)
    const step = p.state === 'ficando' && gap < 0.06 ? 0 : Math.min(gap, speed * dt), bx = p.x, by = p.y
    let mx = gap > 1e-3 ? (dx / gap) * step : 0, my = gap > 1e-3 ? (dy / gap) * step : 0
    if (p.scare > 0) {
      p.scare -= dt
      mx = p.vx * dt
      my = p.vy * dt
      const slow = Math.exp(-3.2 * dt)
      p.vx *= slow
      p.vy *= slow
    }
    mx += ox
    my += oy
    const up = p.state === 'caminho' ? rise(lead.leg, lead.s - this.behind(p, lead)) : null
    if (Math.abs(mx) + Math.abs(my) > 1e-5) {
      // Em uma passagem valem os guarda-corpos dela, e não o que há embaixo.
      const over = p.stuck > 4 || p.jam > 5 || free ? 9 : 0
      const to = up === null ? this.walls.move(p.x, p.y, mx, my, 0.25, over) : this.walls.move(p.x, p.y, mx, my, 0.25, over || Math.max(0, p.z - height(p.x, p.y)), p.z)
      p.x = to[0]
      p.y = to[1]
      p.z = up ?? ground(p.x, p.y)
    }
    const wx = p.x - bx, wy = p.y - by, moved = Math.hypot(wx, wy)
    p.gap = far
    if (gap > 0.6 && moved < step * 0.35 && p.scare <= 0) {
      p.stuck += dt
      if (p.stuck > 0.4 && p.dodge <= -1) p.dodge = p.jam > 3 ? 1.8 : 0.9
    } else p.stuck = Math.max(0, p.stuck - dt * 0.7)
    // Anda, mas não chega: está dando voltas em um obstáculo. Depois de um tempo passa por cima ou muda de caminho.
    if (p.gap < 1 || p.scare > 0 || p.stare > 0) p.jam = p.best = 0
    else if (!p.best || p.gap < p.best - 0.4) [p.best, p.jam] = [p.gap, p.best ? Math.max(0, p.jam - 1) : p.jam]
    else if ((p.jam += dt) > 3 && Math.floor(p.jam) !== Math.floor(p.jam - dt)) this.rescue(p, lead)
    p.speed += (moved / Math.max(dt, 1e-3) - p.speed) * Math.min(1, dt * 6)
    p.phase += moved * STRIDE
    let face = p.heading, quick = 7
    if (p.stare > 0 || (p.scare > 0 && p.scare < 0.55)) [face, quick] = [Math.atan2(p.tx - p.x, p.ty - p.y), 6]
    else if (p.state === 'ficando' && slot) face = slot.facing + Math.sin(p.phase + p.shift) * 0.12
    else if (moved > 0.25 * dt) face = Math.atan2(wx, wy)
    p.heading += wrap(face - p.heading) * Math.min(1, dt * quick)
    if (p.scare > 0) p.move = 'susto'
    else if (p.stare > 0) p.move = 'olhando'
    else if (p.state !== 'ficando') p.move = p.speed > 2 ? 'correr' : p.speed > 0.25 ? 'andar' : 'parado'
  }

  /** Quanto se vai atrás de quem decide: em caminho largo o grupo anda lado a lado; no estreito, em fila. */
  private behind(p: Person, lead: Person) { return p === lead ? 0 : lead.party.indexOf(p) * ((lead.leg.edge.w ?? 1) > 1.5 ? 0.1 : 0.9) }

  /** Ponto do caminho em que a pessoa devia estar, à direita dele e sem entrar em parede. */
  private track(p: Person, lead: Person) {
    const { leg } = lead, i = p === lead ? 0 : p.party.indexOf(p), w = leg.edge.w ?? 1
    const abreast = i > 0 && w > 1.5, s = lead.s - this.behind(p, lead)
    const side = (abreast ? lead.side + (lead.side > w / 2 ? -0.75 : 0.75) * i : lead.side) + 0.4
    if (--p.look2 <= 0) {
      p.look2 = 10 + (p.id % 5)
      walkTo(leg, s, 0, center)
      walkTo(leg, s, side, target)
      p.room = Math.max(0, this.walls.sight(center[0], center[1], target[0], target[1], rise(leg, s) === null ? undefined : p.z + 0.6) * Math.abs(side) - 0.4)
    }
    walkTo(leg, s, Math.max(-p.room, Math.min(p.room, side)), target)
  }

  /** Preso atrás de alguma coisa: volta ao caminho por onde houver passagem. */
  private rescue(p: Person, lead: Person) {
    // Em cima de uma passagem só há ela mesma.
    if (rise(lead.leg, lead.s) !== null) return
    walkTo(lead.leg, lead.s, 0, center)
    if (this.walls.sight(p.x, p.y, center[0], center[1]) === 1) return
    const foot = this.ways.nearest(p.x, p.y, 30, (px, py) => this.walls.sight(p.x, p.y, px, py) === 1)
    if (!foot) return
    if (p !== lead) {
      // Perdeu-se do grupo: segue a vida por conta própria.
      if (p.spot) p.spot.taken[p.slot] = -1
      p.spot = null
      lead.party.splice(lead.party.indexOf(p), 1)
      p.party = [p]
      p.state = 'caminho'
      this.leaders.push(p)
      lead = p
    }
    lead.leg = foot.leg
    lead.s = foot.s
    lead.bound = false
    this.vacate(lead)
    for (const m of p.party) if (m.state === 'chegando' || m.state === 'ficando') m.state = 'caminho'
    p.stuck = 0
    p.jam = p.best = 0
  }

  private settle(p: Person) {
    p.state = 'ficando'
    p.shift = 0
    p.stuck = 0
    if (p.party[0] === p) p.left = this.between(ACTIVITIES[p.activity].stay)
  }

  /** Enquanto fica: senta quando chega ao assento e troca de movimento de vez em quando. */
  private idle(p: Person, slot: Slot, dt: number) {
    if (slot.seat) {
      if (!p.seat && Math.hypot(slot.x - p.x, slot.y - p.y) < 0.12) p.seat = slot.seat
      p.move = p.seat ? 'sentado' : 'parado'
      if (p.seat) p.heading += wrap(slot.facing - p.heading) * Math.min(1, dt * 7)
    }
    if ((p.shift -= dt) > 0) return
    p.shift = 2.5 + this.random() * 4.5
    if (slot.seat) return
    const { moves } = ACTIVITIES[p.activity]
    // Quem fotografa olha; quem posa acena.
    p.move = p.activity === 'foto' && p.slot > 0 ? 'acenando' : moves[Math.floor(this.random() * moves.length)]
  }

  /** Do que mais se pode falar aqui e agora, além do que se está fazendo. */
  private topics(p: Person): Moment[] {
    const { hour, places } = this, near = places.find(({ at, spots }) => [at, ...Object.values(spots ?? {}).map((s) => s.at)].some((q) => Math.hypot(q[0] - p.x, q[1] - p.y) < NEAR))?.id as Moment | undefined
    if (this.seated) return near === 'figueira' ? ['sentado', 'didi'] : ['sentado']
    const out: Moment[] = near ? [near] : []
    if (p.state === 'caminho') out.push('passando')
    // Ninguém elogia a tarde debaixo de chuva.
    if (this.rain < 0.1) out.push(...hour >= 5 && hour < 11 ? ['manha' as const] : hour >= 13 && hour < 18.5 ? ['tarde' as const] : hour >= 19 || hour < 4 ? ['noite' as const] : [])
    return out
  }

  /** De vez em quando, alguém por perto comenta o que está fazendo, a hora ou o lugar. */
  private gossip(dt: number) {
    if ((this.chatter -= dt) > 0) return
    this.chatter = 4
    const { close } = this
    if (!close.length) return
    const start = Math.floor(this.random() * close.length)
    for (let i = 0; i < close.length; i++) {
      const p = close[(start + i) % close.length], d = Math.hypot(p.x - this.me.x, p.y - this.me.y)
      if (d > 10 || d < 1.5 || this.quiet > 0 || p.state === 'fora' || apart(p, this.me)) continue
      const more = this.topics(p), busy = p.state === 'ficando' || p.activity === 'trabalho' || p.activity === 'passeio'
      if (!busy && !more.length) continue
      if (!this.say(p, more.length && (this.seated || !busy || this.random() < 0.6) ? more[Math.floor(this.random() * more.length)] : p.activity)) continue
      this.chatter = 20 + this.random() * 22
      return
    }
  }
}
