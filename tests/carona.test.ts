import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Bag, bagPart, Wallet } from '../src/bag/bag.ts'
import { reward } from '../src/bag/missoes.ts'
import { closest } from '../src/collision.ts'
import { CARONA } from '../src/missoes/carona.ts'
import { ENTREGAS } from '../src/missoes/entregas.ts'
import { ROTEIROS } from '../src/missoes/index.ts'
import { Missions } from '../src/missoes/motor.ts'
import { PERSONAGENS } from '../src/missoes/personagens.ts'
import { sample, type Shot } from '../src/path.ts'
import { spot } from '../src/places/index.ts'
import { footing, height } from '../src/relief.ts'
import { open } from '../src/save/format.ts'
import { missionPart } from '../src/save/parts.ts'
import { Session } from '../src/save/session.ts'
import { Store } from '../src/save/store.ts'
import { texto } from '../src/textos/index.ts'
import type { Point } from '../src/types.ts'
import { park, Parking } from '../src/vagas.ts'
import { read, wholeCity } from './cidade.ts'
import { dirigir, paredes, rota } from './estrada.ts'
import { game, STILL } from './jogo.ts'

const { duda, duda2, nilo, tainha, marlene } = PERSONAGENS
const taxi = spot('pontotaxi', 'rua').at, vista = spot('beiramar', 'vista').at

/** Só esta missão, ou com as entregas já feitas, que se repetem. */
function carona(roteiros = [ENTREGAS, CARONA]) {
  const m = new Missions(roteiros)
  m.runs.forEach((r) => { if (r.roteiro !== CARONA) r.state = 'feita' })
  const now = () => m.now.roteiro.passos[m.now.step].id
  /** Cumpre o passo atual, como quem joga. */
  const cumpre = () => {
    const { com, ate, carro, cena } = m.now.roteiro.passos[m.now.step]
    m.aboard = !!carro
    if (com) return m.talk(PERSONAGENS[com])
    if (cena) return m.seen()
    if (!ate) return m.call()
    m.radio.length = 0
    m.reach(...spot(ate.place as 'beiramar', ate.meet as 'vista').at)
  }
  const ate = (id: string) => { while (now() !== id) cumpre() }
  return { m, now, cumpre, ate }
}

test('despedidas: uma vez cada, em qualquer ordem, antes de as entregas se repetirem, e nenhuma é obrigatória', () => {
  const { m, now, cumpre } = carona()
  assert.deepEqual([m.phone, m.opcionais.length, m.target], ['carona.ligar', 5, null])
  assert.match(m.talk(marlene)[0].fala, /^Chegar é fácil, Davi\./)
  assert.equal(m.talk(nilo).length, 2)
  assert.deepEqual([now(), m.now.state, m.runs[0].state], ['ligar', 'livre', 'feita'], 'despedir-se não começa nada')
  m.talk(nilo)
  assert.deepEqual([m.now.roteiro, m.opcionais], [ENTREGAS, []], 'depois do adeus, ele volta a dar trabalho')
  m.cancel()
  cumpre()
  assert.match(m.talk(tainha)[0].fala, /^O sofá fica/)
  assert.match(m.talk(tainha)[0].fala, /^Vai pela sombra/)
  assert.deepEqual(m.now.ditas, ['marlene', 'nilo', 'tainha'])
  cumpre()
  cumpre()
  assert.deepEqual([now(), m.opcionais], ['pergunta', []], 'com o carro andando não há mais despedida')

  const outra = carona()
  while (outra.m.now.roteiro === CARONA) outra.cumpre()
  assert.deepEqual([outra.m.runs[1].state, outra.m.runs[1].ditas], ['feita', []])
})

test('a Duda some da porta só quando quem joga se afasta, e está uma vez só na rua', () => {
  const { m, ate } = carona()
  assert.deepEqual([m.present(duda), m.present(duda2)], [true, false])
  ate('embarque')
  m.aboard = false
  m.reach(duda.at[0] - 20, duda.at[1])
  assert.deepEqual([m.present(duda), m.talk(duda)[0].fala], [true, 'Vai indo! Eu só tranco aqui e já chego lá.'])
  m.reach(duda.at[0] - 45, duda.at[1])
  assert.deepEqual([m.present(duda), m.present(duda2)], [false, true])
  m.reach(...duda.at)
  assert.equal(m.present(duda), false, 'voltar à porta não a traz de volta')
  ate('beira-mar')
  assert.deepEqual([m.present(duda), m.present(duda2)], [false, false])
})

