// Mapa da tela em ladrilhos: sem emendas em zoom quebrado, com memória limitada e sem travar ao abrir.
// Uso: npm run build && node tests/map.e2e.mjs
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { ouvir } from './foto.mjs'
import { jogo } from './servidor.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')

mkdirSync('test-output/map', { recursive: true })
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
for (const [name, options] of Object.entries({
  pc: { viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 },
  celular: { viewport: { width: 390, height: 780 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true },
})) {
  const page = await browser.newPage(options), errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.addInitScript(() => {
    Element.prototype.requestPointerLock = undefined
    localStorage.setItem('floripa-city:opcoes', JSON.stringify({ quality: 'baixa', weather: 'sol' }))
  })
  await page.goto(jogo)
  await page.waitForFunction(() => window.__game?.renderer.info.render.frame > 1)
  await page.evaluate(() => {
    const { chart } = window.__game.hud, read = chart.read
    window.__reads = []
    chart.read = (key) => { window.__reads.push(key); return read(key) }
  })
  await page.click('#direct')
  await ouvir(page)
  await page.evaluate(() => document.querySelector('#radar').click())
  // Aberto, o mapa se completa sozinho, com o jogo parado.
  await page.waitForFunction(() => { const { lidos, total } = window.__game.hud.chart.info(); return lidos === total }, null, { timeout: 120000 })
  await page.waitForTimeout(300)
  await page.screenshot({ path: `test-output/map/${name}.png` })
  const reads = await page.evaluate(() => window.__reads)
  assert.equal(new Set(reads).size, reads.length, 'um arquivo foi lido duas vezes')

  const result = await page.evaluate(() => {
    const { hud: { chart }, bigmap } = window.__game
    const finish = () => { while (chart.step() !== null); }
    const canvas = document.createElement('canvas'), c = canvas.getContext('2d', { willReadFrequently: true })
    const whole = document.createElement('canvas'), w = whole.getContext('2d', { willReadFrequently: true })
    canvas.width = whole.width = 700
    canvas.height = whole.height = 700
    // Referência: os mesmos ladrilhos juntos em uma imagem só, ampliada de uma vez.
    const joined = document.createElement('canvas'), j = joined.getContext('2d')
    joined.width = joined.height = 360 * 6
    const out = []
    for (const density of [1.01, 1.37, 1.5, 2.13, 3.2, 4.777, 9.99]) for (const [mx, my] of [[0, 480], [-240.3, 719.6], [240.17, 239.9]]) {
      const left = 350.3 - mx * density, top = 350.7 + my * density
      chart.draw(c, density, left, top)
      finish()
      chart.draw(c, density, left, top)
      if (chart.info().reduzido) throw new Error('era para usar ladrilhos')
      const i0 = Math.floor(mx / 240) - 3, j1 = Math.floor(my / 240) + 3
      j.fillStyle = '#4d8fa3'
      j.fillRect(0, 0, joined.width, joined.height)
      for (const key of chart.want) {
        const [i, k] = key.split('_').map(Number)
        j.drawImage(chart.tiles.peek(key).canvas, 8, 8, 360, 360, (i - i0) * 360, (j1 - k - 1) * 360, 360, 360)
      }
      const z = density / 1.5
      w.fillStyle = '#4d8fa3'
      w.fillRect(0, 0, 700, 700)
      w.imageSmoothingQuality = 'high'
      w.drawImage(joined, left + i0 * 240 * density, top - j1 * 240 * density, joined.width * z, joined.height * z)
      const a = c.getImageData(0, 0, 700, 700).data, b = w.getImageData(0, 0, 700, 700).data
      // Junto das divisas (até 3 pixels) e no resto do mapa, onde só pesa o arredondamento da redução.
      let seam = 0, rest = 0
      const near = (v, zero) => { const d = Math.abs(v - zero) % (240 * density); return Math.min(d, 240 * density - d) < 3 }
      for (let n = 0; n < a.length; n++) {
        const d = Math.abs(a[n] - b[n]), pixel = n >> 2
        if (near(pixel % 700, left) || near(Math.floor(pixel / 700), top)) seam = Math.max(seam, d)
        else rest = Math.max(rest, d)
      }
      out.push({ density, mx, seam, rest })
    }
    // Passeio pela cidade inteira: o limite de memória vale o tempo todo.
    let most = 0, megabytes = 0
    for (let x = -1300; x < 800; x += 170) for (let y = -100; y < 1700; y += 170) {
      chart.patch([x, y])
      for (let n = 0; n < 12; n++) chart.step()
      most = Math.max(most, chart.info().ladrilhos)
      megabytes = Math.max(megabytes, chart.info().megabytes)
    }
    const v = bigmap.view
    v.look([0, 700], v.minScale)
    bigmap.draw()
    finish()
    bigmap.draw()
    return { out, most, megabytes, limit: chart.info().limite, far: chart.info().reduzido }
  })
  // A suavização dos contornos varia um pouco conforme o ladrilho; uma emenda de verdade passa de 40.
  // No resto só pesa como cada versão do navegador arredonda a ampliação da referência: 3 aqui, 6 no GitHub.
  for (const { density, mx, seam, rest } of result.out)
    assert.ok(seam <= 12 && rest <= 8, `emenda à vista com ${density} pixels por metro em ${mx}: diferença de ${seam} na divisa e ${rest} no resto`)
  assert.ok(result.most <= result.limit, `${result.most} ladrilhos guardados`)
  assert.ok(result.megabytes < 38, `${result.megabytes} MB`)
  assert.ok(result.far, 'de longe usa a versão reduzida')
  await page.screenshot({ path: `test-output/map/${name}-longe.png` })
  assert.deepEqual(errors, [])
  console.log(name, 'mapa em ladrilhos ok', JSON.stringify({ emenda: Math.max(...result.out.map((v) => v.seam)), ladrilhos: result.most, MB: +result.megabytes.toFixed(1) }))
  await page.close()
}
await browser.close()
