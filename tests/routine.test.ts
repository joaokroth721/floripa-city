import assert from 'node:assert/strict'
import test from 'node:test'
import { Walls } from '../src/collision.ts'
import type { Crowd, Person } from '../src/crowd.ts'
import type { Edge } from '../src/network.ts'
import { ACTIVITIES, favor, presence, PROFILES } from '../src/routines.ts'
import { LINES, suits } from '../src/speech.ts'
import type { Spot } from '../src/spots.ts'
import { Traffic } from '../src/traffic.ts'
import { type Point, within } from '../src/types.ts'
import { type Route, Ways } from '../src/ways.ts'
import { crowdAt, map, net, places, walls } from './multidao.ts'

const solids = map.buildings.flatMap((b) => b.c ?? [b.p])
const inBuilding = (x: number, y: number) => solids.some((p) => within(p[0], x, y) && !p.slice(1).some((h) => within(h, x, y)))
const onRoad = (x: number, y: number) => map.roads.some((p) => within(p[0], x, y) && !p.slice(1).some((h) => within(h, x, y)))
const PLACES: Record<string, Point> = {
  calçadão: map.route[0], 'Praça XV': [10, 285], 'Beira-Mar': [-359, 1420], 'Hercílio Luz': [414, -20], 'Parque da Luz': [-900, 800], terminal: [-430, 170],
  'vão do Mercado': [-262, 290], Catedral: [50, 356],
}
const run = (crowd: Crowd, seconds: number, [x, y]: Point, scene = {}, each?: () => void) => { for (let i = 0; i < seconds * 30; i++) { crowd.update(1 / 30, x, y, [], scene); each?.() } }
const here = (crowd: Crowd) => crowd.people.filter((p) => p.state !== 'fora')

test('rotina: tabelas e falas completas', () => {
  for (const { likes, pace } of Object.values(PROFILES)) {
    assert.ok(pace[0] <= pace[1])
    for (const a of Object.keys(likes)) assert.ok(a in ACTIVITIES, a)
  }
  const all = Object.values(LINES).flat()
  assert.equal(new Set(all).size, all.length, 'fala repetida')
  for (const line of all) assert.ok(line.length <= 60, `fala longa demais: ${line}`)
  for (const list of Object.values(LINES)) assert.ok(list.length > 1)
  assert.ok(favor('trabalho', 8) > favor('trabalho', 22))
  assert.ok(presence(17.5, 0) === 1 && presence(3, 0) < 0.2 && presence(17.5, 1) < 0.6 && presence(12, 0) > presence(22, 0))
})

test('malha: as calçadas soltas se ligam e o caminho calculado não tem buraco', () => {
  const ways = new Ways(net.paths, net.roads), route: Route = { legs: [], at: 0, end: 0 }, { legs } = ways.net
  let seed = 5, found = 0, asked = 0
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 1500; i++) {
    const from = legs[Math.floor(random() * legs.length)], near = ways.around(...from.points[0], 150), to = near[Math.floor(random() * near.length)]
    if (!to) continue
    asked++
    if (!ways.plan(from, from.length * random(), to, to.length * random(), route, walls)) continue
    found++
    assert.equal(route.legs[0].id, from.id)
    assert.equal(route.legs[route.legs.length - 1].id, to.id)
    for (let k = 1; k < route.legs.length; k++) assert.equal(route.legs[k].from, route.legs[k - 1].to)
  }
  assert.ok(found / asked > 0.93, `${found} de ${asked}`)
  // Nenhuma ligação criada aqui corta uma avenida.
  const cut = (a: Point, b: Point, c: Point, d: Point) => {
    const side = (p: Point, q: Point, r: Point) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
    return side(a, b, c) * side(a, b, d) < -1e-9 && side(c, d, a) * side(c, d, b) < -1e-9
  }
  const wide = (net.roads as Edge[]).filter((r) => r.v! >= 11)
  for (const { edge } of legs) if ((edge as { j?: 1 }).j) for (const { p } of wide) for (let i = 1; i < p.length; i++) assert.ok(!cut(edge.p[0], edge.p[1], p[i - 1], p[i]))
})

