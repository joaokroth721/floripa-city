// Andares no navegador: sobe o elevado de carro e a pé, passa por baixo, trânsito em cima e embaixo, borda segura,
// a Almirante Lamego sob a ponte, câmera, nome da rua e mapa. Uso: npm run build && node tests/andares.e2e.mjs
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { jogo } from './servidor.mjs'
import { holdable, photo, ouvir } from './foto.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')

mkdirSync('test-output/andares', { recursive: true })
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
    const { player, input, camera } = g, car = g.life.driving, out = { jolt: 0, top: -Infinity, low: Infinity, camera: Infinity, names: new Set(), steps: 0 }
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
  await photo(page, `test-output/andares/${name}.png`)
}

// De carro, pela pista que vai para a ponte: sobe o Elevado Dias Velho até o fim do mapa, sem tranco.
const up = await page.evaluate(() => {
  const g = window.__game, { life } = g, car = life.parked[0]
  Object.assign(car, { x: -488, y: 208, z: 0, tilt: undefined, speed: 0, heading: Math.atan2(-10, 8.5) })
  // Aqui só interessa o elevado: o trânsito fica longe e parado até a vez dele.
  life.traffic.update = () => {}
  for (const c of life.traffic.cars) c.x = 1e5
  life.driving = car
  g.player.body.visible = false
  g.go(car.x, car.y, car.heading)
  return g.follow([[-508, 222.5], [-526, 230], [-543.5, 232], [-562, 230], [-578, 224.5], [-595, 215], [-610, 200.5], [-642, 159], [-674, 118]], 1500)
})
assert.ok(up.arrived, `não subiu: ${JSON.stringify(up)}`)
assert.ok(up.top > 6 && up.jolt < 0.06, JSON.stringify(up))
assert.ok(up.camera > 0.25, `câmera a ${up.camera} m do piso`)
assert.ok(up.names.includes('Elevado Francisco Dias Velho'), up.names.join())
await snap('carro-em-cima')
const stop = await page.evaluate(() => {
  const g = window.__game, car = g.life.driving
  // Contra a mureta, com força, e depois até onde o mapa fecha.
  for (const side of [-1, 1]) for (let i = 0; i < 90; i++) { g.drive(side, 1); g.tick(1 / 30) }
  const edge = [car.x, car.y, car.z]
  Object.assign(car, { x: -692, y: 94.5, heading: Math.atan2(-0.62, -0.785), speed: 6, side: 0, steer: 0 })
  g.drive(0, 1)
  let toast = false
  for (let i = 0; i < 200; i++) { g.tick(1 / 30); toast ||= document.getElementById('toast').textContent.startsWith('Por enquanto') }
  return { edge, toast, end: [car.x, car.y, car.z] }
})
assert.ok(stop.edge[2] > 3 && stop.end[2] > 3, `caiu do elevado: ${JSON.stringify(stop)}`)
assert.ok(stop.toast && stop.end[0] > -706, JSON.stringify(stop))

// Desce do carro lá em cima, anda e volta a entrar.
const out = await page.evaluate(() => {
  const g = window.__game, { player, life } = g, car = life.driving
  Object.assign(car, { x: -620, y: 187.6, z: 6.2, speed: 0, heading: Math.atan2(-0.62, -0.785) })
  g.drive(0, 0)
  g.tick(1 / 30)
  document.getElementById('action').click()
  const left = { floor: player.floor, on: player.on?.id, driving: !!life.driving }
  // Corre e pula contra a mureta, dos dois lados.
  let low = Infinity
  for (const yaw of [0.9, -2.2]) for (let i = 0; i < 150; i++) {
    g.input.yaw = yaw
    g.input.read = () => ({ x: 0, y: 1, run: true, jump: i % 20 === 0 })
    g.tick(1 / 30)
    low = Math.min(low, player.floor)
  }
  g.drive(0, 0)
  for (let i = 0; i < 20; i++) g.tick(1 / 30)
  return { ...left, low, walked: Math.hypot(player.x - car.x, player.y - car.y) }
})
assert.ok(!out.driving && out.on === 'dias-velho-volta' && out.floor > 5, JSON.stringify(out))
assert.ok(out.low > 4 && out.walked < 60, `a mureta não segurou: ${JSON.stringify(out)}`)
await snap('a-pe-em-cima')

// A pé, por baixo do mesmo elevado e de volta; a câmera não atravessa o tabuleiro e a rua não tem o nome dele.
const under = await page.evaluate(() => {
  const g = window.__game, { player, passages, camera } = g
  g.go(-575, 185, 0)
  const go = g.follow([[-592, 192], [-597, 205], [-600, 222]], 600)
  const back = g.follow([[-594, 201]], 300)
  g.drive(0, 0)
  g.tick(1 / 30)
  g.show(1)
  return { go, back, over: passages.over(player.x, player.y, player.floor), roof: passages.ceiling(player.x, player.y, 0), camera: camera.position.y, name: document.getElementById('street').textContent }
})
assert.ok(under.go.arrived && under.back.arrived && under.go.top < 0.2, JSON.stringify(under))
assert.ok(under.over.length > 0 && under.camera < under.roof && !under.name.startsWith('Elevado'), JSON.stringify(under))
await snap('por-baixo')

// A pé, da rua ao alto e de volta, pela rampa.
const walk = await page.evaluate(() => {
  const g = window.__game
  g.go(-508, 208, 0)
  const points = [[-531, 219], [-565, 218], [-584, 208], [-600.5, 194], [-612, 179]]
  return [g.follow(points, 900), g.follow([...points].reverse().concat([[-505, 204]]), 900)]
})
for (const way of walk) assert.ok(way.arrived && way.jolt < 0.06, JSON.stringify(way))
assert.ok(walk[0].at[2] > 5.5 && walk[1].at[2] < 0.05, JSON.stringify(walk))

