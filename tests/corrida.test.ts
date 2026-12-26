import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Bag, bagPart, Wallet } from '../src/bag/bag.ts'
import { reward } from '../src/bag/missoes.ts'
import { VALORES } from '../src/bag/valores.ts'
import { Walls } from '../src/collision.ts'
import { Deck } from '../src/deck.ts'
import { CABECA } from '../src/missoes/cabeca.ts'
import { COUNT, Race, Runner, Track } from '../src/missoes/corrida.ts'
import { ROTEIROS } from '../src/missoes/index.ts'
import { Missions } from '../src/missoes/motor.ts'
import { PERSONAGENS } from '../src/missoes/personagens.ts'
import { passages } from '../src/passages.ts'
import { Player } from '../src/player.ts'
import { open } from '../src/save/format.ts'
import { missionPart } from '../src/save/parts.ts'
import { Session } from '../src/save/session.ts'
import { Store } from '../src/save/store.ts'
import { texto } from '../src/textos/index.ts'
import type { Point } from '../src/types.ts'
import { read } from './cidade.ts'
import { game, STILL } from './jogo.ts'

const { cabeca, tainha, nilo } = PERSONAGENS, corrida = CABECA.passos[1].corrida!, track = new Track(corrida.caminho)
const { bridge, bend } = read('abertura.json'), deck = new Deck(bridge, bend), ponte = deck.passage(), walls = new Walls([])
passages.add([ponte])
walls.barriers(ponte.walls)
const lane = track.local(...cabeca.at)[1], runner = () => new Runner(track, lane, corrida.folga), FRENTE = { x: 0, y: 1, run: true, jump: false }
const gap = (a: { x: number; y: number }, [x, y]: Point) => Math.hypot(a.x - x, a.y - y)

/** Corre de verdade, com o corpo do jogo: segura a frente e olha para onde a ponte vai. */
function disputa(player: Player, frear = 0, dt = 1 / 30) {
  const race = new Race(runner(), corrida.ritmo, corrida.folga + 1.5)
  let t = 0, news = null as ReturnType<Race['step']>, perto = Infinity
  for (; news !== 'venceu' && news !== 'perdeu'; t += dt) {
    const [s] = track.local(player.x, player.y), [x, y] = track.at(s + 8, 0.6)
    player.update(dt, race.count > 0 || t < COUNT + frear ? STILL : FRENTE, Math.atan2(x - player.x, y - player.y))
    news = race.step(dt, player, [])
    perto = Math.min(perto, gap(player, race.rival.at))
    assert.ok(t < 300, 'ninguém chega')
  }
  return { news, race, perto }
}
const naLargada = () => { const p = new Player(...track.at(-0.3, lane + 1.3), walls, []); p.ride(p.x, p.y, track.heading(0)); return p }

test('o caminho da corrida cabe na ponte, de ponta a ponta, e volta sem salto', () => {
  assert.ok(track.length > 780 && track.length < deck.local(...deck.stop)[0], `${track.length} m`)
  let before = track.at(-1, 0)
  for (let s = -1; s < track.length + 10; s += 0.5) {
    for (const side of [-corrida.folga, 0, corrida.folga]) {
      const at = track.at(s, side), [left, beside] = deck.local(...at)
      assert.ok(left > 0 && Math.abs(beside) < 4.45 - 0.35, `${s} m, ${side}: fora do piso`)
      assert.ok(walls.clearance(...at, 0.35, 0, passages.on(...at, 30) ? 30 : 20) >= 0.35, `${s} m, ${side}: parede`)
    }
    const at = track.at(s, lane), back = track.local(...at)
    assert.ok(Math.abs(back[0] - s) < 0.3 && Math.abs(back[1] - lane) < 0.1, `${s}`)
    const mid = track.at(s, 0)
    assert.ok(Math.hypot(mid[0] - before[0], mid[1] - before[1]) < 0.55)
    before = mid
  }
})

test('quem corre o tempo todo ganha por pouco; quem perde alguns segundos perde', () => {
  const { news, race } = disputa(naLargada()), falta = track.length - race.rival.s
  console.log(`# quem joga: ${race.time.toFixed(1)} s; o Cabeça ficou a ${falta.toFixed(1)} m, ${(falta / corrida.ritmo[1]).toFixed(1)} s atrás`)
  assert.equal(news, 'venceu')
  assert.ok(falta / corrida.ritmo[1] > 1.5 && falta / corrida.ritmo[1] < 6, `${falta} m`)
  assert.equal(disputa(naLargada(), 7).news, 'perdeu')
})

