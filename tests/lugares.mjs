// Fotografa lugares da cidade, também em cima de pontes. Uso: npm run build && node tests/lugares.mjs [pasta] nome=x,y,rumo,câmera[,piso] ...
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { ouvir } from './foto.mjs'
import { jogo } from './servidor.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')

const [folder, ...spots] = process.argv.slice(2)
mkdirSync(folder, { recursive: true })
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 960, height: 540 } })
page.on('pageerror', (e) => console.log('ERRO', e.message))
page.on('console', (m) => m.type() === 'error' && console.log('ERRO', m.text()))
page.setDefaultTimeout(120000)
await page.goto(jogo)
await page.waitForFunction(() => window.__game?.renderer.info.render.frame > 1)
await page.evaluate(() => document.getElementById('direct').click())
await ouvir(page)
for (const spot of spots) {
  const [name, at] = spot.split('='), [x, y, way, pitch, floor] = at.split(',').map(Number)
  await page.evaluate(([x, y, way, pitch, floor]) => {
    const { player, input, ground, height } = window.__game
    Object.assign(player, { x, y, floor: Number.isFinite(floor) ? floor : ground(x, y, height(x, y)), heading: (way * Math.PI) / 180 })
    input.yaw = (way * Math.PI) / 180
    input.pitch = pitch
    input.lastLook = Infinity
  }, [x, y, way, pitch, floor])
  await page.waitForTimeout(5000)
  const at2 = await page.evaluate(() => { const { player } = window.__game; return [player.x, player.y, player.floor, player.on?.id].join(' ') })
  await page.screenshot({ path: `${folder}/${name}.jpg`, type: 'jpeg', quality: 80, timeout: 90000 })
  console.log(name, at2)
}
await browser.close()
