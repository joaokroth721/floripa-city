import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { Bag, bagPart, Wallet } from '../src/bag/bag.ts'
import { reward, square } from '../src/bag/missoes.ts'
import { VALORES } from '../src/bag/valores.ts'
import { Walls } from '../src/collision.ts'
import { CHEGADA } from '../src/missoes/chegada.ts'
import { ENTREGAS } from '../src/missoes/entregas.ts'
import { ROTEIROS } from '../src/missoes/index.ts'
import { Missions } from '../src/missoes/motor.ts'
import { type Personagem, PERSONAGENS } from '../src/missoes/personagens.ts'
import { blank, MAX, open, pack, round, type SaveFile, unpack, VERSION } from '../src/save/format.ts'
import { missionPart, playerPart, type Stand, timePart, type World, worldPart } from '../src/save/parts.ts'
import { settle } from '../src/save/place.ts'
import { EVERY, type Part, Session } from '../src/save/session.ts'
import { KEY, OLD, SPARE, Store } from '../src/save/store.ts'
import { texto } from '../src/textos/index.ts'
import type { Point } from '../src/types.ts'
import { Weather } from '../src/weather.ts'

const { duda, nilo: NILO, zenaide, didi, marlene } = PERSONAGENS, CLIENTS = [zenaide, didi, marlene], TIME = ENTREGAS.relogio!.segundos
/** Missões que vieram depois das amostras da chegada. */
const DEPOIS = ROTEIROS.map((r) => r.id).filter((id) => !['chegada', 'entregas'].includes(id))

const sample = (name: string) => readFileSync(new URL(`./salvos/${name}`, import.meta.url), 'utf8')
const good = (raw: string): SaveFile => {
  const found = open(raw)
  assert.ok(found.ok, raw.slice(0, 80))
  return found.file
}

/** Troca o localStorage durante um teste. value null: bloqueado, como em iframe restrito. */
function withStorage(value: Map<string, string> | null, run: () => void) {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      if (!value) throw new Error('bloqueado')
      return { getItem: (k: string) => value.get(k) ?? null, setItem: (k: string, v: string) => value.set(k, String(v)), removeItem: (k: string) => value.delete(k) }
    },
  })
  try { run() } finally {
    if (before) Object.defineProperty(globalThis, 'localStorage', before)
    else delete (globalThis as { localStorage?: unknown }).localStorage
  }
}

/** Um jogo de mentira, com as partes de verdade. */
function game(safe = () => true) {
  const mission = new Missions([ENTREGAS]), weather = new Weather(), start: Stand = { x: 0, y: 0, rumo: 0, ponte: false }
  const state = { at: start, world: { marcador: null } as World }
  const store = new Store()
  const session = new Session([
    playerPart(() => state.at, (at) => { state.at = at }, () => { state.at = start }), missionPart(mission), timePart(weather),
    worldPart(() => state.world, (world) => { state.world = world }),
  ], store, safe)
  return { mission, weather, state, store, session }
}

test('há um exemplo por versão, e todos abrem na atual', () => {
  assert.deepEqual(readdirSync(new URL('./salvos', import.meta.url)).filter((n) => /^v\d+\.json$/.test(n)).sort(), Array.from({ length: VERSION }, (_, i) => `v${i + 1}.json`))
  assert.equal(good(sample('v1.json')).versao, VERSION)
  assert.deepEqual(good(sample('v1.json')).partes, { missoes: { recordes: { entregas: 92.4 }, abertas: ['entregas'] } })
  for (const v of ['v2.json', 'v3.json', 'v4.json']) assert.deepEqual(good(sample(v)), JSON.parse(sample('v4.json')))
})

test('recorde antigo: vale no jogo novo, mas não é um jogo para continuar', () => {
  const kept = new Map([[OLD, '92.4']])
  withStorage(kept, () => {
    const { session, mission } = game(), found = session.peek()
    assert.ok(found.ok && !Session.resumable(found.file))
    session.start()
    assert.equal(mission.now.best, 92.4)
    session.now()
    assert.equal((good(kept.get(KEY)!).partes.missoes as any).recordes.entregas, 92.4)
    assert.equal(kept.get(OLD), '92.4', 'a chave antiga fica')
  })
})

