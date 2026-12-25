// Chuva, materiais e física da rua no navegador, no PC e no celular. Uso: npm run build && node tests/street.e2e.mjs
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { holdable, photo, ouvir } from './foto.mjs'
import { jogo } from './servidor.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')

mkdirSync('test-output/street', { recursive: true })
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
for (const [name, options, quality, dry, wet] of [
  ['pc', { viewport: { width: 480, height: 270 } }, 'alta', 'dry', 'mirror'],
  ['celular', { viewport: { width: 480, height: 270 }, hasTouch: true, isMobile: true }, 'baixa', 'plain', 'plain'],
]) {
  const page = await browser.newPage(options), errors = []
  await holdable(page)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.addInitScript((quality) => localStorage.setItem('floripa-city:opcoes', JSON.stringify({ quality, weather: 'sol' })), quality)
  await page.goto(jogo)
  await page.waitForFunction(() => window.__game?.renderer.info.render.frame > 1)
  // O teste dá os passos: o resultado não depende da velocidade da máquina.
  await page.evaluate(() => window.__game.renderer.setAnimationLoop(null))
  await page.click('#direct')
  await page.evaluate(() => window.__game.tick(0.01)) // os quadros estão parados
  await ouvir(page)

  const jump = await page.evaluate(() => {
    const { street, player, input, tick, show, draw } = window.__game, seat = street.items.find((i) => i.kind.tall === 0.47)
    const intent = { x: 0, y: 1, run: false, jump: false }
    input.read = () => intent
    // De frente para o assento, com o encosto do outro lado.
    const a = Math.atan2(-Math.sin(seat.angle), Math.cos(seat.angle)), from = [seat.x - Math.sin(a) * 1.6, seat.y - Math.cos(a) * 1.6]
    ;[player.x, player.y] = from
    input.yaw = player.heading = a
    for (let i = 0; i < 60; i++) tick(1 / 30)
    const blocked = Math.hypot(player.x - from[0], player.y - from[1])
    ;[player.x, player.y] = from
    let top = 0
    for (let i = 0; i < 60; i++) {
      const left = Math.hypot(seat.x - player.x, seat.y - player.y)
      intent.jump = left < 1.35 && top === 0
      intent.y = left < 0.12 || top ? 0 : 1
      tick(1 / 30)
      if (player.grounded && player.height > 0) top = player.height
    }
    show(1 / 30)
    draw()
    return { blocked, top, end: player.height }
  })
  assert.ok(jump.blocked < 1.6, `atravessou o banco: ${JSON.stringify(jump)}`)
  assert.equal(jump.top, 0.47)
  assert.equal(jump.end, 0.47)
  await photo(page, `test-output/street/${name}-banco.png`)

  const crates = await page.evaluate(() => {
    const { crates, player, input, tick, show, draw } = window.__game, { x, z } = crates.group.position
    input.read = () => ({ x: 0, y: 1, run: false, jump: false })
    Object.assign(player, { x: x - 2.5 * Math.sin(2.1), y: -z - 2.5 * Math.cos(2.1), height: 0 })
    input.yaw = player.heading = 2.1
    for (let i = 0; i < 45; i++) tick(1 / 30)
    show(1 / 30)
    draw()
    return crates.oranges.count
  })
  assert.equal(crates, 120)
  await photo(page, `test-output/street/${name}-laranjas.png`)

  const rain = await page.evaluate(() => {
    const { weather, surfaces, tick, show, draw } = window.__game, before = surfaces.current
    weather.mode = 'chuva'
    for (let i = 0; i < 400; i++) tick(0.05)
    show(1 / 30)
    draw()
    const during = [surfaces.current, weather.rain, weather.wet]
    weather.mode = 'sol'
    for (let i = 0; i < 1200; i++) tick(0.05)
    show(1 / 30)
    draw()
    return { before, during, after: surfaces.current }
  })
  assert.deepEqual(rain, { before: dry, during: [wet, 1, 1], after: dry })
  assert.deepEqual(errors, [])
  console.log(name, 'rua, laranjas e chuva em ordem', jump)
  await page.close()
}
await browser.close()
