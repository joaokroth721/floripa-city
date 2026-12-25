// Jogo salvo no navegador, no PC e no celular: fechar no meio da missão, continuar e terminar; salvo estragado, de versão
// antiga e bloqueado; copiar, colar e apagar. Uso: npm run build && node tests/save.e2e.mjs [pc|antigos|estados|celular|deitado|bloqueado]
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { chegar, holdable, ouvir, photo } from './foto.mjs'
const { chromium, devices } = createRequire(import.meta.url)('playwright')

const url = new URL('../dist/index.html', import.meta.url).href
const sample = (name) => readFileSync(new URL(`./salvos/${name}`, import.meta.url), 'utf8')
const KEY = 'floripa-city:jogo', SPARE = 'floripa-city:jogo-anterior'
mkdirSync('test-output/save', { recursive: true })
const { defaultBrowserType: _, ...pixel } = devices['Pixel 7']
const phone = { ...pixel, viewport: { width: 360, height: 640 }, deviceScaleFactor: 1 }

async function session(name, options, run, setup) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  try {
    const context = await browser.newContext(options), errors = []
    await holdable(context)
    // Com o mouse preso, o navegador sem tela acumula quadros até travar; só menu.e2e.mjs testa isso.
    await context.addInitScript(() => { Element.prototype.requestPointerLock = undefined })
    if (setup) await context.addInitScript(setup)
    let page
    const kit = {
      context,
      get page() { return page },
      keys: !options.hasTouch,
      /** Fecha a aba, se houver, e abre outra: só o que foi guardado passa de uma para a outra. */
      async open(before) {
        if (page) await page.close({ runBeforeUnload: false })
        page = await context.newPage()
        page.on('pageerror', (e) => errors.push(e.message))
        page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
        if (before) {
          await page.addInitScript(([key, value]) => { if (!sessionStorage.posto) { localStorage.setItem(key, value); sessionStorage.posto = 1 } }, before)
        }
        await page.goto(url)
        await page.waitForFunction(() => window.__game?.renderer.info.render.frame > 1)
      },
      press: (selector) => (options.hasTouch ? page.tap(selector) : page.click(selector)),
      shot: (step) => photo(page, `test-output/save/${name}-${step}.png`),
      state: () => page.evaluate(() => {
        const { mission, player, stage, weather, hud, bag, wallet } = window.__game
        const entregas = mission.runs.find((r) => r.roteiro.id === 'entregas')
        return { estado: entregas.state, alvo: mission.target?.id, resta: entregas.left, recorde: entregas.best, x: player.x, y: player.y, rumo: player.heading, fase: stage(), tempo: weather.state(), marcador: hud.marker, peixes: bag.count('tainha'), saldo: wallet.balance }
      }),
      kept: (key = KEY) => page.evaluate((k) => localStorage.getItem(k), key),
      playing: () => page.waitForFunction(() => window.__game.stage() === 'playing'),
      visible: (selector) => page.isVisible(selector),
      /** Vai até alguém e conversa até o fim. */
      async talk(id) {
        await page.evaluate((id) => {
          const { mission, player, input } = window.__game, c = mission.contacts.find((p) => p.id === id)
          player.x = c.at[0] + Math.sin(c.facing) * 2
          player.y = c.at[1] + Math.cos(c.facing) * 2
          input.yaw = c.facing + Math.PI + 0.5
        }, id)
        await page.waitForFunction(() => document.getElementById('action-label').textContent === 'Conversar')
        await kit.press('#action')
        await page.waitForSelector('#talk:not([hidden])')
        for (let n = 0; n < 5 && await page.isVisible('#talk'); n++) await kit.press('#talk-next')
      },
      /** Abre um painel pela pausa. */
      async panel(id) {
        if (!await page.evaluate(() => window.__game.menu.isOpen)) await kit.press('#pause')
        await kit.press(`[data-name=pausa] [data-open=${id}]`)
      },
      // Nada pode passar da largura da tela, nem ficar pequeno demais para o dedo.
      async fits() {
        const bad = await page.evaluate(() => {
          const menu = document.querySelector('#menu'), root = menu.open ? menu : document, out = []
          if (document.documentElement.scrollWidth > innerWidth || menu.scrollWidth > menu.clientWidth) out.push('largo demais')
          for (const b of root.querySelectorAll('button, textarea')) {
            if (!b.checkVisibility({ visibilityProperty: true })) continue
            const r = b.getBoundingClientRect()
            if (r.left < 0 || r.right > innerWidth + 0.5 || r.height < 44 || r.width < 44) out.push(`${b.id || b.textContent}: ${Math.round(r.width)}x${Math.round(r.height)}`)
          }
          return out
        })
        assert.deepEqual(bad, [], name)
      },
    }
    await run(kit)
    assert.deepEqual(errors, [])
    console.log('ok:', name)
  } finally { await browser.close() }
}

