import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as THREE from 'three'
import { Andarilho } from '../src/bichos/andar.ts'
import { Corpo, type Gesto } from '../src/bichos/corpo.ts'
import { corpo } from '../src/bichos/modelo.ts'
import { Walls } from '../src/collision.ts'
import { pushFromCars } from '../src/drive.ts'
import { ROTEIROS } from '../src/missoes/index.ts'
import { Missions } from '../src/missoes/motor.ts'
import { BICHOS, COISAS, PERSONAGENS, QUEM } from '../src/missoes/personagens.ts'
import { PIRAO } from '../src/missoes/pirao.ts'
import { spot } from '../src/places/index.ts'
import { height } from '../src/relief.ts'
import { open } from '../src/save/format.ts'
import { missionPart } from '../src/save/parts.ts'
import { Session } from '../src/save/session.ts'
import { Store } from '../src/save/store.ts'
import { texto } from '../src/textos/index.ts'
import type { Point } from '../src/types.ts'
import { park } from '../src/vagas.ts'
import { wholeCity } from './cidade.ts'
import { element, game, STILL } from './jogo.ts'
import { city } from './rua.ts'

const { pirao } = BICHOS, { nilo, duda } = PERSONAGENS, { walls } = city(wholeCity()), N = ROTEIROS.indexOf(PIRAO)
const ponto = (id: string): Point => { const { place, meet } = PIRAO.passos.find((p) => p.id === id)!.ate!; return (spot as (p: string, m: string) => { at: Point })(place, meet).at }

/** O jogo sem tela, com as paredes da cidade, no passo dado da missão. */
function rua(passo: string, onde: Point, paredes = walls) {
  const g = game(undefined, paredes), { mission, player } = g.actions.game
  mission.runs.forEach((r, i) => { if (i < N) r.state = 'feita' })
  if (passo === 'fim') mission.runs.forEach((r) => { r.state = 'feita' })
  else if (passo !== 'cheiro') Object.assign(mission.runs[N], { state: 'andando', step: PIRAO.passos.findIndex((p) => p.id === passo) })
  g.actions.reset()
  player.stand(...onde)
  g.actions.step(1 / 30, STILL)
  const now = () => mission.now.roteiro.passos[mission.now.step].id, gap = () => Math.hypot(pirao.at[0] - player.x, pirao.at[1] - player.y)
  const tick = (seconds = 1 / 30, how: () => Partial<typeof STILL> = () => ({})) => {
    for (let i = 0; i < Math.max(1, Math.round(seconds * 30)); i++) { g.actions.step(1 / 30, { ...STILL, ...how() }); mission.update(1 / 30); mission.reach(player.x, player.y) }
  }
  /** Corre atrás do cachorro, por onde ele passou, até o passo mudar. */
  const segue = (run = true) => {
    const de = now(), rastro: Point[] = []
    let t = 0, max = 0, folga = 9
    for (; t < 200 && now() === de; t += 1 / 30) {
      rastro.push([...pirao.at])
      while (rastro.length > 1 && Math.hypot(rastro[0][0] - player.x, rastro[0][1] - player.y) < 1.4) rastro.shift()
      const [x, y] = rastro[0], away = Math.hypot(x - player.x, y - player.y)
      player.view = Math.atan2(x - player.x, y - player.y)
      tick(undefined, () => ({ y: away > 1.3 ? 1 : 0, run }))
      max = Math.max(max, gap())
      folga = Math.min(folga, walls.clearance(...pirao.at, 1, 0.31))
    }
    return { t, max, folga }
  }
  return { g, mission, player, tick, now, gap, segue }
}

test('os caminhos do Pirão são de verdade: com folga em todo trecho, e as paradas se alcançam', () => {
  let de: Point = pirao.at
  for (const { id, guia } of PIRAO.passos) {
    if (!guia) continue
    const pontos = [de, ...guia, ponto(id)]
    pontos.slice(1).forEach((b, i) => {
      const a = pontos[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.25)
      for (let k = 0; k <= n; k++) {
        const x = a[0] + ((b[0] - a[0]) * k) / n, y = a[1] + ((b[1] - a[1]) * k) / n
        assert.ok(walls.clearance(x, y, 1) > 0.42, `${id}, trecho ${i + 1}: ${x.toFixed(1)}, ${y.toFixed(1)} a ${walls.clearance(x, y, 1).toFixed(2)} m de uma parede`)
      }
    })
    de = ponto(id)
  }
  // Diante do armário e na porta cabe quem vai mexer ali.
  const { at: [x, y], facing } = COISAS.armario
  assert.ok(walls.clearance(x + Math.sin(facing) * 1.1, y + Math.cos(facing) * 1.1, 1) > 0.5)
})

