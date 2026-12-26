// Rede ruim: arquivos lentos, recusados, cortados ou que sumiram. O jogo mostra o andamento, tenta de novo, segura quem
// chega antes da rua e nunca deixa ninguém dentro de uma parede.
// Uso: npm run build && npm run build:partes && node tests/rede.e2e.mjs
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { holdable, photo, ouvir } from './foto.mjs'
import { servir } from './servidor.mjs'
import { tiles } from './cidade.ts'
const { chromium, devices } = createRequire(import.meta.url)('playwright')

/** Jogo salvo na Praça XV, a 400 m do começo. */
const SAVED = [60, 330], sample = JSON.parse(readFileSync(new URL('./salvos/v2.json', import.meta.url), 'utf8'))
Object.assign(sample.partes.jogador, { x: SAVED[0], y: SAVED[1], ponte: false })
delete sample.partes.jogador.piso
const saved = JSON.stringify(sample)
mkdirSync('test-output', { recursive: true })
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
async function open(server, options = { viewport: { width: 640, height: 360 } }) {
  const page = await browser.newPage(options)
  page.errors = []
  page.on('pageerror', (e) => page.errors.push(e.message))
  // O navegador anota sozinho cada arquivo que falhou; aqui eles falham de propósito.
  page.on('console', (m) => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && page.errors.push(m.text()))
  await holdable(page)
  await page.addInitScript(() => {
    Element.prototype.requestPointerLock = undefined
    localStorage.setItem('floripa-city:opcoes', JSON.stringify({ quality: 'baixa', weather: 'sol', time: 'tarde' }))
  })
  await page.goto(server.url)
  return page
}
const playing = (page) => page.waitForFunction(() => window.__game?.renderer.info.render.frame > 1, null, { timeout: 120000 })
/** Dentro de algum prédio da cidade? */
const homes = [...tiles.values()].flatMap((t) => t.buildings.map((b) => b.p[0])).map((ring) => ({ ring, x0: Math.min(...ring.map((p) => p[0])), x1: Math.max(...ring.map((p) => p[0])), y0: Math.min(...ring.map((p) => p[1])), y1: Math.max(...ring.map((p) => p[1])) }))
const indoors = ([x, y]) => homes.some(({ ring, x0, x1, y0, y1 }) => x > x0 && x < x1 && y > y0 && y < y1
  && ring.reduce((odd, a, i) => { const b = ring[(i + 1) % ring.length]; return (a[1] > y) !== (b[1] > y) && x < a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) ? !odd : odd }, false))

// 1. Abertura com falhas de todo tipo: o andamento anda, a falha é dita, e o jogo abre.
const { defaultBrowserType: _, ...phone } = devices['Pixel 7']
for (const [name, options] of Object.entries({ pc: { viewport: { width: 960, height: 540 } }, celular: phone })) {
  const server = await servir({ pasta: 'dist-partes', trouble: (path, time) => /malha/.test(path) && time < 4 ? { status: 503 } : /relevo/.test(path) && time < 2 ? { cut: true }
    : /vulto/.test(path) && time < 2 ? { page: true } : /solo/.test(path) ? { wait: 1500 } : undefined })
  const page = await open(server, options)
  await page.waitForSelector('.loading #load')
  assert.ok(await page.isHidden('#play'), 'não há o que clicar antes de o jogo existir')
  const seen = []
  await page.waitForFunction(() => /falhou/.test(document.getElementById('load-note').textContent), null, { timeout: 30000, polling: 50 })
  seen.push(await page.evaluate(() => { const b = document.getElementById('load-bar'); return b.value / b.max }))
  assert.ok(seen[0] > 0.3 && seen[0] < 1, `andamento ${seen[0]}`)
  assert.ok(await page.isVisible('#load-again'))
  await page.screenshot({ path: `test-output/rede-${name}-falha.png` })
  await page.click('#load-again')
  await playing(page)
  assert.ok(await page.isVisible('#play') && await page.isHidden('#load'))
  assert.deepEqual(page.errors, [])
  console.log(name, 'abertura com falhas ok; com a falha à vista havia', Math.round(seen[0] * 100), '%')
  await page.close()
}

