import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { Walls } from '../src/collision.ts'
import { apart, Crowd } from '../src/crowd.ts'
import { Deck } from '../src/deck.ts'
import { drive, exitSpot, pushFromCars, settle } from '../src/drive.ts'
import { along, type Edge, legs, rise } from '../src/network.ts'
import { createPassages, footings, liteSpots } from '../src/overpass.ts'
import { type Barrier, CLEAR, CUT, OPEN, outline, type Passage, passages, PARAPET, RETAINING, ROOF, type Section, TUNNEL } from '../src/passages.ts'
import { ground, height } from '../src/relief.ts'
import { Traffic } from '../src/traffic.ts'
import { read, tiles } from './cidade.ts'

const far = read('abertura.json'), deck = new Deck(far.bridge, far.bend)
const all: Passage[] = [...tiles.values()].flatMap((t) => t.passages ?? []), net = read('malha.json') as { roads: Edge[]; paths: Edge[] }
const middle = ([lx, ly, rx, ry]: Section) => [(lx + rx) / 2, (ly + ry) / 2] as const

/** Viaduto de mentira no aterro plano, de oeste para leste, com 8 m de largura e 6 m de altura. */
function fake(y = 90, k: Passage['k'] = 'carro'): Passage {
  const s: Section[] = [], walls: Barrier[] = [], z = (x: number) => Math.max(0, Math.min(6, (x + 500) * 0.06, (-140 - x) * 0.06))
  for (let x = -500; x <= -140; x += 5) s.push([x, y + 4, x, y - 4, z(x)])
  for (let i = 1; i < s.length; i++) for (const w of [y + 4, y - 4]) if (s[i][4] > 0.2 && s[i - 1][4] > 0.2)
    walls.push([s[i - 1][0], w, s[i - 1][4] > 3 ? s[i - 1][4] - 1 : -1, s[i - 1][4] + 1, s[i][0], w, s[i][4] > 3 ? s[i][4] - 1 : -1, s[i][4] + 1, PARAPET])
  return { id: 'teste', n: 'Teste', k, w: 8, t: 1, s, f: s.slice(1).map((v) => (v[4] > 3 ? OPEN : 0)), walls, piers: [[-300, y, 0, 1, 2, -1, 5]] }
}
function using(list: Passage[], run: (walls: Walls) => void) {
  const walls = new Walls([]), leave = passages.add(list)
  for (const p of list) {
    walls.barriers(p.walls)
    for (const { ring, low, high } of footings(p)) walls.pillar(ring, low, high)
  }
  try { run(walls) } finally { leave() }
}
const car = (x: number, y: number, z: number, heading: number) => ({ x, y, z, heading, speed: 0, length: 4 })

test('no mesmo ponto há dois pisos, e cada um continua no seu', () => {
  assert.equal(height(-320, 90), 0)
  using([fake()], () => {
    assert.equal(ground(-320, 90), 0)
    assert.equal(ground(-320, 90, 0.3), 0)
    assert.equal(ground(-320, 90, 6), 6)
    assert.equal(passages.on(-320, 90, 6)?.id, 'teste')
    assert.equal(passages.on(-320, 90, 0), null)
    assert.deepEqual(passages.over(-320, 90, 0), ['Teste'])
    assert.equal(passages.ceiling(-320, 90, 0), 5)
    assert.equal(passages.ceiling(-320, 90, 6), Infinity)
  })
  // Solta com o quadrado, sem deixar rastro.
  assert.equal(ground(-320, 90, 6), 0)
})

test('de carro: sobe a rampa sem tranco, a mureta segura e desce do outro lado', () => using([fake()], (walls) => {
  const c = car(-520, 90, 0, Math.PI / 2)
  let top = 0, jolt = 0
  for (let i = 0; i < 1500 && c.x < -110; i++) {
    const z = c.z
    drive(c, 1, 0, 1 / 30, walls, [])
    jolt = Math.max(jolt, Math.abs(c.z - z))
    top = Math.max(top, c.z)
  }
  assert.ok(c.x >= -110 && c.z === 0 && top === 6, `parou em ${c.x}, altura ${c.z}, topo ${top}`)
  assert.ok(jolt < 0.06, `degrau de ${jolt} m`)
  // De frente e de lado contra a mureta, com força.
  for (const heading of [0, 0.6, Math.PI, 2.2, 1.2]) {
    const b = car(-320, 90, 6, heading)
    for (let i = 0; i < 300; i++) drive(b, 1, 0, 1 / 30, walls, [])
    assert.ok(b.z > 0 || b.x > -145, `caiu em ${b.x}, ${b.y}`)
    if (b.x > -480 && b.x < -160) assert.ok(Math.abs(b.y - 90) < 3.2, `passou da mureta: ${b.x}, ${b.y}`)
  }
}))

