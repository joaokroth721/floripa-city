import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Bag, bagPart, Wallet } from '../src/bag/bag.ts'
import { reward } from '../src/bag/missoes.ts'
import { VALORES } from '../src/bag/valores.ts'
import { ROTEIROS } from '../src/missoes/index.ts'
import { Missions } from '../src/missoes/motor.ts'
import { COISAS, PERSONAGENS, QUEM } from '../src/missoes/personagens.ts'
import { VALMOR } from '../src/missoes/valmor.ts'
import { open } from '../src/save/format.ts'
import { missionPart } from '../src/save/parts.ts'
import { Session } from '../src/save/session.ts'
import { Store } from '../src/save/store.ts'
import { conversa, texto } from '../src/textos/index.ts'
import { element, game, STILL } from './jogo.ts'

const { nilo, valmor } = PERSONAGENS

function dia(saldo = 200_00) {
  const m = new Missions([VALMOR]), wallet = new Wallet()
  wallet.balance = saldo
  reward(m, new Bag(), wallet)
  const now = () => m.now.roteiro.passos[m.now.step].id, segue = () => m.talk(QUEM[VALMOR.passos[m.now.step].com!])
  return { m, wallet, now, segue }
}

test('as três respostas: cada uma com o seu caminho, guardada pelo id, e todas voltam ao Nilo', () => {
  const caminho = ['pega-1', 'leva-1', 'pega-2', 'leva-2', 'pega-3', 'leva-3', 'quites', 'encomenda', 'volta']
  for (const [n, id, passos, resta] of [[0, 'pagar', caminho.slice(-2), 50_00], [1, 'trabalhar', caminho, 200_00], [2, 'problema-dele', caminho.slice(-2), 200_00]] as const) {
    const { m, wallet, now, segue } = dia(), feitos: string[] = []
    m.talk(nilo)
    assert.equal(m.talk(valmor).at(-1)!.quem, 'Seu Valmor')
    assert.equal(m.answer(n).at(-1)!.quem, 'Seu Valmor')
    assert.deepEqual([m.escolhas, wallet.balance], [{ valmor: id }, resta])
    let dito = ''
    while (m.now.state === 'andando') { feitos.push(now()); dito += segue().map((f) => f.fala).join(' ') }
    assert.deepEqual(feitos, passos)
    assert.equal(wallet.balance, resta, 'só se paga uma vez')
    assert.match(dito, /quem é que larga um cachorro\?$/)
    // A informação sobre a família só vem para quem não virou as costas; na missão 6, a Marlene a conta.
    assert.equal(/pra ajudar uma família/.test(dito + JSON.stringify(id === 'pagar' ? conversa('valmor.pagou') : '')), id !== 'problema-dele')
  }
})

test('sem R$ 150 a primeira resposta não vale; com o dinheiro certo, vale e zera o saldo', () => {
  assert.ok([texto('valmor.resposta_pagar'), texto('valmor.falta')].every((t) => t.includes(`R$\u00a0${VALORES.divida / 100}`)))
  const pobre = dia(VALORES.divida - 1), certo = dia(VALORES.divida)
  for (const { m } of [pobre, certo]) { m.talk(nilo); m.talk(valmor) }
  assert.deepEqual(pobre.m.choice!.map((o) => pobre.m.able(o)), [false, true, true])
  assert.throws(() => pobre.m.answer(0))
  assert.deepEqual([pobre.wallet.balance, pobre.m.escolhas, pobre.now()], [VALORES.divida - 1, {}, 'valmor'])
  certo.m.answer(0)
  assert.deepEqual([certo.wallet.balance, certo.wallet.history[0]], [0, { valor: -VALORES.divida, motivo: 'divida' }])
})

test('o caixote sai do lugar, vai nas mãos e fica onde foi largado', () => {
  const { m, segue } = dia(), onde = () => Object.fromEntries(m.loads.map(([what, where]) => [what.id, where?.id ?? 'mãos']))
  const parados = { caixote1: 'caixote1', caixote2: 'caixote2', caixote3: 'caixote3', encomenda: 'encomenda' }
  assert.deepEqual(onde(), parados, 'antes da missão já estão na banca')
  m.talk(nilo)
  m.talk(valmor)
  m.answer(1)
  segue()
  assert.deepEqual([onde(), m.hands], [{ ...parados, caixote1: 'mãos' }, COISAS.caixote1])
  segue()
  assert.deepEqual([onde(), m.hands], [{ ...parados, caixote1: 'pilha1' }, null])
  while (m.now.state === 'andando') segue()
  assert.deepEqual(onde(), { caixote1: 'pilha1', caixote2: 'pilha2', caixote3: 'pilha3', encomenda: 'entregue' })
})