test('continuar devolve tudo e regrava igual, inclusive o que esta versão não conhece', () => {
  const kept = new Map([[KEY, sample('v4.json')]])
  withStorage(kept, () => {
    const { session, mission, weather, state } = game(), found = session.peek()
    assert.ok(found.ok && Session.resumable(found.file))
    assert.deepEqual(session.resume(found.file), [])
    assert.deepEqual([mission.now.state, mission.target, mission.now.left, mission.now.best], ['andando', didi, 151.37, 92.4])
    assert.deepEqual(weather.state(), { raining: true, left: 40.5, rain: 1, wet: 0.8 })
    assert.deepEqual(state.at, { x: -150.25, y: 262.5, rumo: 1.2, ponte: false })
    assert.deepEqual(state.world, { marcador: [-200, 300] })
    const again = session.file()
    assert.deepEqual({ ...again, quando: found.file.quando }, found.file)
    assert.equal(kept.has(SPARE), false, 'nada se perdeu: não precisa de cópia')
  })
})

test('parte estragada: o resto volta, e a gravação original é guardada', () => {
  const file = JSON.parse(sample('v2.json'))
  for (const [id, broken] of [['jogador', { x: 'norte', y: 1 }], ['missoes', 7], ['tempo', null], ['mundo', []]] as const) {
    const raw = JSON.stringify({ ...file, partes: { ...file.partes, [id]: broken } }), kept = new Map([[KEY, raw]])
    withStorage(kept, () => {
      const { session, mission, state } = game()
      assert.deepEqual(session.resume(good(raw)), [id])
      if (id !== 'missoes') assert.equal(mission.target, didi)
      if (id !== 'jogador') assert.equal(state.at.x, -150.25)
      session.now()
      assert.equal(kept.get(SPARE), raw)
    })
  }
})

test('missão: passo ou relógio sem sentido volta ao começo, sem travar', () => {
  const part = missionPart(new Missions([ENTREGAS])), first = (raw: object) => part.check(raw).runs[0]
  for (const entregas of [{ estado: 'andando', passo: 'ninguem', resta: 9 }, { estado: 'andando', passo: 'pedido', resta: 9 }, { estado: 'andando', passo: 'didi', resta: -1 }, { estado: 'andando', passo: 'didi' }, { estado: 'voando' }, 'x'])
    assert.equal(first({ andamento: { entregas } }).state, 'livre')
  assert.equal(first({ andamento: { entregas: { estado: 'andando', passo: 'volta', resta: 1e9 } } }).left, TIME)
  for (const best of [-3, 1e9, 'dez', null]) assert.equal(first({ recordes: { entregas: best } }).best, null)
})

// Gerado pelo jogo anterior aos roteiros (8d2440c): cada jogo salvo e o que ele mostrava ao continuar, dali até uma segunda volta. Não muda mais.
test('jogos salvos antes dos roteiros continuam do mesmo ponto e seguem iguais', () => {
  const cases = JSON.parse(sample('v2-entregas.json'))
  assert.equal(cases.length, 14)
  for (const { nome, salvo, ruins, resumo, volta, depois, historico } of cases) withStorage(new Map(), () => {
    const mission = new Missions([ENTREGAS]), bag = new Bag(), wallet = new Wallet()
    reward(mission, bag, wallet)
    const session = new Session([missionPart(mission), bagPart(bag, wallet)], new Store()), file = good(JSON.stringify(salvo))
    const see = () => ({
      alvo: (mission.target as Personagem).id, relogio: mission.countdown.text ? round(mission.now.left) : null, recorde: mission.now.best, peixes: bag.count('tainha'), saldo: wallet.balance,
    })
    assert.equal((session.view(file, 'missoes') as { resumo: string }).resumo, resumo ? texto(resumo) : '', nome)
    assert.deepEqual(session.resume(file), ruins, nome)
    square(mission, bag)
    assert.deepEqual(see(), volta, nome)
    for (const { quem, ...then } of depois) {
      mission.update(10)
      assert.equal((mission.target as Personagem).id, quem, nome)
      mission.talk(mission.target as Personagem)
      assert.deepEqual(see(), then, nome)
    }
    assert.deepEqual(wallet.history, historico, nome)
    const other = salvo.partes.missoes.andamento['missao-que-nao-existe']
    if (other) assert.deepEqual((session.file().partes.missoes as any).andamento['missao-que-nao-existe'], other)
  })
})

