// O arquivo único abre direto do disco, sem servidor nem rede.
// Uso: npm run build:unico && node tests/unico.e2e.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 480, height: 270 } }), errors = [], asked = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
page.on('request', (r) => !/^(data|blob):/.test(r.url()) && asked.push(r.url()))
await page.goto(new URL('../dist-unico/index.html', import.meta.url).href)
await page.waitForFunction(() => window.__game?.renderer.info.render.frame > 2, null, { timeout: 120000 })
await page.click('#direct')
await page.waitForFunction(() => window.__game.city.info().montados > 3, null, { timeout: 60000 })
assert.deepEqual(errors, [])
assert.equal(asked.length, 1, asked.join())
await browser.close()
console.log('arquivo único ok')
