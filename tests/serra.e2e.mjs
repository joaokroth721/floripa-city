// Desce e sobe a serra da Lagoa de carro, pelas curvas fechadas: sempre no mesmo rumo (até 1,5 m de volta na emenda da última curva), sem bater nem cair.
// Uso: npm run build && node tests/serra.e2e.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { ouvir } from './foto.mjs'
import { jogo } from './servidor.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')

const { roads } = JSON.parse(readFileSync(new URL('../src/map/malha.json', import.meta.url), 'utf8'))
const from = (x, y) => roads.find((r) => Math.hypot(r.p[0][0] - x, r.p[0][1] - y) < 4 && r.h && r.p.length > 20)
const alta = from(6749, -22), baixa = from(7280, 34)
/** A faixa da direita, de 6 em 6 metros. */
const lane = (points) => {
  const out = []
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1])
    for (let s = 0; s < l; s += 6) out.push([a[0] + ((b[0] - a[0]) * s + (b[1] - a[1]) * 2.1) / l, a[1] + ((b[1] - a[1]) * s - (b[0] - a[0]) * 2.1) / l])
  }
  return out
}
const descida = [...alta.p, ...baixa.p]
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 640, height: 360 } }), errors = []
page.on('pageerror', (e) => errors.push(e.message))
await page.goto(jogo)
await page.waitForFunction(() => window.__game?.renderer.info.render.frame > 1, null, { timeout: 120000 })
await page.evaluate(() => { window.__game.renderer.setAnimationLoop(null); document.getElementById('direct').click(); window.__game.tick(0.01) })
await ouvir(page)
for (const [name, points] of [['descida', lane(descida)], ['subida', lane([...descida].reverse())]]) {
  const run = await page.evaluate(({ points }) => {
    const g = window.__game, { life, player, input } = g, car = life.parked[0]
    let now = window.later ??= 1e7
    const load = () => { do { g.stream(window.later = now += 1000); g.city.work(50) } while (g.city.busy) }
    life.traffic.update = () => {}
    for (const c of life.traffic.cars) c.x = 1e5
    Object.assign(player, { x: points[0][0], y: points[0][1] })
    load()
    const z = g.ground(...points[0], g.height(...points[0]) + 3)
    Object.assign(car, { x: points[0][0], y: points[0][1], z, tilt: undefined, speed: 0, heading: Math.atan2(points[2][0] - points[0][0], points[2][1] - points[0][1]) })
    life.driving = car
    player.ride(car.x, car.y, car.heading, z)
    const levels = []
    let k = 0, jolt = 0, steps = 0, where = null
    for (; steps < 9000 && k < points.length; steps++) {
      const want = Math.atan2(points[k][0] - car.x, points[k][1] - car.y), turn = Math.atan2(Math.sin(want - car.heading), Math.cos(want - car.heading))
      input.read = () => ({ x: Math.max(-1, Math.min(1, turn * 3)), y: car.speed > (Math.abs(turn) > 0.25 ? 4 : 8) ? 0 : 1, run: false, jump: false })
      const was = car.z
      g.tick(1 / 30)
      if (Math.abs(car.z - was) > jolt) [jolt, where] = [Math.abs(car.z - was), [car.x, car.y, was, car.z, g.height(car.x, car.y)]]
      if (steps % 30 === 0) { levels.push(car.z); load() }
      while (k < points.length && Math.hypot(car.x - points[k][0], car.y - points[k][1]) < 5) k++
    }
    return { arrived: k === points.length, jolt, where, steps, levels, at: [car.x, car.y, car.z] }
  }, { points })
  assert.ok(run.arrived, `${name}: parou em ${run.at}`)
  const up = name === 'subida' ? 1 : -1, wrong = run.levels.slice(1).map((z, i) => (run.levels[i] - z) * up).reduce((a, b) => Math.max(a, b), 0)
  assert.ok(wrong < 1.5, `${name}: ${wrong.toFixed(1)} m no sentido errado`)
  assert.ok(run.jolt < 0.2, `${name}: tranco de ${run.jolt} m em ${run.where}`)
  assert.ok(Math.abs(run.levels.at(-1) - run.levels[0]) > 60)
  console.log(name, 'ok', Math.round(run.steps / 30), 's, de', run.levels[0].toFixed(0), 'a', run.levels.at(-1).toFixed(0), 'm')
}
assert.deepEqual(errors, [])
await browser.close()
