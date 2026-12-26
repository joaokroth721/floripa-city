import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Bag, bagPart, Wallet } from '../src/bag/bag.ts'
import { reward } from '../src/bag/missoes.ts'
import { closest } from '../src/collision.ts'
import { ENTREGAS } from '../src/missoes/entregas.ts'
import { ROTEIROS } from '../src/missoes/index.ts'
import { Missions } from '../src/missoes/motor.ts'
import { PERSONAGENS } from '../src/missoes/personagens.ts'
import { TAXI } from '../src/missoes/taxi.ts'
import { spot } from '../src/places/index.ts'
import { open } from '../src/save/format.ts'
import { missionPart } from '../src/save/parts.ts'
import { Session } from '../src/save/session.ts'
import { Store } from '../src/save/store.ts'
import { falas, texto } from '../src/textos/index.ts'
import type { Point } from '../src/types.ts'
import { park, Parking } from '../src/vagas.ts'
import { read, wholeCity } from './cidade.ts'
import { dirigir, paredes, rota } from './estrada.ts'
import { element, game, STILL } from './jogo.ts'

const { tainha } = PERSONAGENS, passo = (id: string) => TAXI.passos.find((p) => p.id === id)!
const ponto = (id: string): Point => { const { place, meet } = passo(id).ate!; return (spot as (p: string, m: string) => { at: Point })(place, meet).at }

/** As missões até esta: o que vem depois não muda o que se confere aqui. */
const ATE_AQUI = ROTEIROS.slice(0, ROTEIROS.indexOf(TAXI) + 2)

function turno() {
  const m = new Missions([TAXI]), wallet = new Wallet()
  reward(m, new Bag(), wallet)
  const now = () => m.now.roteiro.passos[m.now.step].id
  /** Chega dirigindo ao ponto do passo atual e para. */
  const chega = () => { m.aboard = true; m.radio.length = 0; return m.reach(...ponto(now())) }
  const bate = (vezes: number) => Array.from({ length: vezes }, () => { m.update(2); return m.bump(6) }).at(-1)
  return { m, wallet, now, chega, bate }
}

test('corrida: só vale no carro certo, parado; fora dele o objetivo é o carro', () => {
  const { m, now, chega } = turno()
  m.talk(tainha)
  assert.deepEqual([m.car?.tipo, m.objective, m.target], ['taxi', texto('taxi.objetivo_carro'), null])
  assert.equal(m.reach(...ponto('rute')), null, 'sem táxi por perto, estar no ponto não vale nem quebra')
  m.cab = { at: [1, 2], facing: 0, text: '' }
  assert.equal(m.target, m.cab)
  m.reach(...ponto('rute'))
  assert.equal(now(), 'rute', 'a pé ninguém embarca')
  m.aboard = true
  assert.deepEqual(m.target!.at, ponto('rute'))
  assert.ok(m.present(PERSONAGENS.rute) && m.present(tainha) && !m.present(PERSONAGENS.ademar))
  m.reach(...ponto('rute'), 9)
  assert.equal(now(), 'rute', 'passou direto')
  chega()
  assert.deepEqual([now(), m.present(PERSONAGENS.rute), m.radio.length], ['instituto', false, 2])
})

test('o prazo e o vaso voltam só ao embarque daquela corrida; as batidas descontam, até o mínimo', () => {
  const { m, wallet, now, chega, bate } = turno()
  m.talk(tainha)
  chega()
  assert.match(m.countdown.text, /4:50/)
  bate(1)
  assert.equal(m.radio.at(-1)!.fala, 'Que barulho foi esse? Diz que foi o rádio.')
  assert.equal(m.bump(9), null)
  assert.equal(m.now.batidas, 1, 'o mesmo tranco não conta duas vezes')
  assert.equal(m.update(999), texto('taxi.atrasou'))
  assert.deepEqual([now(), m.now.batidas, m.now.state, m.radio.length, m.countdown.text], ['rute', 0, 'andando', 0, ''])
  chega()
  bate(2)
  chega()
  assert.deepEqual([now(), wallet.balance], ['ademar', 20_00])
  chega()
  assert.equal(bate(2), null)
  assert.equal(bate(1), texto('taxi.vaso_quebrou'))
  assert.deepEqual([now(), wallet.balance], ['ademar', 20_00], 'a Rute não se repete nem paga de novo')
  chega()
  chega()
  assert.deepEqual([now(), wallet.balance], ['turistas', 50_00])
  chega()
  bate(3)
  // Basta passar: o casal muda de ideia com o carro andando, e as batidas de antes continuam valendo.
  m.reach(...ponto('beira-mar'), 15)
  assert.equal(now(), 'mercado', 'ainda não')
  m.reach(-145, 1330, 15)
  assert.equal(now(), 'ponte')
  bate(9)
  chega()
  assert.deepEqual([now(), wallet.balance], ['volta', 60_00])
  assert.equal(m.car, null)
})

