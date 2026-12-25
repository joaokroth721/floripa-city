import assert from 'node:assert/strict'
import test from 'node:test'
import { Bag, bagPart, HISTORY, RICH, SLOTS, Wallet } from '../src/bag/bag.ts'
import { due, reward, square } from '../src/bag/missoes.ts'
import { type Item, ITENS } from '../src/bag/itens.ts'
import { reais, TEXT } from '../src/bag/ui.ts'
import { bonus, VALORES } from '../src/bag/valores.ts'
import { ENTREGAS } from '../src/missoes/entregas.ts'
import { Missions } from '../src/missoes/motor.ts'
import { PERSONAGENS } from '../src/missoes/personagens.ts'

const { nilo: NILO, zenaide, didi, marlene } = PERSONAGENS, CLIENTS = [zenaide, didi, marlene], TIME = ENTREGAS.relogio!.segundos

const item = (stack: number, quest = false): Item => ({ name: 'x', about: 'x', art: '', stack, quest })
const make = () => {
  const mission = new Missions([ENTREGAS]), bag = new Bag(), wallet = new Wallet()
  reward(mission, bag, wallet)
  return { mission, bag, wallet }
}

test('mochila: entra e sai com resultado claro, tudo ou nada', () => {
  const bag = new Bag({ concha: item(5), chave: item(1), carta: item(1, true) }, 3)
  assert.deepEqual(bag.add('concha', 7), { ok: true, done: 7 })
  assert.equal(bag.used, 2)
  assert.deepEqual(bag.add('concha', 9), { ok: false, done: 0, why: 'cheia' })
  assert.equal(bag.count('concha'), 7, 'nada entrou pela metade')
  assert.ok(bag.add('concha', 3).ok, 'completa a pilha sem ocupar outro lugar')
  assert.ok(bag.add('chave').ok)
  assert.deepEqual(bag.add('chave'), { ok: false, done: 0, why: 'cheia' })
  assert.ok(bag.add('carta', 4).ok, 'item de missão entra com a mochila cheia')
  assert.deepEqual(bag.remove('concha', 11), { ok: false, done: 0, why: 'faltam' })
  assert.ok(bag.remove('concha', 10).ok)
  assert.deepEqual(bag.list().map((v) => v.id), ['chave', 'carta'])
  for (const [id, n] of [['nada', 1], ['toString', 1], ['concha', 0], ['concha', -2], ['concha', 1.5], ['concha', NaN]] as const) {
    assert.deepEqual(bag.add(id, n), { ok: false, done: 0, why: 'desconhecido' })
    assert.deepEqual(bag.remove(id, n), { ok: false, done: 0, why: 'desconhecido' })
  }
})

test('dinheiro: centavos inteiros, sem saldo negativo, com histórico curto', () => {
  const wallet = new Wallet()
  assert.ok(wallet.move(1050, 'entrega'))
  for (const v of [0, 0.5, NaN, Infinity, -1051]) assert.equal(wallet.move(v, 'x'), false)
  assert.ok(wallet.move(-50, 'cafe'))
  assert.deepEqual([wallet.balance, wallet.history], [1000, [{ valor: -50, motivo: 'cafe' }, { valor: 1050, motivo: 'entrega' }]])
  for (let i = 0; i < 30; i++) wallet.move(1, 'x')
  assert.equal(wallet.history.length, HISTORY)
  wallet.move(RICH * 5, 'x')
  assert.equal(wallet.balance, RICH)
  assert.deepEqual([reais(0), reais(1200), reais(123456789), reais(-5)].map((s) => s.replace('\u00a0', ' ')), ['R$ 0,00', 'R$ 12,00', 'R$ 1.234.567,89', '−R$ 0,05'])
})

test('entrega: três peixes entram, cada um sai e rende, e o gelo que sobra vira gorjeta', () => {
  const { mission, bag, wallet } = make()
  mission.talk(NILO)
  assert.equal(bag.count('tainha'), 3)
  mission.talk(CLIENTS[1])
  assert.equal(bag.count('tainha'), 3, 'fora de ordem não entrega')
  CLIENTS.forEach((c, i) => {
    mission.update(30)
    mission.talk(c)
    assert.deepEqual([bag.count('tainha'), wallet.balance], [2 - i, VALORES.entrega * (i + 1)])
  })
  mission.talk(NILO)
  assert.equal(bonus(TIME - 90), 1500)
  assert.equal(wallet.balance, VALORES.entrega * 3 + 1500)
  assert.deepEqual(wallet.history.map((e) => e.motivo), ['bonus', 'entrega', 'entrega', 'entrega'])
  for (const { motivo } of wallet.history) assert.ok(TEXT.reasons[motivo], motivo)
  assert.deepEqual([bonus(0), bonus(-5), bonus(4.9), bonus(5)], [0, 0, 0, 50])
})

test('falhar ou recomeçar tira os peixes e mantém o que já foi pago', () => {
  for (const end of [(m: Missions) => { m.update(TIME) }, (m: Missions) => m.cancel()]) {
    const { mission, bag, wallet } = make()
    mission.talk(NILO)
    mission.talk(CLIENTS[0])
    end(mission)
    assert.deepEqual([bag.count('tainha'), wallet.balance], [0, VALORES.entrega])
    mission.talk(NILO)
    assert.equal(bag.count('tainha'), 3)
  }
})

test('jogo salvo: vai e volta, guarda o que não conhece e recusa o que não faz sentido', () => {
  const bag = new Bag(), wallet = new Wallet(), part = bagPart(bag, wallet)
  const raw = { itens: { tainha: 2, caju: 4 }, dinheiro: 1200, historico: [{ valor: 1200, motivo: 'entrega' }] }
  part.apply(part.check(raw))
  assert.deepEqual([bag.list().map((v) => v.id), wallet.balance], [['tainha'], 1200])
  assert.deepEqual(part.write(), raw)
  const odd = part.check({ itens: { tainha: -1, __proto__: null }, dinheiro: 10.5, historico: [{ valor: '9', motivo: 'x' }, null, { valor: 5, motivo: 'y'.repeat(99) }, { valor: 7, motivo: 'z', html: '<b>' }] })
  assert.deepEqual([odd.itens, odd.dinheiro, odd.historico], [[], 0, [{ valor: 7, motivo: 'z' }]])
  assert.equal(part.check({ dinheiro: 1e15 }).dinheiro, RICH)
  for (const bad of [null, 3, [], 'x']) assert.equal(part.check(bad), null)
  part.fresh(null)
  assert.deepEqual(part.write(), { itens: {}, dinheiro: 0, historico: [] })
})

test('missão e mochila em desacordo no arquivo se acertam', () => {
  for (const had of [0, 1, 3, 9]) {
    const { mission, bag } = make()
    if (had) bag.add('tainha', had)
    Object.assign(mission.now, { state: 'andando', step: 2 })
    square(mission, bag)
    assert.deepEqual([due(mission, 'tainha'), bag.count('tainha')], [2, 2])
  }
})

test('itens: fichas completas e desenho sem emoji', () => {
  assert.ok(SLOTS > 0)
  for (const [id, { name, about, art, stack }] of Object.entries(ITENS)) {
    assert.match(id, /^[a-z][a-z-]*$/)
    assert.ok(name && about.length < 80 && Number.isInteger(stack) && stack > 0)
    assert.match(art, /^<[\x20-\x7e]+>$/)
  }
})
