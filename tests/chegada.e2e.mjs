// Missão 1, "Ninguém na chegada", no PC e no celular: o áudio, o endereço, a Duda, a ligação e a volta ao Mercado, saindo e
// continuando no meio. O caminho a pé é o de walk.e2e.mjs. Uso: npm run build && node tests/chegada.e2e.mjs [pc|celular]
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { holdable, photo } from './foto.mjs'
import { jogo } from './servidor.mjs'
const { chromium, devices } = createRequire(import.meta.url)('playwright')

mkdirSync('test-output/chegada', { recursive: true })
const { defaultBrowserType: _, ...phone } = devices['Pixel 7']
for (const [name, options] of [['pc', { viewport: { width: 960, height: 540 } }], ['celular', { ...phone, viewport: { width: 360, height: 640 }, deviceScaleFactor: 1 }]]) {
  if (process.argv[2] && process.argv[2] !== name) continue
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const context = await browser.newContext(options), errors = [], pc = name === 'pc'
  await holdable(context)
  // Com o mouse preso, o navegador sem tela acumula quadros até travar; só menu.e2e.mjs testa isso.
  await context.addInitScript(() => {
    Element.prototype.requestPointerLock = undefined
    if (!localStorage.getItem('floripa-city:opcoes')) localStorage.setItem('floripa-city:opcoes', JSON.stringify({ weather: 'sol' }))
  })
  let page
  const shot = (step) => photo(page, `test-output/chegada/${name}-${step}.png`)
  const press = (selector) => pc ? page.click(selector) : page.tap(selector)
  const goal = () => page.textContent('#goal')
  /** O que a missão mostra: passo, ponto no mapa e se o alvo do chão está aceso ali. */
  const state = () => page.evaluate(() => {
    const { mission, hud, scene, wallet } = window.__game, beam = scene.children.find((o) => o.children[0]?.geometry?.type === 'CylinderGeometry' && o.children[1]?.geometry?.type === 'RingGeometry')
    return { missao: mission.now.roteiro.id, passo: mission.now.roteiro.passos[mission.now.step].id, mapa: hud.goal, chao: beam.visible ? [beam.position.x, -beam.position.z] : null, saldo: wallet.balance }
  })
  const enter = async (button) => {
    if (page) await page.close({ runBeforeUnload: false })
    page = await context.newPage()
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    await page.goto(jogo)
    await page.waitForFunction(() => window.__game?.renderer.info.render.frame > 1)
    await press(button)
    await page.waitForFunction(() => window.__game.stage() === 'playing')
  }
  /** Fecha a página e continua do que ficou guardado: tem de estar no mesmo passo. */
  const again = async (saved) => {
    const before = await state()
    await page.evaluate(() => window.__game.session.now())
    await enter('#continue')
    assert.match(await page.textContent('#saved'), saved)
    await page.waitForTimeout(300)
    assert.deepEqual(await state(), before)
    assert.ok(await page.isHidden('#talk'), 'o áudio não se repete')
  }
  const go = (x, y, yaw) => page.evaluate(([x, y, yaw]) => { const { player, input, city } = window.__game; player.stand(x, y); city.ensure(x, y); input.yaw = player.heading = yaw }, [x, y, yaw])
  /** Passa as falas, uma tecla ou um toque para cada, e devolve quem disse o quê. */
  const hear = async (photos = {}) => {
    await page.waitForSelector('#talk:not([hidden])')
    const said = []
    for (let n = 0; n < 9 && await page.isVisible('#talk'); n++) {
      said.push([await page.textContent('#talk-who'), await page.textContent('#talk-text')])
      const box = await page.evaluate(() => {
        const r = document.getElementById('talk').getBoundingClientRect(), b = document.getElementById('talk-next').getBoundingClientRect()
        return { dentro: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth, botao: Math.min(b.height, b.width) }
      })
      assert.ok(box.dentro && box.botao >= 44, JSON.stringify([said.at(-1), box]))
      if (photos[n]) { await page.waitForTimeout(500); await shot(photos[n]) }
      await (pc ? page.keyboard.press('KeyE') : page.tap('#talk-next'))
    }
    assert.ok(await page.evaluate(() => window.__game.input.enabled), 'controles não voltaram')
    return said
  }
  const act = async (label) => {
    await page.waitForFunction((label) => document.getElementById('action-label').textContent === label, label)
    await (pc ? page.keyboard.press('KeyE') : page.tap('#action'))
  }

  await enter('#direct')
  assert.deepEqual((await hear({ 0: '1-audio' })).map(([who]) => who), ['Caio (áudio)'])
  assert.equal(await page.textContent('#balance'), 'R$\u00a040,00')
  await page.waitForFunction(() => /^Vá até o endereço do Caio, na Rua Trajano \(2\d\d m\)$/.test(document.getElementById('goal').textContent))
  let now = await state()
  assert.deepEqual([now.passo, now.mapa], ['trajano', [-97.9, 289.5]])
  assert.ok(Math.hypot(now.chao[0] - now.mapa[0], now.chao[1] - now.mapa[1]) < 0.01)
  await shot('2-caminho')

  // Seu Nilo ainda não dá o trabalho.
  await go(-270.3, 297.2, -0.6)
  await act('Conversar')
  assert.match((await hear())[0].join(': '), /^Seu Nilo: O gelo/)
  await again(/à procura do Caio, R\$.40,00/)

  // Chega, fala com a moça e liga dali mesmo.
  await go(-104, 281, 0.6)
  await page.waitForFunction(() => /Tem uma moça/.test(document.getElementById('toast').textContent))
  await again(/à procura do Caio/)
  assert.match(await goal(), /^Fale com a moça na porta/)
  await go(-99.7, 290.6, 2.1)
  await page.waitForTimeout(1500)
  await act('Conversar')
  const talk = await hear({ 0: '3-duda', 1: '3-davi' })
  assert.deepEqual(talk.map(([who]) => who), ['Duda', 'Davi', 'Duda', 'Duda'])
  assert.ok(/Acabou de vagar/.test(talk[0][1]) && /vazio faz tempo/.test(talk[2][1]), 'a pista')
  await again(/à procura do Caio/)
  assert.equal(await goal(), 'Ligue para o Caio')
  now = await state()
  assert.deepEqual([now.passo, now.mapa, now.chao], ['ligar', null, null], 'liga-se de qualquer lugar: nada a apontar')
  await act('Ligar para o Caio')
  assert.deepEqual((await hear({ 0: '4-telefone' })).map(([who]) => who), ['Telefone', 'Davi'])
  await again(/à procura de trabalho/)

  // De volta ao Mercado a missão acaba, e as entregas abrem.
  assert.match(await goal(), /^Volte ao Mercado e procure trabalho \(\d+ m\)$/)
  await go(-270.3, 297.2, -0.6)
  await page.waitForFunction(() => /^Fale com Seu Nilo/.test(document.getElementById('goal').textContent))
  await act('Conversar')
  assert.equal((await hear()).length, 3)
  assert.equal((await state()).passo, 'zenaide')

  // A tela mais estreita, com cada fala do jogo que passa por este quadro: a mais longa também cabe.
  await page.setViewportSize({ width: 320, height: 568 })
  await go(-187, 244.5, 0.5)
  await act('Conversar')
  const long = await page.evaluate(() => {
    const box = document.getElementById('talk'), text = document.getElementById('talk-text'), next = document.getElementById('talk-next')
    // 140 letras é o teto que tests/roteiros.test.ts confere.
    text.textContent = 'Preciso de três entregas: Dona Zenaide no Largo da Alfândega, Seu Didi na figueira da praça e Dona Marlene em frente à Catedral, sem demora.'
    const r = box.getBoundingClientRect(), b = next.getBoundingClientRect()
    return { letras: text.textContent.length, esquerda: r.left, direita: r.right, alto: r.top, baixo: r.bottom, cabe: box.scrollWidth <= box.clientWidth && box.scrollHeight <= box.clientHeight, botao: b.bottom <= r.bottom && b.right <= r.right }
  })
  assert.ok(long.letras === 140 && long.esquerda >= 0 && long.direita <= 320 && long.alto >= 0 && long.baixo <= 568 && long.cabe && long.botao, JSON.stringify(long))
  await shot('5-fala-longa-320')
  assert.deepEqual(errors, [])
  await browser.close()
  console.log('chegada completa:', name)
}
