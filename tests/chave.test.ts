import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Bag, bagPart, Wallet } from '../src/bag/bag.ts'
import { due, reward, square } from '../src/bag/missoes.ts'
import { closest, Walls } from '../src/collision.ts'
import { CARONA } from '../src/missoes/carona.ts'
import { CHAVE } from '../src/missoes/chave.ts'
import { ROTEIROS } from '../src/missoes/index.ts'
import { done, Missions } from '../src/missoes/motor.ts'
import { BICHOS, COISAS, PERSONAGENS, QUEM } from '../src/missoes/personagens.ts'
import { spot } from '../src/places/index.ts'
import { Player } from '../src/player.ts'
import { open } from '../src/save/format.ts'
import { missionPart } from '../src/save/parts.ts'
import { Session } from '../src/save/session.ts'
import { Store } from '../src/save/store.ts'
import { texto } from '../src/textos/index.ts'
import type { Point } from '../src/types.ts'
// Antes de jogo.ts: a página de mentira dele não sabe desenhar os letreiros.
import { crowdAt, map, walls } from './multidao.ts'
import { element, game, STILL } from './jogo.ts'

const { marlene, tenda, igreja, didi, nilo } = PERSONAGENS, { pedra1, pedra2, pedra3, armario } = COISAS, N = ROTEIROS.indexOf(CHAVE)
const FAVORES = { bolo: [tenda, igreja], pedras: [didi, pedra2, pedra1, pedra3, didi], conversa: [marlene] }

/** As missões com as cinco primeiras feitas e o pedido da Marlene já ouvido. */
function chave() {
  const m = new Missions(ROTEIROS), bag = new Bag(), wallet = new Wallet()
  reward(m, bag, wallet)
  m.runs.forEach((r, i) => { if (i < N) r.state = 'feita' })
  m.talk(marlene)
  return { m, bag, wallet, run: m.runs[N], now: () => CHAVE.passos[m.runs[N].step].id }
}

test('os três favores valem em qualquer ordem, também começados e largados no meio', () => {
  const { bolo, pedras, conversa } = FAVORES
  for (const ordem of [[bolo, pedras, conversa], [pedras, conversa, bolo], [conversa, bolo, pedras], [conversa, pedras, bolo], [[didi, pedra3], bolo, [pedra1], conversa, [pedra2, didi]]]) {
    const { m, bag, now, run } = chave()
    assert.deepEqual([m.speaks(pedra1), m.finds.length], [false, 0], 'as pedras só aparecem depois do Didi')
    for (const quem of ordem.flat()) {
      assert.ok(m.awaits(quem), quem.id)
      m.talk(quem)
      assert.equal(m.hands?.id, quem === tenda ? 'bolo' : undefined)
      if (quem === tenda) assert.deepEqual([m.strict, !!m.awaits(didi), !!m.awaits(marlene), m.target], [true, false, false, igreja], 'de mãos ocupadas, só a igreja')
    }
    assert.deepEqual([now(), run.feitos, bag.list().length], ['pergunta', [], 0])
    assert.equal(m.talk(marlene).length, 1)
    assert.equal(m.answer(2).at(-1)!.fala, 'Então vai lá, Davi. O armário é logo ali, no Mercado.')
    assert.deepEqual([m.escolhas, bag.count('chave'), m.opened(armario)], [{ 'marlene-1': 'nao-sei' }, 1, false])
    m.talk(armario)
    assert.deepEqual([run.state, m.opened(armario), m.picture, bag.list().map((i) => i.id)], ['feita', true, 'foto', ['foto', 'guia', 'recibo']])
    assert.deepEqual([m.talk(marlene).length, m.talk(armario)[0].fala], [1, 'Só ficou o avental.'])
  }
})