test('com um caixote nas mãos só se anda, e só se larga onde a missão pede', () => {
  const g = game(), { mission, player } = g.actions.game, tick = (n = 1, how = {}) => { for (let i = 0; i < n; i++) g.actions.step(1 / 30, { ...STILL, ...how }) }
  mission.runs.slice(0, 3).forEach((r) => { r.state = 'feita' })
  mission.escolhas.valmor = 'trabalhar'
  Object.assign(mission.runs[3], { state: 'andando', step: VALMOR.passos.findIndex((p) => p.id === 'pega-1') })
  const perto = (at: [number, number]) => { player.stand(at[0], at[1] - 1); tick() }, ofertas = () => g.actions.options().map((o) => o.text)
  perto(COISAS.caixote1.at)
  assert.ok(g.machine.is('a pé'))
  assert.equal(ofertas()[0], texto('valmor.pegar'))
  g.actions.use(0)
  assert.equal(element('talk-text').textContent, 'Esse aí.')
  g.actions.use(0)
  tick()
  assert.ok(g.machine.is('carregando'))
  assert.deepEqual(ofertas(), [], 'nem conversa, nem outro caixote')
  player.stand(-280, 300)
  const antes = player.y
  tick(60, { y: 1, run: true, jump: true })
  assert.ok(player.y - antes > 3 && player.y - antes < 5.5 && player.height === 0, `sem correr nem pular: ${player.y - antes}`)
  player.stand(g.car.x + 1.5, g.car.y)
  assert.deepEqual(ofertas(), [], 'nem carro')
  // Voltar ao Mercado não derruba o caixote.
  g.actions.reset()
  tick()
  assert.ok(g.machine.is('carregando'))
  perto(COISAS.pilha1.at)
  assert.deepEqual(ofertas(), [texto('valmor.largar')])
  g.actions.use(0)
  assert.ok(g.machine.is('a pé') && element('talk').hidden, 'larga sem abrir caixa de conversa')
  assert.equal(mission.target, COISAS.caixote2)
})

test('resposta que não dá para escolher: apagada, com o motivo, e nem o número nem o toque a aceitam', () => {
  const g = game(), { mission } = g.actions.game
  mission.runs.slice(0, 3).forEach((r) => { r.state = 'feita' })
  Object.assign(mission.runs[3], { state: 'andando', step: 1 })
  mission.afford = () => false
  g.player.stand(valmor.at[0], valmor.at[1] - 1.5)
  g.actions.use(0)
  for (let i = 0; i < 9; i++) g.actions.use(0)
  assert.deepEqual(['answer-1', 'answer-2'].map((id) => [element(id)['aria-disabled'], element(`${id}-why`).textContent]), [['true', texto('valmor.falta')], ['false', '']])
  assert.deepEqual([mission.escolhas, element('talk-answers').hidden], [{}, false])
})

// Gerado por esta versão: a missão 4 salva em cada passo de cada resposta. Não muda mais.
test('jogo salvo em cada passo, também com o caixote nas mãos, continua dali', () => {
  const cases = JSON.parse(readFileSync(new URL('./salvos/v4-valmor.json', import.meta.url), 'utf8'))
  assert.equal(cases.length, 18)
  for (const { passo, resposta, maos, saldo, salvo } of cases) {
    const m = new Missions(ROTEIROS), bag = new Bag(), wallet = new Wallet(), found = open(JSON.stringify(salvo)), nome = `${resposta}, ${passo}`
    reward(m, bag, wallet)
    const session = new Session([missionPart(m), bagPart(bag, wallet)], new Store())
    assert.ok(found.ok)
    assert.deepEqual(session.resume(found.file), [])
    assert.deepEqual([m.hands?.id ?? null, m.escolhas.valmor ?? null], [maos, resposta], nome)
    if (passo !== 'fim') assert.deepEqual([m.now.roteiro, VALMOR.passos[m.now.step].id], [VALMOR, passo], nome)
    while (passo !== 'fim' && m.runs[3].state !== 'feita') {
      m.talk(QUEM[VALMOR.passos[m.now.step].com!])
      if (m.choice) m.answer(2)
    }
    assert.equal(m.runs[3].state, 'feita', nome)
    assert.equal(wallet.balance, saldo, nome)
  }
})
