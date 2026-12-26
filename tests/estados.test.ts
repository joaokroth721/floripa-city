import assert from 'node:assert/strict'
import test from 'node:test'
import type { StateName } from '../src/acoes/estados.ts'
import { Machine, type State } from '../src/acoes/estados.ts'
import { CRUISE, FAST, LIMIT, pedal, STANDS } from '../src/bikes.ts'
import type { Bike } from '../src/bikes.ts'
import { COISAS, PERSONAGENS } from '../src/missoes/personagens.ts'
import { element, game, STILL } from './jogo.ts'

const NAMES: StateName[] = ['a pé', 'conversando', 'sentado', 'dirigindo', 'pedalando', 'carregando']
type Play = ReturnType<typeof game>

/** Leva quem joga até a coisa certa e aciona a opção, como faria o botão. */
function put(g: Play, name: StateName) {
  const { player, actions, bench, car, machine } = g
  if (name === 'a pé') return
  if (name === 'carregando') {
    const { runs } = actions.game.mission, run = runs.find((r) => r.roteiro.id === 'valmor')!
    actions.game.mission.escolhas.valmor = 'trabalhar'
    Object.assign(run, { state: 'andando', step: run.roteiro.passos.findIndex((p) => p.id === 'leva-1') })
    player.stand(COISAS.pilha1.at[0], COISAS.pilha1.at[1] + 1)
    actions.step(1 / 30, STILL)
    return assert.ok(machine.is(name))
  }
  const { nilo } = PERSONAGENS
  if (name === 'conversando') actions.game.mission.call() // o áudio do começo já foi ouvido
  const [text, x, y] = ({
    conversando: ['Conversar', nilo.at[0] + 1, nilo.at[1]], sentado: ['Sentar', bench.x, bench.y - 0.8],
    dirigindo: ['Entrar no carro', car.x + 1.5, car.y], pedalando: ['Pedalar', STANDS[2].at[0], STANDS[2].at[1] - 0.6],
  } as Record<string, [string, number, number]>)[name]
  player.stand(x, y)
  const option = actions.options().find((o) => o.text === text)
  assert.ok(option, `${name}: faltou "${text}" entre ${actions.options().map((o) => o.text)}`)
  option.act()
  assert.ok(machine.is(name), `não chegou a ${name}`)
}

/** O que não pode quebrar em estado nenhum. */
function sane(g: Play, when: string) {
  const { player, machine: { now }, input, life } = g, camera = now.camera()
  for (const v of [player.x, player.y, player.floor, player.height, player.heading, camera.eye, camera.full, ...player.body.position]) assert.ok(Number.isFinite(v), when)
  assert.equal(player.body.visible, now.visible, `${when}: corpo`)
  assert.equal(input.buttons, now.buttons, `${when}: botões`)
  assert.equal(!!life.driving, now.name === 'dirigindo', `${when}: carro`)
  assert.equal(element('talk').hidden, now.name !== 'conversando', `${when}: fala`)
}

test('todo estado tem as regras completas e uma saída para "a pé"', () => {
  const { machine } = game()
  assert.deepEqual([...machine.names].sort(), [...NAMES].sort())
  for (const name of NAMES) {
    const s = machine.get(name)!
    if (name !== 'a pé') assert.ok(s.to.includes('a pé') && s.offers, `${name} não tem saída`)
    for (const to of s.to) assert.ok(machine.get(to), `${name} leva a ${to}, que não existe`)
  }
})

test('de qualquer estado, recomeçar devolve o controle a pé', () => {
  element('talk').hidden = true
  for (const from of NAMES) for (const busy of [false, true]) {
    const g = game()
    put(g, from)
    sane(g, from)
    // Em movimento, com tudo apertado.
    if (busy) for (let i = 0; i < 30; i++) g.actions.step(1 / 30, { x: 0.4, y: 1, run: true, jump: false, horn: true })
    g.actions.reset()
    g.player.stand(...g.at)
    assert.ok(g.machine.is('a pé'), from)
    sane(g, `${from} -> recomeço`)
    for (let i = 0; i < 30; i++) g.actions.step(1 / 30, { ...STILL, y: 1 })
    assert.ok(Math.hypot(g.player.x - g.at[0], g.player.y - g.at[1]) > 1.5, `${from}: preso depois de recomeçar`)
  }
})

test('só valem as trocas previstas, e a recusada não muda nada', () => {
  for (const from of NAMES) for (const to of NAMES) {
    const g = game()
    put(g, from)
    const { machine } = g, allowed = machine.now.to.includes(to)
    if (allowed && from === 'a pé') continue // entradas testadas em put
    const where = [g.player.x, g.player.y]
    assert.equal(machine.change(to), allowed, `${from} -> ${to}`)
    assert.equal(machine.now.name, allowed ? to : from)
    sane(g, `${from} -> ${to}`)
    if (!allowed) assert.deepEqual([g.player.x, g.player.y], where)
    g.actions.reset()
  }
})