test('depois da missão a Marlene chama o Davi pelo nome, e só ela', () => {
  const m = new Missions(ROTEIROS)
  assert.equal(m.talk(marlene).some((f) => f.fala.includes('Davi')), false)
  m.runs.forEach((r) => { r.state = 'feita' })
  for (const quem of m.contacts.filter((c) => 'who' in c && c !== nilo)) assert.equal(m.talk(quem).some((f) => f.quem !== 'Davi' && f.fala.includes('Davi')), quem === marlene, quem.id)
})

test('o objetivo é o favor mais perto; perto da Figueira não há alvo, e a conta das pedras sobe', () => {
  const { m, now } = chave()
  m.reach(marlene.at[0], marlene.at[1])
  assert.deepEqual([now(), m.others.length], ['conversa', 2])
  m.reach(tenda.at[0], tenda.at[1])
  assert.deepEqual([now(), m.objective], ['bolo', 'Favor da igreja: pegue o bolo nas tendas da Praça XV'])
  m.reach(didi.at[0], didi.at[1])
  assert.equal(now(), 'didi')
  m.talk(didi)
  assert.deepEqual([m.target, m.objective, m.finds.length], [null, 'Ache as pedras em volta da Figueira: 0 de 3', 3])
  m.talk(pedra3)
  m.reach(...pedra1.at)
  assert.equal(m.objective, 'Ache as pedras em volta da Figueira: 1 de 3')
  m.reach(-150, 250)
  assert.deepEqual([m.target, m.others.length], [spot('figueira', 'volta'), 2], 'de longe, o mapa aponta a Figueira')
  m.talk(pedra1)
  m.talk(pedra2)
  m.reach(...didi.at)
  assert.deepEqual([m.target, m.objective], [didi, 'Devolva as pedras ao Seu Didi, na Velha Figueira'])
})

/** O jogo sem tela, com o bolo nas mãos, em um descampado. */
function bolo() {
  const g = game(), { mission } = g.actions.game, run = mission.runs[N]
  mission.runs.forEach((r, i) => { if (i < N) r.state = 'feita' })
  mission.talk(marlene)
  mission.talk(tenda)
  const tick = (seconds: number, how: Partial<typeof STILL> = {}) => { for (let t = 0; t < seconds; t += 1 / 30) { mission.update(1 / 30); g.actions.step(1 / 30, { ...STILL, ...how }) } }
  tick(0.1)
  return { ...g, mission, run, tick, now: () => CHAVE.passos[run.step].id }
}

test('bolo: andar não entorta; correr, pular e esbarrar em quem está parado, sim, com aviso e tempo de reagir', () => {
  const b = bolo(), { mission, run, tick, now } = b
  assert.deepEqual([b.machine.now.name, b.machine.now.buttons.run?.[1], mission.slips], ['carregando', 'correr', 0])
  tick(20, { y: 1 })
  assert.equal(mission.slips, 0)
  tick(1, { y: 1, run: true })
  assert.deepEqual([mission.slips, mission.objective, mission.radio.at(-1)!.fala], [1, 'Entregue o bolo na Igreja do Rosário, sem correr. Descuidos: 1 de 3', 'Capaz que entortou. Não, tá bom. Tá bom.'])
  tick(2, { y: 1, run: true })
  assert.equal(mission.slips, 1, 'dá tempo de ler e parar')
  tick(4, { y: 1 })
  tick(0.05, { jump: true })
  assert.equal(mission.slips, 2)
  tick(5, { y: 1 })
  tick(1)
  b.life.crowd.bumped = () => true
  tick(1)
  assert.equal(mission.slips, 2, 'parado, ninguém esbarra')
  tick(1, { y: 1 })
  assert.deepEqual([now(), mission.hands, mission.slips, b.said, b.machine.now.name], ['bolo', null, null, ['O bolo desmanchou. Volte às tendas e peça outro.'], 'a pé'])
  assert.match(mission.talk(tenda)[0].fala, /^Isso era bolo, criatura!/)
  tick(0.1)
  assert.deepEqual([run.batidas, mission.hands?.id], [0, 'bolo'])
  assert.equal(mission.talk(igreja)[0].fala, 'Que coza max quirida! Nem parece que veio a pé.')
  // Perder o bolo não desfaz os outros favores, nem voltar ao Mercado com ele nas mãos.
  const c = bolo()
  c.mission.talk(igreja)
  c.mission.talk(marlene)
  assert.deepEqual(c.run.feitos, ['bolo', 'igreja', 'conversa'])
  const d = chave()
  d.m.talk(marlene)
  d.m.talk(tenda)
  d.m.cancel()
  assert.deepEqual([d.now(), d.run.feitos, d.m.hands], ['bolo', ['conversa'], null])
})

