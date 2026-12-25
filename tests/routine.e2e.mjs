// Rotina dos pedestres no navegador: praça, ponto de ônibus, calçadão com sol e chuva, susto. Uso: npm run build && node tests/routine.e2e.mjs
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { jogo } from './servidor.mjs'
import { holdable, photo, ouvir } from './foto.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')

mkdirSync('test-output/routine', { recursive: true })
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 960, height: 540 } })
page.setDefaultTimeout(120000)
await holdable(page)
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
await page.addInitScript(() => { Element.prototype.requestPointerLock = undefined })
await page.goto(jogo)
await page.waitForFunction(() => window.__game?.renderer.info.render.frame > 1)
await page.click('#direct')
await ouvir(page)
await page.waitForFunction(() => window.__game.stage() === 'playing')

/** Leva quem joga até um lugar, com a cidade pronta em volta, e deixa a vida correr por alguns segundos sem desenhar. */
const go = (x, y, yaw, seconds, weather = 'sol') => page.evaluate(([x, y, yaw, seconds, weather]) => {
  const g = window.__game, { player, input, city, life } = g
  g.weather.mode = weather
  player.stand(x, y)
  player.heading = yaw
  input.yaw = yaw
  input.pitch = 0.16
  g.stream(performance.now() + 1e6)
  while (city.busy) city.work(50)
  for (let i = 0; i < seconds * 20; i++) g.tick(0.05)
  // O começo da conta de tempo das falas é sorteado: a foto não depende dele.
  return { sentados: life.crowd.people.filter((p) => p.move === 'sentado').length, conversando: life.crowd.people.filter((p) => p.move === 'conversando').length,
    fora: life.crowd.people.filter((p) => p.state === 'fora').length, lugares: Object.fromEntries(Object.entries(life.crowd.spots.kinds).map(([k, v]) => [k, v.length])) }
}, [x, y, yaw, seconds, weather])
/** Fica perto de alguém que esteja fazendo algo, olhando para ele de um lado livre. */
const watch = (test, away = 5) => page.evaluate(([test, away]) => {
  const g = window.__game, { player, input, life, walls } = g, ok = new Function('p', `return ${test}`), all = life.crowd.people.filter((p) => p.state !== 'fora')
  let best = -Infinity, spot = null
  for (const p of all) if (ok(p)) for (let a = 0; a < 6.28; a += 0.25) {
    const x = p.x + Math.sin(a) * away, y = p.y + Math.cos(a) * away, far = away + 5.4
    if (walls.sight(p.x, p.y, p.x + Math.sin(a) * far, p.y + Math.cos(a) * far) < 1 || walls.clearance(x, y, 1) < 0.4) continue
    // Nenhum tronco ou poste entre a câmera e a pessoa; bancos e muretas não tampam.
    let free = true
    for (let k = 1.5; k < far && free; k += 0.5) free = walls.clearance(p.x + Math.sin(a) * k, p.y + Math.cos(a) * k, 1, 1.1) > 0.45
    if (!free) continue
    // De frente para quem está ali, com mais gente na cena.
    const score = Math.cos(p.heading - a) * 2 + all.filter((q) => ok(q) && Math.hypot(q.x - p.x, q.y - p.y) < 6).length * 1.5
    if (score > best) [best, spot] = [score, { x, y, yaw: a + Math.PI - 0.35, who: p.id }]
  }
  if (!spot) return null
  player.stand(spot.x, spot.y)
  player.heading = spot.yaw
  input.yaw = spot.yaw
  for (let i = 0; i < 6; i++) g.tick(0.05)
  return spot
}, [test, away])
/** Como watch, mas espera a vida trazer alguém: a rua muda a cada vez que o roteiro roda. */
const seek = async (test, away = 5) => {
  for (let i = 0; i < 40; i++) {
    const found = await watch(test, Math.max(2.5, away - (i % 3)))
    if (found) return found
    await page.evaluate(() => { for (let i = 0; i < 300; i++) window.__game.tick(0.05) })
  }
  return null
}
const shot = async (name) => {
  const at = await page.evaluate(() => window.__game.renderer.info.render.frame)
  await page.waitForFunction((n) => window.__game.renderer.info.render.frame > n + 2, at)
  await photo(page, `test-output/routine/${name}.png`)
}