test('correndo atrás dele: não se perde, não encosta em parede e espera em cada parada', () => {
  const r = rua('cheiro', [-270.6, 297.2])
  r.tick(3)
  assert.ok(r.gap() < 1.2, `veio cheirar: ${r.gap()}`)
  r.g.actions.use(0)
  r.tick(2)
  assert.ok(r.gap() < 1.2 && r.now() === 'largo', 'só sai quando a conversa acaba')
  while (r.g.machine.is('conversando')) r.g.actions.use(0)
  for (const [corrida, parada] of [['largo', 'zenaide'], ['figueira', 'didi'], ['trajano', 'carinho'], ['mercado', 'armario']] as const) {
    assert.equal(r.now(), corrida)
    const { t, max, folga } = r.segue()
    assert.equal(r.now(), parada, `${corrida}: não chegou em ${t.toFixed(0)} s, em ${pirao.at}`)
    assert.ok(max < 16 && folga > 0.15 && t < 60, `${corrida}: ${t.toFixed(0)} s, até ${max.toFixed(1)} m, folga ${folga.toFixed(2)}`)
    console.log(`# ${corrida}: ${t.toFixed(0)} s correndo atrás`)
    if (parada === 'carinho') {
      assert.deepEqual([r.mission.objective, r.mission.target, r.mission.present(duda)], ['', null, false], 'silêncio, e a Duda não está')
      r.player.stand(duda.at[0] - 1.2, duda.at[1] + 0.8)
      r.tick(1)
      assert.deepEqual(r.g.actions.options().map((o) => o.text), [texto('bichos.afagar')])
      r.g.actions.use(0)
      assert.equal(element('talk-text').textContent, 'Ele também não veio te buscar, né?')
      r.tick(3)
      assert.ok(r.gap() < 1 && r.player.pose === 'afagando', `${r.gap()} ${r.player.pose}`)
      r.g.actions.use(0)
      r.tick()
      assert.equal(r.player.pose, null)
      continue
    }
    const alvo = r.mission.target as { at: Point; facing: number }
    r.player.stand(alvo.at[0] + Math.sin(alvo.facing) * 1.4, alvo.at[1] + Math.cos(alvo.facing) * 1.4)
    r.tick()
    r.g.actions.use(0)
    assert.ok(r.g.machine.is('conversando'), parada)
    while (r.g.machine.is('conversando')) r.g.actions.use(0)
  }
  assert.equal(r.mission.runs[N].state, 'feita')
  assert.equal(r.mission.now.roteiro.depois, 'pirao', 'abre a seguinte')
  r.tick(4)
  assert.ok(r.gap() < 2.2, 'fica ao lado')
})

