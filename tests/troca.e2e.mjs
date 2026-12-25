// A troca entre a versão completa e a leve de um quadrado: em pontilhado, sem salto, e sem deixar nada para trás.
// Uso: npm run build && node tests/troca.e2e.mjs (as fotos ficam em test-output/troca-*.png)
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { holdable, photo } from './foto.mjs'
import { jogo } from './servidor.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')

mkdirSync('test-output', { recursive: true })
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 960, height: 540 } }), errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
await holdable(page)
await page.addInitScript(() => {
  Element.prototype.requestPointerLock = undefined
  localStorage.setItem('floripa-city:opcoes', JSON.stringify({ quality: 'media', weather: 'sol' }))
})
await page.goto(jogo)
await page.waitForFunction(() => window.__game?.renderer.info.render.frame > 1, null, { timeout: 120000 })
await page.click('#play')
/** Diferença média de cor em relação à foto anterior guardada, de 0 a 255. */
const compare = (name) => page.evaluate((name) => {
  const g = window.__game, gl = g.renderer.getContext(), { drawingBufferWidth: w, drawingBufferHeight: h } = gl, now = new Uint8Array(w * h * 4)
  g.draw()
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, now)
  const shots = window.__shots ??= {}, out = Object.fromEntries(Object.entries(shots).map(([k, old]) => [k, now.reduce((s, v, i) => s + Math.abs(v - old[i]), 0) / now.length]))
  shots[name] = now
  return { ...out, geometrias: g.renderer.info.memory.geometries, ...g.city.info() }
}, name)

const key = await page.evaluate(async () => {
  const g = window.__game
  g.renderer.setAnimationLoop(null)
  while (g.flight() < 16) g.tick(0.05)
  for (let now = performance.now() + 1e6; ; now += 300) {
    g.stream(now)
    if (!g.city.busy && !g.city.info().faltam) break
    await new Promise((done) => setTimeout(done, 10))
  }
  g.show(0.016)
  g.draw()
  // O quadrado com mais prédios entre os montados que estão no meio da tela.
  const seen = [...g.city.tiles.keys()].filter((k) => {
    const [i, j] = k.split('_').map(Number), p = g.camera.position.clone().set(i * 240 + 120, 10, -j * 240 - 120).project(g.camera)
    return p.z < 1 && Math.abs(p.x) < 0.7 && Math.abs(p.y) < 0.95
  })
  const homes = (k) => g.city.far.find(1, k)?.tiles.get(k)?.[0]?.n ?? 0
  return seen.sort((a, b) => homes(b) - homes(a))[0]
})
const full = await compare('completa')
await photo(page, 'test-output/troca-1-completa.png')
await page.evaluate((key) => {
  const g = window.__game
  g.city.far.update(5e6)
  g.city.release(key)
  g.city.far.update(5e6 + 200)
}, key)
const half = await compare('meio')
assert.equal(half.trocas, 1)
await photo(page, 'test-output/troca-2-meio.png')
await page.evaluate(async () => {
  const g = window.__game
  await new Promise((done) => setTimeout(done, 500))
  g.city.far.update(5e6 + 500)
  g.city.leaving = g.city.leaving.filter(({ tile }) => { g.city.group.remove(tile.group); g.city.discard(tile) })
  g.city.far.update(5e6 + 500)
})
const light = await compare('leve')
await photo(page, 'test-output/troca-3-leve.png')
console.log(key, 'mudança de cor da completa para a leve:', light.completa.toFixed(3), 'e no meio da troca:', half.completa.toFixed(3))
assert.equal(light.trocas, 0)
assert.ok(half.completa > 0.003 && half.completa < light.completa, 'no meio da troca ainda se vê parte da versão completa')
assert.ok(light.completa < 12, `a troca muda demais a cena: ${light.completa}`)
// De volta ao completo: a leve some em pontilhado, e a cena é a do começo.
await page.evaluate(async () => {
  const g = window.__game
  for (let now = performance.now() + 9e6; ; now += 300) {
    g.stream(now)
    if (!g.city.busy) break
    await new Promise((done) => setTimeout(done, 10))
  }
  g.show(0)
})
const again = await compare('de novo')
assert.ok(again.completa < 1 && again.trocas === 0, `a volta não devolveu a cena: ${again.completa}`)
assert.ok(again.geometrias <= full.geometrias + 3, `geometrias: ${full.geometrias} e depois ${again.geometrias}`)
assert.deepEqual(errors, [])
await browser.close()
console.log('troca de versão ok')