test('por baixo passa-se livre; pilar e aterro seguram', () => using([fake()], (walls) => {
  const c = car(-320, 60, 0, 0)
  for (let i = 0; i < 400 && c.y < 120; i++) drive(c, 1, 0, 1 / 30, walls, [])
  assert.ok(c.y >= 120 && c.z === 0)
  let [x, y] = [-320, 60]
  for (let i = 0; i < 200; i++) [x, y] = walls.move(x, y, 0, 0.4, 0.35)
  assert.ok(y > 130)
  const pier = walls.move(-300, 80, 0, 9, 0.35), ramp = walls.move(-470, 70, 0, 18, 0.35)
  assert.ok(pier[1] < 89, `atravessou o pilar: ${pier}`)
  assert.ok(ramp[1] < 86, `entrou no aterro: ${ramp}`)
  // A visão de quem está embaixo não para na mureta lá de cima; a de quem está atrás do aterro, sim.
  assert.equal(walls.sight(-320, 60, -320, 120), 1)
  assert.ok(walls.sight(-470, 70, -470, 100) < 1)
}))

test('quem está em cima não encosta em quem está embaixo', () => using([fake()], (walls) => {
  const low = car(-320, 90, 0, 0), high = car(-320, 90, 6, 0)
  assert.ok(apart(low, high))
  assert.deepEqual(pushFromCars(-320, 90.5, 0.35, [high], 0), [0, 0])
  assert.notDeepEqual(pushFromCars(-320, 90.5, 0.35, [high], 6), [0, 0])
  const c = car(-330, 90, 6, Math.PI / 2)
  for (let i = 0; i < 120; i++) drive(c, 1, 0, 1 / 30, walls, [low])
  assert.ok(c.x > -315)
  // Desce do carro em cima do tabuleiro, e não no ar.
  settle(high)
  const [x, y] = exitSpot(high, walls)!
  assert.ok(Math.abs(y - 90) < 4 && ground(x, y, high.z) === 6)
}))

test('trânsito: um carro em cima e outro embaixo no mesmo cruzamento, sem frear um pelo outro', () => {
  const over: Edge = { a: 0, b: 1, p: [[-500, 90], [-400, 90], [-240, 90], [-140, 90]], h: [0, 6, 6, 0], v: 12, f: 1, r: 0 }
  const under: Edge = { a: 2, b: 3, p: [[-320, -100], [-320, 200]], v: 12, f: 1, r: 0 }
  const [leg] = legs([over])
  assert.equal(rise(leg, 180), 6)
  assert.equal(rise(leg, 50), 3)
  assert.equal(rise(legs([under])[0], 50), null)
  const traffic = new Traffic([over, under], 1, -320, 90), c = traffic.cars[0]
  c.leg = c.prev = leg
  c.next = null
  c.s = 120
  Object.assign(c, { x: -380, y: 90, heading: Math.PI / 2, speed: 9 })
  let slow = Infinity
  // Um pedestre parado bem embaixo do tabuleiro.
  for (let i = 0; i < 600 && c.s < 240; i++) {
    traffic.update(1 / 30, -320, 90, [{ x: -320, y: 90, z: 0 }])
    slow = Math.min(slow, c.speed)
  }
  assert.ok(c.s >= 240 && slow > 7, `freou para ${slow} m/s`)
  assert.ok(Math.abs(c.z - 6) < 0.1 && c.tilt !== undefined)
})