/** Caminho a pé de a até b, com esta folga, em pontos de passagem com linha livre entre eles; null se não houver. */
function rota(a: Point, b: Point, r = 0.55): Point[] | null {
  const S = 0.5, free = (x: number, y: number) => walls.clearance(x, y, r) >= r, id = (i: number, j: number) => `${i},${j}`
  const from = new Map<string, string | null>([[id(Math.round(a[0] / S), Math.round(a[1] / S)), null]])
  const all: Point[] = []
  let ring = [...from.keys()], end: string | null = null
  while (ring.length && !end) {
    const next: string[] = []
    for (const k of ring) {
      const [i, j] = k.split(',').map(Number)
      if (Math.hypot(i * S - b[0], j * S - b[1]) < 1) { end = k; break }
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = id(i + di, j + dj)
        if (from.has(n) || Math.hypot((i + di) * S - a[0], (j + dj) * S - a[1]) > 420 || !free((i + di) * S, (j + dj) * S)) continue
        from.set(n, k)
        next.push(n)
      }
    }
    ring = next
  }
  if (!end) return null
  for (let k: string | null = end; k; k = from.get(k)!) all.unshift(k.split(',').map((v) => Number(v) * S) as Point)
  const clear = (p: Point, q: Point) => { const n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.3); for (let t = 0; t <= n; t++) if (!free(p[0] + ((q[0] - p[0]) * t) / n, p[1] + ((q[1] - p[1]) * t) / n)) return false; return true }
  const out = [all[0]]
  for (let i = 0; i < all.length - 1;) { let k = Math.min(all.length - 1, i + 60); while (k > i + 1 && !clear(all[i], all[k])) k--; out.push(all[k]); i = k }
  return out
}
const metros = (p: Point[]) => p.reduce((sum, q, i) => i ? sum + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0, 0)
const frente = ({ at: [x, y], facing }: { at: Point; facing: number }, far = 1.4): Point => [x + Math.sin(facing) * far, y + Math.cos(facing) * far]

test('chega-se a pé a todos os pontos, e a placa é a que a moça da tenda diz', () => {
  for (const [de, ate, longe] of [[marlene, tenda, 60], [tenda, igreja, 330], [marlene, didi, 140], [marlene, COISAS.banco, 12], [armario, marlene, 420]] as const) {
    const p = rota(frente(de), frente(ate, 1))
    assert.ok(p && metros(p) < longe, `${de.id} a ${ate.id}: ${p && metros(p).toFixed(0)}`)
  }
  for (const pedra of [pedra1, pedra2, pedra3]) assert.ok(rota(frente(didi), pedra.at) && walls.clearance(...pedra.at, 1) > 0.5, pedra.id)
  const [x, y] = frente(igreja)
  let best = 28, placa = ''
  for (const s of map.streets) for (const line of s.l) for (let i = 1; i < line.length; i++) {
    const [cx, cy] = closest([...line[i - 1], ...line[i]], x, y), d = Math.hypot(x - cx, y - cy)
    if (d < best) [best, placa] = [d, s.n]
  }
  assert.ok(chave().m.talk(tenda)[1].fala.includes(placa), placa)
})