for (const [name, at] of Object.entries(PLACES)) test(`dez minutos em ${name}: ninguém preso, em parede, sob carro ou sumindo à vista`, () => {
  const crowd = crowdAt(...at), [x, y] = at, traffic = new Traffic(net.roads, 26, x, y), seen = new Set<string>()
  const last = crowd.people.map((p) => ({ x: p.x, y: p.y })), mark = crowd.people.map((p) => ({ x: p.x, y: p.y, since: 0 }))
  const problems: Record<string, string> = {}, meets = places.flatMap((p) => Object.values(p.spots ?? {}).map((s) => s.at))
  let under = 0, checks = 0
  const spotted = (px: number, py: number) => Math.hypot(px - x, py - y) < 100 && walls.sight(x, y, px, py) === 1
  for (let i = 0; i < 600 * 30; i++) {
    traffic.update(1 / 30, x, y, crowd.people)
    crowd.update(1 / 30, x, y, traffic.cars, { rain: i > 9000 && i < 12000 ? 1 : 0 })
    crowd.people.forEach((p, k) => {
      const from = last[k], d = Math.hypot(p.x - from.x, p.y - from.y)
      if (d > 1.5) {
        if (spotted(from.x, from.y)) problems[`${k} sumiu à vista`] = `${i} ${from.x} ${from.y} ${p.state}`
        if (spotted(p.x, p.y)) problems[`${k} surgiu à vista`] = `${i} ${p.x} ${p.y} ${p.state}`
        Object.assign(mark[k], { x: p.x, y: p.y, since: i })
      } else if (d > 1e-6 && walls.sight(from.x, from.y, p.x, p.y) < 1) problems[`${k} atravessou parede`] = `${i} ${p.x} ${p.y} ${p.state}`
      from.x = p.x
      from.y = p.y
      if (p.state === 'fora') return
      seen.add(p.activity)
      const m = mark[k]
      if (p.state === 'ficando' || Math.hypot(p.x - m.x, p.y - m.y) > 1.5) Object.assign(m, { x: p.x, y: p.y, since: i })
      else if (i - m.since > 30 * 25) problems[`${k} preso`] = `${i} ${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.state} ${p.activity} vão ${p.gap.toFixed(1)}`
      if (i % 15) return
      for (const c of traffic.cars) {
        const dx = p.x - c.x, dy = p.y - c.y, sin = Math.sin(c.heading), cos = Math.cos(c.heading)
        if (Math.abs(dx) + Math.abs(dy) > 12) continue
        checks++
        if (Math.abs(dx * sin + dy * cos) < c.length / 2 - 0.1 && Math.abs(dx * cos - dy * sin) < 0.7) under++
      }
      if (i % 60) return
      if (inBuilding(p.x, p.y)) problems[`${k} em prédio`] = `${i} ${p.x} ${p.y}`
      if (p.state !== 'ficando' || p.scare > 0) return
      if (onRoad(p.x, p.y)) problems[`${k} parado na rua`] = `${i} ${p.x} ${p.y} ${p.activity}`
      if (meets.some((q) => Math.hypot(q[0] - p.x, q[1] - p.y) < 2.2)) problems[`${k} na missão`] = `${i} ${p.x} ${p.y} ${p.activity}`
    })
  }
  assert.deepEqual(problems, {})
  assert.ok(under <= checks * 0.01, `${under} vezes embaixo de carro em ${checks}`)
  assert.ok(seen.size > 5, `só ${[...seen]}`)
})

test('rotina: a praça tem gente sentada e conversando, e quem anda junto fica junto', () => {
  const crowd = crowdAt(...PLACES['Praça XV'])
  let sitting = 0, talking = 0, apart = 0, checks = 0
  run(crowd, 240, PLACES['Praça XV'], {}, () => {
    for (const p of here(crowd)) {
      if (p.move === 'sentado') { sitting++; assert.ok(p.seat > 0.2 && p.seat < 0.7) } else assert.equal(p.seat, 0)
      if (p.move === 'conversando') talking++
      if (p.party[0] !== p) { checks++; if (Math.hypot(p.x - p.party[0].x, p.y - p.party[0].y) > 7) apart++ }
    }
  })
  assert.ok(sitting / 7200 > 8, `${sitting / 7200} sentados em média`)
  assert.ok(talking / 7200 > 1, `${talking / 7200} conversando em média`)
  assert.ok(apart / checks < 0.02, `${apart} de ${checks} longe do grupo`)
})

