// Pessoas, trânsito e direção no navegador. Uso: npm run build && node tests/life.e2e.mjs
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { holdable, photo, ouvir } from './foto.mjs'
import { jogo } from './servidor.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')

mkdirSync('test-output/life', { recursive: true })
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 560, height: 315 } })
await holdable(page)
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
const shot = (name) => photo(page, `test-output/life/${name}.png`)
const car = () => page.evaluate(() => { const c = window.__game.life.driving; return c && { x: c.x, y: c.y, v: c.speed } })
// Com o mouse preso, o navegador sem tela acumula quadros até travar; só menu.e2e.mjs testa isso.
await page.addInitScript(() => { Element.prototype.requestPointerLock = undefined })
await page.goto(jogo)
await page.waitForFunction(() => window.__game?.renderer.info.render.frame > 1)
await page.click('#direct')
await ouvir(page)
await page.waitForTimeout(2500)
await page.waitForFunction(() => window.__game.life.parked.length)
await shot('1-rua')

// Vai para o lado de um carro estacionado, com o olhar na direção dele.
await page.evaluate(() => {
  const { life, player, input } = window.__game, c = life.parked.filter((v) => v.length < 5).sort((a, b) => Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y))[0]
  player.x = c.x - Math.cos(c.heading) * 1.8
  player.y = c.y + Math.sin(c.heading) * 1.8
  input.yaw = c.heading
})
await page.waitForSelector('#action:not([hidden])')
await shot('2-perto-do-carro')
await page.keyboard.press('KeyE')
const from = await car()
assert.ok(from, 'não entrou no carro')
await page.keyboard.down('KeyW')
await page.waitForFunction((a) => { const c = window.__game.life.driving; return Math.hypot(c.x - a.x, c.y - a.y) > 7 }, from, { timeout: 30000 })
await shot('3-dirigindo')
await page.evaluate(() => {
  window.__game.life.driving.speed = 9
  dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' }))
})
assert.ok(await car(), 'desceu com o carro correndo')
await page.keyboard.up('KeyW')
await page.keyboard.down('KeyS')
await page.waitForFunction(() => window.__game.life.driving.speed < 1)
await page.keyboard.up('KeyS')
await page.waitForFunction(() => Math.abs(window.__game.life.driving.speed) < 1)
await page.keyboard.press('KeyE')
assert.equal(await car(), null)
assert.ok(await page.evaluate(() => window.__game.player.body.visible))

const info = await page.evaluate(() => {
  const { render } = window.__game.renderer.info
  return { triangulos: render.triangles, desenhos: render.calls }
})
assert.deepEqual(errors, [])
await browser.close()
console.log('pessoas, trânsito e direção ok', info)