test('pedestre segue a altura do caminho dele', () => using([fake(90, 'pe')], (walls) => {
  const p: Edge = { a: 0, b: 1, p: [[-500, 90], [-400, 90], [-240, 90], [-140, 90]], h: [0, 6, 6, 0], w: 1 }
  const crowd = new Crowd([p], walls, 12, -320, 90)
  for (let i = 0; i < 600; i++) crowd.update(1 / 30, -320, 60, [], {}, 0)
  for (const who of crowd.people) assert.ok(Math.abs(who.z - ground(who.x, who.y, who.z)) < 0.25 && Math.abs(who.y - 90) < 4, `${who.x}, ${who.y}, ${who.z}`)
  assert.ok(crowd.people.some((who) => who.z > 5.9))
}))

test('túnel: piso, paredes, teto e luz; em cima dele a rua continua', () => {
  const y = 300, z = height(100, y) - 9, s: Section[] = [80, 90, 100, 110, 120].map((x) => [x, y + 4, x, y - 4, z])
  const walls: Barrier[] = [4, -4].map((d): Barrier => [80, y + d, z - 0.3, z + CLEAR, 120, y + d, z - 0.3, z + CLEAR, RETAINING])
  const tunnel: Passage = { id: 'tunel', n: 'Túnel', k: 'carro', w: 8, t: 1, s, f: [TUNNEL, TUNNEL, TUNNEL, TUNNEL], walls, piers: [] }
  using([tunnel], (solid) => {
    assert.equal(ground(100, y), height(100, y))
    assert.equal(ground(100, y, height(100, y)), height(100, y))
    assert.equal(ground(100, y, z), z)
    assert.equal(passages.ceiling(100, y, z), z + CLEAR)
    const c = car(82, y, z, 1.2)
    for (let i = 0; i < 40; i++) drive(c, 1, 0, 1 / 30, solid, [])
    assert.ok(Math.abs(c.y - y) < 3.2 && c.z === z, 'a parede do túnel segura')
    // Na rua, em cima, não há parede nenhuma.
    assert.ok(solid.move(100, y - 8, 0, 16, 0.35)[1] > y + 7)
  })
  const meshes = createPassages([tunnel]), box = new THREE.Box3()
  assert.equal(meshes.length, 4) // pintura com teto, paredes, asfalto e lâmpadas
  for (const m of meshes) box.expandByObject(m)
  assert.ok(box.min.y > z - 1 && box.max.y < z + CLEAR + 0.1)
  assert.equal(liteSpots([8, 1, s.map((v) => [v[0], y, z]), tunnel.f, []]).length, 0)
})

test('Túnel Antonieta de Barros: piso contínuo, teto, paredes e morro inteiro por cima', () => {
  const tubes = all.filter((p) => p.id.startsWith('antonieta'))
  assert.deepEqual([...new Set(tubes.map((p) => p.id))].sort(), ['antonieta-ida', 'antonieta-volta'])
  using(all, (walls) => {
    let deep = 0, mouths = 0
    for (const p of tubes) p.f.forEach((flag, i) => {
      if (!(flag & TUNNEL)) return
      const [a, b] = [p.s[i], p.s[i + 1]], [x, y] = middle([0, 1, 2, 3, 4].map((k) => (a[k] + b[k]) / 2) as Section), z = (a[4] + b[4]) / 2, top = height(x, y)
      assert.ok(Math.abs(ground(x, y, z) - z) < 0.02, `piso em ${x}, ${y}`)
      assert.ok(Math.abs(passages.ceiling(x, y, z) - z - CLEAR) < 0.1, `teto em ${x}, ${y}`)
      assert.equal(passages.on(x, y, z)?.id, p.id)
      // De lado a lado a parede segura, e no meio cabe um caminhão.
      const [u, v] = [(a[2] - a[0]) / p.w, (a[3] - a[1]) / p.w]
      for (const side of [-1, 1]) {
        const [mx, my] = walls.move(x, y, u * side * 12, v * side * 12, 0.35, 0, z)
        assert.ok(Math.hypot(mx - x, my - y) < p.w / 2, `parede em ${x}, ${y}`)
      }
      assert.ok(walls.clearance(x, y, 2.4, 0, z) > 2.3, `estreito em ${x}, ${y}`)
      if (flag & CUT) mouths++
      else if (top > z) {
        deep++
        assert.ok(top > z + CLEAR + ROOF, `o morro aparece dentro do túnel em ${x}, ${y}`)
        assert.equal(ground(x, y), top)
        assert.equal(ground(x, y, top), top)
      }
    })
    assert.ok(deep > 200 && mouths > 20, `${deep} ${mouths}`)
  })
})

