// Abertura no navegador: assistir até o fim, pular e preferência por menos movimento.
// Uso: npm run build && node tests/opening.e2e.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { jogo } from './servidor.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
async function open(options = {}) {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 }, ...options })
  page.errors = []
  page.on('pageerror', (e) => page.errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && page.errors.push(m.text()))
  // Com o mouse preso, o navegador sem tela acumula quadros até travar; só menu.e2e.mjs testa isso.
  await page.addInitScript(() => { Element.prototype.requestPointerLock = undefined })
  await page.goto(jogo)
  await page.waitForFunction(() => window.__game?.renderer.info.render.frame > 1)
  return page
}
const stage = (page) => page.evaluate(() => window.__game.stage())

let page = await open()
assert.equal(await stage(page), 'menu')
await page.keyboard.press('KeyW')
await page.click('#play')
assert.equal(await stage(page), 'opening')
// Mede a distância da câmera a quem joga no instante em que o controle é entregue.
const handoff = await page.evaluate(() => new Promise((done) => {
  const { camera, player, stage } = window.__game
  const look = () => stage() === 'playing'
    ? done(Math.hypot(camera.position.x - player.x, -camera.position.z - player.y, camera.position.y - 1.5))
    : requestAnimationFrame(look)
  look()
}))
assert.ok(handoff < 7, `câmera a ${handoff} m na passagem`)
// O áudio do Caio abre assim que há controle, e uma tecla basta.
await page.waitForSelector('#talk:not([hidden])')
assert.equal(await page.textContent('#talk-who'), 'Caio (áudio)')
await page.keyboard.press('KeyE')
assert.ok(await page.isHidden('#talk'))
const before = await page.evaluate(() => window.__game.player.y)
await page.keyboard.down('KeyW')
await page.waitForFunction((y) => Math.abs(window.__game.player.y - y) > 1, before)
assert.deepEqual(page.errors, [])
await page.close()

page = await open()
await page.click('#play')
await page.keyboard.press('Space')
assert.equal(await stage(page), 'playing')
assert.ok(await page.isHidden('#skip'))
// O espaço que pulou a abertura, ainda apertado, não passa o áudio junto.
await page.waitForSelector('#talk:not([hidden])')
await page.keyboard.down('Space')
await page.keyboard.up('Space')
assert.ok(await page.isHidden('#talk'), 'um toque passa a fala')
await page.close()

page = await open()
await page.click('#play')
await page.keyboard.down('Space')
await page.waitForSelector('#talk:not([hidden])')
await page.keyboard.down('Space') // repetição de tecla presa
await page.keyboard.up('Space')
assert.ok(await page.isVisible('#talk'))
await page.close()

page = await open({ reducedMotion: 'reduce' })
await page.click('#play')
assert.equal(await stage(page), 'playing')
await browser.close()
console.log('abertura ok: passagem com a câmera a', handoff.toFixed(1), 'm; pular e menos movimento ok')