// As mesmas gravações, agora com a chegada do Davi antes das entregas.
test('quem já jogava as entregas não as perde; quem nem começou espera a chegada', () => {
  for (const { nome, salvo, volta } of JSON.parse(sample('v2-entregas.json'))) withStorage(new Map(), () => {
    const jogo = (file: SaveFile) => {
      const mission = new Missions(ROTEIROS), session = new Session([missionPart(mission)], new Store())
      session.resume(file)
      return { mission, session, chegada: mission.runs[0], entregas: mission.runs[1] }
    }
    const file = good(JSON.stringify(salvo)), { missoes } = salvo.partes, antes = missoes?.andamento?.entregas?.estado
    const jogava = missoes?.recordes?.entregas > 0 || ['entregando', 'voltando', 'feita'].includes(antes)
    let { mission, session, chegada, entregas } = jogo(file)
    assert.equal(chegada.state, 'livre', `${nome}: a chegada está por fazer`)
    if (entregas.state === 'andando') {
      assert.equal((mission.target as Personagem).id, volta.alvo, `${nome}: segue de onde estava`)
      assert.equal(mission.phone, undefined, 'o áudio espera a entrega acabar')
      // O gelo derrete, salva, continua: as entregas seguem abertas.
      if (mission.countdown.text) mission.update(TIME + 1)
      else mission.talk(NILO)
      ;({ mission, session, chegada, entregas } = jogo(session.file()))
    }
    assert.equal(mission.phone, 'toca', `${nome}: a chegada é a primeira por fazer`)
    mission.call()
    mission.talk(NILO)
    assert.equal(entregas.state, jogava ? 'andando' : 'livre', nome)
    if (!jogava) return
    assert.deepEqual([chegada.state, mission.now, mission.target], ['andando', entregas, zenaide], 'a chegada espera')
    // Com as duas no meio, o jogo salvo guarda as duas.
    ;({ mission, chegada, entregas } = jogo(session.file()))
    assert.deepEqual([mission.now, chegada.state, mission.target], [entregas, 'andando', zenaide])
    mission.cancel()
    assert.equal(mission.now, chegada, 'largada a entrega, volta à chegada, no mesmo passo')
    assert.equal(mission.now.step, 1)
  })
})

// Gerado por esta versão: a missão 1 salva em cada passo. Não muda mais.
test('no meio da chegada, em cada passo, o jogo continua do mesmo ponto', () => {
  const cases = JSON.parse(sample('v4-chegada.json'))
  assert.deepEqual(cases.map((c: { passo: string }) => c.passo), [...CHEGADA.passos.map((p) => p.id), 'fim'])
  cases.forEach(({ passo, salvo, resumo }: any, i: number) => withStorage(new Map(), () => {
    const mission = new Missions(ROTEIROS), bag = new Bag(), wallet = new Wallet(), part = missionPart(mission)
    reward(mission, bag, wallet)
    const session = new Session([part, bagPart(bag, wallet)], new Store()), file = good(JSON.stringify(salvo))
    assert.equal(part.check(file.partes.missoes).resumo, resumo ? texto(resumo) : '', passo)
    assert.deepEqual(session.resume(file), [])
    assert.equal(wallet.balance, VALORES.comeco)
    // Missão que veio depois entra no arquivo como não começada; o resto volta igual.
    const { missoes } = file.partes as any
    assert.deepEqual({ ...session.file(), quando: 0 }, { ...file, quando: 0, partes: { ...file.partes, missoes: { ...missoes, andamento: { ...missoes.andamento, ...Object.fromEntries(DEPOIS.map((id) => [id, { estado: 'livre' }])) } } } })
    if (i < CHEGADA.passos.length) assert.deepEqual([mission.now.roteiro, mission.now.step], [CHEGADA, i])
    // Daqui até o fim, e a entrega abre.
    for (const p of CHEGADA.passos.slice(i)) {
      assert.equal(mission.speaks(NILO), !!mission.running, p.id)
      if (p.telefone) mission.call()
      else if (p.com) mission.talk(duda)
      else mission.reach(...mission.target!.at)
    }
    assert.deepEqual([mission.now.roteiro, mission.target], [ENTREGAS, NILO])
    mission.talk(NILO)
    assert.equal(mission.target, zenaide)
  }))
})

test('jogo novo começa com R$ 40; guardado sem a mochila, não ganha nada', () => {
  withStorage(new Map(), () => {
    const wallet = new Wallet(), session = new Session([bagPart(new Bag(), wallet)], new Store())
    session.start()
    assert.deepEqual([wallet.balance, wallet.history], [40_00, []])
    wallet.move(-15_00, 'x')
    session.resume({ ...blank(), partes: {} })
    assert.equal(wallet.balance, 0)
    session.erase()
    assert.equal(wallet.balance, 40_00)
  })
})