test('o bolo chega inteiro com a rua cheia: quem anda com cuidado só precisa desviar de quem está parado', () => {
  const caminho = rota(frente(tenda), frente(igreja))!
  for (const lado of [0, 0.4]) {
    const player = new Player(...caminho[0], walls, map.limit), crowd = crowdAt(...caminho[0]), dt = 1 / 30
    let n = 1, t = 0, encontros = 0, perto = new Set<number>()
    for (; n < caminho.length && t < 400; t += dt) {
      const [x, y] = caminho[n], far = Math.hypot(x - player.x, y - player.y)
      if (far < 0.8) { n++; continue }
      let [ax, ay] = [(x - player.x) / far, (y - player.y) / far]
      for (const p of crowd.people) {
        const dx = player.x - p.x, dy = player.y - p.y, d = Math.hypot(dx, dy)
        if (d < 0.9 && p.state === 'caminho' && !perto.has(p.id)) { perto.add(p.id); encontros++ }
        // Contorna quem está parado, como qualquer um faria.
        if (p.state === 'caminho' || d > 2.2) continue
        const turn = ax * dy - ay * dx > 0 ? 1 : -1, push = (2.2 - d) * 1.6
        ax += (dx / d) * push - ay * turn * push * 0.8
        ay += (dy / d) * push + ax * turn * push * 0.8
      }
      player.update(dt, { ...STILL, x: 0, y: 1 }, Math.atan2(ax, ay) + lado * Math.sin(t))
      crowd.update(dt, player.x, player.y, [], {}, player.floor)
      assert.ok(!crowd.bumped(player.heading), `esbarrou em ${player.x.toFixed(1)}, ${player.y.toFixed(1)}`)
    }
    assert.ok(n === caminho.length, `parou no ponto ${n} de ${caminho.length}: ${player.x.toFixed(1)}, ${player.y.toFixed(1)}`)
    assert.ok(t < 200, `${t.toFixed(0)} s`)
  }
})

test('esbarrar: conta quem já estava parado à frente; quem vem andando de frente, não', () => {
  const crowd = crowdAt(50, 355), [p, q] = crowd.people, dt = 1 / 30
  for (const o of crowd.people) { o.x = o.y = 1e6; o.state = 'fora' }
  crowd.update(dt, 50, 355, [])
  Object.assign(p, { x: 50, y: 355.5, z: 9.6, state: 'ficando', seat: 0 })
  assert.deepEqual([crowd.bumped(0), crowd.bumped(Math.PI)], [true, false])
  p.state = 'caminho'
  assert.equal(crowd.bumped(0), false)
  Object.assign(q, { x: 50, y: 355.4, z: 9.6, state: 'ficando', seat: 0.47 })
  assert.equal(crowd.bumped(0), false, 'quem está sentado não conta')
})

test('sentar com a Marlene: os dois no banco durante a conversa, e de volta ao lugar depois', () => {
  const g = game(), { mission, player } = g.actions.game, { banco } = COISAS
  mission.runs.forEach((r, i) => { if (i < N) r.state = 'feita' })
  mission.talk(marlene)
  player.stand(...frente(marlene))
  g.actions.step(1 / 30, STILL)
  const [oferta] = g.actions.options(), antes = [player.x, player.y]
  assert.equal(oferta.text, 'Sentar com ela')
  oferta.act()
  g.actions.step(1 / 30, STILL)
  const { seat } = mission
  assert.ok(seat && Math.hypot(player.x - banco.at[0], player.y - banco.at[1]) < 0.5 && player.stance.kind === 'sentado')
  assert.ok(Math.abs(Math.hypot(player.x - seat!.at[0], player.y - seat!.at[1]) - 0.84) < 0.01, 'lado a lado')
  while (g.machine.is('conversando')) g.actions.use(0)
  g.actions.step(1 / 30, STILL)
  assert.deepEqual([mission.seat, player.x, player.y, player.stance.kind], [null, ...antes, 'pé'])
  assert.deepEqual(mission.runs[N].feitos, ['conversa'])
})