test('voltar ao Mercado ou trocar de carro devolve o passageiro ao embarque', () => {
  const { m, now, chega } = turno()
  m.talk(tainha)
  for (const larga of [() => m.cancel(), () => m.retry()]) {
    chega()
    assert.equal(now(), 'instituto')
    larga()
    assert.equal(now(), 'rute')
    larga()
    assert.equal(now(), 'rute', 'sem ninguém a bordo não muda nada')
  }
})

test('cada resposta à Dona Lurdes fica guardada, e só depois dela a noite segue', () => {
  passo('lurdes').escolha!.opcoes.forEach(({ id }, n) => {
    const { m, now, chega } = turno()
    m.talk(tainha)
    for (let i = 0; i < 7; i++) chega()
    m.talk(tainha)
    assert.equal(m.call().at(-1)!.quem, 'Dona Lurdes')
    assert.deepEqual([now(), m.choice?.length, m.dark, m.escolhas], ['lurdes', 3, true, {}])
    assert.equal(m.call().length, 2, 'quem saiu sem responder ouve de novo')
    assert.equal(m.answer(n).length, 1)
    assert.deepEqual([now(), m.choice, m.dark, m.escolhas], ['sono', null, true, { 'lurdes-1': id }])
    assert.equal(m.call().at(-1)!.fala, 'Dorme, Serrano! Amanhã a cidade te conhece.')
    assert.equal(m.now.state, 'feita')
  })
})

// Gerado por esta versão: a missão 3 salva em cada passo. Não muda mais.
test('jogo salvo em cada passo continua dali; com passageiro a bordo, do embarque', () => {
  const cases = JSON.parse(readFileSync(new URL('./salvos/v4-taxi.json', import.meta.url), 'utf8'))
  assert.deepEqual(cases.map((c: any) => c.passo), [...TAXI.passos.map((p) => p.id), 'fim'])
  for (const { passo: id, salvo, volta, saldo } of cases) {
    const m = new Missions(ATE_AQUI), wallet = new Wallet(), bag = new Bag(), found = open(JSON.stringify(salvo))
    reward(m, bag, wallet)
    const session = new Session([missionPart(m), bagPart(bag, wallet)], new Store())
    assert.ok(found.ok)
    assert.deepEqual(session.resume(found.file), [])
    if (id === 'fim') assert.deepEqual([m.now.roteiro.id, m.objective], ['valmor', 'Fale com Seu Nilo, no vão do Mercado'])
    else assert.deepEqual([m.now.roteiro, m.now.roteiro.passos[m.now.step].id], [TAXI, volta], id)
    // Dali até o fim, sem pagar de novo o que já foi pago.
    for (const p of id === 'fim' ? [] : TAXI.passos.slice(TAXI.passos.findIndex((p) => p.id === volta))) {
      m.aboard = !!p.carro
      if (p.com) m.talk(PERSONAGENS[p.com])
      else if (p.ate) m.reach(...(p.id === 'mercado' ? [-145, 1330] as const : ponto(p.id)))
      else if (p.escolha) m.call(), m.answer(0)
      else m.call()
    }
    assert.ok(m.runs.slice(0, 3).every((r) => r.state === 'feita'), id)
    assert.equal(wallet.balance, saldo, id)
    assert.equal(m.escolhas['lurdes-1'], ['sono', 'fim'].includes(id) ? 'verdade' : 'mentira')
  }
})

test('quem já tinha terminado as entregas vê o Tainha como próxima missão', () => {
  const m = new Missions(ROTEIROS), part = missionPart(m)
  part.apply(part.check({ recordes: { entregas: 90 }, andamento: { chegada: { estado: 'feita' }, entregas: { estado: 'feita' } } }))
  assert.deepEqual([m.target, m.objective], [tainha, 'Fale com o Tainha, no ponto de táxi da Avenida Paulo Fontes'])
  assert.ok(m.speaks(PERSONAGENS.nilo), 'as entregas ainda se repetem')
  const { nilo } = PERSONAGENS
  m.talk(tainha)
  assert.equal(m.talk(nilo)[0].fala, falas('taxi.nilo_ocupado')[0])
  part.apply(part.check({ escolhas: { 'lurdes-1': 'verdade', futura: 'x', ruim: 3 } }))
  assert.deepEqual(part.write().escolhas, { 'lurdes-1': 'verdade', futura: 'x' })
  part.fresh(null, true)
  assert.equal(part.write().escolhas, undefined)
})