test('o botão de sair devolve o controle, e em velocidade espera', () => {
  for (const from of NAMES.slice(1)) {
    const g = game()
    put(g, from)
    const wheels = g.life.driving
    if (wheels) {
      wheels.speed = 12
      g.actions.use(0)
      assert.ok(g.machine.is('dirigindo') && g.said.length === 1, 'desceu com o carro correndo')
      wheels.speed = 0
    }
    if (from === 'pedalando') {
      for (let i = 0; i < 90; i++) g.actions.step(1 / 30, { ...STILL, y: 1 })
      g.actions.use(0)
      assert.ok(g.machine.is('pedalando') && g.said.length === 1, 'desceu da bicicleta correndo')
      for (let i = 0; i < 60; i++) g.actions.step(1 / 30, { ...STILL, y: -1 })
    }
    for (let i = 0; i < 9 && !g.machine.is('a pé'); i++) g.actions.use(0)
    assert.ok(g.machine.is('a pé'), `${from}: não saiu`)
    sane(g, `${from}: saída`)
    const at = [g.player.x, g.player.y]
    for (let i = 0; i < 30; i++) g.actions.step(1 / 30, { ...STILL, y: -1 })
    assert.ok(Math.hypot(g.player.x - at[0], g.player.y - at[1]) > 1.5, `${from}: preso`)
  }
})

test('mexer direto em life.driving não deixa o estado para trás', () => {
  const g = game()
  g.life.driving = g.car
  g.actions.step(1 / 30, STILL)
  assert.ok(g.machine.is('dirigindo'))
  sane(g, 'carro imposto')
  g.life.driving = null
  g.actions.step(1 / 30, STILL)
  assert.ok(g.machine.is('a pé'))
  sane(g, 'carro tirado')
})

test('um estado novo, como nadar, só precisa da própria ficha', () => {
  const log: string[] = [], state = (name: string, to: string[]) => ({ name, to, controls: true, visible: true, afoot: false, girth: 0.3, buttons: { run: null, jump: null }, camera: () => ({ eye: 1, full: 4 }), step() {}, enter: () => log.push(`entra ${name}`), leave: () => { log.push(`sai ${name}`); return true } }) as unknown as State
  const machine = new Machine((now) => log.push(`agora ${now.name}`))
  machine.add(state('a pé', ['nadando']))
  machine.add(state('nadando', ['a pé']))
  assert.ok(machine.change('nadando' as StateName))
  machine.reset()
  assert.deepEqual(log, ['sai a pé', 'entra nadando', 'agora nadando', 'sai nadando', 'entra a pé', 'agora a pé'])
})

const bike = (more: Partial<Bike> = {}): Bike => ({ x: 0, y: 0, heading: 0, speed: 0, floor: 0, steer: 0, lean: 0, climb: 0, pedals: 0, roll: 0, home: { at: [0, 0], heading: 0 }, color: 0, ...more })
const ride = (b: Bike, seconds: number, how: object) => { for (let i = 0; i < seconds * 30; i++) pedal(b, { ...STILL, ...how }, 1 / 30); return b }

test('bicicleta: embala, freia, sente a ladeira e se inclina na curva', () => {
  const calm = ride(bike(), 8, { y: 1 }).speed, fast = ride(bike(), 12, { y: 1, run: true }).speed
  assert.ok(calm > 4.5 && calm <= CRUISE && fast > 7 && fast <= FAST, `${calm} ${fast}`)
  assert.ok(ride(bike({ speed: 5 }), 1, { y: -1 }).speed <= 0)
  const coast = ride(bike({ speed: 5 }), 3, {}).speed
  assert.ok(coast > 2.5 && coast < 4, `solta: ${coast}`)
  const up = ride(bike({ climb: 0.1 }), 8, { y: 1 }).speed, down = ride(bike({ climb: -0.12, speed: 3 }), 20, {}).speed
  assert.ok(up > 1 && up < calm - 0.7 && down > 3 && down <= LIMIT, `sobe ${up}, desce ${down}`)
  assert.ok(ride(bike({ climb: 0.3 }), 3, { y: 1 }).speed >= 0.85, 'na ladeira forte ainda anda, empurrando')
  assert.equal(ride(bike({ climb: 0.12 }), 3, {}).speed, 0, 'parada não escorrega')
  const right = ride(bike({ speed: 5 }), 1, { y: 1, x: 1 })
  assert.ok(right.heading > 0.6 && right.lean > 0.3 && right.lean < 0.7, JSON.stringify(right))
})
