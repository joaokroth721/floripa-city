// Interações, estados e veículos no navegador, no PC e no celular: sentar, pedalar, trocar de carro e sair de cada estado.
// Uso: npm run build && node tests/acoes.e2e.mjs [pc|celular]
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { jogo } from './servidor.mjs'
import { holdable, photo, ouvir } from './foto.mjs'
const { chromium, devices } = createRequire(import.meta.url)('playwright')

mkdirSync('test-output/acoes', { recursive: true })
const { defaultBrowserType: _, ...phone } = devices['Pixel 7']
const RACK = [-658, 1427.4]

for (const [name, options] of [['pc', { viewport: { width: 960, height: 540 } }], ['celular', { ...phone, viewport: { width: 360, height: 640 }, deviceScaleFactor: 1 }]]) {
  if (process.argv[2] && process.argv[2] !== name) continue
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage(options), errors = [], mobile = name === 'celular'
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
    g.go = (x, y, yaw) => {
      g.player.stand(x, y)
      g.input.yaw = g.player.heading = yaw
      for (let i = 0; i < 2; i++) {
        g.stream(now += 1000)
        while (g.city.busy) g.city.work(50)
        g.tick(1 / 30)
      }
    }
    g.run = (seconds) => { for (let i = 0; i < seconds * 30; i++) g.tick(1 / 30); g.show(1 / 30); g.draw() }
    g.reads = g.input.read
    // Comandos fixos: null devolve os controles de verdade.
    g.press = (how) => { how ? g.input.read = () => ({ x: 0, y: 0, run: false, jump: false, ...how }) : delete g.input.read }
  })
  const shot = (step) => photo(page, `test-output/acoes/${name}-${step}.png`)
  const run = (seconds, how) => page.evaluate(([s, h]) => { const g = window.__game; g.press(h); g.run(s); g.press(null) }, [seconds, how ?? null])
  const state = () => page.evaluate(() => {
    const { actions, player, input, life, camera } = window.__game
    return { state: actions.now.name, visible: player.body.visible, enabled: input.enabled, driving: !!life.driving, x: player.x, y: player.y, eye: camera.position.y }
  })
  const labels = () => page.evaluate(() => ['action', 'action-2', 'action-3'].filter((id) => !document.getElementById(id).hidden).map((id) => document.getElementById(`${id}-label`).textContent))
  const use = (n = 0) => mobile ? page.tap(['#action', '#action-2', '#action-3'][n]) : page.keyboard.press(['KeyE', 'KeyQ', 'KeyR'][n])
  /** Nada sobreposto, fora da tela ou menor que o dedo. */
  const fits = async () => assert.deepEqual(await page.evaluate(() => {
    const out = [], all = [...document.querySelectorAll('#drive button, #buttons button, #pause, #radar')].filter((b) => b.checkVisibility({ visibilityProperty: true })).map((b) => [b.id, b.getBoundingClientRect()])
    if (document.documentElement.scrollWidth > innerWidth) out.push('página larga')
    all.forEach(([id, r], i) => {
      if (r.width < 44 || r.height < 44 || r.left < 0 || r.right > innerWidth || r.bottom > innerHeight) out.push(`${id} ${Math.round(r.width)}x${Math.round(r.height)}`)
      for (const [other, q] of all.slice(i + 1)) if (r.left < q.right && q.left < r.right && r.top < q.bottom && q.top < r.bottom) out.push(`${id} sobre ${other}`)
    })
    return out
  }), [])

  // Sentar em um banco da rua e levantar.
  await page.evaluate(() => {
    const g = window.__game, { player } = g
    const seat = g.street.present.filter((i) => i.kind.seat && !i.body).sort((a, b) => Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y))[0]
    const f = seat.kind.seat.front, out = [-Math.sin(seat.angle) * f, Math.cos(seat.angle) * f]
    g.go(seat.x + out[0], seat.y + out[1], Math.atan2(-out[0], -out[1]))
    g.run(0.2)
  })
  assert.ok((await labels()).includes('Sentar'), `sem banco: ${await labels()}`)
  await shot('1-perto-do-banco')
  await use((await labels()).indexOf('Sentar'))
  await run(2.5)
  let now = await state()
  assert.deepEqual([now.state, now.visible, now.enabled], ['sentado', true, true])
  assert.deepEqual(await labels(), ['Levantar'])
  await fits()
  await shot('2-sentado')
  // De lado, para conferir a postura.
  await page.evaluate(() => { const g = window.__game; g.input.yaw = g.player.heading + 2.2; g.input.lastLook = Infinity; g.run(1) })
  await shot('3-sentado-de-frente')
  await use()
  await run(0.3)
  assert.equal((await state()).state, 'a pé')

  // Bicicleta na Beira-Mar, com um carro ao lado: duas opções, uma tecla para cada.
  await page.evaluate(([x, y]) => {
    const g = window.__game
    g.input.lastLook = -10
    g.go(x + 0.6, y - 1, -0.36)
    const c = g.life.parked[0]
    Object.assign(c, { x: x + 3, y: y - 2.2, z: g.player.floor, tilt: undefined, heading: 1.2 })
    g.run(0.2)
  }, RACK)
  const both = await labels()
  assert.ok(both.length >= 2 && both.includes('Pedalar') && both[0].startsWith('Entrar'), `opções: ${both}`)
  await fits()
  await shot('4-duas-opcoes')
  await use(both.indexOf('Pedalar'))
  await page.evaluate(() => { const c = window.__game.life.parked[0]; c.x += 30; c.y -= 30 })
  assert.equal((await state()).state, 'pedalando')
  const from = await state()
  // Sai do paraciclo de ré, com os controles de verdade, e segue pela orla.
  if (mobile) await run(1.2, { y: -1 })
  else {
    await page.keyboard.down('KeyS')
    await run(1.2)
    await page.keyboard.up('KeyS')
  }
  await run(1.6, { y: 1, x: 1 })
  await shot('5-pedalando-curva')
  await run(3.5, { y: 1, x: 0 })
  await shot('6-pedalando')
  now = await state()
  assert.ok(Math.hypot(now.x - from.x, now.y - from.y) > 8, `a bicicleta quase não andou: ${JSON.stringify([from, now])}`)
  assert.equal(await page.evaluate(() => { const { player } = window.__game; return player.body.visible && Math.abs(player.floor - window.__game.ground(player.x, player.y)) < 0.1 }), true)
  assert.match(await page.textContent('#speed'), /[1-9]\d* km\/h/)
  if (mobile) assert.equal(await page.textContent('#jump'), 'Sino')
  await fits()
  await use()
  assert.equal((await state()).state, 'pedalando', 'desceu correndo')
  await run(2, { hand: true })
  await use()
  await run(0.4)
  assert.equal((await state()).state, 'a pé')
  await shot('7-largou-a-bicicleta')

  // Cada tipo de carro: entra, acelera, freia e desce. Os que não estiverem por perto são buscados na cidade.
  const places = [[-300, 420], [250, 500], [-250, 900], [-600, 1350], [400, 200], [-900, 800], [150, 700]], kinds = new Map()
  for (const at of places) {
    const found = await page.evaluate(([x, y]) => { const g = window.__game; g.go(x, y, 0); return g.life.parked.map((c, i) => [c.ficha.name, i]) }, at)
    for (const [kind, i] of found) {
      if (kinds.has(kind)) continue
      const ride = await page.evaluate((i) => {
        const g = window.__game, c = g.life.parked[i]
        g.go(c.x - Math.cos(c.heading) * (c.width / 2 + 0.8), c.y + Math.sin(c.heading) * (c.width / 2 + 0.8), c.heading)
        g.run(0.1)
        const n = g.actions.options().findIndex((o) => o.text === c.ficha.enter)
        g.actions.use(n)
        const inside = g.life.driving === c && !g.player.body.visible
        g.press({ y: 1 })
        g.run(1.5)
        g.press(null)
        return { n, inside, fast: c.speed, floor: Math.abs(g.player.floor - g.ground(c.x, c.y)), at: [c.x, c.y, c.heading], livre: g.walls?.clearance?.(c.x + Math.sin(c.heading) * 3, c.y + Math.cos(c.heading) * 3, 2), perto: [...g.life.parked, ...g.life.traffic.cars].filter((o) => o !== c && Math.hypot(o.x - c.x, o.y - c.y) < 8).map((o) => [o.x - c.x, o.y - c.y].map(Math.round)) }
      }, i)
      assert.ok(ride.n >= 0 && ride.inside && ride.fast > 1.5 && ride.floor < 0.3, `${kind}: ${JSON.stringify(ride)}`)
      await shot(`8-${kind.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '')}`)
      if (!kinds.size) await fits()
      if (mobile && !kinds.size) assert.deepEqual([await page.textContent('#run'), await page.textContent('#jump')], ['Buzina', 'Freio'])
      kinds.set(kind, ride.fast)
      await run(3, { hand: true })
      await use()
      now = await state()
      assert.deepEqual([now.state, now.visible, now.driving], ['a pé', true, false], `${kind}: não desceu`)
      break
    }
    if (kinds.size === (mobile ? 3 : 6)) break
  }
  assert.ok(kinds.size >= (mobile ? 2 : 4), [...kinds.keys()].join())

  // Freio de mão: derrapa e deixa marca, que depois some.
  const skid = await page.evaluate(() => {
    const g = window.__game, c = g.life.parked.find((v) => v.ficha.name !== 'Ônibus')
    // Avenida larga, sem ninguém: aqui só interessa a derrapagem.
    g.go(-700, 1370, 1.2)
    Object.assign(c, { x: -700, y: 1370, heading: 1.2 })
    g.life.driving = c
    g.tick(1 / 30)
    c.speed = 14
    g.press({ x: 1, hand: true })
    let side = 0
    for (let i = 0; i < 16; i++) { g.tick(1 / 30); side = Math.max(side, Math.abs(c.side)) }
    g.run(0.1)
    return { side, marks: !!g.scene.children.find((o) => o.renderOrder === 1.1)?.visible }
  })
  assert.ok(skid.side > 1 && skid.marks, JSON.stringify(skid))
  await shot('9-freio-de-mao')
  assert.equal(await page.evaluate(() => { const g = window.__game; g.press(null); g.run(16); return g.scene.children.find((o) => o.renderOrder === 1.1).visible }), false, 'a marca não sumiu')
  await page.evaluate(() => { window.__game.actions.reset() })

  // De cada estado: perder o foco, abrir e fechar o menu, recomeçar e rever a abertura.
  const enter = {
    'sentado': () => page.evaluate(() => {
      // Em máquina lenta pode ainda estar sentado: levanta antes, para o banco voltar a oferecer o lugar.
      window.__game.actions.reset()
      const g = window.__game, seat = g.street.items.find((i) => i.kind.seat && !i.body), f = seat.kind.seat.front
      g.go(seat.x - Math.sin(seat.angle) * f, seat.y + Math.cos(seat.angle) * f, 0)
      g.actions.options().find((o) => o.text === 'Sentar').act()
    }),
    'pedalando': () => page.evaluate(([x, y]) => { const g = window.__game; g.go(x, y - 0.5, 0); g.actions.options().find((o) => o.text === 'Pedalar').act() }, RACK),
    'dirigindo': () => page.evaluate(() => {
      const g = window.__game, c = g.life.parked[0]
      g.go(c.x - Math.cos(c.heading) * 1.7, c.y + Math.sin(c.heading) * 1.7, 0)
      g.actions.options().find((o) => o.text === c.ficha.enter).act()
    }),
    'conversando': () => page.evaluate(() => { const g = window.__game, c = g.mission.contacts.find((p) => p.id === 'nilo'); g.go(c.at[0] + 1, c.at[1] + 1, 0); g.actions.options().find((o) => o.text === 'Conversar').act() }),
  }
  for (const [kind, start] of Object.entries(enter)) for (const how of ['restart', 'replay']) {
    await start()
    await run(0.5, { y: 1, x: 0.3 })
    // A tecla nova levanta quem está sentado; volta ao banco.
    if (kind === 'sentado') await start()
    assert.equal((await state()).state, kind)
    await page.evaluate(() => { dispatchEvent(new Event('blur')) })
    await run(0.2)
    assert.equal((await state()).state, kind, 'perder o foco mudou o estado')
    const pause = () => mobile ? page.evaluate(() => document.getElementById('pause').click()) : page.keyboard.press('KeyP')
    await pause()
    assert.ok(await page.evaluate(() => window.__game.menu.isOpen && !window.__game.input.enabled))
    await page.click('#resume')
    now = await state()
    assert.deepEqual([now.state, now.enabled], [kind, kind !== 'conversando'], 'o menu mudou o estado')
    await pause()
    await page.click(`#${how}`)
    if (how === 'replay') {
      assert.equal(await page.evaluate(() => window.__game.stage()), 'opening')
      await run(1)
      await page.click('#skip')
    }
    await run(0.5)
    now = await state()
    assert.deepEqual([now.state, now.visible, now.enabled, now.driving], ['a pé', true, true, false], `${kind}, ${how}`)
    assert.ok(await page.evaluate(() => document.getElementById('talk').hidden && window.__game.stage() === 'playing'))
    await run(1, { y: 1 })
    const after = await state()
    assert.ok(Math.hypot(after.x - now.x, after.y - now.y) > 1.5, `${kind}, ${how}: preso`)
    assert.ok(after.eye > 0.3 && after.eye < 12, `${kind}, ${how}: câmera a ${after.eye} m`)
  }
  await shot('10-depois-de-tudo')
  assert.deepEqual(errors, [])
  await browser.close()
  console.log('ações ok:', name, Object.fromEntries([...kinds].map(([k, v]) => [k, `${Math.round(v * 3.6)} km/h em 1,5 s`])))
}