test('largada: queimar recomeça a contagem, e ela só anda com quem joga parado', () => {
  const race = new Race(runner(), corrida.ritmo, 5), at = (s: number, speed = 0) => { const [x, y] = track.at(s, 1); return { x, y, speed } }
  assert.equal(race.step(2, at(-0.3), []), null)
  assert.equal(race.step(0.1, at(1, 6), []), 'queimou')
  assert.equal(race.count, COUNT)
  assert.equal(race.step(9, at(-0.3, 6), []), null, 'ainda com o dedo na tecla')
  assert.equal(race.step(COUNT + 0.1, at(-0.3), []), 'ja')
  assert.equal(race.rival.s, 0)
})

test('o adversário não atravessa nem encosta em ninguém: desvia, freia e espera', () => {
  // Gente parada no caminho, alguém vindo de frente e quem joga ziguezagueando bem na frente dele.
  const stopped = [60, 62, 120, 180].map((s, i) => { const [x, y] = track.at(s, [lane, 0.6, lane, 0][i]); return { x, y } })
  const r = runner(), dt = 1 / 30, coming = { x: 0, y: 0 }, me = { x: 0, y: 0 }
  let last = 0
  for (let t = 0; t < 60; t += dt) {
    const mine = 1.4 + t * 4.5
    ;[coming.x, coming.y] = track.at(260 - t * 1.3, lane)
    ;[me.x, me.y] = track.at(mine, lane + Math.sin(t) * 2)
    r.step(dt, 7.2, [...stopped, coming, me])
    for (const o of [...stopped, me]) assert.ok(gap(o, r.at) > 0.6, `${t.toFixed(1)} s: ${gap(o, r.at)}`)
    assert.ok(gap(coming, r.at) > 0.6, `de frente, ${t.toFixed(1)} s`)
    assert.ok(Math.abs(r.side) <= corrida.folga + 1e-9 && r.s >= last)
    last = r.s
  }
  assert.ok(r.s > 200, `parou em ${r.s}`)
  // Cercado por uma fila de gente, espera; aberta a fila, segue.
  const q = runner(), wall = [-3.6, -2.7, -1.8, -0.9, 0, 0.9, 1.8, 2.7, 3.6].map((side) => { const [x, y] = track.at(20, side); return { x, y } })
  for (let t = 0; t < 10; t += dt) q.step(dt, 7, wall)
  assert.ok(q.s < 19.4 && q.s > 17, `${q.s}`)
  for (let t = 0; t < 10; t += dt) q.step(dt, 7, [])
  assert.ok(q.s > 60)
})

test('extra não rouba o objetivo da história, e só abre depois do táxi', () => {
  const m = new Missions(ROTEIROS), feita = (...ids: string[]) => m.runs.forEach((r) => { if (ids.includes(r.roteiro.id)) r.state = 'feita' })
  feita('chegada', 'entregas')
  assert.deepEqual([m.target, m.extras], [tainha, []])
  assert.match(m.talk(cabeca)[0].fala, /panturrilha/)
  assert.equal(m.running, undefined)
  // Com outra missão da história por fazer, o alto da tela é dela.
  const n = new Missions([...ROTEIROS, { ...ROTEIROS[1], id: 'outra', depois: 'taxi' }])
  n.runs.forEach((r) => { if (r.roteiro.id !== 'outra' && !r.roteiro.extra) r.state = 'feita' })
  assert.deepEqual([n.now.roteiro.id, n.target], ['outra', nilo])
  assert.deepEqual(n.extras, [{ name: texto('cabeca.objetivo'), at: cabeca.at }])
  n.talk(cabeca)
  assert.deepEqual([n.now.roteiro.id, n.extras, n.dash], ['cabeca', [], corrida])
  assert.equal(n.reach(...track.at(track.length, 0)), null, 'chegar não basta')
  n.finish(null)
  assert.deepEqual([n.now.roteiro.id, n.target, n.radio.length], ['outra', nilo, 1])
  n.rematch()
  assert.equal(n.now.roteiro.id, 'cabeca')
  n.finish(120)
  assert.deepEqual([n.now.roteiro.id, n.runs.find((r) => r.roteiro.id === 'cabeca')!.best], ['outra', 120])
})