test('rotina: ninguém divide a vaga com outro', () => {
  const crowd = crowdAt(...PLACES['Praça XV'])
  for (let i = 0; i < 20; i++) {
    run(crowd, 10, PLACES['Praça XV'], { rain: i > 10 ? 1 : 0 })
    const used = new Map<Spot, Set<number>>()
    for (const p of here(crowd)) if (p.spot) {
      const set = used.get(p.spot) ?? used.set(p.spot, new Set()).get(p.spot)!
      assert.ok(!set.has(p.slot) && p.spot.taken[p.slot] === p.id)
      set.add(p.slot)
    }
    for (const list of Object.values(crowd.spots.kinds)) for (const s of list) assert.equal(s.taken.filter((t) => t >= 0).length, used.get(s)?.size ?? 0)
  }
})

test('interiores: tem gente comprando no Mercado e visitando a Catedral, e a rua continua cheia', () => {
  for (const [at, activity] of [[PLACES['vão do Mercado'], 'compras'], [PLACES.Catedral, 'visita']] as [Point, string][]) {
    const crowd = crowdAt(...at)
    let inside = 0, doing = 0, steps = 0
    run(crowd, 300, at, {}, () => {
      steps++
      for (const p of here(crowd)) {
        if (crowd.ways.indoor(p.party[0].leg)) inside++
        if (p.activity === activity && p.state === 'ficando') doing++
      }
    })
    assert.ok(doing / steps > 0.8, `${activity}: ${doing / steps} em média`)
    assert.ok(inside / steps > 1 && inside / steps < 22, `${inside / steps} dentro, em média`)
  }
})

test('banco: ninguém senta em cima de quem joga, nem ele em cima dos outros', () => {
  const crowd = crowdAt(...PLACES['Praça XV'])
  run(crowd, 60, PLACES['Praça XV'])
  const p = crowd.people.find((q) => q.seat && q.spot!.kind === 'mureta')!, slot = p.spot!.slots.find((_, k) => p.spot!.taken[k] < 0) ?? p.spot!.slots[p.slot]
  assert.ok(crowd.sitting(slot.x, slot.y, 2).length > 0)
  // Quem joga fica ali cinco minutos: ninguém novo ocupa aquele lugar.
  const before = new Set(crowd.people.filter((q) => q.seat).map((q) => q.id))
  run(crowd, 300, [slot.x, slot.y], {}, () => {
    for (const q of crowd.people) if (!q.seat) before.delete(q.id)
    else if (!before.has(q.id)) assert.ok(Math.hypot(q.x - slot.x, q.y - slot.y) > 0.5, `${q.id} sentou em cima`)
  })
})

test('chuva: apressa o passo, enche os abrigos e esvazia a rua', () => {
  const at = PLACES.calçadão, crowd = crowdAt(...at), pace = () => { const w = here(crowd).filter((p) => p.state === 'caminho' && p.speed > 0.3); return w.reduce((s, p) => s + p.speed, 0) / w.length }
  run(crowd, 60, at)
  const dry = pace(), many = here(crowd).length
  run(crowd, 25, at, { rain: 1 })
  const wet = pace()
  run(crowd, 95, at, { rain: 1 })
  const out = here(crowd), staying = out.filter((p) => p.state === 'ficando')
  assert.ok(wet > dry * 1.2, `${dry} m/s, na chuva ${wet}`)
  assert.ok(out.length < many * 0.75, `${many} pessoas, na chuva ${out.length}`)
  assert.ok(staying.length > 5 && staying.every((p) => p.spot!.dry), 'gente parada na chuva')
})

test('hora: de madrugada quase ninguém; ao amanhecer volta', () => {
  const at = PLACES.calçadão, crowd = crowdAt(...at)
  run(crowd, 200, at, { hour: 3 })
  const night = here(crowd).length
  run(crowd, 120, at, { hour: 8.5 })
  assert.ok(night < 25 && here(crowd).length > 60, `${night} de madrugada, ${here(crowd).length} de manhã`)
})