test('jogo novo volta à chegada; a entrega continua aberta só para quem já jogava antes dela', () => {
  for (const [antigo, aberta] of [[sample('v2.json'), true], [sample('v1.json'), true], [JSON.stringify({ ...blank(), partes: { missoes: { recordes: { entregas: 80 }, andamento: { chegada: { estado: 'feita' }, entregas: { estado: 'feita' } } } } }), false]] as const) withStorage(new Map([[KEY, antigo]]), () => {
    const mission = new Missions(ROTEIROS), session = new Session([missionPart(mission)], new Store())
    session.start()
    assert.deepEqual(mission.runs.map((r) => r.state), ROTEIROS.map(() => 'livre'))
    assert.ok(mission.runs[1].best)
    mission.call()
    mission.talk(NILO)
    assert.equal(mission.now.roteiro.id, aberta ? 'entregas' : 'chegada')
  })
})

test('hora do dia: fica guardada até existir um relógio, que então a recebe', () => {
  const raw = JSON.parse(sample('v2.json')).partes.tempo, blind = timePart(new Weather())
  blind.apply(blind.check(raw))
  assert.equal(blind.write().hora, 17.5)
  let hour = 9
  const clock = { hour: () => hour, set: (h: number) => { hour = h }, reset: () => { hour = 9 } }, part = timePart(new Weather(), clock)
  part.apply(part.check(raw))
  assert.equal(hour, 17.5)
  part.fresh(null)
  assert.equal(part.write().hora, 9)
})

test('texto estragado, de outra coisa ou de versão mais nova não abre e não é perdido', () => {
  for (const [raw, why] of [[null, 'vazio'], [' ', 'vazio'], ['{', 'estragado'], ['null', 'estragado'], ['[]', 'estragado'], ['{}', 'estragado'], ['-3', 'estragado'],
    ['{"jogo":"floripa-city","versao":2,"partes":[]}', 'estragado'], ['{"jogo":"outro","versao":2,"partes":{}}', 'estragado'],
    ['"' + 'x'.repeat(MAX) + '"', 'estragado'], ['{"jogo":"floripa-city","versao":99,"partes":{}}', 'mais-nova']] as const) {
    const found = open(raw)
    assert.equal(!found.ok && found.why, why)
    if (!raw?.trim()) continue
    const kept = new Map([[KEY, raw]])
    withStorage(kept, () => {
      const { session } = game()
      session.start()
      session.now()
      assert.equal(kept.get(SPARE), raw)
      assert.ok(open(kept.get(KEY)!).ok)
    })
  }
})

test('jogar do zero mantém o recorde e guarda o jogo anterior; apagar leva tudo', () => {
  const kept = new Map([[KEY, sample('v2.json')], [OLD, '99'], ['floripa-city:opcoes', '{}']])
  withStorage(kept, () => {
    const { session, mission, state } = game()
    session.start()
    assert.deepEqual([mission.now.state, mission.now.best, state.at.x], ['livre', 92.4, 0])
    assert.equal(kept.get(SPARE), sample('v2.json'))
    session.erase()
    assert.equal(mission.now.best, null)
    assert.deepEqual([...kept.keys()], ['floripa-city:opcoes'])
  })
})

test('copiar e colar: ida e volta, com quebras de linha; texto cortado ou trocado é recusado', () => {
  const file = good(sample('v2.json')), text = pack({ ...file, partes: { ...file.partes, nota: 'praça, pão' } })
  const back = unpack(` ${text.replace(/(.{40})/g, '$1\n')} `)
  assert.ok(back.ok)
  assert.equal(back.file.partes.nota, 'praça, pão')
  assert.ok(unpack(sample('v2.json')).ok, 'o JSON puro também serve')
  for (const bad of ['', 'oi', text.slice(0, -30), text + '!', 'FLORIPA:', 'FLORIPA:' + btoa('{"a":1}')]) assert.equal(unpack(bad).ok, false, bad.slice(0, 20))
})

test('conteúdo colado não mexe no protótipo dos objetos', () => {
  withStorage(new Map(), () => {
    const { session } = game()
    session.resume(good('{"jogo":"floripa-city","versao":2,"partes":{"__proto__":{"ruim":1},"missoes":{"recordes":{"__proto__":{"ruim":1}}}}}'))
    session.file()
    assert.equal(({} as { ruim?: number }).ruim, undefined)
  })
})

test('sem localStorage: o jogo segue, sabe que não guarda e avisa uma vez se parar de guardar', () => {
  withStorage(null, () => {
    const { session, store } = game()
    assert.equal(store.works, false)
    assert.deepEqual(session.peek(), { ok: false, why: 'vazio' })
    session.start()
    assert.equal(session.now(), false)
    assert.ok(unpack(pack(session.file())).ok)
    session.erase()
  })
  let told = 0, kit!: ReturnType<typeof game>
  withStorage(new Map(), () => { kit = game(); kit.session.lost = () => told++; kit.session.start(); assert.ok(kit.session.now()) })
  withStorage(null, () => { kit.session.now(); kit.session.now() })
  assert.equal(told, 1)
})