// Trânsito nos dois níveis da ponte e do elevado: cada um no seu, sem parar por causa do outro.
const traffic = await page.evaluate(() => {
  const g = window.__game, { life, player, ground, passages } = g, cars = []
  g.go(-594, 201, 0)
  // Volta o trânsito, em volta de quem está embaixo do elevado.
  delete life.traffic.update
  g.tick(1 / 30)
  // O sorteio pode deixar os elevados vazios: um carro começa no alto de cada um.
  const high_ = life.traffic.net.legs.filter((l) => l.edge.v && l.heights?.some((h) => h > 6) && l.points.some(([x, y]) => Math.hypot(x - player.x, y - player.y) < 60))
  high_.forEach((leg, i) => {
    let s = 0
    for (let k = 1; k < leg.points.length && !(leg.heights[k - 1] > 6); k++) s += Math.hypot(leg.points[k][0] - leg.points[k - 1][0], leg.points[k][1] - leg.points[k - 1][1])
    const at = leg.points[leg.heights.findIndex((h) => h > 6)]
    Object.assign(life.traffic.cars[i], { leg, prev: leg, next: null, s, x: at[0], y: at[1], z: 6.2, speed: 8 })
  })
  let high = 0, low = 0, worst = 0
  for (let i = 0; i < 900; i++) {
    g.tick(1 / 30)
    for (const c of life.traffic.cars) {
      if (Math.hypot(c.x - player.x, c.y - player.y) > 200) continue
      if (c.tilt !== undefined && c.z > 4) {
        high++
        if (passages.on(c.x, c.y, c.z)) worst = Math.max(worst, Math.abs(ground(c.x, c.y, c.z) - c.z))
      } else if (c.z < 0.5) low++
    }
  }
  // Daqui em diante, de novo sem carros no caminho.
  life.traffic.update = () => {}
  for (const c of life.traffic.cars) c.x = 1e5
  return { high, low, worst }
})
assert.ok(traffic.high > 200 && traffic.low > 100 && traffic.worst < 0.35, JSON.stringify(traffic))

// Rua Almirante Lamego: de carro por baixo da cabeceira da ponte, e a pé pela escada até ela.
const lamego = await page.evaluate(() => {
  const g = window.__game, { life, player } = g, car = life.parked[0]
  Object.assign(car, { x: -1202, y: 836, tilt: undefined, speed: 0, heading: Math.atan2(-7, -26) })
  life.driving = car
  g.go(car.x, car.y, car.heading)
  const way = g.follow([[-1209, 810], [-1205, 797], [-1189, 778], [-1174, 758], [-1170, 745], [-1173, 717], [-1175, 700]], 1200)
  return { ...way, driving: !!life.driving }
})
assert.ok(lamego.arrived && lamego.jolt < 0.06 && lamego.low > 11 && lamego.top < 14, JSON.stringify(lamego))
assert.ok(lamego.names.every((n) => n === 'Rua Almirante Lamego'), lamego.names.join())
await page.evaluate(() => {
  const g = window.__game, car = g.life.driving
  Object.assign(car, { x: -1174, y: 748, speed: 0, heading: -0.3 })
  car.z = g.ground(car.x, car.y)
  g.input.yaw = -0.3
  g.drive(0, 0)
  g.tick(1 / 30)
})
await snap('lamego')
const steps = await page.evaluate(() => {
  const g = window.__game, { life, player } = g
  life.driving = null
  player.body.visible = true
  g.go(-1180, 772, 1)
  const climb = g.follow([[-1177, 773.7], [-1168, 775.8], [-1158, 778]], 700)
  // No alto se está ao lado da cabeceira: daí para a ponte.
  const [a, b] = [g.deck.at(-4, 0), g.deck.at(40, 0)]
  const deck = g.follow([[-1156, 774], a, b], 900)
  return { climb, deck }
})
assert.ok(steps.climb.arrived && steps.climb.low < 13.5 && steps.climb.top > 18 && steps.climb.jolt < 0.2, JSON.stringify(steps))
assert.ok(steps.deck.arrived && steps.deck.names.includes('Ponte Hercílio Luz'), JSON.stringify(steps))
await snap('ponte')

// A ponte continua fechada para carros, e a passarela se sobe pela escada.
const rest = await page.evaluate(() => {
  const g = window.__game, { life, player } = g, car = life.parked[0], [x, y] = g.deck.at(-12, 0), [u, v] = g.deck.at(20, 0)
  Object.assign(car, { x, y, tilt: undefined, speed: 0, heading: Math.atan2(u - x, v - y) })
  life.driving = car
  g.go(x, y, car.heading)
  g.drive(0, 1)
  let toast = false
  for (let i = 0; i < 150; i++) { g.tick(1 / 30); toast ||= document.getElementById('toast').textContent.startsWith('A ponte é só') }
  const left = g.deck.local(car.x, car.y)[0]
  life.driving = null
  player.body.visible = true
  g.go(-120, -93.5, 0)
  // Pela ponta da escada, na borda do mapa.
  const over = g.follow([[-106, -103.5], [-108.5, -106.8], [-116, -115], [-140, -145]], 900, 1.2)
  return { toast, left, over }
})
assert.ok(rest.toast && rest.left < 0.5, JSON.stringify(rest))
assert.ok(rest.over.arrived && rest.over.top > 5.5, JSON.stringify(rest))
await snap('passarela')
assert.deepEqual(errors, [])
console.log('andares ok', JSON.stringify({ up, stop, out, traffic, lamego: lamego.top }))
await browser.close()
