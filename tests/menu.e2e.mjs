// Pausa, mapa grande e opções no navegador, no PC e no celular.
// Uso: npm run build && node tests/menu.e2e.mjs [pc|celular|deitado]
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { holdable, photo, ouvir } from './foto.mjs'
import { jogo } from './servidor.mjs'
const { chromium, devices } = createRequire(import.meta.url)('playwright')

const url = jogo
mkdirSync('test-output/menu', { recursive: true })

async function session(name, options, run, setup) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  try {
    const context = await browser.newContext(options)
    await holdable(context)
    if (setup) await context.addInitScript(setup)
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    const ready = () => page.waitForFunction(() => window.__game?.renderer.info.render.frame > 2)
    const kit = {
      page, context, ready,
      shot: (step) => photo(page, `test-output/menu/${name}-${step}.png`),
      panel: () => page.evaluate(() => (document.querySelector('#menu').open ? document.querySelector('#menu').dataset.panel : null)),
      where: () => page.evaluate(() => [window.__game.player.x, window.__game.player.y]),
      marker: () => page.evaluate(() => window.__game.hud.marker),
      view: () => page.evaluate(() => { const { x, y, scale } = window.__game.bigmap.view; return { x, y, scale } }),
      focus: () => page.evaluate(() => document.activeElement.id || document.activeElement.textContent.trim()),
      // Nada pode passar da largura da tela, nem ficar pequeno demais para o dedo.
      async fits() {
        const bad = await page.evaluate(() => {
          const out = []
          if (document.documentElement.scrollWidth > innerWidth) out.push('página larga')
          const menu = document.querySelector('#menu')
          if (menu.scrollWidth > menu.clientWidth) out.push('menu largo')
          const root = menu.open ? menu : document
          for (const b of root.querySelectorAll('button, label, input[type=range]')) {
            if (!b.checkVisibility({ visibilityProperty: true })) continue
            const r = b.getBoundingClientRect()
            if (r.left < 0 || r.right > innerWidth + 0.5 || r.height < 44 || r.width < 44) out.push(`${b.id || b.textContent}: ${Math.round(r.width)}x${Math.round(r.height)}`)
          }
          return out
        })
        assert.deepEqual(bad, [], name)
      },
    }
    await page.goto(url)
    await ready()
    await run(kit)
    assert.deepEqual(errors, [])
    console.log('ok:', name)
  } finally { await browser.close() }
}

const moved = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
const frames = (page) => page.evaluate(() => window.__game.renderer.info.render.frame)

const sound = (page) => page.evaluate(() => window.__game.ambience.context?.state)

/** Deixa o navegador entregar os quadros e os avisos que já estão na fila. */
const settled = (page) => page.evaluate(() => new Promise((done) => {
  let left = 4
  const wait = () => { if (left--) requestAnimationFrame(wait); else done() }
  wait()
}))

/** Em pausa, nem o personagem, nem os quadros, nem o som andam. */
async function frozen({ page, where }) {
  // Um quadro pedido antes da pausa ainda pode sair dela.
  await settled(page)
  const a = await where(), n = await frames(page)
  await page.waitForTimeout(700)
  assert.deepEqual(await where(), a)
  assert.equal(await frames(page), n)
  assert.equal(await sound(page), 'suspended')
}

