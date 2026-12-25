import assert from 'node:assert/strict'
import test from 'node:test'
import { Interactions, type Offer } from '../src/acoes/interacoes.ts'
import { PERSONAGENS } from '../src/missoes/personagens.ts'
import { element, game, STILL } from './jogo.ts'

const offer = (text: string, x: number, more: Partial<Offer> = {}): Offer => ({ text, at: [x, 0], reach: 3, act() {}, ...more })
const texts = (list: Offer[]) => list.map((o) => o.text)

test('o registro escolhe por alcance, prioridade e distância', () => {
  const all = new Interactions(), me = { x: 0, y: 0, floor: 0 }
  assert.deepEqual(all.around(me), [])
  const remove = all.add(() => [offer('Sentar', 1), offer('Entrar', 2.5, { priority: 5 }), offer('Longe', 4), offer('Pegar', 0.5)])
  assert.deepEqual(texts(all.around(me)), ['Entrar', 'Pegar', 'Sentar'])
  all.add(() => [offer('Conversar', 2, { priority: 10 })])
  assert.deepEqual(texts(all.around(me)), ['Conversar', 'Entrar', 'Pegar'], 'só cabem três')
  remove()
  assert.deepEqual(texts(all.around(me)), ['Conversar'])
})

test('duas coisas iguais contam como uma, a mais próxima; outro andar não alcança', () => {
  const all = new Interactions(), near = offer('Entrar', -1), far = offer('Entrar', 2)
  all.add(() => [far, near, offer('Descer a escada', 1, { floor: 6 })])
  assert.deepEqual(all.around({ x: 0, y: 0, floor: 0 }), [near])
  assert.deepEqual(texts(all.around({ x: 0, y: 0, floor: 6 })), ['Entrar', 'Descer a escada'])
})

test('uma interação nova é só mais uma ação na lista', () => {
  let rung = 0
  const { actions } = game([
    (g) => ({ states: [{ name: 'a pé', to: [], controls: true, visible: true, afoot: true, girth: 0.3, buttons: { run: null, jump: null }, camera: () => ({ eye: 1.5, full: 5 }), step: (dt, i) => { g.player.update(dt, i, 0) } }] }),
    (g) => ({ offers: () => [{ text: 'Tocar o sino', at: [g.player.x + 1, g.player.y], reach: 2, act: () => { rung++ } }] }),
  ])
  assert.deepEqual(texts(actions.options()), ['Tocar o sino'])
  actions.use(0)
  actions.use(1)
  assert.equal(rung, 1)
})

test('senta de costas para o encosto, fica parado e levanta com um comando novo', () => {
  const { actions, player, bench, machine } = game()
  player.stand(bench.x + 0.3, bench.y - 0.8)
  assert.deepEqual(texts(actions.options()), ['Sentar'])
  actions.use(0)
  assert.ok(machine.is('sentado'))
  // A tecla que trouxe a pessoa até o banco ainda está apertada.
  for (let i = 0; i < 20; i++) actions.step(1 / 30, { ...STILL, y: 1 })
  assert.ok(machine.is('sentado') && player.body.visible)
  assert.ok(Math.abs(player.x - bench.x - 0.3) < 1e-6 && Math.abs(Math.cos(player.heading) + 1) < 1e-6, 'olha para o sul, longe do encosto')
  actions.step(1 / 30, STILL)
  actions.step(1 / 30, { ...STILL, y: 1 })
  assert.ok(machine.is('a pé'))
  assert.ok(player.y < bench.y - 0.6 && player.height === 0, 'em pé, na frente do banco')
  // Banco derrubado não oferece nada, e quem está nele se levanta.
  actions.use(0)
  bench.body = {}
  actions.step(1 / 30, STILL)
  assert.ok(machine.is('a pé'))
  assert.deepEqual(actions.options(), [])
})

test('áudio toca sozinho quando há controle, uma tecla por fala; a ligação é um botão; quem fala muda no quadro', () => {
  const g = game(), { mission } = g.actions.game, who = () => element('talk-who').textContent, tick = () => g.actions.step(1 / 30, STILL)
  tick()
  assert.ok(g.machine.is('a pé'), 'na abertura e no menu o áudio espera')
  g.input.enabled = true
  tick()
  assert.ok(g.machine.is('conversando') && !element('talk').hidden)
  assert.equal(who(), 'Caio (áudio)')
  assert.ok(g.heard.includes('ring undefined'))
  g.actions.use(0)
  tick()
  assert.ok(g.machine.is('a pé'), 'uma fala, uma tecla, e não toca de novo')

  const { duda } = PERSONAGENS, nomes: string[] = []
  const ouvir = () => { nomes.length = 0; while (g.machine.is('conversando')) { nomes.push(who()); g.actions.use(0) } return nomes }
  mission.reach(...duda.at)
  g.player.stand(duda.at[0] - 1, duda.at[1] - 1)
  assert.deepEqual(g.actions.options().map((o) => o.text), ['Conversar'])
  g.actions.use(0)
  assert.equal(mission.speaker, duda)
  assert.deepEqual(ouvir(), ['Duda', 'Davi', 'Duda', 'Duda'])
  assert.deepEqual(g.actions.options().map((o) => o.text), ['Ligar para o Caio', 'Conversar'], 'a ligação vem primeiro, mesmo ao lado dela')
  g.player.stand(...g.at)
  assert.deepEqual(g.actions.options().map((o) => o.text), ['Ligar para o Caio'], 'liga-se de qualquer lugar')
  g.actions.use(0)
  assert.equal(mission.speaker, null)
  assert.deepEqual(ouvir(), ['Telefone', 'Davi'])
  assert.deepEqual(g.actions.options(), [])
})