const square = await go(10, 285, 0, 90)
console.log('praça', square)
// Cada um leva um tempo diferente para chegar ao banco: espera até quatro minutos de jogo, mas têm de ser cinco.
const seated = await page.evaluate(() => {
  const { tick, life } = window.__game, count = () => life.crowd.people.filter((p) => p.move === 'sentado').length
  for (let i = 0; i < 4800 && count() < 5; i++) tick(0.05)
  return count()
})
assert.ok(seated >= 5, `só ${seated} sentados na praça`)
assert.ok(await seek(`p.move === 'sentado'`, 3.5), 'sem quem fotografar sentado')
await shot('1-praca-sentados')
const talking = `p.activity === 'conversa' && p.state === 'ficando' && !p.seat`
if (!await seek(talking)) {
  // Quem passa é sorteado: se a praça não juntou uma roda, o calçadão junta.
  await go(-250, 330, 0, 90)
  assert.ok(await seek(talking), 'ninguém conversando')
}
await shot('2-conversa')

const stop = await go(-176.4 + 6, 198.8 + 8, 3.6, 100)
console.log('ponto', stop)
if (!await watch(`p.activity === 'onibus' && p.state === 'ficando'`)) {
  await go(-380, 170, 0, 90)
  assert.ok(await seek(`p.activity === 'onibus' && p.state === 'ficando'`), 'ninguém no ponto')
}
await shot('3-ponto')

const start = await page.evaluate(() => { const [a, b] = [window.__game.map.route[8], window.__game.map.route[12]]; return [...a, Math.atan2(b[0] - a[0], b[1] - a[1])] })
console.log('calçadão com sol', await go(...start, 60))
await shot('4-calcadao-sol')
const rain = await go(...start, 45, 'chuva')
console.log('calçadão com chuva', rain)
assert.ok(rain.fora > 8, 'a chuva não esvaziou a rua')
await shot('5-calcadao-chuva')

// Por dentro: compras no Mercado e visita à Catedral.
console.log('mercado', await go(-285, 306, 2.6, 100))
assert.ok(await seek(`p.activity === 'compras' && p.state === 'ficando'`, 3.5), 'ninguém comprando no Mercado')
await shot('6-mercado')
console.log('catedral', await go(50, 356, 0.42, 100))
assert.ok(await seek(`p.activity === 'visita' && p.state === 'ficando'`, 3.5), 'ninguém visitando a Catedral')
await shot('7-catedral')

// Um carro vem para cima de alguém no calçadão, com a buzina apertada.
await go(...start, 30)
// Com os quadros presos: senão, em máquina lenta, a fala acaba antes de se olhar o balão.
await page.evaluate(() => window.__hold())
const scare = await page.evaluate(() => {
  const g = window.__game, { life, walls, input, player } = g
  const free = life.crowd.people.filter((p) => p.state === 'caminho' && walls.clearance(p.x, p.y, 4) > 2.8)
    .flatMap((p) => Array.from({ length: 12 }, (_, i) => ({ p, a: i * 0.52 }))).filter(({ p, a }) => walls.sight(p.x + Math.sin(a) * 6, p.y + Math.cos(a) * 6, p.x - Math.sin(a) * 18, p.y - Math.cos(a) * 18) === 1)
    .sort((m, n) => Math.hypot(m.p.x - player.x, m.p.y - player.y) - Math.hypot(n.p.x - player.x, n.p.y - player.y))[0]
  const car = life.parked[0]
  if (!free || !car) return null
  const { p, a } = free
  Object.assign(car, { x: p.x - Math.sin(a) * 11, y: p.y - Math.cos(a) * 11, z: p.z, heading: a, speed: 9 })
  life.driving = car
  g.tick(1 / 60)
  input.yaw = a
  dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyH' }))
  // As falas são raras: aqui o silêncio acabou, para o balão aparecer na foto.
  life.crowd.quiet = 0
  for (const v of life.crowd.voices) v.left = 0
  let steps = 0
  while (p.move !== 'susto' && steps++ < 60) { car.speed = 9; g.tick(1 / 60) }
  for (let i = 0; i < 12; i++) g.tick(1 / 60)
  dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyH' }))
  return { move: p.move, steps, falas: life.crowd.voices.map((v) => v.text) }
})
console.log('susto', scare)
assert.ok(scare && scare.move === 'susto', 'ninguém se assustou')
await page.evaluate(() => { const g = window.__game; g.show(0); g.draw() })
assert.ok(await page.evaluate(() => [...document.querySelectorAll('.bubble')].some((b) => !b.hidden && b.textContent)), 'sem balão de fala')
await page.screenshot({ path: 'test-output/routine/8-susto.png', timeout: 90000 })
await page.evaluate(() => window.__release())
assert.deepEqual(errors, [])
await browser.close()
console.log('rotina dos pedestres ok')