test('o Pirão vai até a pedra, também com a Figueira no meio, senta e late, e a legenda diz de que lado', () => {
  // O tronco, como em main.ts.
  const [cx, cy] = spot('figueira', 'volta').at, tronco = new Walls([[Array.from({ length: 8 }, (_, i): Point => [cx + Math.cos(i * 0.785) * 1.7, cy + Math.sin(i * 0.785) * 1.7])]])
  // Em volta dele, a cerca baixa: quem está dentro só sai por cima.
  for (let i = 0; i < 12; i++) { const [a, b] = [i, i + 1].map((k) => (k * Math.PI) / 6), at = (t: number, r: number): Point => [cx + Math.cos(t) * r, cy + Math.sin(t) * r]; tronco.thing([at(a, 3.5), at(b, 3.5), at(b, 3.6), at(a, 3.6)], 0.5) }
  // E um poste entre a primeira pedra e a segunda, que não tapa a vista.
  const [px, py] = pedra2.at.map((v, i) => v + (pedra1.at[i] - v) * 0.2)
  tronco.thing([[px - 0.25, py - 0.25], [px + 0.25, py - 0.25], [px + 0.25, py + 0.25], [px - 0.25, py + 0.25]], Infinity)
  const g = game(undefined, tronco), { mission, player } = g.actions.game, { pirao } = BICHOS
  mission.runs.forEach((r, i) => { if (i < N) r.state = 'feita' })
  mission.talk(marlene)
  mission.talk(didi)
  g.actions.reset()
  g.life.sight.to = (_x: number, _z: number, y: number) => -y > player.y ? 5 : Infinity
  // Aparece por trás de quem joga, dentro da cerca, com a primeira pedra do outro lado do tronco.
  player.stand(cx + 2, cy + 3.7)
  for (let i = 0; i < 3; i++) g.actions.step(1 / 30, STILL)
  assert.ok(Math.hypot(pirao.at[0] - cx, pirao.at[1] - cy) < 3.4, 'dentro da cerca')
  for (const pedra of [pedra1, pedra2, pedra3]) {
    player.stand(pedra.at[0] - 1.5, pedra.at[1] - 0.7)
    mission.radio.length = 0
    for (let i = 0; i < 30 * 20 && !mission.radio.length; i++) g.actions.step(1 / 30, STILL)
    assert.ok(Math.hypot(pirao.at[0] - pedra.at[0], pirao.at[1] - pedra.at[1]) < 1.2, pedra.id)
    assert.equal(mission.radio[0].quem, 'Pirão')
    player.stand(pedra.at[0] + 1, pedra.at[1])
    g.actions.step(1 / 30, STILL)
    assert.equal(g.actions.options()[0].text, texto('chave.pegar_pedra'))
    g.actions.use(0)
    assert.equal(element('talk').hidden, true, 'pegar não abre conversa')
  }
  assert.equal(mission.finds.length, 0)
})