const alone = (p: Person) => p.state === 'caminho' && p.party.length === 1 && p.gap < 1
/** Alguém andando em lugar aberto, para pregar um susto. */
function victim() {
  const at = PLACES.calçadão, crowd = crowdAt(...at)
  run(crowd, 5, at)
  const p = crowd.people.filter((p) => alone(p) && walls.clearance(p.x, p.y, 5) > 4).sort((a, b) => Math.hypot(a.x - at[0], a.y - at[1]) - Math.hypot(b.x - at[0], b.y - at[1]))[0]
  return { crowd, p }
}

test('carro em cima: pula para o lado e reclama; buzina também', () => {
  const { crowd, p } = victim(), a = p.heading, side = 0.3
  const car = { x: p.x - Math.sin(a) * 14 + Math.cos(a) * side, y: p.y - Math.cos(a) * 14 - Math.sin(a) * side, heading: a, speed: 11, length: 4 }
  let scared = false, closest = Infinity
  const me: Point = [p.x + 5, p.y]
  for (let i = 0; i < 60; i++) {
    car.x += Math.sin(a) * 11 / 30
    car.y += Math.cos(a) * 11 / 30
    crowd.update(1 / 30, ...me, [car], { mine: car })
    scared ||= p.move === 'susto'
    const dx = p.x - car.x, dy = p.y - car.y
    if (Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) < 2) closest = Math.min(closest, Math.abs(dx * Math.cos(a) - dy * Math.sin(a)))
  }
  assert.ok(scared && closest > 0.95, `passou a ${closest} m`)
  const other = victim(), q = other.p
  const horn = { x: q.x - Math.sin(q.heading) * 10, y: q.y - Math.cos(q.heading) * 10, heading: q.heading, speed: 14, length: 4, horn: true }
  other.crowd.update(1 / 30, q.x + 4, q.y, [horn], { mine: horn, absent: true })
  assert.equal(q.move, 'susto')
})

test('esbarrão e tombo: cambaleia, olha e segue a vida', () => {
  const { crowd, p } = victim(), me = [p.x - 5, p.y]
  let scared = false
  for (let i = 0; i < 60 && !scared; i++) {
    const d = Math.hypot(p.x - me[0], p.y - me[1])
    me[0] += ((p.x - me[0]) / d) * 5.5 / 30
    me[1] += ((p.y - me[1]) / d) * 5.5 / 30
    crowd.update(1 / 30, me[0], me[1], [])
    scared = p.move === 'susto'
  }
  assert.ok(scared, 'não sentiu o esbarrão')
  const calm = victim()
  calm.crowd.update(1 / 30, calm.p.x + 6, calm.p.y, [])
  calm.crowd.event('tombo', calm.p.x + 4, calm.p.y)
  let looking = 0
  run(calm.crowd, 1, [calm.p.x + 6, calm.p.y], {}, () => { looking = Math.max(looking, calm.crowd.people.filter((q) => q.move === 'olhando' && q.state === 'caminho').length) })
  assert.ok(looking > 0, 'ninguém olhou')
  assert.ok(calm.crowd.voices.some((v) => LINES.tombo.includes(v.text)), 'ninguém comentou')
  run(calm.crowd, 8, [calm.p.x + 6, calm.p.y])
  assert.ok(calm.crowd.people.every((q) => q.stare <= 0))
})

test('falas: raras, uma de cada vez por pessoa', () => {
  const at = PLACES['Praça XV'], crowd = crowdAt(...at)
  let count = 0, before = ''
  run(crowd, 600, at, {}, () => {
    const now = crowd.voices.filter((v) => v.left > 0).map((v) => v.text).join()
    if (now && now !== before) count++
    before = now
    assert.ok(crowd.voices.filter((v) => v.left > 0).length < 3)
  })
  assert.ok(count >= 4 && count < 40, `${count} falas em dez minutos`)
})