test('sempre há um táxi: vem para perto, troca-se quando preso, e volta depois de "Voltar ao Mercado"', () => {
  const g = game(), { mission, player, life } = g.actions.game, tick = (n = 1) => { for (let i = 0; i < n; i++) g.actions.step(1 / 30, STILL) }
  Object.assign(life.parking, { bring(kind: 'taxi', x: number, y: number) { const c = park(kind, x + 12, y, 0, 0); life.parked.push(c); return c } })
  const taxi = mission.runs[2]
  Object.assign(taxi, { state: 'andando', step: 1 })
  const carros = () => life.parked.filter((c) => c.taxi)
  tick(30)
  assert.deepEqual([carros().length, mission.target], [1, mission.cab])
  const [um] = carros(), entra = (c: typeof um) => {
    player.stand(c.x - 2, c.y)
    assert.equal(g.actions.options()[0].text, 'Entrar no táxi')
    g.actions.use(0)
    tick()
  }
  entra(um)
  um.moved = true // o jogo de verdade marca isto em life.enter
  assert.ok(mission.aboard)
  taxi.step = 2
  tick()
  life.driving = null
  tick(30)
  assert.deepEqual([carros().length, taxi.step, mission.cab!.at], [1, 2, [um.x, um.y]], 'descer não perde a corrida')
  const chamar = g.actions.options().findIndex((o) => o.text === texto('taxi.chamar'))
  assert.ok(chamar > 0, 'primeiro, entrar no carro')
  g.actions.use(chamar)
  tick()
  assert.equal(g.said.at(-1), texto('taxi.outro_carro'))
  assert.deepEqual([carros().length, taxi.step], [2, 1], 'outro táxi, e de volta ao embarque')
  assert.notDeepEqual(mission.cab!.at, [um.x, um.y])
  // Longe de tudo, ou com os carros devolvidos às vagas.
  life.parked.length = 0
  g.actions.reset()
  player.stand(500, 500)
  tick(30)
  assert.equal(carros().length, 1)
})

test('escolha na conversa: o número responde, passar as falas não', () => {
  const g = game(), { mission } = g.actions.game
  mission.runs.forEach((r) => { r.state = 'feita' })
  Object.assign(mission.runs[2], { state: 'andando', step: TAXI.passos.findIndex((p) => p.id === 'lurdes') })
  g.input.enabled = true
  g.actions.step(1 / 30, STILL)
  g.actions.use(0)
  assert.deepEqual([element('talk-text').textContent, element('talk-next').hidden, element('answer-3-label').textContent], ['Chegaste bem, filho? O Caio foi te buscar?', true, 'Ainda não achei ele.'])
  g.actions.use(0)
  assert.deepEqual([g.actions.options(), mission.escolhas], [[], {}])
})

test('dá para dirigir cada corrida pelas ruas do jogo, sem bater e no prazo', () => {
  const walls = paredes(), estacionados = new Parking(read('malha.json').roads, false, walls, () => true, () => {})
  const trechos: [string, Point, Point][] = [
    ['ponto de táxi até a Rute', tainha.at, ponto('rute')], ['Rute', ponto('rute'), ponto('instituto')],
    ['até Seu Ademar', ponto('instituto'), ponto('ademar')], ['Seu Ademar', ponto('ademar'), ponto('beira-mar')],
    ['turistas', ponto('turistas'), ponto('ponte')], ['de volta ao Tainha', ponto('ponte'), tainha.at],
  ]
  for (const [nome, de, ate] of trechos) {
    const caminho = rota(de, ate)
    assert.ok(caminho, `${nome}: não há rua`)
    const bem = dirigir(caminho, walls), calmo = dirigir(caminho, walls, 0.8)
    for (const { barrado, batidas, fim, segundos } of [bem, calmo]) {
      assert.deepEqual([barrado, batidas], ['', 0], nome)
      assert.ok(Math.hypot(fim[0] - ate[0], fim[1] - ate[1]) < 14 && segundos < 300, `${nome}: parou em ${fim} aos ${segundos}`)
    }
    if (nome === 'Rute') assert.ok(calmo.segundos < passo('instituto').relogio!.segundos * 0.65, `${calmo.segundos} s`)
    console.log(`# ${nome}: ${caminho.length * 2} m, ${bem.segundos.toFixed(0)} s perto do limite, ${calmo.segundos.toFixed(0)} s com calma`)
    // Em qualquer ponta sai um táxi de uma vaga por perto.
    estacionados.update(1, ...de, [])
    const novo = estacionados.bring('taxi', ...de)
    assert.ok(novo?.taxi && Math.hypot(novo.x - de[0], novo.y - de[1]) < 90, `${nome}: sem vaga`)
  }
})

test('a placa da rua é a que os objetivos dizem', () => {
  const { streets } = wholeCity()
  const placa = ([x, y]: Point) => streets.flatMap((s) => s.l.flatMap((l) => l.slice(1).map((p, i) => {
    const [cx, cy] = closest([...l[i], ...p], x, y)
    return { n: s.n, d: Math.hypot(cx - x, cy - y) }
  }))).reduce((a, b) => a.d <= b.d ? a : b).n
  for (const id of ['rute', 'instituto', 'ademar', 'beira-mar', 'turistas']) {
    const { place, meet } = passo(id).ate!
    assert.ok((spot as (p: string, m: string) => { text: string })(place, meet).text.includes(placa(ponto(id))), `${id}: ${placa(ponto(id))}`)
  }
  assert.ok(tainha.text.includes(placa(tainha.at)))
})
