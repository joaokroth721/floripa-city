// O arquivo único abre direto do disco, sem servidor nem rede.
// Uso: npm run build && node tests/disco.e2e.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { holdable, ouvir } from './foto.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 480, height: 270 } }), errors = [], asked = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
page.on('request', (r) => !/^(data|blob):/.test(r.url()) && asked.push(r.url()))
await holdable(page)
await page.addInitScript(() => {
  Element.prototype.requestPointerLock = undefined
  localStorage.setItem('floripa-city:opcoes', JSON.stringify({ quality: 'baixa', weather: 'sol' }))
})
await page.goto(new URL('../dist/index.html', import.meta.url).href)
await page.waitForFunction(() => window.__game?.renderer.info.render.frame > 2, null, { timeout: 120000 })
await page.click('#direct')
await ouvir(page)
await page.waitForFunction(() => window.__game.city.info().montados > 3, null, { timeout: 60000 })
assert.deepEqual(errors, [])
assert.equal(asked.length, 1, asked.join())
await page.close()

// Dentro de uma moldura que só permite scripts, como a do site publicado, e sem busca nenhuma: a política a proíbe.
const framed = await browser.newPage({ viewport: { width: 480, height: 270 } }), broken = []
framed.on('pageerror', (e) => broken.push(e.message))
await holdable(framed)
await framed.route('http://jogo.teste/**', (route) => route.request().url().endsWith('/jogo.html')
  ? route.fulfill({ path: 'dist/index.html', contentType: 'text/html', headers: { 'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:" } })
  : route.fulfill({ contentType: 'text/html', body: '<body style="margin:0"><iframe sandbox="allow-scripts" src="jogo.html" style="border:0;width:100vw;height:100vh"></iframe>' }))
await framed.goto('http://jogo.teste/')
const inner = framed.frames().find((f) => f !== framed.mainFrame())
await inner.waitForFunction(() => window.__game?.renderer.info.render.frame > 2, null, { timeout: 120000 })
await inner.waitForFunction(() => window.__game.city.info().montados > 0, null, { timeout: 60000 })
assert.deepEqual(broken, [])
await browser.close()
console.log('arquivo único ok, do disco e dentro da moldura sem rede')
