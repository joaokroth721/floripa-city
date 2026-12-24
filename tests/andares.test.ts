import assert from 'node:assert/strict'
import test from 'node:test'
import { bikes } from '../src/acoes/bicicleta.ts'
import { OPEN, type Passage, passages, STAIRS } from '../src/passages.ts'
import { game, STILL } from './jogo.ts'

/** Tabuleiro plano a 6 m, por cima do descampado de tests/jogo.ts, com 8 m de largura e muretas. */
function deck([x, y]: [number, number], k: Passage['k'] = 'carro', flag = OPEN, z = 6): Passage {
  const at = [-40, -20, 0, 20, 40].map((d) => x + d)
  return {
    id: 'alto', n: 'Alto', k, w: 8, t: 1, piers: [], s: at.map((v) => [v, y + 4, v, y - 4, z]), f: [flag, flag, flag, flag],
    walls: [4, -4].map((d) => [x - 40, y + d, z - 1, z + 1, x + 40, y + d, z - 1, z + 1, 0]),
  }
}
type World = ReturnType<typeof game>
function up(run: (g: World) => void, k?: Passage['k'], flag?: number, z?: number) {
  const g = game(), p = deck(g.at, k, flag, z), leave = passages.add([p])
  g.walls.barriers(p.walls)
  try { run(g) } finally { leave() }
}
const climb = ({ player }: World) => { player.floor = 6; player.stand(player.x, player.y) }
const texts = (g: World) => g.actions.options().map((o) => o.text)

test('o que está no outro andar não se oferece', () => up((g) => {
  // Um carro bem embaixo de quem está no viaduto.
  Object.assign(g.car, { x: g.at[0] + 1.5, y: g.at[1] })
  assert.ok(texts(g).includes('Entrar no carro'))
  climb(g)
  assert.equal(g.player.floor, 6)
  assert.equal(g.player.on?.id, 'alto')
  assert.deepEqual(texts(g), [])
  // O mesmo carro lá em cima, sim; e deixa de se oferecer a quem está embaixo.
  Object.assign(g.car, { z: 6, tilt: 0 })
  assert.ok(texts(g).includes('Entrar no carro'))
  g.player.floor = 0
  g.player.stand(...g.at)
  assert.deepEqual(texts(g), [])
}))

test('entra, dirige e desce do carro sem trocar de andar', () => up((g) => {
  Object.assign(g.car, { x: g.at[0] - 20, y: g.at[1], z: 6, tilt: 0, heading: Math.PI / 2 })
  g.player.x = g.car.x - 1
  climb(g)
  g.actions.options()[0].act()
  assert.ok(g.machine.is('dirigindo'))
  for (let i = 0; i < 60; i++) g.actions.step(1 / 30, { ...STILL, y: 1 })
  assert.ok(g.car.x > g.at[0] - 12 && g.car.z === 6 && g.player.floor === 6 && g.player.on?.id === 'alto')
  g.car.speed = 0
  assert.ok(g.machine.change('a pé'))
  assert.equal(g.player.floor, 6)
  g.actions.step(1 / 30, STILL)
  assert.equal(g.player.floor, 6)
}))

test('de bicicleta também se anda no viaduto, e a mureta segura', () => up((g) => {
  climb(g)
  const { machine, actions, player } = g
  // A bicicleta mais perto, trazida para cima.
  const offer = [...bikes(actions.game, actions).offers!({ x: 0, y: 0, floor: 0 })][0]
  assert.equal(offer.text, 'Pedalar')
  const near = actions.interactions
  Object.assign(player, { x: offer.at[0], y: offer.at[1], on: null })
  player.floor = 0
  player.stand(...offer.at)
  near.around(player).find((o) => o.text === 'Pedalar')!.act()
  assert.ok(machine.is('pedalando'))
  // Montado, vai para o alto.
  player.floor = 6
  player.ride(g.at[0] - 30, g.at[1], 0.9)
  const steer = (heading: number, n: number) => { for (let i = 0; i < n; i++) { actions.step(1 / 30, { ...STILL, y: 1, x: Math.max(-1, Math.min(1, heading - player.heading)) }) } }
  steer(0.9, 90)
  assert.equal(player.floor, 6)
  assert.ok(Math.abs(player.y - g.at[1]) < 4, `passou da mureta: ${player.y - g.at[1]}`)
}))

test('escada de passagem: a bicicleta não sobe, e carro não entra em passarela', () => {
  up((g) => assert.ok(passages.steps(...g.at, 6) && !passages.steps(...g.at, 0)), 'pe', OPEN | STAIRS)
  up((g) => {
    // Entrada quase no nível da rua, como a de toda passagem.
    Object.assign(g.car, { x: g.at[0] - 45, y: g.at[1], heading: Math.PI / 2 })
    g.life.driving = g.car
    for (let i = 0; i < 90; i++) g.actions.step(1 / 30, { ...STILL, y: 1 })
    assert.ok(g.car.x < g.at[0] - 40, `entrou ${g.car.x - g.at[0] + 40} m`)
    assert.ok(g.said.some((t) => t.startsWith('Aqui só passa')))
  }, 'pe', OPEN, 0.3)
})
