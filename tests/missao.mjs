// O que os roteiros das missões do Mercado têm em comum: abrir um jogo salvo, falar, apertar o botão e andar até o alvo.
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { holdable, photo } from './foto.mjs'
import { jogo } from './servidor.mjs'
const { chromium, devices } = createRequire(import.meta.url)('playwright')

const { defaultBrowserType: _, ...phone } = devices['Pixel 7']
const TELAS = { pc: { viewport: { width: 960, height: 540 } }, celular: { ...phone, viewport: { width: 360, height: 640 }, deviceScaleFactor: 1 } }

/** Joga roteiro(ferramentas) no PC e no celular, ou só no que veio na linha de comando, e confere que nada deu erro na página. */
export async function jogar(pasta, roteiro) {
  mkdirSync(`test-output/${pasta}`, { recursive: true })
  for (const [name, options] of Object.entries(TELAS)) {
    if (process.argv[2] && process.argv[2] !== name) continue
    const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
    const context = await browser.newContext(options), errors = [], pc = name === 'pc'
    await holdable(context)
    // Com o mouse preso, o navegador sem tela acumula quadros até travar; só menu.e2e.mjs testa isso.
    await context.addInitScript(() => {
      Element.prototype.requestPointerLock = undefined
      localStorage.setItem('floripa-city:opcoes', JSON.stringify({ weather: 'sol', time: 'dia' }))
    })
    let page
    const t = {
      pc, name,
      get page() { return page },
      shot: (step) => photo(page, `test-output/${pasta}/${name}-${step}.png`),
      press: (selector) => pc ? page.click(selector) : page.tap(selector),
      /** Continua deste jogo salvo ou, sem ele, do que a página de antes guardou. */
      async open(salvo) {
        if (page) {
          await page.evaluate((keep) => { const { session } = window.__game; if (keep) session.now(); session.active = false }, !salvo)
          await page.close({ runBeforeUnload: false })
        }
        page = await context.newPage()
        page.on('pageerror', (e) => errors.push(e.message))
        page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
        if (salvo) await page.addInitScript((raw) => { if (!sessionStorage.posto) { localStorage.setItem('floripa-city:jogo', raw); sessionStorage.posto = 1 } }, JSON.stringify(salvo))
        await page.goto(jogo)
        await page.waitForFunction(() => window.__game?.renderer.info.render.frame > 1)
        await t.press('#continue')
        await page.waitForFunction(() => window.__game.stage() === 'playing')
      },
      state: () => page.evaluate(() => {
        const { mission, wallet, actions } = window.__game, { roteiro, step, state } = mission.now
        return { missao: roteiro.id, passo: roteiro.passos[step].id, estado: state, saldo: wallet.balance, escolhas: mission.escolhas, maos: mission.hands?.id ?? null, jeito: actions.now.name }
      }),
      goal: (text) => page.waitForFunction((text) => document.getElementById('goal').textContent.startsWith(text), text),
      async act(label) {
        await page.waitForFunction((label) => document.getElementById('action-label').textContent === label, label)
        await (pc ? page.keyboard.press('KeyE') : page.tap('#action'))
      },
      /** Passa as falas até o fim ou até uma pergunta. photos: { número da fala: nome da foto }. */
      async hear(photos = {}) {
        await page.waitForSelector('#talk:not([hidden])')
        const said = []
        for (let n = 0; n < 9 && await page.isVisible('#talk'); n++) {
          said.push(`${await page.textContent('#talk-who')}: ${await page.textContent('#talk-text')}`)
          if (photos[n]) { await page.waitForTimeout(700); await t.shot(photos[n]) }
          if (await page.isVisible('#talk-answers')) break
          await (pc ? page.keyboard.press('KeyE') : page.tap('#talk-next'))
        }
        return said
      },
      /** Anda de verdade até o alvo da missão, pelos comandos, e olha para ele. Passa de um ponto a outro sem parede no meio. */
      async walk(points = [], stop = 1.3) {
        const left = await page.evaluate(([points, stop]) => {
          const { mission, player, input, tick } = window.__game, read = input.read, list = [...points, mission.target.at]
          let far = Infinity
          for (const [i, [x, y]] of list.entries()) for (let n = 0; n < 1200 && (far = Math.hypot(x - player.x, y - player.y)) > (i < list.length - 1 ? 0.8 : stop); n++) {
            input.yaw = Math.atan2(x - player.x, y - player.y)
            input.read = () => ({ x: 0, y: 1, run: true, jump: false })
            tick(1 / 30)
          }
          input.read = read
          return far
        }, [points, stop])
        assert.ok(left <= stop + 0.05, `não chegou ao alvo: faltam ${left.toFixed(1)} m, em ${JSON.stringify(await t.state())}`)
      },
      /** Fica na frente do alvo, a tantos metros, olhando um pouco de lado. */
      front: (away, side = 0.4) => page.evaluate(([away, side]) => {
        const { mission: { target: { at: [x, y], facing } }, player, input } = window.__game
        player.stand(x + Math.sin(facing) * away, y + Math.cos(facing) * away)
        input.yaw = facing + Math.PI + side
      }, [away, side]),
      /** Os elementos cabem na tela, sem rolar, e o menor lado deles. */
      box: (selector) => page.evaluate((selector) => {
        const all = [...document.querySelectorAll(selector)].filter((e) => e.checkVisibility()).map((e) => e.getBoundingClientRect())
        return { menor: Math.min(...all.map((r) => Math.min(r.width, r.height))), dentro: all.length > 0 && all.every((r) => r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight) && document.documentElement.scrollWidth <= innerWidth, quantos: all.length }
      }, selector),
    }
    await roteiro(t)
    assert.deepEqual(errors, [])
    await browser.close()
    console.log(`${pasta} ok:`, name)
  }
}