// O arquivo único por uma rede lenta: o painel aparece logo, o andamento anda, e o jogo começa antes de a página acabar de chegar.
{
  const server = await servir({ trouble: (path) => path === '/index.html' ? { slow: 260000 } : undefined }), asked = []
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } }), errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => !/^(data|blob):/.test(r.url()) && asked.push(r.url()))
  await holdable(page)
  await page.goto(server.url, { waitUntil: 'commit' })
  await page.waitForFunction(() => document.getElementById('load-bar')?.value > 0, null, { timeout: 30000, polling: 50 })
  const early = await page.evaluate(() => ({ part: document.getElementById('load-bar').value / document.getElementById('load-bar').max, ms: performance.now() }))
  await playing(page)
  const start = await page.evaluate(() => ({ state: document.readyState, ms: performance.now(), have: window.__game.carga.list('quadra').filter((k) => window.__game.carga.has(`quadra/${k}`)).length }))
  assert.ok(early.part < 0.5 && early.ms < 4000, JSON.stringify(early))
  assert.equal(start.state, 'loading', 'o jogo esperou a página inteira')
  await page.waitForFunction(() => document.readyState === 'complete', null, { timeout: 60000 })
  await page.waitForFunction(() => window.__game.city.info().montados > 8 && !window.__game.city.info().faltam, null, { timeout: 60000 })
  assert.deepEqual([errors, asked.length], [[], 1])
  console.log(`arquivo único aos poucos ok: jogo com ${start.have} quadrados em mãos, antes do fim da página`)
  await page.close()
}

// 2. Sem a foto do solo, o jogo abre assim mesmo.
{
  const server = await servir({ pasta: 'dist-partes', trouble: (path) => /solo/.test(path) ? { status: 500 } : undefined }), page = await open(server)
  await playing(page)
  assert.deepEqual(page.errors, [])
  console.log('sem a foto do solo ok')
  await page.close()
}