test('na praça de verdade, de onde quer que saia, o Pirão chega às pedras: cerca, quina e tronco não o prendem', () => {
  const g = game(undefined, walls), { mission, player } = g.actions.game, { pirao } = BICHOS, [cx, cy] = spot('figueira', 'volta').at
  mission.runs.forEach((r, i) => { if (i < N) r.state = 'feita' })
  mission.talk(marlene)
  mission.talk(didi)
  g.life.sight.to = () => Infinity // ninguém olha: ele aparece logo
  for (let k = 0; k < 36; k++) {
    const a = k * 0.7, r = 3 + (k % 6) * 2
    player.stand(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
    g.actions.reset()
    for (let i = 0; i < 20; i++) g.actions.step(1 / 30, STILL)
    if (Math.hypot(pirao.at[0] - player.x, pirao.at[1] - player.y) > 30) continue // sem lugar para aparecer aqui
    for (const pedra of [pedra1, pedra2, pedra3]) {
      player.stand(pedra.at[0] - 1.5, pedra.at[1] - 0.7)
      let t = 0
      const away = () => Math.hypot(pirao.at[0] - pedra.at[0], pirao.at[1] - pedra.at[1])
      for (; t < 30 && away() > 1.2; t += 1 / 30) g.actions.step(1 / 30, STILL)
      assert.ok(t < 30, `saída ${k}, ${pedra.id}: parou em ${pirao.at.map((v) => v.toFixed(1))}, a ${away().toFixed(1)} m`)
    }
  }
})

/** Todas as situações possíveis dos favores: os passos feitos, um a um, em qualquer ordem. */
function situacoes() {
  const vistas = new Map<string, string[]>(), abertas: string[][] = [[]]
  while (abertas.length) {
    const quem = abertas.pop()!, { m, run } = chave()
    for (const id of quem) m.talk(QUEM[id as 'didi'])
    const nome = `${CHAVE.passos[run.step].grupo ?? CHAVE.passos[run.step].id} ${[...run.feitos].sort()}`
    if (vistas.has(nome)) continue
    vistas.set(nome, quem)
    if (run.feitos.length || !quem.length) for (const c of m.contacts) if (m.awaits(c)) abertas.push([...quem, c.id])
  }
  return vistas
}

test('salvar e continuar funciona com qualquer combinação de favores, e dali se chega ao fim', () => {
  const todas = situacoes()
  assert.equal(todas.size, 3 * 10 * 2, 'bolo: 3; pedras: 10; conversa: 2')
  for (const [nome, quem] of todas) {
    const a = chave(), b = chave()
    for (const id of quem) a.m.talk(QUEM[id as 'didi'])
    if (a.m.hands) a.m.slip()
    const salvo = JSON.parse(JSON.stringify([missionPart(a.m).write(), bagPart(a.bag, a.wallet).write()])), parte = missionPart(b.m), mochila = bagPart(b.bag, b.wallet)
    parte.apply(parte.check(salvo[0]))
    mochila.apply(mochila.check(salvo[1]))
    square(b.m, b.bag)
    assert.deepEqual([b.now(), b.run.feitos.toSorted(), b.m.hands, b.m.slips], [a.now(), a.run.feitos.toSorted(), a.m.hands, a.m.slips], nome)
    assert.deepEqual([b.bag.count('domino'), due(b.m, 'domino')], [a.bag.count('domino'), a.bag.count('domino')], nome)
    assert.deepEqual(parte.write(), salvo[0], nome)
    for (let n = 0; b.run.state !== 'feita' && n < 20; n++) {
      b.m.talk(b.m.contacts.find((c) => b.m.awaits(c) && b.m.present(c))!)
      if (b.m.choice) b.m.answer(0)
    }
    assert.deepEqual([b.run.state, b.bag.list().map((i) => i.id)], ['feita', ['foto', 'guia', 'recibo']], nome)
  }
})

test('arquivo estranho no meio dos favores não trava: vale o que faz sentido', () => {
  const le = (now: object) => { const { m, run, now: id } = chave(), parte = missionPart(m); parte.apply(parte.check({ andamento: { chave: { estado: 'andando', ...now } } })); return [id(), run.feitos, run.batidas] }
  assert.deepEqual(le({ passo: 'igreja' }), ['bolo', [], 0])
  assert.deepEqual(le({ passo: 'pedras', feitos: ['pedra-1', 'nada', 7] }), ['bolo', [], 0])
  assert.deepEqual(le({ passo: 'bolo', feitos: ['bolo', 'igreja', 'didi', 'pedra-1', 'pedra-2', 'pedra-3', 'pedras', 'conversa'] }), ['pergunta', [], 0])
  assert.deepEqual(le({ passo: 'igreja', feitos: ['bolo'], descuidos: 9 }), ['igreja', ['bolo'], 2])
  assert.deepEqual(le({ passo: 'igreja', feitos: ['bolo'], descuidos: 'x' }), ['igreja', ['bolo'], 0])
})

// Gerado por esta versão: a missão 6 salva em cada passo. Não muda mais.
test('amostras da missão 6 abrem no mesmo passo, com o que se tinha', () => {
  const cases = JSON.parse(readFileSync(new URL('./salvos/v4-chave.json', import.meta.url), 'utf8'))
  assert.deepEqual([...new Set(cases.map((c: { passo: string }) => c.passo))].sort(), [...CHAVE.passos.map((p) => p.id), 'fim'].sort())
  for (const { passo, feitos, itens, salvo } of cases) {
    const m = new Missions(ROTEIROS), bag = new Bag(), wallet = new Wallet(), found = open(JSON.stringify(salvo))
    assert.ok(found.ok)
    assert.deepEqual(new Session([missionPart(m), bagPart(bag, wallet)], new Store()).resume(found.file), [])
    square(m, bag)
    if (passo === 'fim') assert.deepEqual([m.now.roteiro, m.opened(armario)], [CARONA, true])
    else assert.deepEqual([m.now.roteiro, CHAVE.passos[m.now.step].id, m.now.feitos.toSorted()], [CHAVE, passo, feitos.toSorted()], passo)
    assert.deepEqual(Object.fromEntries(bag.list().map((i) => [i.id, i.count])), itens, passo)
  }
})

test('quem já terminou a carona em um jogo de antes não a perde, e ainda pode jogar a chave', () => {
  const { salvo } = JSON.parse(readFileSync(new URL('./salvos/v4-carona.json', import.meta.url), 'utf8')).at(-1), m = new Missions(ROTEIROS), found = open(JSON.stringify(salvo))
  assert.ok(found.ok)
  new Session([missionPart(m)], new Store()).resume(found.file)
  const feita = () => m.runs.find((r) => r.roteiro === CARONA)!.state
  assert.equal(feita(), 'feita')
  m.runs.forEach((r, i) => { if (i < N) r.state = 'feita' })
  assert.equal(m.now.roteiro, CHAVE)
  m.runs[N].state = 'feita'
  assert.deepEqual([feita(), m.objective], ['feita', 'Passeio livre. Seu Nilo tem mais entregas'])
})

test('o capítulo inteiro, da missão 1 à 7: cada uma abre a seguinte, e tudo o que se ganha fica certo', () => {
  const historia = ROTEIROS.filter((r) => !r.extra)
  assert.deepEqual(historia.map((r) => r.id), ['chegada', 'entregas', 'taxi', 'valmor', 'pirao', 'chave', 'carona'])
  for (const resposta of [0, 1, 2]) {
    const m = new Missions(ROTEIROS), bag = new Bag(), wallet = new Wallet()
    reward(m, bag, wallet)
    wallet.set(400_00, [])
    historia.forEach((roteiro, i) => {
      assert.deepEqual([m.now.roteiro.id, m.now.state], [roteiro.id, 'livre'])
      for (const depois of historia.slice(i + 1)) assert.ok(m.runs[ROTEIROS.indexOf(depois)].state === 'livre' && !m.contacts.some((c) => m.awaits(c) === depois.passos[0]), `${depois.id} antes de ${roteiro.id}`)
      for (let n = 0; m.runs[i].state !== 'feita' && n < 30; n++) {
        const passo = m.now.roteiro.passos[m.now.step]
        assert.equal(m.now.roteiro, roteiro)
        m.aboard = !!passo.carro
        if (passo.cena) m.seen()
        else if (passo.com) m.talk(QUEM[passo.com])
        else if (passo.telefone) m.call()
        else {
          m.led = true
          const { at } = spot(passo.ate!.place as 'mercado', passo.ate!.meet as 'vao')
          if (passo.guia) Object.assign(BICHOS.pirao, { at: [...at] })
          m.radio.length = 0
          m.reach(...at)
        }
        if (m.choice) m.answer(resposta % m.choice.length)
      }
      assert.equal(m.runs[i].state, 'feita', roteiro.id)
      assert.deepEqual(done(m.runs[i]), roteiro.passos)
    })
    assert.match(m.objective, /^Passeio livre/)
    assert.deepEqual([bag.list().map((i) => i.id), m.hands, m.escolhas['marlene-1']], [['foto', 'guia', 'recibo'], null, ['ouvir', 'ir-embora', 'nao-sei'][resposta]])
  }
})