test('a pergunta do armário: responde-se ao volante, uma vez, ou nem se responde', () => {
  for (const [n, id, fala] of [[0, 'desconfiou', 'O Mercado inteiro sabe, amor.'], [1, 'respondeu', 'Ah, está bem. Achei que ele tivesse deixado um bilhete.']] as const) {
    const { m, now, ate, cumpre } = carona()
    ate('pergunta')
    assert.deepEqual(m.replies, [])
    m.radio.length = 0
    m.reach(vista[0] + 700, vista[1], 15)
    assert.deepEqual([now(), m.radio.length, m.replies], ['beira-mar', 1, []], 'as respostas vêm depois da pergunta')
    m.radio.length = 0
    assert.equal(m.replies.length, 2)
    m.aboard = false
    assert.deepEqual(m.replies, [], 'fora do carro, não')
    m.aboard = true
    m.reply(n)
    assert.deepEqual([m.escolhas, m.radio.map((f) => f.fala), now()], [{ 'armario-1': id }, [fala], 'beira-mar'])
    m.radio.length = 0
    assert.deepEqual(m.replies, [])
    // Largar a Duda no meio não apaga a resposta nem repete a pergunta respondida.
    m.retry()
    assert.equal(now(), 'embarque')
    ate('beira-mar')
    m.radio.length = 0
    assert.deepEqual(m.replies, [])
    cumpre()
    assert.equal(now(), 'encerramento')
  }
  const { m, ate } = carona()
  ate('encerramento')
  assert.deepEqual(m.escolhas, {})
})

test('encerramento: a mensagem, o fim da missão e o passeio livre; não se repete', () => {
  const { m, ate } = carona()
  ate('encerramento')
  assert.equal(m.scene, CARONA.passos.at(-1)!.cena)
  assert.deepEqual([m.car, m.target], [null, null])
  m.radio.length = 0
  m.cue()
  assert.equal(m.radio[0].fala, '“Está contigo?”')
  m.seen()
  assert.deepEqual([m.scene, m.radio.length, m.runs[1].state, m.objective], [null, 0, 'feita', 'Passeio livre. Seu Nilo tem mais entregas'])
  assert.deepEqual([m.present(duda), m.present(duda2)], [true, false])
})

test('carro: vem para junto do ponto de táxi, serve qualquer um que não seja táxi, e perdido ou longe vem outro', () => {
  const g = game(), { mission, player, life } = g.actions.game, tick = (n = 1) => { for (let i = 0; i < n; i++) g.actions.step(1 / 30, STILL) }
  life.parked.length = 0
  Object.assign(life.parking, { bring(kind: 'seda', x: number, y: number) { const c = park(kind, x + 12, y, 0, 0); life.parked.push(c); return c } })
  const run = mission.runs.find((r) => r.roteiro === CARONA)!, entra = (c: ReturnType<typeof park>) => { player.stand(c.x - 2, c.y); g.actions.use(0); c.moved = true; tick() }
  mission.runs.forEach((r) => { r.state = 'feita' })
  Object.assign(run, { state: 'andando', step: 2 })
  life.parked.push(park('taxi', taxi[0] + 9, taxi[1], 0, 0), park('popular', duda.at[0], duda.at[1] + 5, 0, 0))
  player.stand(...duda.at)
  tick(30)
  const [praca, popular, seda] = life.parked
  assert.deepEqual([life.parked.length, mission.target!.at, seda.ficha.name], [3, [seda.x, seda.y], 'Sedã'])
  // O carro comum de outra rua também serve; o táxi, não.
  entra(praca)
  assert.equal(mission.aboard, false)
  g.actions.reset()
  entra(popular)
  assert.deepEqual([mission.aboard, mission.target!.at], [true, taxi])
  // Com ela a bordo, trocar de carro volta ao embarque.
  run.step = 4
  tick()
  mission.radio.length = 0
  assert.deepEqual(g.actions.options().map((o) => o.text), ['Descer', 'Como sabes disso?', 'Só o recibo.'])
  g.actions.use(1)
  assert.deepEqual([mission.escolhas['armario-1'], g.actions.options().length], ['desconfiou', 1])
  life.driving = null
  tick(30)
  assert.equal(run.step, 4, 'descer não a perde')
  g.actions.use(g.actions.options().findIndex((o) => o.text === texto('carona.chamar')))
  assert.deepEqual([run.step, g.said.at(-1)], [2, texto('carona.outro_carro')])
  // Longe do ponto de táxi, como em um jogo salvo na Beira-Mar, o carro vem até quem joga.
  life.parked.length = 0
  g.actions.reset()
  player.stand(...vista)
  tick(30)
  assert.ok(Math.hypot(mission.target!.at[0] - vista[0], mission.target!.at[1] - vista[1]) < 60)
})

