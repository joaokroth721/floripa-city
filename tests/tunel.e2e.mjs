// Túnel Antonieta de Barros no navegador: de carro de ponta a ponta, nos dois sentidos, câmera dentro do vão, nome e parede.
// Uso: npm run build && node tests/tunel.e2e.mjs
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { jogo } from './servidor.mjs'
import { holdable, photo, ouvir } from './foto.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')

mkdirSync('test-output/tunel', { recursive: true })
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 480, height: 270 } }), errors = []
await holdable(page)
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
// O teste dá os passos: o resultado não depende da velocidade da máquina.
await page.evaluate(() => {
  const g = window.__game
  let now = 1e7
  g.renderer.setAnimationLoop(null)
  g.input.lastLook = Infinity
  g.drive = (x, y) => { g.input.read = () => ({ x, y, run: true, jump: false }) }
  g.load = () => { g.stream(now += 1000); while (g.city.busy) g.city.work(50) }
  g.go = (x, y, yaw) => {
    Object.assign(g.player, { x, y, heading: yaw, height: 0, on: null })
    g.input.yaw = yaw
    g.input.pitch = 0.2
    // Primeiro a cidade: o piso das passagens vem com o quadrado.
    g.load()
    g.player.floor = g.ground(x, y)
    if (g.life.driving) g.life.driving.z = g.player.floor
  }
  /** Segue os pontos com o volante, ou andando; devolve o que aconteceu no caminho. */
  g.follow = (points, steps, near = 4) => {
    const { player, input, camera } = g, car = g.life.driving, out = { jolt: 0, top: -Infinity, low: Infinity, camera: Infinity, roof: Infinity, deep: 0, names: new Set(), steps: 0 }
    let k = 0, floor = player.floor
    for (; out.steps < steps && k < points.length; out.steps++) {
      const [x, y] = points[k], want = Math.atan2(x - player.x, y - player.y), turn = Math.atan2(Math.sin(want - player.heading), Math.cos(want - player.heading))
      if (car) g.drive(Math.max(-1, Math.min(1, turn * 3)), car.speed > 9 ? 0 : 1)
      else { input.yaw = want; g.drive(0, 1) }
      g.tick(1 / 30)
      out.jolt = Math.max(out.jolt, Math.abs(player.floor - floor))
      floor = player.floor
      out.top = Math.max(out.top, floor)
      out.low = Math.min(out.low, floor)
      if (out.steps % 6 === 0) {
        g.show(0.4)
        out.names.add(document.getElementById('street').textContent)
        // Folga da câmera até o teto, enquanto se está dentro.
        const roof = g.passages.ceiling(player.x, player.y, player.floor)
        if (roof < Infinity) {
          out.deep++
          out.roof = Math.min(out.roof, roof - camera.position.y)
        }
        out.camera = Math.min(out.camera, camera.position.y - g.ground(camera.position.x, -camera.position.z, camera.position.y))
      }
      if (out.steps % 60 === 0) g.load()
      if (Math.hypot(player.x - points[k][0], player.y - points[k][1]) < near) k++
    }
    return { ...out, names: [...out.names], arrived: k === points.length, at: [player.x, player.y, player.floor] }
  }
})
const snap = async (name) => {
  await page.evaluate(() => { window.__game.load(); window.__game.show(1); window.__game.draw() })
  await photo(page, `test-output/tunel/${name}.png`)
}

const ida = [[222, -720], [249, -757], [276, -784], [308, -813], [348, -842], [386, -860], [530, -922], [680, -987], [830, -1052], [986, -1119], [1069, -1155], [1180, -1204], [1270, -1243]]
const volta = [[1160, -1170], [1079, -1135], [996, -1099], [850, -1036], [698, -970], [587, -922], [394, -839], [347, -816], [309, -787], [274, -753], [251, -726], [230, -693], [205, -649], [180, -605]]
const ways = [['ida', [208, -697], ida], ['volta', [1230, -1200], volta]]

const enter = ([x, y], [x1, y1]) => {
  const g = window.__game, { life } = g, car = life.driving ?? life.parked[0]
  life.traffic.update = () => {}
  for (const c of life.traffic.cars) c.x = 1e5
  Object.assign(car, { x, y, z: 0, tilt: undefined, speed: 0, side: 0, steer: 0, heading: Math.atan2(x1 - x, y1 - y) })
  life.driving = car
  g.player.body.visible = false
  g.go(x, y, car.heading)
}
for (const [name, start, points] of ways) {
  await page.evaluate(`(${enter})(${JSON.stringify(start)}, ${JSON.stringify(points[0])})`)
  const cut = points.findIndex(([x]) => name === 'ida' ? x > 800 : x < 600)
  const half = await page.evaluate((p) => window.__game.follow(p, 5000, 5), points.slice(0, cut))
  await snap(`${name}-dentro`)
  const rest = await page.evaluate((p) => window.__game.follow(p, 5000, 5), points.slice(cut))
  console.log(name, JSON.stringify([half, rest]))
  for (const way of [half, rest]) {
    assert.ok(way.arrived && way.jolt < 0.06, `${name}: ${JSON.stringify(way)}`)
    assert.ok(way.top < 10.5, `${name}: subiu para o morro, ${way.top}`)
    assert.ok(way.camera > 0.25 && way.roof > 0.2 && way.deep > 20, `${name}: câmera fora do vão, ${JSON.stringify(way)}`)
    assert.ok(way.names.includes('Túnel Antonieta de Barros'), way.names.join())
  }
}

// No meio, contra a parede dos dois lados: não sai do túnel.
const held = await page.evaluate(() => {
  const g = window.__game, car = g.life.driving, out = []
  for (const side of [-1, 1]) {
    Object.assign(car, { x: 680, y: -987, z: 8.6, speed: 5, side: 0, steer: 0, heading: Math.atan2(300, -132) })
    g.player.ride(car.x, car.y, car.heading, car.z)
    g.load()
    for (let i = 0; i < 150; i++) { g.drive(side, 1); g.tick(1 / 30) }
    out.push([car.x, car.y, car.z, g.passages.on(car.x, car.y, car.z)?.id])
  }
  return out
})
for (const [, , z, on] of held) assert.ok(on === 'antonieta-ida' && z < 10, JSON.stringify(held))

// As bocas, de fora: fotos para conferir.
for (const [name, x, y, z, way] of [['boca-oeste', 322, -825, 7.4, 2.08], ['boca-leste', 1045, -1144, 9.2, -1.16], ['boca-leste-volta', 1040, -1118, 9.7, -1.16], ['saida-oeste', 372, -829, 7.6, -1.13], ['saida-leste', 960, -1108, 9.5, 1.98]]) {
  await page.evaluate(([x, y, z, way]) => {
    const g = window.__game, car = g.life.driving
    Object.assign(car, { x, y, z, speed: 0, side: 0, steer: 0, heading: way })
    g.player.ride(x, y, way, z)
    Object.assign(g.input, { yaw: way, pitch: 0.15 })
    g.drive(0, 0)
    g.load()
    for (let i = 0; i < 40; i++) { g.tick(1 / 30); g.show(1 / 30) }
  }, [x, y, z, way])
  await snap(name)
}
assert.deepEqual(errors, [])
await browser.close()
console.log('ok')
