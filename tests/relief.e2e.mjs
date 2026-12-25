// Ladeiras no navegador: a pé, de carro, câmera, gente, trânsito, peças que tombam e a emenda com o entorno.
// Uso: npm run build && node tests/relief.e2e.mjs
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { ouvir } from './foto.mjs'
import { jogo } from './servidor.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')

mkdirSync('test-output/relevo', { recursive: true })
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 480, height: 270 } }), errors = []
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
  g.go = (x, y, yaw) => {
    Object.assign(g.player, { x, y, heading: yaw, height: 0 })
    g.input.yaw = yaw
    g.stream(now += 1000)
    while (g.city.busy) g.city.work(50)
  }
})

// Avenida Rio Branco: sobe e desce a pé, correndo e pulando, sem descolar do chão nem afundar.
const walk = await page.evaluate(() => {
  const g = window.__game, { player, input, height, ground, camera } = g, out = { worst: 0, camera: Infinity, low: Infinity, high: -Infinity, moved: 0 }
  g.go(-250, 922, Math.atan2(-150, -26))
  input.read = () => ({ x: 0, y: 1, run: true, jump: false })
  const from = [player.x, player.y]
  for (let i = 0; i < 700; i++) {
    g.tick(1 / 30)
    g.show(1 / 30)
    out.worst = Math.max(out.worst, Math.abs(player.floor - ground(player.x, player.y)), Math.abs(player.body.position.y - 0.09 - player.floor - player.height))
    out.camera = Math.min(out.camera, camera.position.y - height(camera.position.x, -camera.position.z))
    out.low = Math.min(out.low, player.floor)
    out.high = Math.max(out.high, player.floor)
  }
  out.moved = Math.hypot(player.x - from[0], player.y - from[1])
  input.read = () => ({ x: 0, y: 0, run: false, jump: true })
  g.tick(1 / 30)
  g.tick(1 / 30)
  out.jump = player.height
  g.draw()
  return out
})
assert.ok(walk.moved > 40 && walk.high - walk.low > 4, `não subiu: ${JSON.stringify(walk)}`)
assert.ok(walk.worst < 0.08, `descolou do chão ${walk.worst} m`)
assert.ok(walk.camera > 0.3, `câmera a ${walk.camera} m do chão`)
assert.ok(walk.jump > 0.1)
await page.screenshot({ path: 'test-output/relevo/subida.png' })

// De carro na Felipe Schmidt, perto do Parque da Luz, uma das mais íngremes: sobe devagar, desce mais depressa e, solto, não desce sozinho.
const drive = await page.evaluate(() => {
  const g = window.__game, { life, height, input } = g, car = life.parked.find((c) => c.ficha.name === 'Carro popular')
  g.go(-1117, 1011, 0)
  const race = (way) => {
    // Sem paredes nem outros carros: aqui só interessa a ladeira.
    Object.assign(car, { x: -1117, y: 1011, speed: 0, heading: Math.atan2(0.839, -0.545) + (way < 0 ? Math.PI : 0) })
    life.driving = car
    g.actions.step(0, { x: 0, y: 0, run: false, jump: false }) // troca de estado
    input.read = () => ({ x: 0, y: 1, run: false, jump: false })
    const from = height(car.x, car.y)
    for (let i = 0; i < 40; i++) g.tick(1 / 30)
    return { speed: car.speed, rise: height(car.x, car.y) - from }
  }
  const one = race(1), other = race(-1)
  input.read = () => ({ x: 0, y: 0, run: false, jump: false })
  Object.assign(car, { x: -1117, y: 1011, speed: 0 })
  for (let i = 0; i < 60; i++) g.tick(1 / 30)
  g.show(1)
  g.draw()
  const still = Math.hypot(car.x + 1117, car.y - 1011)
  life.driving = null
  g.player.body.visible = true
  return { one, other, still }
})
const [up, down] = drive.one.rise > drive.other.rise ? [drive.one, drive.other] : [drive.other, drive.one]
assert.ok(up.rise > 0.2 && down.rise < -0.2, JSON.stringify(drive))
assert.ok(up.speed > 4 && down.speed > up.speed + 0.3 && down.speed <= 15, JSON.stringify(drive))
assert.ok(drive.still < 0.01, `o carro parado andou ${drive.still} m`)
await page.screenshot({ path: 'test-output/relevo/carro.png' })

// Gente e carros desenhados no chão, e um poste que tomba na ladeira e para nela.
const rest = await page.evaluate(() => {
  const g = window.__game, { height, ground, scene, life, street } = g
  g.go(-430, 893, 1)
  for (let i = 0; i < 60; i++) g.tick(1 / 30)
  g.show(1)
  g.draw()
  let worst = 0, seen = 0
  for (const mesh of [...life.group.children[0].children, ...life.group.children[1].children]) for (let i = 0; i < mesh.count; i++) {
    const e = mesh.instanceMatrix.array, x = e[i * 16 + 12], y = e[i * 16 + 13], z = e[i * 16 + 14]
    worst = Math.max(worst, Math.abs(y - ground(x, -z)))
    seen++
  }
  // Poste da Praça XV, que é inclinada, solto com um golpe.
  g.go(30, 250, 0)
  const item = street.present.filter((i) => i.kind.tall === 3.7).sort((a, b) => height(b.x, b.y) - height(a.x, a.y))[0]
  const drop = {}
  if (item) {
    const car = { x: item.x, y: item.y - 2.4, heading: 0, speed: 12, length: 4 }
    street.strike(car, 0.05)
    for (let i = 0; i < 300; i++) street.update(1 / 30, null, [])
    if (item.body) Object.assign(drop, { asleep: item.body.asleep, gap: item.body.p[2] - ground(item.body.p[0], item.body.p[1]), at: height(item.x, item.y) })
  }
  return { worst, seen, drop }
})
assert.ok(rest.seen > 0 && rest.worst < 0.3, JSON.stringify(rest))
assert.ok(rest.drop.at > 1 && rest.drop.asleep && rest.drop.gap > 0.05 && rest.drop.gap < 0.9, JSON.stringify(rest))

// Na borda da área jogável a versão leve e o piso ficam na mesma altura: nada do entorno aparece por cima do chão.
const poke = await page.evaluate(() => {
  const g = window.__game, { height } = g
  let worst = -Infinity
  g.scene.traverse((o) => {
    if (o.renderOrder !== 5 || !o.geometry?.index) return
    const p = o.geometry.getAttribute('position'), ix = o.geometry.index
    for (let i = 0; i < ix.count; i += 3) {
      const [x, y, z] = ['getX', 'getY', 'getZ'].map((get) => [0, 1, 2].reduce((s, k) => s + p[get](ix.getX(i + k)), 0) / 3)
      worst = Math.max(worst, y + o.position.y - height(x, -z))
    }
  })
  return worst
})
assert.ok(poke < -0.25, `o entorno chega a ${poke} m do chão`)
assert.deepEqual(errors, [])
console.log('relevo ok', JSON.stringify({ walk, drive, rest }))
await browser.close()