/** Fecha no meio da entrega, reabre, continua e termina. */
async function whole(k) {
  await k.open()
  assert.equal(await k.visible('#continue'), false, 'sem jogo salvo não há o que continuar')
  await k.press('#direct')
  await k.playing()
  await chegar(k.page)
  assert.match(await k.page.textContent('#money'), /R\$.40,00/)
  await k.talk('nilo')
  assert.deepEqual([(await k.state()).peixes, (await k.state()).saldo], [3, 4000])
  // O aviso some sozinho; em máquina lenta, antes de a conversa acabar.
  await k.page.evaluate(() => {
    window.__gains = ''
    new MutationObserver(() => { window.__gains += document.querySelector('#gain').textContent }).observe(document.querySelector('#gain'), { childList: true })
  })
  await k.talk('zenaide')
  assert.deepEqual([(await k.state()).peixes, (await k.state()).saldo], [2, 5200])
  assert.match(await k.page.evaluate(() => window.__gains), /12,00.*Entrega/)
  await k.page.evaluate(() => window.__game.wallet.changed({ valor: 1200, motivo: 'entrega' })) // de novo, para a foto
  await k.shot('0-ganho')
  await k.fits()
  await k.page.evaluate(() => {
    const { hud, weather } = window.__game
    hud.marker = [-200, 300]
    weather.restore({ raining: true, left: 60, rain: 1, wet: 1 })
  })
  await k.page.waitForTimeout(600)
  // Esconder a aba guarda na hora, e pausa.
  await k.page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  const before = await k.state(), size = (await k.kept()).length
  assert.ok(size < 2000, `${size} letras`)

  await k.open()
  await k.shot('1-continuar')
  await k.fits()
  assert.match(await k.page.textContent('#saved'), /Jogo salvo em .*entrega em andamento, R\$.52,00/)
  // Jogar pergunta antes, e voltar atrás não muda nada.
  await k.press('#play')
  assert.ok(await k.visible('#start-ask'))
  await k.shot('2-pergunta')
  await k.fits()
  await k.press('#start-keep')
  assert.deepEqual([await k.visible('#start-ask'), (await k.state()).fase], [false, 'menu'])

  const took = await k.page.evaluate(() => { const t = performance.now(); document.querySelector('#continue').click(); return performance.now() - t })
  assert.equal((await k.state()).fase, 'playing', 'a abertura não se repete')
  const after = await k.state()
  console.log(`  continuar levou ${took.toFixed(0)} ms`)
  assert.deepEqual([after.estado, after.alvo], ['andando', 'didi'])
  assert.deepEqual([after.peixes, after.saldo], [2, 5200])
  assert.ok(before.resta - after.resta < 3 && before.resta >= after.resta - 0.01, `gelo: ${before.resta} -> ${after.resta}`)
  assert.ok(Math.hypot(after.x - before.x, after.y - before.y) < 1, 'mesmo lugar')
  assert.ok(Math.abs(Math.sin(after.rumo - before.rumo)) < 0.05, 'mesmo rumo')
  assert.ok(after.tempo.raining && after.tempo.rain > 0.9, 'continua chovendo')
  assert.deepEqual(after.marcador, [-200, 300])
  await k.page.waitForSelector('#countdown:not([hidden])')
  await k.page.waitForTimeout(1200)
  await k.shot('3-de-volta')
  await k.fits()
  for (const id of ['didi', 'marlene', 'nilo']) await k.talk(id)
  const end = await k.state()
  assert.equal(end.estado, 'feita')
  assert.ok(end.recorde > 0)
  assert.equal(end.peixes, 0)
  assert.ok(end.saldo > 7600, `saldo ${end.saldo}`)

  // Mochila: por tecla no PC, pelo botão no celular; a mesma tecla fecha.
  if (k.keys) await k.page.keyboard.press('KeyI')
  else await k.press('#bag')
  assert.match(await k.page.textContent('#bag-list'), /Nada na mochila/)
  assert.match(await k.page.textContent('#bag-history'), /Gorjeta.*Entrega/)
  await k.shot('4a-mochila-vazia')
  await k.fits()
  if (k.keys) await k.page.keyboard.press('KeyI')
  else await k.press('[data-name=mochila] [data-back]')
  assert.equal(await k.page.evaluate(() => window.__game.menu.isOpen), false)
}