// Gerado por esta versão: a missão 7 salva em cada passo. Não muda mais.
test('jogo salvo em cada passo continua dali; com a Duda a bordo, do embarque; na cena, da cena', () => {
  const cases = JSON.parse(readFileSync(new URL('./salvos/v4-carona.json', import.meta.url), 'utf8'))
  assert.deepEqual(cases.map((c: any) => c.passo), [...CARONA.passos.map((p) => p.id), 'fim'])
  for (const { passo, salvo, volta, ditas, resposta } of cases) {
    const m = new Missions(ROTEIROS), wallet = new Wallet(), bag = new Bag(), found = open(JSON.stringify(salvo)), part = missionPart(m)
    reward(m, bag, wallet)
    const session = new Session([part, bagPart(bag, wallet)], new Store())
    assert.ok(found.ok)
    assert.deepEqual(session.resume(found.file), [])
    const run = m.runs.find((r) => r.roteiro === CARONA)!
    assert.deepEqual([run.ditas, m.escolhas['armario-1']], [ditas, resposta], passo)
    // Missão nova entra no arquivo como não começada; esta volta igual, ou no embarque.
    assert.deepEqual(part.write().andamento.carona, { ...salvo.partes.missoes.andamento.carona, ...volta === 'fim' || passo === 'ligar' ? {} : { passo: volta } })
    if (volta === 'fim') { assert.equal(run.state, 'feita'); continue }
    if (m.now !== run) continue // outra missão no meio, em uma versão que já a tenha
    for (const p of CARONA.passos.slice(CARONA.passos.findIndex((p) => p.id === volta))) {
      assert.equal(CARONA.passos[run.step].id, p.id)
      m.aboard = !!p.carro
      if (p.com) m.talk(duda)
      else if (p.ate) m.reach(...m.target!.at)
      else if (p.cena) m.seen()
      else m.call()
    }
    assert.equal(run.state, 'feita', passo)
  }
  const part = missionPart(new Missions([CARONA]))
  assert.deepEqual(part.check({ andamento: { carona: { estado: 'livre', ditas: ['nilo', 'ninguem', 3, 'nilo'] } } }).runs[0].ditas, ['nilo'], 'nome estranho não entra')
  part.apply(part.check({ andamento: { carona: { estado: 'livre', ditas: ['nilo'] } } }))
  part.fresh(null, true)
  assert.equal(part.write().andamento.carona.ditas, undefined)
})

test('dá para dirigir até a Beira-Mar sem bater, com tempo para a conversa; vaga e placas conferem', () => {
  const walls = paredes(), estacionados = new Parking(read('malha.json').roads, false, walls, () => true, () => {})
  estacionados.update(1, ...taxi, [])
  const carro = estacionados.bring('seda', ...taxi)!
  assert.ok(Math.hypot(carro.x - taxi[0], carro.y - taxi[1]) < 20, `vaga em ${carro.x}, ${carro.y}`)
  const caminho = rota(taxi, vista)!, { segundos, batidas, barrado, fim } = dirigir(caminho, walls, 0.8)
  assert.deepEqual([barrado, batidas], ['', 0])
  assert.ok(Math.hypot(fim[0] - vista[0], fim[1] - vista[1]) < 14, `parou em ${fim}`)
  const { raio } = CARONA.passos.find((p) => p.id === 'pergunta')!.ate!, meio = caminho.findIndex(([x, y]) => Math.hypot(x - vista[0], y - vista[1]) < raio) / caminho.length
  console.log(`# carona: ${caminho.length * 2} m, ${segundos.toFixed(0)} s com calma, pergunta a ${(meio * 100).toFixed(0)}% do caminho`)
  // Antes da pergunta há quatro legendas, de uns 5 segundos cada.
  assert.ok(meio * segundos > 22 && (1 - meio) * segundos > 20)
  const { streets } = wholeCity(), placa = ([x, y]: Point) => streets.flatMap((s) => s.l.flatMap((l) => l.slice(1).map((p, i) => {
    const [cx, cy] = closest([...l[i], ...p], x, y)
    return { n: s.n, d: Math.hypot(cx - x, cy - y) }
  }))).reduce((a, b) => a.d <= b.d ? a : b).n
  assert.deepEqual([taxi, duda2.at, vista].map(placa), ['Avenida Paulo Fontes', 'Avenida Paulo Fontes', 'Avenida Beira-Mar Norte'])
  assert.ok(walls.clearance(...duda2.at, 0.4) >= 0.4)
})

