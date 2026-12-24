// Sobe a escadaria da Catedral e a Ponte Hercílio Luz a pé pela cabeceira da ilha e volta, no PC e no celular.
// Uso: npm run build && node tests/bridge.e2e.mjs
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { holdable, photo } from './foto.mjs'
const { chromium, devices } = createRequire(import.meta.url)('playwright')

mkdirSync('test-output', { recursive: true })
const { defaultBrowserType: _, ...phone } = devices['Pixel 7']

for (const [name, options] of [['pc', { viewport: { width: 480, height: 270 } }], ['celular', phone]]) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage(options), errors = []
  await holdable(page)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  await page.waitForFunction(() => window.__game?.renderer.info.render.frame > 1)
  await page.click('#direct')
  // Só a posição inicial e o olhar são escolhidos; o caminho é andado com as teclas de verdade.
  const face = (side) => page.evaluate((toward) => {
    const { deck, input } = window.__game, [a, b] = [deck.at(0, 0), deck.at(toward, 0)]
    input.yaw = Math.atan2(b[0] - a[0], b[1] - a[1])
    input.lastLook = Infinity
  }, side)
  // Primeiro, a escadaria da Catedral: sobe-se até a porta.
  await page.evaluate(() => {
    const { player, input } = window.__game
    ;[player.x, player.y] = [52.4, 360.6]
    input.yaw = Math.atan2(0.41, 0.912)
    input.lastLook = Infinity
  })
  await page.keyboard.down('KeyW')
  await page.waitForFunction(() => { const { player, ground, height } = window.__game; return ground(player.x, player.y) - height(player.x, player.y) > 1.5 && player.body.position.y > ground(player.x, player.y) }, null, { timeout: 60000 })
  await page.waitForFunction(() => window.__game.player.floor > window.__game.height(53.4, 362.8) + 2.35, null, { timeout: 60000 })
  await page.keyboard.up('KeyW')
  await page.evaluate(() => { const { deck, player } = window.__game; [player.x, player.y] = deck.at(-4, 0) })
  await face(1)
  await page.keyboard.down('ShiftLeft')
  await page.keyboard.down('KeyW')
  await page.waitForFunction(() => window.__game.player.floor > window.__game.deck.floor(...window.__game.deck.at(0, 0)) + 1.5, null, { timeout: 60000 })
  const up = await page.evaluate(() => {
    const { player, camera } = window.__game
    return { floor: player.floor, body: player.body.position.y, camera: camera.position.y }
  })
  assert.ok(Math.abs(up.body - up.floor) < 0.8 && up.camera > up.floor, JSON.stringify(up))
  await page.waitForFunction(() => document.getElementById('street').textContent === 'Ponte Hercílio Luz')
  await photo(page, `test-output/ponte-${name}.png`)
  // Na outra ponta, depois da curva, o mapa acaba sem queda.
  await page.evaluate(() => { const { deck, player } = window.__game; player.floor = 30; [player.x, player.y] = deck.hold(...deck.at(5000, 0)).at })
  await page.waitForFunction(() => document.getElementById('toast').textContent.startsWith('Por enquanto'))
  assert.equal(await page.evaluate(() => window.__game.player.floor), 30)
  // E dá para descer de volta à rua.
  await page.evaluate(() => { const { deck, player } = window.__game; [player.x, player.y] = deck.at(8, 0) })
  await face(-1)
  await page.waitForFunction(() => !window.__game.player.aloft && Math.abs(window.__game.player.floor - window.__game.ground(window.__game.player.x, window.__game.player.y)) < 0.01, null, { timeout: 60000 })
  assert.deepEqual(errors, [])
  await browser.close()
  console.log('ponte ok:', name)
}