const runs = {
  pc: () => session('pc', { viewport: { width: 960, height: 540 } }, async (k) => {
    const { page, shot, panel, where, marker, view, focus, fits, ready } = k
    await shot('0-inicio')
    await fits()
    await page.click('#direct')
    await page.waitForFunction(() => window.__game.stage() === 'playing')
    await ouvir(page)
    await page.keyboard.down('KeyW')
    const from = await where()
    await page.waitForFunction(([x, y]) => Math.hypot(window.__game.player.x - x, window.__game.player.y - y) > 0.8, from)

    await page.keyboard.press('KeyP')
    assert.equal(await panel(), 'pausa')
    assert.equal(await focus(), 'resume')
    await frozen(k)
    await shot('1-pausa')
    await fits()
    // Teclado: setas andam na lista; o foco volta para o botão que abriu o painel.
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    assert.equal(await panel(), 'opcoes')
    await fits()
    await shot('2-opcoes')
    await page.keyboard.press('Escape')
    assert.deepEqual([await panel(), await focus()], ['pausa', 'Opções'])
    await page.click('[data-open=controles]')
    await shot('3-controles')
    await fits()
    await page.keyboard.press('Escape')
    await page.keyboard.up('KeyW')
    await page.click('#resume')
    assert.equal(await panel(), null)
    await page.waitForFunction(() => window.__game.ambience.context.state === 'running')
    const still = await where()
    await page.waitForTimeout(600)
    assert.ok(moved(still, await where()) < 0.3, 'ninguém continua andando depois da pausa')
    await page.keyboard.down('KeyW')
    await page.waitForFunction(([x, y]) => Math.hypot(window.__game.player.x - x, window.__game.player.y - y) > 0.5, still)
    await page.keyboard.up('KeyW')

    // Perder o mouse (o Esc que o navegador engole) também pausa.
    await page.mouse.click(400, 300)
    const locked = await page.waitForFunction(() => document.pointerLockElement, null, { timeout: 4000 }).then(() => true, () => false)
    console.log('  mouse preso neste navegador:', locked)
    if (locked) {
      await page.evaluate(() => document.exitPointerLock())
      await page.waitForFunction(() => document.querySelector('#menu').open)
      assert.equal(await panel(), 'pausa')
      await page.click('#resume')
    }

    // Mapa: abre com M, arrasta, aproxima e marca.
    await page.keyboard.press('KeyM')
    await page.waitForTimeout(400)
    assert.equal(await panel(), 'mapa')
    await frozen(k)
    await shot('4-mapa')
    await fits()
    const a = await view()
    await page.mouse.move(500, 300)
    await page.mouse.down()
    await page.mouse.move(420, 260, { steps: 4 })
    await page.mouse.up()
    const b = await view()
    assert.ok(Math.abs((b.x - a.x) * a.scale - 80) < 1 && Math.abs((a.y - b.y) * a.scale - 40) < 1, 'arrastar acompanha o cursor')
    assert.equal(await marker(), null)
    await page.mouse.wheel(0, -300)
    await page.waitForFunction((s) => window.__game.bigmap.view.scale > s, b.scale)
    await page.mouse.click(520, 250)
    const pin = await marker()
    assert.ok(pin)
    await page.waitForTimeout(200)
    await shot('5-marcador')
    await page.keyboard.press('KeyM')
    assert.equal(await panel(), null)
    await page.waitForTimeout(500)
    assert.match(await page.textContent('#pin'), /Marcador a \d+ m/)
    await shot('6-jogo-com-marcador')
    // Pelo minimapa; clicar em cima do marcador remove. O mouse preso cobriria o minimapa.
    await page.evaluate(() => document.querySelector('#radar').click())
    const [px, py] = await page.evaluate(() => {
      const { bigmap, hud } = window.__game, box = document.querySelector('#bigmap').getBoundingClientRect()
      const [x, y] = bigmap.view.toScreen(hud.marker)
      return [x + box.left, y + box.top]
    })
    await page.mouse.click(px, py)
    assert.equal(await marker(), null)
    for (let i = 0; i < 6; i++) await page.click('#map-out')
    await page.waitForTimeout(200)
    await shot('7-mapa-longe')
    await page.mouse.click(20, 440)
    assert.equal(await marker(), null)
    assert.match(await page.textContent('#map-status'), /não dá/)
    for (let i = 0; i < 9; i++) await page.click('#map-in')
    await page.waitForTimeout(200)
    await shot('8-mapa-perto')
    await page.focus('#bigmap')
    await page.keyboard.press('Enter')
    assert.ok(await marker())
    await page.click('#map-remove')
    assert.equal(await marker(), null)
    await page.keyboard.press('Escape')
    assert.equal(await panel(), null)

    // Opções valem na hora e depois de recarregar.
    await page.keyboard.press('KeyP')
    await page.click('[data-name=pausa] [data-open=opcoes]')
    await page.click('[value=baixa]')
    await page.focus('#volume')
    await page.keyboard.press('Home')
    assert.equal(await page.textContent('#volume-value'), 'Mudo')
    await page.focus('#sensitivity')
    await page.keyboard.press('ArrowRight')
    await page.click('#opt-invertY')
    await page.click('#opt-minimap')
    await page.click('#opt-fps')
    await page.waitForTimeout(500)
    await shot('9-opcoes-mudadas')
    const live = () => page.evaluate(() => ({
      ratio: window.__game.renderer.getPixelRatio(), sombra: window.__game.suns.some((s) => s.castShadow),
      volume: window.__game.ambience.level, sens: window.__game.input.sensitivity, y: window.__game.input.invertY,
      radar: document.querySelector('#radar').checkVisibility(), fps: !document.querySelector('#fps').hidden,
    }))
    const wanted = { ratio: 1, sombra: false, volume: 0, sens: 1.1, y: true, radar: false, fps: true }
    assert.deepEqual(await live(), wanted)
    await page.keyboard.press('KeyP')
    await page.waitForTimeout(1500)
    assert.match(await page.textContent('#fps'), /\d+ fps/)
    await shot('10-sem-minimapa')
    await page.reload()
    await ready()
    assert.deepEqual(await live(), wanted)

    // Opções também pelo começo; o foco volta e o jogo não começa sozinho.
    await page.click('#start-options')
    await page.click('[value=alta]')
    await page.click('[data-name=opcoes] [data-back]')
    assert.deepEqual([await panel(), await focus()], [null, 'start-options'])
    assert.equal(await page.evaluate(() => window.__game.stage()), 'menu')
    assert.ok((await live()).sombra)

    // Recomeçar e rever a abertura.
    await page.click('#direct')
    // Há um jogo salvo da primeira parte: começar outro pede confirmação.
    await page.click('#start-new')
    await page.waitForFunction(() => window.__game.stage() === 'playing')
    // Com o mouse preso não dá para apontar o botão: um clique em qualquer lugar passa a fala.
    await page.waitForSelector('#talk:not([hidden])')
    if (await page.waitForFunction(() => document.pointerLockElement, null, { timeout: 4000 }).then(() => true, () => false)) {
      await page.mouse.click(400, 100)
      assert.ok(await page.isHidden('#talk'), 'o clique não passou a fala')
    } else await ouvir(page)
    await page.evaluate(() => { const { player, map } = window.__game; [player.x, player.y] = map.route[20] })
    await page.keyboard.press('KeyP')
    await page.click('#restart')
    assert.ok(moved(await where(), await page.evaluate(() => window.__game.map.route[0])) < 0.2)
    await page.keyboard.press('KeyP')
    await page.click('#replay')
    assert.equal(await page.evaluate(() => window.__game.stage()), 'opening')
    // O Esc que solta o mouse durante a abertura também pula.
    if (await page.waitForFunction(() => document.pointerLockElement, null, { timeout: 4000 }).then(() => true, () => false)) {
      // O mouse já está preso, mas o jogo só fica sabendo pelo aviso, que sai junto com um quadro.
      await settled(page)
      await page.evaluate(() => document.exitPointerLock())
    } else await page.keyboard.press('Space')
    await page.waitForFunction(() => window.__game.stage() === 'playing')
    assert.equal(await panel(), null)
    // Aba escondida.
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    assert.equal(await panel(), 'pausa')
    // Voltar para a aba não religa o som enquanto a pausa estiver aberta.
    await page.evaluate(() => {
      delete document.hidden
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await page.waitForTimeout(300)
    assert.equal(await sound(page), 'suspended')
  }),

  celular: () => {
    const { defaultBrowserType: _, ...phone } = devices['Pixel 7']
    return session('celular', { ...phone, viewport: { width: 360, height: 640 } }, async (k) => {
      const { page, context, shot, panel, marker, view, where, fits } = k
      await shot('0-inicio')
      await fits()
      await page.tap('#direct')
      await page.waitForFunction(() => window.__game.stage() === 'playing')
      await ouvir(page)
      const cdp = await context.newCDPSession(page)
      const touch = (type, ...points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) })
      const from = await where()
      await touch('touchStart', [90, 480])
      await touch('touchMove', [90, 420])
      await page.waitForFunction(([x, y]) => Math.hypot(window.__game.player.x - x, window.__game.player.y - y) > 0.5, from)
      await touch('touchEnd')
      await page.waitForTimeout(900)
      await shot('1-jogo')
      await fits()
      await page.tap('#pause')
      assert.equal(await panel(), 'pausa')
      await frozen(k)
      await shot('2-pausa')
      await fits()
      for (const name of ['opcoes', 'controles']) {
        await page.tap(`[data-name=pausa] [data-open=${name}]`)
        await shot(`3-${name}`)
        await fits()
        await page.tap(`[data-name=${name}] [data-back]`)
        assert.equal(await panel(), 'pausa')
      }
      await page.tap('#resume')
      assert.equal(await panel(), null)

      await page.tap('#radar')
      assert.equal(await panel(), 'mapa')
      await page.waitForTimeout(300)
      await fits()
      const a = await view()
      await touch('touchStart', [200, 300])
      for (let i = 1; i <= 5; i++) await touch('touchMove', [200 - i * 10, 300])
      await touch('touchEnd')
      const b = await view()
      assert.ok(b.x > a.x + 10, 'arrastar move o mapa')
      await touch('touchStart', [150, 300], [210, 300])
      for (let i = 1; i <= 5; i++) await touch('touchMove', [150 - i * 8, 300], [210 + i * 8, 300])
      await touch('touchEnd')
      const c = await view()
      assert.ok(c.scale > b.scale * 1.8, `pinça aproxima: ${b.scale} -> ${c.scale}`)
      assert.equal(await marker(), null, 'pinça e arrasto não marcam')
      await page.touchscreen.tap(140, 260)
      assert.ok(await marker())
      await page.waitForTimeout(200)
      await shot('4-mapa')
      await fits()
      await page.tap('[data-name=mapa] [data-back]')
      assert.equal(await panel(), null)
      await page.waitForTimeout(500)
      await shot('5-jogo-com-marcador')
    }, () => {
      // Como em um iframe sem permissão: só de ler, já dá erro.
      Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('bloqueado', 'SecurityError') } })
    })
  },

  deitado: () => {
    const { defaultBrowserType: _, ...phone } = devices['Pixel 7']
    return session('deitado', { ...phone, viewport: { width: 640, height: 320 } }, async ({ page, shot, fits }) => {
      await fits()
      await shot('0-inicio')
      await page.tap('#direct')
      await ouvir(page)
      await page.waitForTimeout(1500)
      await shot('1-jogo')
      await fits()
      await page.tap('#pause')
      await shot('2-pausa')
      await fits()
      await page.tap('[data-name=pausa] [data-open=opcoes]')
      await shot('3-opcoes')
      await fits()
      await page.tap('[data-name=opcoes] [data-back]')
      await page.tap('[data-name=pausa] [data-open=mapa]')
      await page.waitForTimeout(300)
      await shot('4-mapa')
      await fits()
    })
  },
}

// Um navegador por vez: sem placa de vídeo, dois juntos ficam lentos demais.
for (const name of process.argv[2] ? [process.argv[2]] : Object.keys(runs)) {
  try { await runs[name]() } catch (e) { console.error(name, e); process.exitCode = 1 }
}
