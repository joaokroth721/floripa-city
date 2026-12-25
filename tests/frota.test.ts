import assert from 'node:assert/strict'
import test from 'node:test'
import { Walls } from '../src/collision.ts'
import { drive, exitSpot, type Parked, pushFromCars } from '../src/drive.ts'
import { fichaOf, FROTA, type Kind } from '../src/frota.ts'
import { type Point, within } from '../src/types.ts'
import { modelOf, MODELS } from '../src/vehicles.ts'
import { park, Parking } from '../src/vagas.ts'
import { read, wholeCity } from './cidade.ts'

const KINDS = Object.keys(FROTA) as Kind[], open = new Walls([]), DT = 1 / 30
const run = (car: Parked, seconds: number, how: { gas?: number; wheel?: number; climb?: number; hand?: boolean; wet?: number } = {}, walls = open, others: Parked[] = []) => {
  for (let i = 0; i < seconds * 30; i++) drive(car, how.gas ?? 0, how.wheel ?? 0, DT, walls, others, how.climb, how.hand, how.wet)
  return car
}
const fresh = (kind: Kind, speed = 0) => Object.assign(park(kind, 0, 0, 0, 0), { speed })

test('cada ficha combina com o desenho que ela pede', () => {
  for (const kind of KINDS) {
    const f = FROTA[kind], [width, length] = MODELS[f.model].size
    assert.ok(Math.abs(f.size.width - width) < 0.01 && Math.abs(f.size.length - length) < 0.01, `${kind}: tamanho`)
    assert.ok(f.lights.side < width / 2 && f.lights.high > 0.4 && f.lights.high < 1.2, `${kind}: faróis`)
    assert.ok(f.enter.length <= 18, `${kind}: texto comprido`)
    assert.equal(fichaOf(modelOf(fresh(kind))), f, kind)
  }
})

test('os tipos andam de jeitos claramente diferentes', () => {
  const list = KINDS.map((kind) => {
    const go = fresh(kind)
    let to8 = 0
    while (go.speed < 8 && to8 < 20) { run(go, DT * 1.01, { gas: 1 }); to8 += DT }
    const top = run(fresh(kind, 8), 40, { gas: 1 }).speed, stop = run(fresh(kind, 10), 6, { gas: -1, wheel: 0 }), braked = fresh(kind, 10)
    let brake = 0
    while (braked.speed > 0) { drive(braked, -1, 0, DT, open, []); brake = braked.y }
    const round = fresh(kind, 3)
    let turned = 0
    for (; Math.abs(round.heading) < Math.PI && turned < 900; turned++) { round.speed = 3; drive(round, 0, 1, DT, open, []) }
    const hill = run(fresh(kind), 6, { gas: 1, climb: 0.12 }).speed
    assert.ok(top <= FROTA[kind].top * 1.1 && top > FROTA[kind].top * 0.9, `${kind}: máxima ${top}`)
    assert.ok(stop.speed < 0 && stop.speed >= -FROTA[kind].reverse, `${kind}: ré`)
    assert.ok(hill > 1.5, `${kind} não sobe a ladeira: ${hill}`)
    return { kind, to8, top, brake, width: Math.abs(round.x), hill }
  })
  const by = Object.fromEntries(list.map((v) => [v.kind, v])) as Record<Kind, (typeof list)[number]>
  console.log(list.map((v) => `${v.kind}: 0-29 km/h ${v.to8.toFixed(1)} s, máxima ${(v.top * 3.6).toFixed(0)} km/h, para em ${v.brake.toFixed(1)} m, meia-volta em ${v.width.toFixed(1)} m, ladeira ${(v.hill * 3.6).toFixed(0)} km/h`).join('\n'))
  assert.ok(by.seda.top > by.popular.top * 1.25 && by.seda.to8 < by.popular.to8 * 0.8)
  assert.ok(by.onibus.to8 > by.popular.to8 * 2 && by.onibus.width > by.popular.width * 1.7 && by.onibus.brake > by.seda.brake * 1.7)
  assert.ok(by.taxi.width < by.seda.width * 0.95 && by.taxi.brake < by.suv.brake)
  assert.ok(by.suv.width > by.popular.width * 1.2 && by.suv.hill > by.popular.hill)
})

test('freio de mão solta a traseira; no molhado ela escapa mais', () => {
  const slide = (how: object) => {
    const car = fresh('seda', 14)
    let most = 0
    for (let i = 0; i < 24; i++) { run(car, DT, { wheel: 1, ...how }); most = Math.max(most, Math.abs(car.side)) }
    return { most, turn: car.heading, skid: car.skid, speed: car.speed }
  }
  const plain = slide({}), hand = slide({ hand: true }), wet = slide({ hand: true, wet: 1 })
  assert.ok(plain.most < 0.6 && plain.skid === 0, JSON.stringify(plain))
  assert.ok(hand.most > 1.5 && hand.turn > plain.turn * 1.2 && hand.skid > 0.4, JSON.stringify(hand))
  assert.ok(wet.speed > hand.speed, 'na chuva para mais longe')
  // Largado, endireita sozinho.
  const car = fresh('seda', 14)
  run(car, 0.6, { wheel: 1, hand: true })
  run(car, 1.2, { gas: 1 })
  assert.ok(Math.abs(car.side) < 0.05 && car.speed > 5, JSON.stringify([car.side, car.speed]))
  assert.ok(run(fresh('popular', 12), 3, { hand: true, climb: 0.12 }).speed === 0)
})