test('cena final: a câmera não atravessa prédio, não dá tranco e termina com a ponte à vista', () => {
  const { voo } = CARONA.passos.at(-1)!.cena!, tops = wholeCity().buildings.map((b) => ({ ring: b.p[0], top: footing(b.p[0]).base + b.h }))
  /** O primeiro prédio entre dois pontos. */
  const tapa = (a: number[], b: number[]) => tops.find(({ ring, top }) => ring.some((p, i) => {
    const q = ring[(i + 1) % ring.length], d = [b[0] - a[0], b[1] - a[1]], e = [q[0] - p[0], q[1] - p[1]], den = d[0] * e[1] - d[1] * e[0]
    const t = ((p[0] - a[0]) * e[1] - (p[1] - a[1]) * e[0]) / den, u = ((p[0] - a[0]) * d[1] - (p[1] - a[1]) * d[0]) / den
    return t > 0 && t < 1 && u >= 0 && u <= 1 && top > a[2] + (b[2] - a[2]) * t
  }))
  // Parado em qualquer direção, em toda a volta do ponto.
  for (let rumo = 0; rumo < 6.28; rumo += 0.4) for (const longe of [0, 13]) {
    const x = vista[0] + Math.sin(rumo * 3) * longe, y = vista[1] + Math.cos(rumo * 3) * longe, base = height(x, y), sin = Math.sin(rumo), cos = Math.cos(rumo)
    const de: Shot = { eye: [x - sin * 7.4, y - cos * 7.4, base + 3.5], look: [x + sin * 2, y + cos * 2, base + 1.6] }, keys = [{ t: 0, ...de }, ...voo]
    let antes = de, olhava: number[] | null = null
    for (let t = 1 / 20; t <= voo.at(-1)!.t; t += 1 / 20) {
      const { eye, look } = sample(keys, t), d = look.map((v, i) => v - eye[i]), l = Math.hypot(...d), olha = d.map((v) => v / l)
      assert.ok(eye[2] > height(eye[0], eye[1]) + 1.5 && !tapa(antes.eye, eye), `rumo ${rumo.toFixed(1)}: ${eye.map(Math.round)} aos ${t.toFixed(1)} s`)
      const gira = olhava ? Math.acos(Math.min(1, olha.reduce((s, v, i) => s + v * olhava![i], 0))) * 20 : 0
      // Só quem para atravessado, de costas para o mar, dá meia-volta.
      assert.ok(gira < (Math.cos(rumo) < -0.6 ? 4 : 2), `rumo ${rumo.toFixed(1)}: gira ${gira.toFixed(1)} rad/s aos ${t.toFixed(1)} s`)
      antes = { eye, look }
      olhava = olha
    }
  }
  // As duas torres e o vão entre elas, em todo o tempo da mensagem e do título.
  const [p, q] = read('abertura.json').bridge, comprimento = Math.hypot(q[0] - p[0], q[1] - p[1])
  for (const { eye } of voo.slice(2)) for (const [s, alto] of [[222, 60], [392, 44], [562, 60]]) {
    const at = [p[0] + ((q[0] - p[0]) * s) / comprimento, p[1] + ((q[1] - p[1]) * s) / comprimento, alto], predio = tapa(eye, at)
    assert.ok(!predio, `${s} m da ponte: ${predio?.ring[0].map(Math.round)} tapa, visto de ${eye}`)
  }
})
