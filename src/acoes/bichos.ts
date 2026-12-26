import { Andarilho } from '../bichos/andar.ts'
import { Corpo, type Gesto } from '../bichos/corpo.ts'
import { choro, latido } from '../bichos/voz.ts'
import { type Bicho, BICHOS } from '../missoes/personagens.ts'
import { ground, height } from '../relief.ts'
import { texto } from '../textos/index.ts'
import type { Point } from '../types.ts'
import type { Game, Maker } from './index.ts'
import type { Offer } from './interacoes.ts'

/** Guiando, em metros: além de LOST ele para e chama, até quem joga chegar a FOUND; além de LAG, vai mais devagar. RUN: em m/s, um pouco menos que o Davi. */
const LOST = 35, FOUND = 18, LAG = 11, RUN = 5.7
/** Solto: além de GONE ele some, se ninguém estiver vendo. FAST: quando fica para trás. */
const GONE = 45, FAST = 7.4
/** Segundos entre um latido e outro, e de um carinho. */
const CALL = 5, PET = 2.6
/** Solto, vai até o que há para achar a esta distância de quem joga. */
const NOSE = 14
/** De tanto em tanto tempo alguém comenta. */
const TALK = { fuga: 13, cachorro: 50 }
/** Fora de cena: longe de tudo. */
const AWAY = 1e6

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const between = (a: { x: number; y: number }, [x, y]: Point) => Math.hypot(x - a.x, y - a.y)

/** Os bichos das missões: guiam, esperam, chamam e, depois, andam com quem joga. O que cada um faz agora quem diz é a missão. */
export const pets: Maker = (game, { machine }) => {
  const all = Object.values(BICHOS).filter((b) => game.mission.runs.some((r) => r.roteiro.bicho === b.id)).map((who) => pet(who, game, () => machine.now.name))
  return {
    offers: () => all.flatMap((p) => p.offers()),
    update(dt) { for (const p of all) p.update(dt) },
    reset() { for (const p of all) p.reset() },
  }
}