/** Leva o jogo por texto e apaga tudo. */
async function carry(k) {
  await k.panel('salvo')
  await k.shot('4-jogo-salvo')
  await k.fits()
  await k.press('#save-copy')
  await k.page.waitForFunction(() => document.querySelector('#save-note').textContent)
  assert.match(await k.page.textContent('#save-note'), /^Copiado/)
  const text = await k.page.evaluate(() => navigator.clipboard.readText())
  assert.match(text, /^FLORIPA:/)

  await k.press('#save-paste')
  await k.press('#save-check')
  assert.match(await k.page.textContent('#save-note'), /antes de conferir/)
  await k.page.fill('#save-text', text.slice(0, -40))
  await k.press('#save-check')
  assert.match(await k.page.textContent('#save-note'), /incompleto/)
  // As letras digitadas no campo não são atalhos do menu.
  await k.page.fill('#save-text', '')
  await k.page.locator('#save-text').pressSequentially('pmi')
  assert.equal(await k.page.inputValue('#save-text'), 'pmi')
  await k.shot('5-colar')
  await k.fits()
  await k.page.fill('#save-text', sample('v2.json'))
  await k.press('#save-check')
  await k.shot('6-conferido')
  await k.fits()
  await k.press('#save-yes')
  assert.equal(await k.page.evaluate(() => window.__game.menu.isOpen), false)
  const now = await k.state()
  assert.deepEqual([now.estado, now.alvo, now.recorde, now.peixes, now.saldo], ['andando', 'didi', 92.4, 2, 1200])
  assert.ok(Math.hypot(now.x + 150.25, now.y - 262.5) < 1)
  assert.ok(await k.kept(SPARE), 'o jogo substituído fica guardado')
  await k.page.waitForFunction(([key]) => localStorage.getItem(key).includes('parte-que-nao-existe'), [KEY])

  await k.panel('mochila')
  assert.match(await k.page.textContent('#bag-list'), /Tainha.*× 2/)
  await k.shot('6a-mochila')
  await k.fits()
  await k.press('[data-name=mochila] [data-back]')
  await k.panel('salvo')
  await k.press('#save-erase')
  await k.shot('7-apagar')
  await k.fits()
  await k.press('#save-no')
  assert.equal((await k.state()).recorde, 92.4)
  await k.press('#save-erase')
  await k.press('#save-yes')
  const gone = await k.state()
  assert.deepEqual([gone.estado, gone.recorde, gone.marcador, gone.peixes, gone.saldo], ['livre', null, null, 0, 4000])
  await ouvir(k.page) // o jogo começou de novo, do áudio
  assert.equal(await k.kept(SPARE), null)
}