test('quem anda devagar também o acompanha; quem para ou se afasta é chamado, com legenda, e ele espera', () => {
  const r = rua('figueira', ponto('largo'))
  const { max } = r.segue(false)
  assert.ok(r.now() === 'didi' && max < 25, `andando: até ${max.toFixed(1)} m`)

  const longe = rua('figueira', ponto('largo'))
  longe.tick(1)
  longe.player.stand(-240, 300)
  longe.mission.radio.length = 0
  longe.tick(4)
  const antes: Point = [...pirao.at]
  assert.ok(longe.gap() > 35)
  longe.tick(20)
  assert.ok(Math.hypot(pirao.at[0] - antes[0], pirao.at[1] - antes[1]) < 0.1, 'esperando')
  assert.deepEqual([longe.mission.radio[0].quem, /^Au! Au! \(/.test(longe.mission.radio[0].fala)], ['Pirão', true])
  longe.player.stand(antes[0] - 6, antes[1] + 2)
  longe.tick(2, () => ({ y: 1 }))
  assert.ok(Math.hypot(pirao.at[0] - antes[0], pirao.at[1] - antes[1]) > 2, 'volta a correr quando se chega perto')
})

test('latido diz o lado de que vem, em relação à câmera', () => {
  for (const [yaw, chave] of [[0, 'frente'], [Math.PI, 'atras'], [-Math.PI / 2, 'direita'], [Math.PI / 2, 'esquerda']] as const) {
    const r = rua('carinho', [ponto('trajano')[0], ponto('trajano')[1] - 60])
    r.g.input.yaw = yaw
    r.mission.radio.length = 0
    r.tick(6)
    assert.equal(r.mission.radio[0].fala, { frente: texto('bichos.late_frente'), atras: texto('bichos.late_atras'), direita: texto('bichos.late_direita'), esquerda: texto('bichos.late_esquerda') }[chave])
  }
})

test('desvia de gente parada, contorna o que está na frente e não atravessa parede', () => {
  const at: Point = [-250, 320], gente = [{ x: at[0], y: at[1] + 4, z: height(at[0], at[1] + 4) }], w = new Walls([[[[at[0] - 3, at[1] + 12], [at[0] + 3, at[1] + 12], [at[0] + 3, at[1] + 13], [at[0] - 3, at[1] + 13]]]])
  const dog = new Andarilho(w, () => gente, [], () => [0, 0])
  dog.put(at, 0)
  let perto = 9
  for (let i = 0; i < 90; i++) { dog.go(1 / 30, [at[0], at[1] + 8], 5.5); perto = Math.min(perto, Math.hypot(dog.x - gente[0].x, dog.y - gente[0].y)) }
  assert.ok(perto > 0.4 && dog.away([at[0], at[1] + 8]) < 0.4, `passou a ${perto.toFixed(2)} m`)
  for (let i = 0; i < 300; i++) dog.go(1 / 30, [at[0], at[1] + 20], 5.5)
  assert.ok(dog.y < at[1] + 11.9, 'parou na parede')
  // Um banco no caminho não o prende.
  const banco = new Walls([])
  banco.thing([[at[0] - 0.9, at[1] + 2], [at[0] + 0.9, at[1] + 2], [at[0] + 0.9, at[1] + 2.6], [at[0] - 0.9, at[1] + 2.6]], 0.47)
  const outro = new Andarilho(banco, () => [], [], () => [0, 0])
  outro.put(at, 0)
  for (let i = 0; i < 180; i++) outro.go(1 / 30, [at[0], at[1] + 6], 4)
  assert.ok(outro.away([at[0], at[1] + 6]) < 0.4)
  // Um carro atravessado, que espera o bicho passar, também não: ele dá a volta.
  // Nem uma fila deles, sem espaço para dar a volta.
  for (const fila of [[0], [-13.2, -8.8, -4.4, 0, 4.4, 8.8, 13.2]]) {
    const carros = fila.map((x) => park('popular', at[0] + x, at[1] + 4, Math.PI / 2, 0)), terceiro = new Andarilho(new Walls([]), () => [], carros, (x, y, z) => pushFromCars(x, y, 0.35, carros, z))
    terceiro.put(at, 0)
    for (let i = 0; i < 300; i++) terceiro.go(1 / 30, [at[0], at[1] + 8], 5)
    assert.ok(terceiro.away([at[0], at[1] + 8]) < 0.4, `${fila.length}: parou em ${terceiro.x}, ${terceiro.y}`)
  }
})

test('depois da missão ele anda ao lado, some no carro e volta por fora da vista', () => {
  const r = rua('fim', [-250, 320], new Walls([])), { life, player } = r.g
  let vista = true
  life.sight.to = (_x: number, _z: number, y: number) => vista && -y > player.y ? 5 : Infinity // só se vê o que está ao norte
  r.tick(6)
  assert.ok(r.gap() < 2.2, `apareceu e chegou perto: ${r.gap()}`)
  assert.deepEqual(r.g.actions.options().map((o) => o.text), [texto('bichos.afagar')])
  r.tick(4, () => ({ y: 1, run: true }))
  assert.ok(r.gap() < 2.5, `correndo: ${r.gap()}`)
  // Parado ele senta; quem joga não é empurrado por ele.
  const aqui = [player.x, player.y]
  r.tick(5)
  assert.ok(Math.hypot(player.x - aqui[0], player.y - aqui[1]) < 1)
  player.stand(r.g.car.x + 1.7, r.g.car.y)
  r.tick(3)
  r.g.actions.options().find((o) => o.text === texto('jogo.entrar_popular'))!.act()
  r.tick(5)
  assert.ok(r.gap() > 1000, 'foi junto no carro')
  r.g.actions.use(0)
  r.tick(0.5)
  assert.ok(r.gap() > 4 && r.gap() < 14 && pirao.at[1] < player.y, `voltou por trás, a ${r.gap().toFixed(1)} m`)
  // Cercado de olhos por todo lado, ele espera para aparecer.
  vista = false
  life.sight.to = () => 5
  r.g.actions.reset()
  r.tick(3)
  assert.ok(r.gap() > 1000)
})

// Gerado por esta versão: a missão 5 salva em cada passo. Não muda mais.
test('jogo salvo em cada passo, também no meio da corrida, continua dali com o Pirão por perto', () => {
  const cases = JSON.parse(readFileSync(new URL('./salvos/v4-pirao.json', import.meta.url), 'utf8'))
  assert.deepEqual(cases.map((c: { passo: string }) => c.passo), [...PIRAO.passos.map((p) => p.id), 'fim'])
  for (const { passo, salvo } of cases) {
    const { x, y } = salvo.partes.jogador, g = game(undefined, walls), { mission } = g.actions.game, found = open(JSON.stringify(salvo))
    assert.ok(found.ok)
    g.actions.reset()
    g.player.stand(x, y)
    assert.deepEqual(new Session([missionPart(mission)], new Store()).resume(found.file), [])
    g.actions.step(1 / 30, STILL)
    if (passo !== 'fim') assert.deepEqual([mission.now.roteiro, PIRAO.passos[mission.now.step].id], [PIRAO, passo])
    const gap = Math.hypot(pirao.at[0] - x, pirao.at[1] - y)
    if (passo !== 'fim') assert.ok(gap < 4, `${passo}: a ${gap.toFixed(1)} m`)
    // Daqui até o fim.
    while (passo !== 'fim' && mission.runs[N].state !== 'feita') {
      const p = PIRAO.passos[mission.now.step]
      if (p.guia) { mission.led = true; pirao.at.splice(0, 2, ...ponto(p.id)); mission.reach(...ponto(p.id)) } else mission.talk(QUEM[p.com!])
    }
    for (let i = 0; i < 60; i++) g.actions.step(1 / 30, STILL)
    assert.equal(mission.now.roteiro.depois, 'pirao', passo)
  }
})

test('o silêncio na porta acaba sozinho, e o objetivo volta para quem demorou', () => {
  const m = new Missions([PIRAO])
  Object.assign(m.runs[0], { state: 'andando', step: PIRAO.passos.findIndex((p) => p.id === 'carinho') })
  assert.ok(m.silent && !m.speaks(duda) && m.speaks(pirao))
  for (let t = 0; t < 24; t++) m.update(1)
  assert.deepEqual([m.objective, m.target], ['', null])
  m.update(1); m.update(1)
  assert.deepEqual([m.objective, m.target, m.strict], [texto('pirao.objetivo_carinho'), pirao, false])
  m.talk(pirao)
  assert.equal(m.silent, false)
  assert.equal(m.talk(nilo)[0].quem, 'Seu Nilo')
})

test('o corpo: malha inteira, leve, com as patas no chão em toda postura', () => {
  for (const [cell, most] of [[0.016, 13000], [0.02, 8500], [0.034, 3400]]) {
    const g = corpo(cell), p = g.getAttribute('position'), w = g.getAttribute('skinWeight'), n = g.getAttribute('normal')
    assert.ok(g.index!.count / 3 < most, `${cell}: ${g.index!.count / 3} triângulos`)
    for (let i = 0; i < p.count; i++) {
      assert.ok(Math.abs(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i) - 1) < 1e-4)
      assert.ok(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i)) && Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) < 0.35)
    }
  }
  const at = new THREE.Vector3()
  for (const [gesto, speed] of [['parado', 0], ['sentado', 0], ['deitado', 0], ['cheirando', 0], ['comendo', 0], ['arranhando', 0], ['afago', 0], ['parado', 1.5], ['parado', 5.7]] as [Gesto, number][]) {
    const c = new Corpo(true), mesh = c.group.children[0] as THREE.SkinnedMesh
    for (let i = 0; i < 90; i++) c.update(1 / 30, { x: 0, y: 0, z: 0, heading: 0, speed, gesto, look: 0, bark: 0, climb: 0 }, 1)
    c.group.updateMatrixWorld(true)
    let low = 9, high = -9
    for (let i = 0; i < mesh.geometry.getAttribute('position').count; i += 3) { mesh.getVertexPosition(i, at); at.applyMatrix4(mesh.matrixWorld); low = Math.min(low, at.y); high = Math.max(high, at.y) }
    // Correndo, há um instante com as quatro no ar.
    assert.ok(low > 0.09 - 0.02 && low < 0.09 + (speed > 4 ? 0.08 : 0.03), `${gesto} a ${speed} m/s: a parte mais baixa está a ${(low - 0.09).toFixed(3)} m do chão`)
    assert.ok(high < 1.05 && high > 0.35, gesto)
  }
})
