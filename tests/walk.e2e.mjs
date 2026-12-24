// Joga o percurso inteiro no navegador, no PC (teclado) e no celular (toque).
// Uso: npm run build && npm run test:e2e
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { holdable, photo } from './foto.mjs'
const { chromium, devices } = createRequire(import.meta.url)('playwright')

const page_url = new URL('../dist/index.html', import.meta.url).href
mkdirSync('test-output', { recursive: true })

async function play(name, options, hold) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  try {
    const context = await browser.newContext(options)
    await holdable(context)
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    const shot = (step) => photo(page, `test-output/${name}-${step}.png`)
    // Com o mouse preso, o navegador sem tela acumula quadros até travar; só menu.e2e.mjs testa isso.
    await page.addInitScript(() => { Element.prototype.requestPointerLock = undefined })
    await page.goto(page_url)
    await page.waitForFunction(() => window.__game?.renderer.info.render.frame > 2)
    await shot('1-inicio')
    await page.click('#direct')
    await hold(page, context)
    // Só a direção do olhar é automática; o movimento vem dos controles de verdade.
    await page.evaluate(() => {
      const { player, input, map, isDone } = window.__game
      const steer = () => {
        if (isDone()) return
        const near = map.route.reduce((best, p, i) =>
          Math.hypot(p[0] - player.x, p[1] - player.y) < Math.hypot(map.route[best][0] - player.x, map.route[best][1] - player.y) ? i : best, 0)
        const to = map.route[Math.min(near + 2, map.route.length - 1)]
        input.yaw = Math.atan2(to[0] - player.x, to[1] - player.y)
        requestAnimationFrame(steer)
      }
      steer()
    })
    await page.waitForTimeout(9000)
    await shot('2-meio')
    await page.waitForFunction(() => window.__game.isDone(), null, { timeout: 150000 })
    await shot('3-chegada')
    const info = await page.evaluate(() => {
      const { render } = window.__game.renderer.info
      return { triangulos: render.triangles, desenhos: render.calls, larguraOk: document.documentElement.scrollWidth <= innerWidth }
    })
    assert.deepEqual(errors, [])
    assert.ok(info.larguraOk)
    console.log(name, 'chegou à Alfândega', info)
  } finally { await browser.close() }
}

const { defaultBrowserType: _, ...phone } = devices['Pixel 7']
const runs = await Promise.allSettled([
  play('pc', { viewport: { width: 480, height: 270 } }, async (page) => {
    await page.keyboard.down('ShiftLeft')
    await page.keyboard.down('KeyW')
  }),
  play('celular', phone, async (page, context) => {
    await page.tap('#run')
    const cdp = await context.newCDPSession(page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 90, y: 600 }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 90, y: 530 }] })
  }),
])
for (const run of runs) if (run.status === 'rejected') { console.error(run.reason); process.exitCode = 1 }