const runs = {
  pc: () => session('pc', { viewport: { width: 960, height: 540 }, permissions: ['clipboard-read', 'clipboard-write'] }, async (k) => {
    await whole(k)
    await carry(k)
  }),

  antigos: () => session('antigos', { viewport: { width: 640, height: 360 } }, async (k) => {
    // Jogar do zero: some a missão, fica o recorde.
    await k.open([KEY, sample('v2.json')])
    await k.press('#direct')
    await k.press('#start-new')
    await k.playing()
    assert.deepEqual([(await k.state()).estado, (await k.state()).recorde], ['livre', 92.4])

    // Versão antiga: só o recorde, direto para o jogo.
    await k.page.evaluate(() => localStorage.clear())
    await k.page.evaluate(() => { window.__game.session.active = false })
    await k.open(['floripa-entregas', sample('v1.json')])
    assert.equal(await k.visible('#continue'), false)
    await k.press('#direct')
    await k.playing()
    assert.equal((await k.state()).recorde, 92.4)
    await k.page.waitForFunction(([key]) => localStorage.getItem(key)?.includes('92.4'), [KEY])

    // Estragado: avisa, deixa jogar e guarda o original.
    await k.open([KEY, '{"jogo":"floripa-city","vers'])
    await k.shot('8-estragado')
    assert.match(await k.page.textContent('#saved'), /estragado/)
    await k.press('#direct')
    await k.playing()
    assert.equal(await k.kept(SPARE), '{"jogo":"floripa-city","vers')

    // Lugar que não serve mais: dentro de um prédio e fora do mapa.
    const inside = await k.page.evaluate(() => { const [x, y] = window.__game.places.find((p) => p.id === 'palacio').at; return { x, y } })
    for (const [spot, note, far] of [[inside, /mapa mudou/, 40], [{ x: 9000, y: 9000 }, /mapa mudou/, Infinity]]) {
      const file = JSON.parse(sample('v2.json'))
      file.partes.jogador = { ...spot, rumo: 0, ponte: false }
      await k.open([KEY, JSON.stringify(file)])
      await k.press('#continue')
      await k.playing()
      assert.match(await k.page.textContent('#toast'), note)
      const { x, y } = await k.state(), moved = Math.hypot(x - spot.x, y - spot.y)
      console.log(`  de ${Math.round(spot.x)},${Math.round(spot.y)} para ${x.toFixed(1)},${y.toFixed(1)}`)
      assert.ok(moved > 1 && moved < far)
      assert.ok(await k.page.evaluate(() => { const { walls, player } = window.__game; return walls.clearance(player.x, player.y, 0.35) > 0.33 }))
    }
    // Em cima da ponte a altura volta junto.
    const file = JSON.parse(sample('v2.json')), [x, y] = await k.page.evaluate(() => window.__game.deck.at(300, 1))
    file.partes.jogador = { x, y, rumo: 0, ponte: true }
    await k.open([KEY, JSON.stringify(file)])
    await k.press('#continue')
    await k.playing()
    assert.deepEqual(await k.page.evaluate(() => [window.__game.player.aloft, Math.round(window.__game.player.floor)]), [true, 30])
  }),

  // De qualquer jeito que se feche, volta-se a pé, em um lugar de onde dá para sair andando.
  estados: () => session('estados', { viewport: { width: 640, height: 360 } }, async (k) => {
    await k.open()
    await k.press('#direct')
    await ouvir(k.page)
    for (const [name, near, way] of [
      ['dirigindo', 5, 'carro'], ['pedalando', 3, 'bicicleta'], ['sentado', 3, 'banco'], ['pedalando na ponte', 1, 'ponte'], ['no elevado', 0.5, 'elevado'],
      ['na Catedral', 0.5, [20, 0]], ['na ala do Mercado', 0.5, 'mercado'], ['conversando', 1, 'nilo'],
    ]) {
      await k.playing()
      const from = await k.page.evaluate(async (way) => {
        const { actions, player, life, street, deck, places, mission, input, session, city, tick } = window.__game
        const take = (text, x, y) => {
          player.stand(x, y)
          city.ensure(x, y)
          const offer = actions.options().find((o) => o.text === text)
          if (!offer) throw new Error(`sem ${text}: ${actions.options().map((o) => o.text)}`)
          offer.act()
        }
        const bike = () => [...actions.interactions.sources].flatMap((s) => [...s(player)]).find((o) => o.text === 'Pedalar').at
        actions.reset()
        if (way === 'carro') {
          const c = life.parked[0]
          take(c.ficha.enter, c.x + Math.cos(c.heading) * 1.6, c.y - Math.sin(c.heading) * 1.6)
          input.read = () => ({ x: 0, y: 1, run: false, jump: false })
          for (let i = 0; i < 90; i++) tick(1 / 30)
        } else if (way === 'bicicleta' || way === 'ponte') {
          take('Pedalar', ...bike())
          if (way === 'ponte') {
            player.ride(...deck.at(300, 1), player.heading, 30)
          }
          input.read = () => ({ x: 0, y: 0.5, run: false, jump: false })
          for (let i = 0; i < 40; i++) tick(1 / 30)
        } else if (way === 'banco') {
          const b = street.present.find((s) => s.kind.seat && !s.body), out = [-Math.sin(b.angle) * b.kind.seat.front, Math.cos(b.angle) * b.kind.seat.front]
          take('Sentar', b.x + out[0] * 0.8, b.y + out[1] * 0.8)
          tick(1 / 30)
        } else if (way === 'nilo') {
          const c = mission.contacts.find((p) => p.id === 'nilo')
          take('Conversar', c.at[0] + Math.sin(c.facing) * 1.5, c.at[1] + Math.cos(c.facing) * 1.5)
        } else if (way === 'elevado') {
          player.stand(-671.7, 121)
          city.ensure(-671.7, 121)
          player.ride(-671.7, 121, 0, 6.2)
          if (player.floor < 5) throw new Error(`o elevado não está ali: ${player.floor}`)
        } else if (way === 'mercado') {
          player.stand(-288.5, 325.4) // corredor da ala norte
        } else {
          const { front: { a, b } } = places.find((p) => p.id === 'catedral'), l = Math.hypot(b[0] - a[0], b[1] - a[1]), c = (b[0] - a[0]) / l, s = (b[1] - a[1]) / l
          player.stand((a[0] + b[0]) / 2 - way[0] * s, (a[1] + b[1]) / 2 + way[0] * c)
        }
        const now = { x: player.x, y: player.y, floor: player.floor, state: actions.now.name }
        session.now()
        // O que acontecer daqui até fechar não conta.
        session.active = false
        return now
      }, way)
      const expect = { carro: 'dirigindo', bicicleta: 'pedalando', ponte: 'pedalando', banco: 'sentado', nilo: 'conversando' }[way] ?? 'a pé'
      assert.equal(from.state, expect)
      await k.open()
      await k.press('#continue')
      await k.playing()
      const got = await k.page.evaluate(() => {
        const { actions, player, walls, input, tick } = window.__game, { x, y, floor } = player
        const out = { state: actions.now.name, body: player.body.visible, enabled: input.enabled, x, y, floor, room: player.aloft ? 1 : walls.clearance(x, y, 0.35), toast: document.querySelector('#toast').textContent }
        // Anda para os quatro lados: em algum deles precisa haver saída.
        out.walked = Math.max(...[0, 1.57, 3.14, 4.71].map((yaw) => {
          player.ride(x, y, yaw, floor)
          input.read = () => ({ x: 0, y: 1, run: false, jump: false })
          input.yaw = yaw
          for (let i = 0; i < 30; i++) tick(1 / 30)
          return Math.hypot(player.x - x, player.y - y)
        }))
        return out
      })
      const moved = Math.hypot(got.x - from.x, got.y - from.y)
      console.log(`  ${name}: a ${moved.toFixed(2)} m, piso ${from.floor.toFixed(1)} -> ${got.floor.toFixed(1)}, andou ${got.walked.toFixed(1)} m`)
      assert.deepEqual([got.state, got.body, got.enabled], ['a pé', true, true], name)
      assert.ok(moved <= near && Math.abs(got.floor - from.floor) < 0.6, name)
      assert.ok(got.room > 0.33 && got.walked > 1, name)
      assert.match(got.toast, /retomado/)
      await k.shot(name.replaceAll(' ', '-'))
    }
  }),

  celular: () => session('celular', { ...phone, permissions: ['clipboard-read', 'clipboard-write'] }, async (k) => {
    await whole(k)
    await carry(k)
  }),

  deitado: () => session('deitado', { ...phone, viewport: { width: 640, height: 320 } }, async (k) => {
    await k.open([KEY, sample('v2.json')])
    await k.shot('1-continuar')
    await k.fits()
    await k.press('#play')
    await k.shot('2-pergunta')
    await k.fits()
    await k.press('#start-keep')
    await k.press('#continue')
    await k.playing()
    await k.page.waitForTimeout(1200)
    await k.shot('3-de-volta')
    await k.fits()
    await k.panel('salvo')
    await k.shot('4-jogo-salvo')
    await k.fits()
    await k.press('[data-name=salvo] [data-back]')
    await k.shot('5-pausa')
    await k.fits()
    await k.panel('mochila')
    await k.shot('6-mochila')
    await k.fits()
  }),

  // Como no jogo publicado, em um iframe sem permissão de gravar nem de copiar.
  bloqueado: () => session('bloqueado', phone, async (k) => {
    await k.open()
    assert.match(await k.page.textContent('#saved'), /não guarda/)
    await k.shot('1-inicio')
    await k.fits()
    await k.press('#direct')
    await k.playing()
    await chegar(k.page)
    await k.talk('nilo')
    assert.equal((await k.state()).estado, 'andando')
    await k.panel('salvo')
    await k.press('#save-copy')
    await k.page.waitForFunction(() => document.querySelector('#save-note').textContent)
    await k.shot('2-copiar')
    await k.fits()
    const text = await k.page.inputValue('#save-out')
    assert.match(text, /^FLORIPA:/)
    // O texto copiado vale em outra visita.
    await k.open()
    await k.press('#direct')
    await k.playing()
    await ouvir(k.page)
    await k.panel('salvo')
    await k.press('#save-paste')
    await k.page.fill('#save-text', text)
    await k.press('#save-check')
    await k.press('#save-yes')
    assert.deepEqual([(await k.state()).estado, (await k.state()).alvo], ['andando', 'zenaide'])
  }, () => {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('bloqueado', 'SecurityError') } })
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new DOMException('bloqueado', 'NotAllowedError')) } })
  }),
}

// Sem nada, só o PC e os jogos antigos: o resto roda em save-estados e save-celular.e2e.mjs, para caber no tempo do GitHub.
for (const name of (process.argv[2] ?? 'pc,antigos').split(',')) {
  try { await runs[name]() } catch (e) { console.error(name, e); process.exitCode = 1 }
}