function pet(who: Bicho, { player, mission, life, walls, input, scene, light, ambience }: Game, state: () => string) {
  function* others() {
    yield* life.crowd.people
    for (const f of life.still) if (f.far !== 0) yield { x: f.x, y: f.y, z: f.z ?? height(f.x, f.y) }
  }
  const dog = new Andarilho(walls, others, life.vehicles, (x, y, z) => life.push(x, y, z)), body = new Corpo(light), trail: Point[] = []
  scene.add(body.group)
  life.join(dog)
  /** placed: já está no lugar que a missão manda; shown: em cena. */
  let placed = false, shown = true, gesto: Gesto = 'deitado', leg = 1, goal: Point | null = null, waiting = false, call = 0, bark = 0, petting = 0, still = 0, side = 1, trace: Point[] = [], traced: Point | null = null, best = Infinity, lag = 0, retry = 0, chat = 0

  const show = (on: boolean) => {
    shown = on
    if (!on) dog.put([AWAY, AWAY], 0)
  }
  /** Aparece na tela deste quadro? */
  const seen = (x: number, y: number, z: number) => life.sight.to(x, z + 0.4, -y, 0.8) < Infinity
  const beside = (ahead: number, right: number): Point => {
    const sin = Math.sin(player.heading), cos = Math.cos(player.heading)
    return [player.x + sin * ahead + cos * right, player.y + cos * ahead - sin * right]
  }
  /** Dá para ficar aqui, com caminho livre até quem joga? */
  const open = ([x, y]: Point) => {
    const z = ground(x, y, player.floor)
    return Math.abs(z - player.floor) < 1.2 && walls.sight(player.x, player.y, x, y, player.floor + 1.5) === 1 && walls.clearance(x, y, 0.35, player.above, player.level) > 0.3
  }

  /** Chama quem joga: som do lado certo e legenda. */
  function speak(orients = true) {
    const away = Math.hypot(player.x - dog.x, player.y - dog.y), turn = wrap(Math.atan2(dog.x - player.x, dog.y - player.y) - input.yaw), out = ambience.out, loud = Math.max(0.12, 1 / (1 + (away / 14) ** 2))
    bark = 1
    if (out) latido(out, loud, Math.sin(turn) * 0.8)
    if (!orients || mission.radio.length) return
    const fala = Math.abs(turn) < 0.7 ? texto('bichos.late_frente') : Math.abs(turn) > 2.4 ? texto('bichos.late_atras') : turn > 0 ? texto('bichos.late_direita') : texto('bichos.late_esquerda')
    mission.radio.push({ quem: who.name, fala })
  }
  const calls = (dt: number, every: number) => {
    if ((call -= dt) > 0) return
    call = every
    speak()
  }

  /** Senta na frente de quem joga e recebe carinho. */
  function cuddle(dt: number) {
    const spot = beside(0.78, 0.04), left = dog.go(dt, spot, 2.2, 0.06)
    if (left < 0.25) dog.face(dt, Math.atan2(player.x - dog.x, player.y - dog.y))
    gesto = 'afago'
    player.pose = left < 0.3 ? 'afagando' : player.pose
    // De lado: de costas, o corpo do Davi taparia o cachorro.
    input.follow(player.heading + side * 1.25, dt * 2)
  }

  /** Vai na frente pelo caminho, no passo de quem vem atrás. */
  function lead(dt: number, path: Point[], gap: number) {
    const end = path[path.length - 1]
    if (goal !== end) [goal, leg, waiting] = [end, 1, false]
    // Mira um pouco adiante do ponto do caminho mais perto dele: assim não corta esquina.
    let [a, b] = [path[leg - 1], path[leg]], long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, at = ((dog.x - a[0]) * (b[0] - a[0]) + (dog.y - a[1]) * (b[1] - a[1])) / long
    if (at > long - 0.6 && leg < path.length - 1) {
      leg++
      ;[a, b] = [b, path[leg]]
      long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      at = 0
    }
    const on = (s: number): Point => { const t = Math.max(0, Math.min(1, s / long)); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] }
    if (dog.stuck > 5) dog.put(on(at), dog.heading, dog.z)
    const there = leg === path.length - 1 && dog.away(end) < 0.6
    if (there) mission.led = true
    waiting = gap > LOST || (waiting && gap > FOUND) || (gap > LAG && player.speed < 0.5 && !life.driving)
    if (there || waiting) {
      dog.go(dt, [dog.x, dog.y], 0)
      gesto = 'sentado'
      dog.face(dt, Math.atan2(player.x - dog.x, player.y - dog.y))
      if (gap > LAG) calls(dt, gap > LOST ? CALL : CALL * 2)
      return
    }
    call = Math.min(call, 0.8)
    gesto = 'parado'
    dog.go(dt, on(at + 2), gap < 3 ? RUN + 0.6 : RUN - 3.4 * Math.max(0, Math.min(1, (gap - LAG) / 12)), 0)
    remark(dt, 'fuga')
  }

  const remark = (dt: number, kind: keyof typeof TALK) => {
    if ((chat -= dt) > 0) return
    chat = TALK[kind]
    life.crowd.remark(kind, dog.x, dog.y)
  }

  /** Volta à cena fora da vista: atrás de quem joga, onde dê para chegar andando. */
  function appear(dt: number) {
    if ((retry -= dt) > 0) return
    retry = 0.4
    for (const far of [6, 9, 12]) for (const turn of [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1]) {
      const a = input.yaw + Math.PI + turn, at: Point = [player.x + Math.sin(a) * far, player.y + Math.cos(a) * far]
      if (seen(...at, player.floor) || !open(at)) continue
      dog.put(at, a + Math.PI, player.floor)
      shown = true
      return
    }
  }

  /** A volta pelo que está no meio até perto de um ponto, de meio em meio metro; vazia se não houver passagem por aqui. up: 9 passa também por cima do que é baixo, como ele faz quando cansa de esperar. */
  function detour([x, y]: Point, up = 0): Point[] {
    const cell = 0.5, start: Point = [Math.round(dog.x / cell) * cell, Math.round(dog.y / cell) * cell], from = new Map<string, Point | null>([[start.join(), null]]), list = [start]
    // A lista cresce enquanto se anda por ela: do mais perto ao mais longe.
    for (const now of list) {
      if (Math.hypot(now[0] - x, now[1] - y) < 0.7) {
        const way: Point[] = []
        for (let p: Point | null = now; p; p = from.get(p.join())!) way.unshift(p)
        dog.climbs = up > 0
        return way
      }
      for (const [a, b] of [[cell, 0], [0, cell], [-cell, 0], [0, -cell]]) {
        const next: Point = [now[0] + a, now[1] + b]
        if (from.has(next.join()) || dog.away(next) > NOSE * 2 || walls.clearance(...next, 0.3, up) < 0.3) continue
        from.set(next.join(), now)
        list.push(next)
      }
    }
    return up ? [] : detour([x, y], 9)
  }

  /** Senta ao lado do que achou, olhando para ele, e late. */
  function point(dt: number, at: Point) {
    const away = dog.away(at) || 1, side = 0.65 / away, spot: Point = [at[0] + (dog.x - at[0]) * side, at[1] + (dog.y - at[1]) * side]
    if (traced !== at) [traced, trace, best, lag] = [at, [], Infinity, 0]
    // Em linha reta enquanto chega mais perto; se não chega, há algo no meio.
    if (trace.length || away < best - 0.3) [best, lag] = [trace.length ? Infinity : away, 0]
    else if ((lag += dt) > 0.8 && away > 1) [trace, lag] = [detour(at), -3]
    // Encostou em uma quina no meio da volta: traça outra, de onde está.
    if (trace.length && dog.stuck > 1) [trace, dog.stuck] = [detour(at), 0]
    // De perto, para não cortar a quina.
    while (trace.length && dog.away(trace[0]) < 0.35) trace.shift()
    const to = trace[0] ?? spot
    if (!trace.length) dog.climbs = false
    dog.go(dt, to, FAST, to === spot ? 0.15 : 0)
    const left = dog.away(spot)
    gesto = left < 0.4 ? 'sentado' : 'parado'
    if (left < 0.4) dog.face(dt, Math.atan2(at[0] - dog.x, at[1] - dog.y))
    if (left < 0.4 || dog.stuck > 4) calls(dt, CALL)
  }

  /** Anda ao lado; parado, senta e depois deita. */
  function follow(dt: number, gap: number) {
    if (life.driving) {
      // Corre até o carro e entra; se o carro já foi, some quando ninguém vê.
      if (shown && (gap < 2 || !seen(dog.x, dog.y, dog.z))) show(false)
      if (shown) dog.go(dt, [player.x, player.y], FAST)
      return
    }
    if (!shown) return appear(dt)
    if (gap > GONE && !seen(dog.x, dog.y, dog.z)) return show(false)
    const find = mission.finds.find((c) => between(player, c.at) < NOSE)
    if (find) return point(dt, find.at)
    dog.climbs = false
    const last = trail[trail.length - 1]
    if (!last || between(player, last) > 0.7) {
      if (last && between(player, last) > 6) trail.length = 0 // um salto não é caminho
      trail.push([player.x, player.y])
      if (trail.length > 90) trail.shift()
    }
    const seat = state() === 'sentado', rest = seat || player.speed < 0.3
    still = rest ? still + dt : 0
    if (rest && gap < 1.7 && gap > 0.55 && still > 0.5) {
      dog.go(dt, [dog.x, dog.y], 0)
      gesto = seat || still > 16 ? 'deitado' : still > 1.4 ? 'sentado' : 'parado'
      return
    }
    gesto = 'parado'
    // Do lado em que já está; sem espaço, atrás, por onde quem joga acabou de passar.
    const now = (dog.x - player.x) * Math.cos(player.heading) - (dog.y - player.y) * Math.sin(player.heading)
    if (Math.abs(now) > 0.7) side = Math.sign(now)
    const spot = gap < 7 ? [side, -side].map((s) => beside(rest ? 0.3 : 0.6, s * 1.05)).find(open) : undefined
    let to = spot
    if (!to) {
      const near = trail.reduce((best, p, i) => dog.away(p) < dog.away(trail[best]) ? i : best, 0)
      to = trail[Math.min(trail.length - 1, near + 1)]
      if (gap < 1.4 && !spot) to = [dog.x, dog.y]
    }
    dog.go(dt, to, gap < 2.4 ? Math.max(1.8, player.speed + 0.6) : gap < 6 ? Math.max(2.6, player.speed + 1.8) : FAST, 0.12)
    if (player.speed > 1) remark(dt, 'cachorro')
  }

  /** No lugar em que a missão o deixou. */
  function stay(dt: number, { posto, faz, espera }: ReturnType<typeof mission.animal>, gap: number) {
    const near = faz === 'cheirando' && gap < 3.6, spot = near ? beside(0.72, 0.35) : posto.at
    // Dá licença a quem pisaria nele.
    if (gap < 0.42 && player.speed > 0.5) return void dog.go(dt, [dog.x * 2 - player.x, dog.y * 2 - player.y], 1.6)
    if (dog.go(dt, spot, 2, 0.12) < 0.3) dog.face(dt, near ? Math.atan2(player.x - dog.x, player.y - dog.y) : posto.facing, 4)
    gesto = faz === 'cheirando' && !near ? 'deitado' : faz
    if (!espera) return
    if (gap > LOST || faz === 'sentado') calls(dt, gap > LOST ? CALL : 9)
    else if (faz === 'arranhando' && (call -= dt) <= 0) {
      call = 4.5
      const out = ambience.out
      if (out) choro(out, 1 / (1 + (gap / 6) ** 2), 0)
    }
  }

  function settle(plan: ReturnType<typeof mission.animal>) {
    placed = true
    trail.length = trace.length = 0
    dog.climbs = false
    goal = null
    retry = 0
    if (plan.solto) return show(false)
    shown = true
    if (!plan.guia) return dog.put(plan.posto.at, plan.posto.facing)
    // No meio do caminho, o trecho mais perto de quem joga.
    let best = Infinity, at = plan.guia[0]
    const path = plan.guia
    for (let i = 1; i < path.length; i++) {
      const [a, b] = [path[i - 1], path[i]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2)
      for (let k = 0; k <= n; k++) {
        const p: Point = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n], d = between(player, p)
        if (d < best - 0.01) [best, at, leg] = [d, p, i]
      }
    }
    goal = path[path.length - 1]
    dog.put(at, Math.atan2(path[leg][0] - at[0], path[leg][1] - at[1]))
  }

  return {
    update(dt: number) {
      const plan = mission.animal(who)
      if (!placed) settle(plan)
      const gap = Math.hypot(dog.x - player.x, dog.y - player.y), talking = state() === 'conversando'
      if (player.pose === 'afagando') player.pose = null
      petting = state() === 'a pé' && player.speed < 0.3 ? petting - dt : 0
      if (petting > 0 || (talking && mission.speaker === who)) cuddle(dt)
      else if (talking && !plan.solto) {
        // O passo já virou, mas ele só sai quando a conversa acaba.
        if (gesto === 'cheirando') dog.go(dt, beside(0.72, 0.35), 2, 0.12)
        else dog.go(dt, [dog.x, dog.y], 0)
      } else if (plan.solto) follow(dt, gap)
      else if (plan.guia) lead(dt, plan.guia, gap)
      else stay(dt, plan, gap)

      ;[who.at[0], who.at[1]] = [dog.x, dog.y]
      bark = Math.max(0, bark - dt * 2.2)
      const away = life.sight.eye.distanceTo(body.group.position), near = shown && Math.hypot(dog.x - player.x, dog.y - player.y) < 130
      body.group.visible = near
      if (!near) return
      const look = gesto === 'arranhando' || gesto === 'comendo' || gap > 14 ? 0 : wrap(Math.atan2(player.x - dog.x, player.y - dog.y) - dog.heading)
      body.update(dt, { x: dog.x, y: dog.y, z: dog.z, heading: dog.heading, speed: dog.speed, gesto, look: Math.abs(look) < 2 && dog.speed < 1 ? look : 0, bark: Math.max(0, Math.sin(bark * Math.PI * 2)), climb: dog.climb }, away)
    },
    offers: (): Offer[] => mission.animal(who).solto && shown && still > 1.4 && petting <= 0 ? [{
      text: who.botao, at: who.at, reach: 1.8, priority: -1, floor: dog.z,
      act() {
        petting = PET
        side = 1
        player.heading = Math.atan2(dog.x - player.x, dog.y - player.y)
        speak(false)
      },
    }] : [],
    reset() {
      placed = false
      petting = 0
    },
  }
}