// 3. Os quadrados seguintes não chegam: quem joga para antes deles, a pé e de carro, e segue quando chegam.
{
  let blocked = true
  const server = await servir({ pasta: 'dist-partes' })
  // O que é do começo passa: sem isso o jogo nem abre.
  server.trouble = (path) => {
    if (!/quadra/.test(path) || !blocked) return
    const [, i, j] = /quadra-(-?\d+)_(-?\d+)/.exec(path).map(Number)
    const d = Math.hypot(Math.max(i * 240 + 318.6, 0, -318.6 - i * 240 - 240), Math.max(j * 240 - 364.9, 0, 364.9 - j * 240 - 240))
    return d < 160 ? undefined : { status: 503 }
  }
  const page = await open(server)
  await playing(page)
  await page.click('#direct')
  await ouvir(page)
  // Espera tudo o que não está preso: um quadrado que chegasse no meio da caminhada mudaria o que falta.
  await page.waitForFunction((near) => near.every((k) => window.__game.carga.has(`quadra/${k}`)), await page.evaluate(() => window.__game.carga.list('quadra').filter((k) => {
    const [i, j] = k.split('_').map(Number)
    return Math.hypot(Math.max(i * 240 + 318.6, 0, -318.6 - i * 240 - 240), Math.max(j * 240 - 364.9, 0, 364.9 - j * 240 - 240)) < 160
  })), { timeout: 60000 })
  /** Ruas que saem do que já chegou: cada uma começa a uns 60 m do que falta, com um ponto por metro. */
  const roads = await page.evaluate(() => {
    const g = window.__game, { city } = g
    g.renderer.setAnimationLoop(null)
    g.stream(performance.now() + 1e5) // fica pronto o que já chegou
    while (city.busy) city.work(50)
    const inside = ([x, y]) => g.map.limit.reduce((odd, a, i, all) => { const b = all[(i + 1) % all.length]; return (a[1] > y) !== (b[1] > y) && x < a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) ? !odd : odd }, false)
    return g.map.streets.flatMap((s) => s.l).flatMap((l) => [l, [...l].reverse()]).flatMap((line) => {
      const dots = line.slice(1).flatMap((b, i) => { const a = line[i], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]))); return Array.from({ length: n }, (_, k) => [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]) })
      const end = dots.findIndex(([x, y]) => city.gap(x, y) === 0), from = end - 60
      return from < 0 || dots.length < end + 40 || dots.slice(from, end).some((p) => g.walls.clearance(...p, 2.5) < 2.4) || !dots.slice(from, end + 40).every(inside) ? [] : [dots.slice(from, end + 40)]
    })
  })
  const road = roads.find((dots) => !dots.some(([x, y]) => [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].some(([i, j]) => indoors([x + i, y + j]))))
  assert.ok(road, `nenhuma das ${roads.length} ruas serve`)
  const walk = (car, steps = 600, go = true) => page.evaluate(({ best, car, steps, go }) => {
    const g = window.__game, { player, city, life, input } = g
    const [x, y] = best[0], heading = Math.atan2(best[8][0] - x, best[8][1] - y), track = []
    if (go) { player.stand(x, y); player.heading = heading }
    input.yaw = heading
    if (car === 'bicicleta') {
      // A mais próxima, trazida para o começo da rua.
      const offer = g.actions.all.flatMap((a) => a.offers?.(player) ?? []).filter((o) => o.text === 'Pedalar')[0]
      Object.assign(player, { x: offer.at[0], y: offer.at[1] })
      offer.act()
      Object.assign(player, { x, y })
    } else if (car) {
      if (life.driving) g.actions.reset()
      delete life.parking.update
      if (!life.parked.some((c) => c.length < 5)) life.parking.update(1, player.x, player.y, [])
      const mine = life.parked.find((c) => c.length < 5)
      Object.assign(mine, { x, y, heading, speed: 0 })
      life.enter(mine)
    }
    for (const w of [g.life.crowd.people, g.life.traffic.cars]) for (const p of w) p.x += 1e5 // ninguém no caminho
    // Nem quem apareceria durante o passeio, nem carro estacionado.
    life.traffic.update = life.parking.update = () => {}
    for (const c of life.parked) if (c !== life.driving && Math.abs(c.x) < 5e4) c.x += 1e5
    input.enabled = true
    const turn = () => Math.atan2(Math.sin(input.yaw - player.heading), Math.cos(input.yaw - player.heading))
    input.read = () => ({ x: car === 'bicicleta' ? Math.max(-1, Math.min(1, turn() * 3)) : 0, y: 1, run: true, jump: false })
    let top = 0
    for (let i = 0; i < steps; i++) {
      // Segue a rua: mira um pouco à frente do ponto mais próximo dela.
      const near = best.reduce((m, p, k) => Math.hypot(p[0] - player.x, p[1] - player.y) < Math.hypot(best[m][0] - player.x, best[m][1] - player.y) ? k : m, 0), to = best[Math.min(near + 6, best.length - 1)]
      input.yaw = Math.atan2(to[0] - player.x, to[1] - player.y)
      if (life.driving) life.driving.heading = input.yaw
      g.tick(0.05)
      track.push([player.x, player.y, city.gap(player.x, player.y)])
      top = Math.max(top, life.driving?.speed ?? player.speed)
    }
    return { track, top, moved: Math.hypot(player.x - x, player.y - y), gap: city.gap(player.x, player.y) }
  }, { best: road, car, steps, go })
  for (const car of [false, 'bicicleta', 'carro']) {
    const run = await walk(car)
    assert.ok(run.moved > 15 && run.top > (car === 'carro' ? 7 : 5), `andou ${run.moved} m a até ${run.top} m/s`)
    assert.ok(run.track.every(([, , gap]) => gap > 0.7), 'entrou onde ainda não havia parede')
    assert.ok(run.gap < (car ? 9 : 4), `parou a ${run.gap} m do que falta`)
    assert.ok(!run.track.some(indoors))
    if (car === 'bicicleta') await page.evaluate(() => window.__game.actions.reset())
    console.log(car ? `de ${car}` : 'a pé', `parou a ${run.gap.toFixed(1)} m do que falta, depois de ${run.moved.toFixed(0)} m`)
    if (!car) {
      // Dar meia-volta é livre.
      const back = await page.evaluate(() => {
        const g = window.__game, from = g.city.gap(g.player.x, g.player.y)
        g.input.yaw += Math.PI
        for (let i = 0; i < 40; i++) { g.tick(0.05) }
        return g.city.gap(g.player.x, g.player.y) - from
      })
      assert.ok(back > 5, `só recuou ${back} m`)
    }
  }
  // O aviso aparece para quem está esperando.
  await page.evaluate(() => { const g = window.__game; g.actions.reset(); g.life.parking.update = () => {}; for (const c of g.life.parked) c.x += 1e5 })
  await walk(false)
  await page.waitForTimeout(400)
  await page.evaluate(() => { const g = window.__game; g.tick(0.016); g.show(0.016); g.draw() })
  assert.match(await page.textContent('#net'), /ainda está chegando|Conexão fraca/)
  assert.ok(await page.isVisible('#net'))
  await photo(page, 'test-output/rede-espera.png')
  // A rede volta: o quadrado chega, é montado, e o caminho abre.
  blocked = false
  await page.evaluate(async () => {
    const g = window.__game
    let now = performance.now() + 1e6
    g.carga.hurry()
    for (let i = 0; i < 300 && (g.city.info().faltam || g.city.busy); i++) { g.stream(now += 300); await new Promise((done) => setTimeout(done, 50)) }
  })
  const from = await page.evaluate(() => [window.__game.player.x, window.__game.player.y]), on = await walk(false, 120, false)
  const after = await page.evaluate(([x, y]) => { const g = window.__game; g.show(0.016); return { moved: Math.hypot(g.player.x - x, g.player.y - y), net: document.getElementById('net').hidden } }, from)
  assert.ok(after.moved > 3, `continuou preso: ${JSON.stringify(after)}`)
  assert.ok(after.net && !on.track.some(indoors))
  assert.deepEqual(page.errors, [])
  console.log('espera e retomada ok')
  await page.close()
}