test('grava de tempo em tempo, junta pedidos do mesmo quadro e espera o momento seguro', () => {
  const kept = new Map<string, string>()
  let safe = false, writes = 0
  withStorage(kept, () => {
    const { session, store } = game(() => safe), write = store.write.bind(store)
    store.write = (...args) => { writes++; return write(...args) }
    session.step(EVERY * 2)
    assert.equal(writes, 0, 'no menu inicial não há o que guardar')
    session.start()
    session.step(0.1)
    assert.equal(writes, 0, 'na abertura também não')
    safe = true
    session.step(0.1)
    assert.equal(writes, 1)
    for (let t = 0; t < EVERY - 1; t += 0.1) session.step(0.1)
    assert.equal(writes, 1)
    session.ask(); session.ask()
    session.step(0.1)
    assert.equal(writes, 2)
    session.step(EVERY)
    assert.equal(writes, 3)
  })
})

test('uma parte que lança erro não derruba as outras', () => {
  withStorage(new Map(), () => {
    const bad: Part<number> = { id: 'ruim', write: () => 1, check() { throw new Error('ai') }, apply() { assert.fail() }, fresh() {} }
    let got = 0
    const fine: Part<number> = { id: 'boa', write: () => got, check: (raw) => raw as number, apply(v) { got = v }, fresh() {} }
    assert.deepEqual(new Session([bad, fine], new Store()).resume({ ...blank(), partes: { ruim: 1, boa: 5 } }), ['ruim'])
    assert.equal(got, 5)
  })
})

test('missão avisa cada passo, já depois da mudança', () => {
  const m = new Missions([ENTREGAS]), heard: string[] = []
  m.listen(({ passo }) => heard.push(`${passo?.id ?? 'fim'} ${m.now.state}`))
  m.talk(NILO)
  m.talk(CLIENTS[2])
  for (const c of CLIENTS) m.talk(c)
  m.cancel()
  m.cancel()
  m.talk(NILO)
  m.update(TIME + 1)
  m.talk(NILO)
  for (const c of [...CLIENTS, NILO]) m.talk(c)
  const round1 = ['zenaide andando', 'didi andando', 'marlene andando']
  assert.deepEqual(heard, ['pedido andando', ...round1, 'fim livre', 'pedido andando', 'fim livre', 'pedido andando', ...round1, 'volta feita'])
})

const box = (x: number, y: number, r: number): Point[] => [[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r]]

test('lugar salvo: fica onde está se couber; senão, o ponto livre mais próximo com saída', () => {
  const limit = box(0, 0, 200)
  const place = (x: number, y: number, ...rings: Point[][]) => settle(x, y, new Walls(rings.map((r) => [r])), rings.map((r) => [r]), limit)
  assert.deepEqual(place(5, 5, box(50, 50, 10)), [5, 5])
  const near = place(0, 6, box(0, 0, 10))!
  assert.ok(near[1] > 10.3 && near[1] < 11 && Math.abs(near[0]) < 1, `saiu do prédio novo pelo lado mais perto: ${near}`)
  // Um cercado fechado não serve, mesmo cabendo em pé dentro dele.
  const yard = box(0, 0, 6), out = settle(1, 0, new Walls([[yard]]), [], limit)!
  assert.ok(Math.max(...out.map(Math.abs)) > 6.3, `preso em ${out}`)
  const inside = settle(205, 0, new Walls([]), [], limit)!
  assert.ok(inside[0] < 200 && inside[0] > 198, 'fora do limite volta para a borda')
  assert.equal(settle(900, 0, new Walls([]), [], limit), null)
})

test('quem salva em cima de um elevado guarda a altura; jogo antigo, sem ela, continua valendo', () => {
  let at: Stand = { x: -671.7, y: 121, rumo: 0, ponte: false, piso: 6.204 }
  const part = playerPart(() => at, (to) => { at = to }, () => {})
  assert.deepEqual(part.write(), { x: -671.7, y: 121, rumo: 0, ponte: false, piso: 6.2 })
  assert.deepEqual(part.check({ x: 1, y: 2, rumo: 0, ponte: false }), { x: 1, y: 2, rumo: 0, ponte: false })
  assert.equal(part.check({ x: 1, y: 2, rumo: 0, ponte: false, piso: 'alto' })?.piso, undefined)
})