test('o prêmio vem uma vez; o recorde fica, e a revanche é de amigo', () => {
  const m = new Missions([CABECA]), wallet = new Wallet(), falas = () => m.radio.splice(0).map((f) => f.fala).join(' ')
  reward(m, new Bag(), wallet)
  assert.match(m.talk(cabeca)[0].fala, /De Lages\?/)
  m.finish(null)
  assert.match(falas(), /outra chance/)
  assert.equal(wallet.balance, 0)
  m.rematch()
  m.finish(121.3)
  assert.match(falas(), /Matasse a pau/)
  assert.equal(wallet.balance, VALORES.aposta)
  assert.match(m.talk(cabeca)[0].fala, /melhor tempo é 2:01/)
  m.finish(119.5)
  assert.match(falas(), /^1:59! Teu melhor tempo/)
  m.rematch()
  m.finish(130)
  assert.match(falas(), /^2:10\. Ganhasse de novo/)
  m.rematch()
  m.cancel()
  assert.deepEqual([m.runs[0].state, m.runs[0].best, wallet.balance], ['feita', 119.5, VALORES.aposta])
})

// Gerado por esta versão: antes, no meio, depois e no meio da segunda vez. Não muda mais.
test('jogo salvo no meio da corrida volta à largada, com o recorde e sem pagar de novo', () => {
  for (const { nome, salvo } of JSON.parse(readFileSync(new URL('./salvos/v4-cabeca.json', import.meta.url), 'utf8'))) {
    const m = new Missions(ROTEIROS), bag = new Bag(), wallet = new Wallet(), found = open(JSON.stringify(salvo)), part = missionPart(m)
    reward(m, bag, wallet)
    assert.ok(found.ok)
    const session = new Session([part, bagPart(bag, wallet)], new Store()), run = m.runs.find((r) => r.roteiro === CABECA)!
    assert.deepEqual(session.resume(found.file), [], nome)
    // As missões criadas depois da amostra entram livres.
    const missoes = found.file.partes.missoes as { andamento: object }, todas = Object.fromEntries(ROTEIROS.map((r) => [r.id, { estado: 'livre' }]))
    assert.deepEqual(session.file().partes.missoes, { ...missoes, andamento: { ...todas, ...missoes.andamento } }, nome)
    const meio = nome === 'corrida' || nome === 'revanche'
    assert.deepEqual([m.dash, run.best], [meio ? corrida : null, ['feita', 'revanche'].includes(nome) ? 118.4 : null], nome)
    assert.equal(part.check(found.file.partes.missoes).resumo, meio ? texto('salvo.na_corrida') : '')
    if (!meio) continue
    m.finish(125)
    assert.equal(wallet.balance, 150_00, nome)
  }
})

test('no jogo: conversa, largada, carro não vale, correr de novo e o Cabeça volta para casa', () => {
  const g = game(), { mission, player, life } = g.actions.game, tick = (s: number, intent = STILL) => { for (let i = 0; i < s * 30; i++) g.actions.step(1 / 30, intent) }
  const f = g.actions.game.figure('cabeca'), run = mission.runs.find((r) => r.roteiro === CABECA)!
  Object.assign(player, { walls })
  g.input.enabled = true
  mission.runs.forEach((r) => { if (r !== run) r.state = 'feita' })
  player.ride(cabeca.at[0] + 1.5, cabeca.at[1], 0, 19.6)
  assert.equal(g.actions.options()[0].text, 'Conversar')
  g.actions.use(0)
  tick(1)
  assert.equal(mission.race, null, 'espera a conversa acabar')
  for (let i = 0; i < 9 && g.machine.is('conversando'); i++) g.actions.use(0)
  tick(0.1)
  assert.match(mission.countdown.text, /Largada em 3/)
  assert.ok(Math.abs(track.local(player.x, player.y)[0] + 0.3) < 0.01 && gap(player, [f.x, f.y]) > 1)
  // Não dá para puxar conversa com quem está correndo.
  assert.ok(!mission.speaks(cabeca))
  g.input.yaw = track.heading(0)
  player.view = track.heading(0)
  tick(1, FRENTE)
  assert.equal(g.said.at(-1), texto('cabeca.queimou'))
  assert.ok(mission.race!.count > 2)
  tick(4)
  assert.equal(g.said.at(-1), texto('cabeca.ja'))
  tick(10)
  assert.ok(f.speed > 6 && track.local(f.x, f.y)[0] > 50 && f.z! > 21, 'corre em cima do tabuleiro')
  // Entrar em um carro no meio acaba com a corrida, sem castigo.
  life.driving = g.car
  tick(0.1)
  assert.equal(g.said.at(-1), texto('cabeca.so_a_pe'))
  life.driving = null
  player.ride(...track.at(5, 1), 0, 19.8)
  tick(0.1)
  assert.deepEqual([mission.race, run.state], [null, 'livre'])
  // Perto de onde acabou, dá para refazer; o adversário descansa e volta trotando.
  tick(40)
  assert.deepEqual([f.speed, f.z, [f.x, f.y], mission.busy], [0, undefined, cabeca.at, null])
})
