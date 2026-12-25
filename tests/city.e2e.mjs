// A cidade em quadrados no navegador: o que está perto fica pronto, o que ficou longe sai e a memória não cresce.
// Uso: npm run build && node tests/city.e2e.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { ouvir } from './foto.mjs'
import { jogo } from './servidor.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
for (const [name, options] of Object.entries({ pc: { viewport: { width: 640, height: 360 } }, celular: { viewport: { width: 390, height: 700 }, hasTouch: true, isMobile: true } })) {
  const page = await browser.newPage(options), errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.addInitScript(() => {
    Element.prototype.requestPointerLock = undefined
    localStorage.setItem('floripa-city:opcoes', JSON.stringify({ quality: 'media', weather: 'sol' }))
  })
  await page.goto(jogo)
  await page.waitForFunction(() => window.__game?.renderer.info.render.frame > 1)
  await page.click('#direct')
  await ouvir(page)
  // Com os quadrados baixados, quem aparece em um lugar já encontra paredes, antes mesmo do primeiro quadro.
  const visits = await page.evaluate(async () => {
    const g = window.__game, out = []
    g.renderer.setAnimationLoop(null)
    let now = 1e7
    const visit = async (x, y) => {
      Object.assign(g.player, { x, y })
      while (g.stream(now += 1000), g.city.info().faltam) await new Promise((done) => setTimeout(done, 10))
      g.tick(0.016)
      const solid = g.walls.near(x, y, 38).length
      g.stream(now += 1000)
      while (g.city.busy) g.city.work(50)
      g.show(0.016)
      g.draw()
      const { montados, total, fila } = g.city.info()
      out.push({ solid, montados, total, fila, geometrias: g.renderer.info.memory.geometries, pecas: g.street.present.length, acabamentos: g.surfaces.floors.length })
    }
    const round = [[-313, 361], [300, 500], [-420, 1440], [-900, 900], [-313, 361]]
    for (const [x, y] of [...round, ...round]) await visit(x, y)
    return out
  })
  for (const v of visits) {
    assert.ok(v.solid > 0, 'chegou a um lugar sem paredes')
    assert.ok(v.montados > 1 && v.montados < v.total / 2 && v.fila === 0, JSON.stringify(v))
  }
  // A segunda volta termina como a primeira: nada ficou para trás.
  const [once, twice] = [visits[4], visits[9]]
  assert.deepEqual({ ...once, geometrias: 0 }, { ...twice, geometrias: 0 })
  assert.ok(twice.geometrias <= once.geometrias + 5, `geometrias: ${once.geometrias} e depois ${twice.geometrias}`)
  assert.deepEqual(errors, [])
  console.log(name, 'cidade em quadrados ok', JSON.stringify(twice))
  await page.close()
}
await browser.close()
