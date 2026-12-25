// Dia e noite no navegador: abertura no fim de tarde, opção de hora, sem recompilar shader nem dar tranco, nos dois aparelhos.
// Uso: npm run build && node tests/luz.e2e.mjs
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { holdable, photo, ouvir } from './foto.mjs'
const { chromium, devices } = createRequire(import.meta.url)('playwright')

mkdirSync('test-output/luz', { recursive: true })
const { defaultBrowserType: _, ...phone } = devices['Pixel 7']

async function run(name, options, quality) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  try {
    const context = await browser.newContext(options)
    await holdable(context)
    const page = await context.newPage(), errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 600)))
    const shot = (step) => photo(page, `test-output/luz/${name}-${step}.png`)
    await page.addInitScript((quality) => {
      Element.prototype.requestPointerLock = undefined
      if (!localStorage.getItem('floripa-city:opcoes')) localStorage.setItem('floripa-city:opcoes', JSON.stringify({ quality, weather: 'sol', time: 'noite' }))
    }, quality)
    await page.goto(new URL('../dist/index.html', import.meta.url).href)
    await page.waitForFunction(() => window.__game?.renderer.info.render.frame > 1)

    // A abertura é no fim de tarde mesmo para quem escolheu noite; pular leva direto à hora pedida.
    assert.ok(await page.evaluate(() => Math.abs(window.__game.time.hour - 18.33) < 0.02), 'menu no fim de tarde')
    await page.click('#play')
    await page.waitForFunction(() => window.__game.stage() === 'opening' && window.__game.flight() > 0.2)
    assert.ok(await page.evaluate(() => Math.abs(window.__game.time.hour - 18.33) < 0.02), 'voo no fim de tarde')
    await page.click('#skip')
    await page.waitForFunction(() => window.__game.stage() === 'playing' && window.__game.lights.mesh.visible)
    assert.equal(await page.evaluate(() => window.__game.time.hour), 21.5)
    await ouvir(page)
    await shot('1-noite')

    // Começo de novo, só com o fim de tarde na tela; depois, com os quadros parados, percorre o dia inteiro à mão.
    await page.evaluate(() => localStorage.setItem('floripa-city:opcoes', localStorage.getItem('floripa-city:opcoes').replace('noite', 'tarde')))
    await page.reload()
    await page.waitForFunction(() => window.__game?.renderer.info.render.frame > 1)
    // Com jogo guardado, Direto perguntaria antes de substituí-lo; em file:// este navegador às vezes esquece o que foi guardado.
    const saved = await page.isVisible('#continue')
    await page.click(saved ? '#continue' : '#direct')
    if (!saved) await ouvir(page)
    await page.waitForFunction((n) => window.__game.stage() === 'playing' && window.__game.renderer.info.render.frame > n + 6, await page.evaluate(() => window.__game.renderer.info.render.frame))
    await page.evaluate(() => window.__hold())
    const day = await page.evaluate(() => {
      const g = window.__game, { renderer: { info, domElement: canvas }, time, governor } = g, bright = {}
      const tiny = document.createElement('canvas'), c = tiny.getContext('2d', { willReadFrequently: true })
      tiny.width = 32; tiny.height = 32
      // O sol pede sombras e a lua também: tudo o que se liga à noite já tem de estar pronto antes dela.
      const frame = () => { governor.rest(); g.tick(0.05); g.show(0.05); g.draw() }
      // Rua comum, longe da fachada iluminada do Mercado.
      Object.assign(g.player, { x: -560, y: 980 }); g.input.yaw = 0.5
      time.jump(18.33); time.mode = 'passa'; frame(); frame()
      const programs = info.programs.length, textures = info.memory.textures
      for (const h of [18.33, 19.1, 19.6, 21.5, 2, 5.1, 5.8, 9, 12.2, 16]) {
        time.jump(h); frame()
        c.drawImage(canvas, 0, 0, 32, 32)
        const px = c.getImageData(0, 0, 32, 32).data
        let sum = 0, low = 0
        for (let i = 0; i < px.length; i += 4) { const v = px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11; sum += v / 1024; if (i >= px.length / 2) low += v / 512 }
        bright[h] = [Math.round(sum), Math.round(low)]
      }
      return { programs, after: info.programs.length, textures, afterTextures: info.memory.textures, bright, lights: g.lights.info }
    })
    console.log(name, JSON.stringify(day))
    assert.equal(day.after, day.programs, 'nenhum shader novo ao longo do dia')
    assert.equal(day.afterTextures, day.textures, 'nenhuma textura nova ao longo do dia')
    assert.ok(day.lights.lamps > 60, 'há postes acesos em volta')
    assert.ok(day.bright[21.5][0] < day.bright[12.2][0] * 0.7, 'a noite é mais escura que o dia')
    assert.ok(day.bright[21.5][1] > 14, 'à noite dá para ver o chão')
    await page.evaluate(() => window.__release())

    // A opção no menu vale na hora em que se volta ao jogo e fica guardada.
    await page.click('#pause')
    await page.click('#menu [data-name=pausa] [data-open=opcoes]')
    await page.check('[name=time][value=dia]', { force: true })
    await shot('2-opcoes')
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('floripa-city:opcoes')).time), 'dia')
    assert.ok(await page.evaluate(() => { const m = document.getElementById('menu'); return m.scrollWidth <= m.clientWidth }), 'o menu cabe na largura')
    await page.click('[data-name=opcoes] > [data-back]')
    await page.click('#resume')
    await page.waitForFunction(() => window.__game.time.hour === 15, null, { timeout: 60000 })
    await shot('3-dia')

    // Farol do carro de quem joga e poste derrubado, que apaga.
    const dark = await page.evaluate(() => {
      const g = window.__game, { street } = g
      const item = street.present.find((i) => i.kind.light && !i.body), before = street.lamps().length
      const car = { x: item.x - 2, y: item.y, heading: Math.PI / 2, speed: 14, length: 4.2 }
      street.strike(car, 0.05)
      return before - street.lamps().length
    })
    assert.ok(dark >= 1, 'o poste no chão não ilumina mais')
    assert.deepEqual(errors, [])
    console.log(name, 'dia e noite ok')
  } finally { await browser.close() }
}

await run('pc', { viewport: { width: 560, height: 315 } }, 'media')
await run('celular', phone, 'baixa')