test('falas: combinam com quem as diz e não se repetem uma perto da outra', () => {
  for (const [m, lines] of Object.entries(LINES)) if (m !== 'didi') assert.ok(lines.some((l) => suits(l, 'morador')), m)
  for (const l of Object.values(LINES).flat()) {
    assert.ok(suits(l, 'morador') || suits(l, 'turista'), l)
    assert.doesNotMatch(l, /\b(bah|guri|piá|tchê)\b/i)
    if (/istepô|tanso|mandrião|abobado|dijahoje|não tem\?|lhó|tax |mofas|tás |dizque|conduto|intizicado/i.test(l)) assert.ok(!suits(l, 'turista'), l)
  }
  const at = PLACES['Praça XV'], crowd = crowdAt(...at), said: string[] = []
  const heard = new Set<string>()
  run(crowd, 1800, at, { hour: 9 }, () => {
    for (const v of crowd.voices) if (v.left > 0 && v.text !== said.at(-1) && !said.slice(-3).includes(v.text)) {
      assert.ok(suits(v.text, v.who!.profile), `${v.who!.profile}: ${v.text}`)
      assert.ok(!said.slice(-8).includes(v.text), v.text)
      said.push(v.text)
      heard.add(v.text)
    }
  })
  const of = (...m: (keyof typeof LINES)[]) => m.flatMap((k) => LINES[k]).filter((l) => heard.has(l)).length
  assert.ok(of('manha') && of('figueira') && of('passando') && !of('noite', 'tarde', 'ponte'), [...heard].join(' | '))
})

test('falas: corrida, bicicleta, banco e fim da chuva têm quem comente', () => {
  const talk = (moment: keyof typeof LINES, seconds: number, scene: object, before = {}) => {
    const at = PLACES['Praça XV'], crowd = crowdAt(...at), heard = new Set<string>()
    run(crowd, 25, at, before)
    run(crowd, seconds, at, scene, () => { for (const v of crowd.voices) if (v.left > 0) heard.add(v.text) })
    assert.ok(LINES[moment].some((l) => heard.has(l)), `${moment}: ${[...heard].join(' | ')}`)
  }
  talk('estiagem', 40, { rain: 0 }, { rain: 1 })
  talk('sentado', 120, { seated: true })
  // Passa a um metro e meio de alguém, a pé e correndo; depois de bicicleta.
  for (const [moment, bike] of [['correndo', false], ['bicicleta', true]] as const) {
    const { crowd, p } = victim(), side = bike ? 0.4 : 1.5
    crowd['quiet'] = 0 // ninguém falou há pouco
    let heard = false
    for (let i = -40; i < 40; i++) {
      const a = p.heading, x = p.x + Math.cos(a) * side + Math.sin(a) * i * 0.2, y = p.y - Math.sin(a) * side + Math.cos(a) * i * 0.2
      const mine = bike ? { x, y, z: p.z, heading: a, speed: 6, length: 1.7, width: 0.6 } : null
      crowd.update(1 / 30, x, y, mine ? [mine] : [], { mine, absent: bike })
      heard ||= crowd.voices.some((v) => v.left > 0 && LINES[moment].includes(v.text))
    }
    assert.ok(heard, moment)
  }
})

test('quadrado que sai leva os lugares, e quem estava neles segue andando', () => {
  const at = PLACES['Praça XV'], crowd = crowdAt(...at)
  run(crowd, 30, at)
  for (const key of ['0_1', '-1_1', '0_0', '-1_0', '1_1', '1_0']) crowd.forget(key)
  run(crowd, 2, at)
  assert.ok(here(crowd).every((p) => !p.spot?.gone))
  run(crowd, 30, at)
})

test('mesmo sorteio, mesma rua', () => {
  const [a, b] = [0, 1].map(() => { const c = crowdAt(...map.route[0]); run(c, 40, map.route[0]); return c.people.map((p) => [p.x, p.y, p.move]) })
  assert.deepEqual(a, b)
})

test('sem dados de bairro as pessoas ainda andam', () => {
  const ways: Edge[] = [{ a: 0, b: 1, p: [[0, 0], [60, 0]], w: 0.8 }, { a: 1, b: 2, p: [[60, 0], [60, 60]], w: 0.8 }]
  return import('../src/crowd.ts').then(({ Crowd }) => {
    const crowd = new Crowd(ways, new Walls([]), 6, 30, 0)
    for (let i = 0; i < 3000; i++) crowd.update(1 / 30, 30, 0, [])
    assert.ok(crowd.people.every((p) => Number.isFinite(p.x)))
  })
})