test('na batida, o pesado empurra e o leve para', () => {
  const push = (kind: Kind, other: Kind) => {
    const me = fresh(kind, 9), it = Object.assign(park(other, 0, 11, 0, 0))
    run(me, 1, {}, open, [it])
    return { speed: me.speed, moved: it.y - 11, gap: it.y - me.y - (it.length + me.length) / 2 }
  }
  const bus = push('onibus', 'popular'), small = push('popular', 'onibus'), even = push('popular', 'popular')
  assert.ok(bus.moved > 1 && bus.moved > even.moved && small.moved < 0.2, JSON.stringify({ bus, small, even }))
  assert.ok(bus.speed > 2 && small.speed < 1.5, JSON.stringify({ bus, small }))
  for (const hit of [bus, small, even]) assert.ok(hit.gap > -0.7, `atravessou: ${JSON.stringify(hit)}`)
})

test('ônibus ao acaso no Centro não entra em prédio nem prende', () => {
  const map = wholeCity(), solids = map.buildings.flatMap((b) => b.c ?? [b.p]), walls = new Walls(solids)
  const parking = new Parking(read('malha.json').roads, false, walls, () => true, () => {})
  parking.update(1, -100, 420, [])
  let seed = 5, stuck = 0
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (const { x, y, heading } of parking.cars.slice(0, 6)) {
    const bus = park('onibus', x, y, heading, 0)
    let gas = 1, wheel = 0, from: Point = [x, y], best = 0
    for (let i = 0; i < 2400; i++) {
      if (i % 50 === 0) [gas, wheel] = [random() > 0.35 ? 1 : -1, random() * 2 - 1]
      drive(bus, gas, wheel, DT, walls, [])
      best = Math.max(best, Math.hypot(bus.x - from[0], bus.y - from[1]))
      for (const end of [-3.9, 0, 3.9]) {
        const px = bus.x + Math.sin(bus.heading) * end, py = bus.y + Math.cos(bus.heading) * end
        assert.ok(!solids.some((p) => within(p[0], px, py) && !p.slice(1).some((h) => within(h, px, py))), `dentro de prédio em ${px}, ${py}`)
      }
      if (i % 600 === 599) {
        if (best < 1) stuck++
        from = [bus.x, bus.y]
        best = 0
      }
    }
  }
  // Ao acaso, em rua estreita, um ou outro passa 10 s sem achar a saída; preso de verdade ficaria sempre.
  assert.ok(stuck <= 2, `${stuck} de 24 vezes sem sair do lugar`)
})

test('de um ônibus se desce ao lado dele, e ninguém a pé o atravessa', () => {
  const bus = park('onibus', 0, 0, 0, 0), spot = exitSpot(bus, open)!
  assert.ok(Math.abs(spot[0]) > 1.7)
  assert.deepEqual(pushFromCars(...spot, 0.35, [bus]), [0, 0])
  const [px] = pushFromCars(1, 4, 0.35, [bus])
  assert.ok(px > 0.6)
})

test('carros parados: pela cidade toda, com limite, sem surgir à vista nem levar o que foi largado', () => {
  const map = wholeCity(), solids = map.buildings.flatMap((b) => b.c ?? [b.p]), walls = new Walls(solids), log: string[] = []
  const parking = new Parking(read('malha.json').roads, false, walls, () => true, (_, entered) => log.push(entered ? '+' : '-'))
  const kinds = new Set<string>(), places: Point[] = [[-313, 361], [250, 500], [-250, 900], [-900, 800], [-600, 1350], [400, 200]]
  for (const at of places) {
    parking.update(1, ...at, [])
    const near = parking.cars.filter((c) => Math.hypot(c.x - at[0], c.y - at[1]) < 175)
    assert.ok(parking.cars.length <= parking.max && near.length >= 6, `${at}: ${near.length} de ${parking.cars.length}`)
    for (const c of parking.cars) {
      kinds.add(c.ficha.name)
      assert.ok(walls.clearance(c.x, c.y, 1.2) >= 1.2, `na parede: ${c.x}, ${c.y}`)
      assert.ok(parking.cars.every((o) => o === c || Math.hypot(o.x - c.x, o.y - c.y) >= 26))
    }
  }
  assert.equal(kinds.size, 6, [...kinds].join())
  assert.equal(log.filter((v) => v === '+').length - log.filter((v) => v === '-').length, parking.cars.length)

  // Andando, nenhum aparece na frente de quem joga.
  const old = new Set(parking.cars), me: Point = [400, 200], mine = parking.cars[0]
  Object.assign(mine, { moved: true, x: 400, y: 205 })
  parking.last = mine
  for (let i = 0; i < 400; i++) {
    me[1] += 1.5
    parking.update(0.1, ...me, [])
    for (const c of parking.cars) if (!old.has(c)) {
      assert.ok(Math.hypot(c.x - me[0], c.y - me[1]) > 88, 'surgiu à vista')
      old.add(c)
    }
  }
  assert.ok(parking.cars.includes(mine), 'sumiu com o carro largado')
  assert.ok(parking.cars.length <= parking.max)
  parking.reset()
  assert.ok(!parking.cars.includes(mine), 'recomeço devolve o carro')
})