test('as passagens do mapa: rampa suave, pontas no chão e bordas fechadas', () => {
  const names = new Set(all.map((p) => p.id))
  for (const id of ['hoepcke', 'dias-velho-ida', 'dias-velho-volta', 'passarela-gustavo-richard', 'lamego', 'escada-cabeceira']) assert.ok(names.has(id), id)
  using(all, (walls) => {
    for (const p of all) {
      for (let i = 0; i < p.f.length; i++) {
        const [a, b] = [p.s[i], p.s[i + 1]], [x, y] = middle(a), [u, v] = middle(b), length = Math.hypot(u - x, v - y)
        if (!(p.f[i] & 8)) assert.ok(Math.abs(b[4] - a[4]) / length < (p.id.startsWith('serra') ? 0.125 : p.k === 'carro' ? 0.075 : 0.22), `${p.id}: ${(100 * Math.abs(b[4] - a[4]) / length).toFixed(1)}% em ${x}, ${y}`)
        // Do meio para cada lado, quem está em cima não cai: para na borda ou sai no mesmo nível.
        for (const k of [0, 2]) {
          const mx = (x + u) / 2, my = (y + v) / 2, z = (a[4] + b[4]) / 2, ex = (a[k] + b[k]) / 2 - mx, ey = (a[k + 1] + b[k + 1]) / 2 - my
          const [px, py] = walls.move(mx, my, ex * 1.4, ey * 1.4, 0.35, 9, z), under = ground(px, py, z)
          // Para cima pode haver um barranco baixo ao lado da estrada; para baixo, nunca um degrau.
          assert.ok(under - z < 0.9 && z - under < 0.6, `${p.id}: cai de ${z} para ${under} em ${px}, ${py}`)
        }
      }
    }
  })
})

test('a malha passa pelas passagens na altura delas, livre de muros', () => {
  using([...all, deck.passage()], (walls) => {
    let raised = 0
    for (const [kind, edges] of [['carro', net.roads], ['pé', net.paths]] as const) for (const e of edges) {
      const [leg] = legs([e]), wide = kind === 'carro' ? 0.95 : 0.25
      for (let s = 1; s < leg.length - 1; s += 2) {
        const [x, y] = along(leg, s, 0), up = rise(leg, s), z = up ?? ground(x, y)
        // Só interessa o que é passagem: as paredes dos prédios estão em outros testes.
        assert.ok(walls.clearance(x, y, wide, 9, z) > wide * 0.99, `${kind} bate em muro em ${x.toFixed(1)}, ${y.toFixed(1)}, altura ${z.toFixed(1)}`)
        if (up === null) continue
        raised++
        assert.ok(Math.abs(ground(x, y, up) - up) < 0.35, `${kind}: malha a ${up} e piso a ${ground(x, y, up)} em ${x}, ${y}`)
      }
    }
    assert.ok(raised > 500)
  })
})

test('desenho: perto e de longe ocupam o mesmo lugar, e o contorno do mapa também', () => {
  for (const p of all.filter((q) => q.id === 'hoepcke' && q.f.length)) {
    const box = new THREE.Box3(), far = new THREE.Box3(), cube = new THREE.Box3(new THREE.Vector3(-0.5, -0.5, -0.5), new THREE.Vector3(0.5, 0.5, 0.5))
    for (const m of createPassages([{ ...p, walls: [], piers: [] }])) {
      box.expandByObject(m)
      const v = m.geometry.getAttribute('position').array
      assert.ok(v.every(Number.isFinite))
    }
    for (const { at } of liteSpots([p.w, p.t, p.s.map((s) => [...middle(s), s[4]]), p.f, []])) far.union(cube.clone().applyMatrix4(at))
    for (const axis of ['x', 'z'] as const) assert.ok(Math.abs(box.min[axis] - far.min[axis]) < 3 && Math.abs(box.max[axis] - far.max[axis]) < 3)
    assert.equal(outline(p).length, p.s.length * 2)
  }
})
