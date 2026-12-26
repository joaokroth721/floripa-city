// Missão extra "O mais rápido da ilha": conversa, largada queimada, derrota, correr de novo e vitória, com as teclas no PC e os dedos no celular.
// Depois de cada foto a corrida anda mais depressa que o relógio, mas são os controles de verdade que levam quem joga.
// Uso: npm run build && node tests/corrida.e2e.mjs [pc|celular]
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { holdable, photo } from './foto.mjs'
import { jogo } from './servidor.mjs'
const { chromium, devices } = createRequire(import.meta.url)('playwright')

mkdirSync('test-output/corrida', { recursive: true })
const salvos = Object.fromEntries(JSON.parse(readFileSync(new URL('./salvos/v4-cabeca.json', import.meta.url), 'utf8')).map(({ nome, salvo }) => [nome, JSON.stringify(salvo)]))
const { defaultBrowserType: _, ...phone } = devices['Pixel 7']

for (const [name, options] of [['pc', { viewport: { width: 960, height: 540 } }], ['celular', { ...phone, deviceScaleFactor: 1, reducedMotion: 'reduce' }]]) {
  if (process.argv[2] && process.argv[2] !== name) continue
  const pc = name === 'pc', browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const context = await browser.newContext(options), errors = []
  await holdable(context)
  // Com o mouse preso, o navegador sem tela acumula quadros até travar; só menu.e2e.mjs testa isso.
  await context.addInitScript(() => {
    Element.prototype.requestPointerLock = undefined
    localStorage.setItem('floripa-city:opcoes', JSON.stringify({ weather: 'sol', time: 'dia' }))
  })
  const page = await context.newPage(), press = (id) => pc ? page.click(id) : page.tap(id), touch = pc ? null : await context.newCDPSession(page)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  const shot = (step) => photo(page, `test-output/corrida/${name}-${step}.png`)
  const load = async (raw) => {
    await page.goto(jogo)
    // Só então: ao sair, o jogo de antes ainda se grava.
    await page.evaluate((raw) => localStorage.setItem('floripa-city:jogo', raw), raw)
    await page.evaluate(() => { window.__game && (window.__game.session.active = false) })
    await page.reload()
    await page.waitForFunction(() => window.__game?.renderer.info.render.frame > 1)
    await press('#continue')
    await page.waitForFunction(() => window.__game.stage() === 'playing')
  }
  const act = async (label) => {
    await page.waitForFunction((label) => document.getElementById('action-label').textContent === label, label)
    await (pc ? page.keyboard.press('KeyE') : page.tap('#action'))
  }
  /** Segura a frente, correndo; no celular, o botão Correr fica ligado. */
  const go = async () => {
    if (pc) { await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyW'); return }
    if (!await page.evaluate(() => document.getElementById('run').classList.contains('on'))) await page.tap('#run')
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 90, y: 700 }] })
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 90, y: 630 }] })
  }
  const stop = async () => pc ? (await page.keyboard.up('KeyW'), await page.keyboard.up('ShiftLeft')) : touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  /** Passa o tempo com os controles como estão, olhando para onde a ponte vai. Para antes, se a corrida acabar. */
  const pass = (seconds) => page.evaluate((seconds) => {
    const { tick, player, input, mission } = window.__game, f = () => window.__game.scene.getObjectByProperty('isSkinnedMesh', true).position, running = !!mission.race
    let t = 0, near = Infinity
    for (; t < seconds && !!mission.race === running; t += 1 / 30) {
      const track = mission.race?.rival.track
      if (track) { const [s] = track.local(player.x, player.y), [x, y] = track.at(s + 8, 0.6); input.yaw = Math.atan2(x - player.x, y - player.y) }
      tick(1 / 30)
      if (mission.race) { const [x, y] = mission.race.rival.at; near = Math.min(near, Math.hypot(x - player.x, y - player.y)) }
    }
    window.__game.show(1 / 30)
    return { t, near, me: [player.x, player.y], rival: [f().x, -f().z] }
  }, seconds)
  const state = () => page.evaluate(() => {
    const { mission, wallet } = window.__game, run = mission.runs.find((r) => r.roteiro.id === 'cabeca')
    return { estado: run.state, melhor: run.best, saldo: wallet.balance, valendo: mission.race && mission.race.count <= 0, tempo: mission.race?.time, objetivo: document.getElementById('goal').textContent, legenda: document.getElementById('caption-text').textContent }
  })
  /** Espera, em tempo de verdade, a contagem terminar. */
  const started = () => page.waitForFunction(() => window.__game.mission.race?.count <= 0, null, { timeout: 60000 })
  /** Corre até o fim; devolve o que ficou. */
  const finish = async () => {
    let near = Infinity
    for (let n = 0; n < 40 && (await state()).valendo; n++) near = Math.min(near, (await pass(5)).near)
    return { ...await state(), near }
  }

  await load(salvos.desafio)
  // Fora da história: o objetivo continua o de sempre, e o mapa grande mostra o anel.
  assert.match((await state()).objetivo, /^Fale com Seu Nilo, no vão do Mercado/) // volta o da história
  assert.equal(await page.evaluate(() => window.__game.mission.extras.length), 1)
  await page.waitForFunction(() => window.__game.scene.getObjectByProperty('isSkinnedMesh', true)?.visible, null, { timeout: 60000 })
  await page.evaluate(() => {
    const { player, input, mission } = window.__game, { at: [x, y], facing } = mission.contacts.find((c) => c.id === 'cabeca')
    player.ride(x + Math.sin(facing) * 2, y + Math.cos(facing) * 2, facing + Math.PI, 19.6)
    Object.assign(input, { yaw: facing + Math.PI + 0.5, lastLook: Infinity })
  })
  await act('Conversar')
  await page.waitForSelector('#talk:not([hidden])')
  await page.waitForTimeout(1500)
  await shot('conversa')
  for (let n = 0; n < 9 && await page.isVisible('#talk'); n++) await (pc ? page.keyboard.press('KeyE') : page.tap('#talk-next'))
  await page.waitForFunction(() => /^Largada em/.test(document.getElementById('countdown').textContent))
  await page.waitForTimeout(700)
  await shot('largada')
  // Queima a largada, com tempo de sobra para a máquina lenta; solta, a contagem anda e vale.
  await page.evaluate(() => { window.__game.mission.race.count = 60 })
  await go()
  await page.waitForFunction(() => document.getElementById('toast').textContent.startsWith('Queimou'), null, { timeout: 60000 })
  await stop()
  await started()
  assert.match((await state()).objetivo, /^Chegue antes do Cabeça na cabeceira do continente \(7\d\d m\)$/)
  await go()
  await pass(3)
  await page.waitForTimeout(1200)
  await shot('corrida')
  await stop()
  // Parado no meio, perde, sem perder dinheiro, e refaz na hora.
  const lost = await finish()
  assert.deepEqual([lost.estado, lost.melhor, lost.saldo], ['livre', null, 13000])
  await page.waitForFunction(() => document.getElementById('caption-text').textContent.startsWith('Dois toques'))
  await act('Correr de novo')
  await started()
  await go()
  const from = (await state()).tempo, won = await finish()
  await stop()
  // Ele também cruza a linha e descansa ali. Quem joga pode ter passado dela enquanto a tecla não era solta.
  const { rival } = await pass(6), fim = await page.evaluate(() => window.__game.mission.runs.find((r) => r.roteiro.id === 'cabeca').roteiro.passos.at(-1).corrida.caminho.at(-1))
  assert.ok(Math.hypot(fim[0] - rival[0], fim[1] - rival[1]) < 5, JSON.stringify({ fim, rival }))
  await page.waitForFunction(() => /vento|Matasse/.test(document.getElementById('caption-text').textContent))
  await shot('vitoria')
  console.log(`${name}: ${won.melhor.toFixed(1)} s, largando ${from.toFixed(1)} s depois do já; o Cabeça nunca a menos de ${won.near.toFixed(2)} m`)
  assert.deepEqual([won.estado, won.saldo], ['feita', 15000])
  assert.ok(won.melhor > 118 && won.melhor < 127 && won.near > 0.6, JSON.stringify(won))
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('floripa-city:jogo')).partes.missoes.recordes.cabeca > 0)
  assert.match((await state()).objetivo, /^Fale com Seu Nilo, no vão do Mercado/) // volta o da história

  // Continuar um jogo salvo no meio dela volta à largada.
  await load(salvos.revanche)
  await page.waitForFunction(() => /^Largada em/.test(document.getElementById('countdown').textContent), null, { timeout: 60000 })
  assert.ok(await page.evaluate(() => Math.abs(window.__game.mission.race.rival.track.local(window.__game.player.x, window.__game.player.y)[0]) < 1))
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  // O mapa grande, com a extra à espera.
  if (pc) {
    await page.evaluate(() => window.__game.mission.finish(null))
    await page.keyboard.press('KeyM')
    await page.waitForTimeout(500)
    await shot('mapa')
  }
  assert.deepEqual(errors, [])
  await browser.close()
  console.log('corrida ok:', name)
}
