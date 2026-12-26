// Missão das entregas, depois da chegada (que tem o roteiro dela em chegada.e2e.mjs), no navegador, no PC e no celular. Uso: npm run build && node tests/mission.e2e.mjs
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { chegar, holdable, photo } from './foto.mjs'
import { jogo } from './servidor.mjs'
const { chromium, devices } = createRequire(import.meta.url)('playwright')

mkdirSync('test-output/mission', { recursive: true })
const { defaultBrowserType: _, ...phone } = devices['Pixel 7']
for (const [name, options] of [['pc', { viewport: { width: 480, height: 270 } }], ['celular', { ...phone, deviceScaleFactor: 1 }]]) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage(options), errors = []
  await holdable(page)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  const shot = (step) => photo(page, `test-output/mission/${name}-${step}.png`)
  // Com o mouse preso, o navegador sem tela acumula quadros até travar; só menu.e2e.mjs testa isso.
  await page.addInitScript(() => { Element.prototype.requestPointerLock = undefined })
  await page.goto(jogo)
  await page.waitForFunction(() => window.__game?.renderer.info.render.frame > 1)
  await page.click('#direct')
  await chegar(page)
  const people = await page.evaluate(() => window.__game.mission.contacts.map((c) => c.id).filter((id) => ['nilo', 'zenaide', 'didi', 'marlene'].includes(id)))
  for (const [i, who] of [...people, people[0]].entries()) {
    await page.evaluate((id) => {
      const { mission, player, input } = window.__game, c = mission.contacts.find((p) => p.id === id)
      player.x = c.at[0] + Math.sin(c.facing) * 2
      player.y = c.at[1] + Math.cos(c.facing) * 2
      input.yaw = c.facing + Math.PI + 0.5
    }, who)
    // O botão pode ainda ser o da pessoa de antes: espera a tela alcançar o novo lugar.
    const frame = await page.evaluate(() => window.__game.renderer.info.render.frame)
    await page.waitForFunction((n) => window.__game.renderer.info.render.frame > n + 2 && document.getElementById('action-label').textContent === 'Conversar', frame)
    await (name === 'pc' ? page.keyboard.press('KeyE') : page.tap('#action'))
    await page.waitForSelector('#talk:not([hidden])')
    await page.waitForTimeout(400)
    await shot(`${i}-${who}`)
    assert.equal(await page.evaluate(() => window.__game.input.enabled), false, 'anda durante a conversa')
    if (i === people.length) {
      // Na primeira vez, o apelido e o caminho até o Tainha: cinco falas, de duas pessoas.
      const falas = []
      for (let n = 0; n < 7 && await page.isVisible('#talk'); n++) {
        falas.push(await page.textContent('#talk-who') + ': ' + await page.textContent('#talk-text'))
        if (n === 2) await shot('apelido')
        await (name === 'pc' ? page.keyboard.press('KeyE') : page.tap('#talk-next'))
      }
      assert.match(falas.join(' / '), /^Seu Nilo: Tudo entregue em \d:\d\d!.* \/ Davi: De Lages.* \/ Seu Nilo: .*Vais ser o Serrano\. \/ Davi: O senhor sabe .* \/ Seu Nilo: Fala com o Tainha, no ponto de táxi\. .*$/)
    }
    for (let n = 0; n < 5 && await page.isVisible('#talk'); n++) await (name === 'pc' ? page.keyboard.press('KeyE') : page.tap('#talk-next'))
    assert.ok(await page.evaluate(() => window.__game.input.enabled && !window.__game.menu.isOpen), 'controles não voltaram')
    if (i === 0) {
      await page.waitForSelector('#countdown:not([hidden])')
      await shot('relogio')
    }
  }
  assert.equal(await page.evaluate(() => window.__game.mission.runs[1].state), 'feita')
  await page.waitForFunction(() => /^Fale com o Tainha, no ponto de táxi da Avenida Paulo Fontes \(\d+ m\)$/.test(document.getElementById('goal').textContent))
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('floripa-city:jogo')).partes.missoes.recordes.entregas > 0)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  assert.deepEqual(errors, [])
  await browser.close()
  console.log('missão completa:', name)
}
