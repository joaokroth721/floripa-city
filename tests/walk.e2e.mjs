// Joga a primeira caminhada inteira no navegador, do Mercado ao endereço na Rua Trajano, no PC (teclado) e no celular (toque).
// Uso: npm run build && npm run test:e2e
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { Walls } from '../src/collision.ts'
import { PERSONAGENS } from '../src/missoes/personagens.ts'
import { wholeCity } from './cidade.ts'
import { holdable, ouvir, photo } from './foto.mjs'
import { jogo } from './servidor.mjs'
const { chromium, devices } = createRequire(import.meta.url)('playwright')

const page_url = jogo
mkdirSync('test-output', { recursive: true })

/** O caminho mais curto a pé, em passos de 1 m, longe de parede, árvore e do que há na calçada. */
const city = wholeCity(), walls = new Walls(city.buildings.flatMap((b) => b.c ?? [b.p]))
const things = [...city.trees, ...city.royal, ...city.globes, ...city.shade, ...city.tents, ...city.taxis, ...Object.values(city.orla).flat(), ...Object.values(city.objetos).flat()]
function path(from, to) {
  const start = from.map(Math.round), came = new Map([[start.join(), null]])
  for (let queue = [start]; queue.length;) {
    const [x, y] = queue.shift()
    if (Math.hypot(x - to[0], y - to[1]) < 1.5) {
      const steps = []
      for (let p = [x, y]; p; p = came.get(p.join())) steps.unshift(p)
      return steps
    }
    for (const next of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (came.has(next.join()) || walls.clearance(...next, 2) < 1.2 || things.some((t) => Math.hypot(t[0] - next[0], t[1] - next[1]) < 1.6)) continue
      came.set(next.join(), [x, y])
      queue.push(next)
    }
  }
  throw new Error('sem caminho')
}
const route = path(city.route[0], PERSONAGENS.duda.at)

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
    await ouvir(page)
    await hold(page, context)
    // Só a direção do olhar é automática; o movimento vem dos controles de verdade.
    await page.evaluate((route) => {
      const { player, input, mission } = window.__game
      const steer = () => {
        if (mission.phone || mission.target.id === 'duda') return
        const near = route.reduce((best, p, i) =>
          Math.hypot(p[0] - player.x, p[1] - player.y) < Math.hypot(route[best][0] - player.x, route[best][1] - player.y) ? i : best, 0)
        const to = route[Math.min(near + 4, route.length - 1)]
        input.yaw = Math.atan2(to[0] - player.x, to[1] - player.y)
        requestAnimationFrame(steer)
      }
      steer()
    }, route)
    await page.waitForTimeout(9000)
    await shot('2-meio')
    await page.waitForFunction(() => window.__game.mission.target?.id === 'duda', null, { timeout: 150000 })
    await shot('3-chegada')
    assert.match(await page.textContent('#toast'), /Tem uma moça/)
    const info = await page.evaluate(() => {
      const { render } = window.__game.renderer.info
      return { triangulos: render.triangles, desenhos: render.calls, larguraOk: document.documentElement.scrollWidth <= innerWidth }
    })
    assert.deepEqual(errors, [])
    assert.ok(info.larguraOk)
    console.log(name, 'chegou à Rua Trajano', info)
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