// 4. Correndo de carro pela cidade com cada arquivo demorando: nunca entra em prédio, e chega.
{
  const server = await servir({ pasta: 'dist-partes', trouble: (path) => /quadra|leve/.test(path) ? { wait: 900 } : undefined }), page = await open(server)
  await playing(page)
  await page.click('#direct')
  await ouvir(page)
  const run = await page.evaluate(async () => {
    const g = window.__game, track = [], waits = []
    g.renderer.setAnimationLoop(null)
    g.input.enabled = true
    let now = performance.now() + 1e6, held = 0
    // Um passeio em linha reta por cima de tudo, a 15 m/s: o pior caso para quem baixa.
    const path = [[-313, 361], [-60, 420], [300, 500], [300, 725], [-200, 900]]
    let [x, y] = path[0]
    for (const [tx, ty] of path.slice(1)) for (let guard = 0; Math.hypot(tx - x, ty - y) > 2 && guard < 4000; guard++) {
      const d = Math.hypot(tx - x, ty - y), next = [x + ((tx - x) / d) * 0.75, y + ((ty - y) / d) * 0.75]
      Object.assign(g.player, { x, y })
      g.city.ensure(x, y)
      if (g.city.gap(...next) > 1.5) [x, y] = next
      else held++
      track.push(g.city.gap(x, y))
      g.stream(now += 50)
      await new Promise((done) => setTimeout(done, 50))
    }
    return { steps: track.length, held, close: Math.min(...track), at: [x, y], info: g.city.info() }
  })
  assert.ok(run.close > 0.7 && Math.hypot(run.at[0] + 200, run.at[1] - 900) < 3, JSON.stringify(run))
  assert.ok(run.held < run.steps * 0.02, `esperou ${run.held} de ${run.steps} passos: o adiantamento não bastou`)
  assert.deepEqual(page.errors, [])
  console.log(`passeio a 15 m/s com 0,9 s por arquivo ok: esperou ${run.held} de ${run.steps} passos`)
  await page.close()
}

// 5. Continuar um jogo salvo longe do começo, antes de aquele lugar chegar: espera, e só então põe a pessoa lá.
{
  let blocked = true
  const server = await servir({ pasta: 'dist-partes', trouble: (path) => blocked && /quadra-0_/.test(path) ? { status: 503 } : undefined })
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } }), errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await holdable(page)
  await page.addInitScript((text) => {
    Element.prototype.requestPointerLock = undefined
    localStorage.setItem('floripa-city:jogo', text)
    localStorage.setItem('floripa-city:opcoes', JSON.stringify({ quality: 'baixa', weather: 'sol', time: 'tarde' }))
  }, saved)
  await page.goto(server.url)
  await playing(page)
  await page.click('#continue')
  await page.waitForTimeout(500)
  assert.equal(await page.evaluate(() => window.__game.stage()), 'menu')
  assert.match(await page.textContent('#saved'), /Trazendo/)
  blocked = false
  await page.waitForFunction(() => window.__game.stage() === 'playing', null, { timeout: 60000 })
  const at = await page.evaluate(() => [window.__game.player.x, window.__game.player.y])
  assert.ok(Math.hypot(at[0] - SAVED[0], at[1] - SAVED[1]) < 4 && !indoors(at), at.join())
  assert.deepEqual(errors, [])
  console.log('continuar com o lugar ainda a caminho ok')
  await page.close()
}

// 6. A versão nova apagou os arquivos da antiga: o jogo avisa e continua de pé com o que tem.
{
  let gone = false
  const server = await servir({ pasta: 'dist-partes', trouble: (path) => gone ? { status: 404 } : undefined }), page = await open(server)
  server.trouble = (path) => gone || (/quadra-(1|2|3)_/.test(path)) ? { status: 404 } : undefined
  await playing(page)
  gone = true
  await page.click('#direct')
  await ouvir(page)
  await page.evaluate(() => Object.assign(window.__game.player, { x: 60, y: 420 }))
  await page.waitForFunction(() => /versão nova/.test(document.getElementById('net').textContent), null, { timeout: 60000 })
  const frame = await page.evaluate(() => window.__game.renderer.info.render.frame)
  await page.waitForFunction((n) => window.__game.renderer.info.render.frame > n + 3, frame, { timeout: 60000 })
  assert.deepEqual(page.errors, [])
  console.log('aviso de versão nova ok')
}
await browser.close()
