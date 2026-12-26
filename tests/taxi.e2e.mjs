// Missão 3, "Turno do Tainha". No PC, inteira: a primeira corrida é dirigida de ponta a ponta; nas outras o táxi aparece perto do ponto
// e encosta. O trânsito sai da rua depois do primeiro embarque: quem dirige aqui não sabe sair de um nó. No celular, os jogos salvos no meio, os toques e as telas estreitas.
// Uso: npm run build && node tests/taxi.e2e.mjs [pc|celular]
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { rota, volante } from './estrada.ts'
import { holdable, photo } from './foto.mjs'
import { jogo } from './servidor.mjs'
const { chromium, devices } = createRequire(import.meta.url)('playwright')

mkdirSync('test-output/taxi', { recursive: true })
const salvos = JSON.parse(readFileSync(new URL('./salvos/v4-taxi.json', import.meta.url), 'utf8'))
const salvo = (passo, onde = {}) => {
  const { partes, ...resto } = salvos.find((s) => s.passo === passo).salvo
  return JSON.stringify({ ...resto, partes: { ...partes, jogador: { ...partes.jogador, ...onde } } })
}
const { defaultBrowserType: _, ...phone } = devices['Pixel 7']

for (const [name, options] of [['pc', { viewport: { width: 960, height: 540 } }], ['celular', { ...phone, viewport: { width: 360, height: 640 }, deviceScaleFactor: 1, reducedMotion: 'reduce' }]]) {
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
  const shot = (step) => photo(page, `test-output/taxi/${name}-${step}.png`)
  const press = (selector) => pc ? page.click(selector) : page.tap(selector)
  /** Abre o jogo guardado neste passo e continua. */
  const open = async (raw) => {
    if (page) {
      await page.evaluate(() => { window.__game.session.active = false }) // esta página não grava mais nada
      await page.close({ runBeforeUnload: false })
    }
    page = await context.newPage()
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    await page.addInitScript((raw) => { if (!sessionStorage.posto) { localStorage.setItem('floripa-city:jogo', raw); sessionStorage.posto = 1 } }, raw)
    await page.goto(jogo)
    await page.waitForFunction(() => window.__game?.renderer.info.render.frame > 1)
    await press('#continue')
    await page.waitForFunction(() => window.__game.stage() === 'playing')
    await page.evaluate(`{ const STEP = 2; window.__volante = ${volante} }`)
  }
  const state = () => page.evaluate(() => {
    const { mission, wallet, life } = window.__game, { roteiro, step, batidas, state } = mission.now
    return { missao: roteiro.id, passo: roteiro.passos[step].id, batidas, estado: state, saldo: wallet.balance, dirigindo: life.driving?.ficha.name ?? null, escolhas: mission.escolhas }
  })
  const goal = (text) => page.waitForFunction((text) => document.getElementById('goal').textContent.startsWith(text), text)
  /** O turno acabou, e o objetivo já é o da missão seguinte ou o passeio livre. */
  const acabou = () => page.waitForFunction(() => {
    const { runs, now, objective } = window.__game.mission
    return runs.find((r) => r.roteiro.id === 'taxi').state === 'feita' && now.roteiro.id !== 'taxi' && objective && document.getElementById('goal').textContent.startsWith(objective)
  })
  const act = async (label) => {
    await page.waitForFunction((label) => document.getElementById('action-label').textContent === label, label)
    await (pc ? page.keyboard.press('KeyE') : page.tap('#action'))
  }
  /** Passa as falas até o fim, até uma pergunta ou até tantas quantas se pedir: uma ligação pode emendar na outra. */
  const hear = async (photos = {}, most = 9) => {
    await page.waitForSelector('#talk:not([hidden])')
    const said = []
    for (let n = 0; n < most && await page.isVisible('#talk'); n++) {
      said.push(`${await page.textContent('#talk-who')}: ${await page.textContent('#talk-text')}`)
      if (photos[n]) { await page.waitForTimeout(600); await shot(photos[n]) }
      if (await page.isVisible('#talk-answers')) break
      await (pc ? page.keyboard.press('KeyE') : page.tap('#talk-next'))
    }
    return said
  }
  /** A pé, ao lado do Tainha ou do táxi que a missão aponta. */
  const beside = (what) => page.evaluate((what) => {
    const { mission, player, input, city, life } = window.__game
    if (what === 'tainha') {
      const { at: [x, y], facing } = mission.contacts.find((c) => c.id === 'tainha')
      player.stand(x + Math.sin(facing) * 2, y + Math.cos(facing) * 2)
      input.yaw = facing + Math.PI + 0.5
    } else {
      const car = life.parked.find((c) => c.x === mission.cab.at[0] && c.y === mission.cab.at[1])
      player.stand(car.x + Math.cos(car.heading) * 1.7, car.y - Math.sin(car.heading) * 1.7)
    }
    city.ensure(player.x, player.y)
  }, what)
  const enter = async () => {
    await goal('Entre no táxi')
    await page.waitForFunction(() => window.__game.mission.cab)
    await beside('táxi')
    await act('Entrar no táxi')
    await page.waitForFunction(() => window.__game.mission.aboard)
  }
  /** Põe o táxi no caminho, a tantos metros do ponto. */
  const place = async (points, from) => page.evaluate(([[x, y], [nx, ny]]) => {
    const { life: { driving: car }, input, city } = window.__game
    Object.assign(car, { x, y, z: undefined, tilt: undefined, heading: Math.atan2(nx - x, ny - y), speed: 0, side: 0, steer: 0 })
    city.ensure(x, y)
    input.yaw = car.heading
  }, [points.at(-from), points.at(3 - from)])
  /** Dirige pelos pontos até o passo mudar, freando para quem está na frente. Devolve os segundos de jogo. */
  const drive = async (points, limit = 400) => {
    const passo = (await state()).passo
    let done = null
    const [cx, cy] = await page.evaluate(() => { const { x, y } = window.__game.life.driving; return [x, y] }), away = (p) => Math.hypot(p[0] - cx, p[1] - cy)
    for (let i = points.reduce((best, p, k) => away(p) < away(points[best]) ? k : best, 0), t = 0; !done && t < limit; ({ i, t } = await page.evaluate(([points, i, t, passo]) => {
      const { life, input, tick, mission, stream, passages } = window.__game, car = life.driving, read = input.read, start = performance.now()
      window.__espera ??= 0
      const agora = () => mission.now.roteiro.passos[mission.now.step].id
      while (performance.now() - start < 1500 && agora() === passo) {
        const now = window.__volante(car, points, i, 0.8), sin = Math.sin(car.heading), cos = Math.cos(car.heading)
        const perto = life.vehicles.some((v) => {
          const dx = v.x - car.x, dy = v.y - car.y, ahead = dx * sin + dy * cos
          return v !== car && ahead > 0 && ahead < 5 + Math.abs(car.speed) * 0.9 && Math.abs(dx * cos - dy * sin) < 1.9
        })
        // Quem fecha a rua por muito tempo é contornado empurrando, como faria uma pessoa sem paciência.
        window.__espera = perto && Math.abs(car.speed) < 1 ? window.__espera + 1 / 30 : Math.max(0, window.__espera - 1 / 60)
        i = now.i
        // Preso em um poste por 10 s: volta ao meio da rua, logo adiante, como quem deu ré e seguiu. Que a rua dá passagem, taxi.test.ts confere.
        window.__preso = Math.abs(car.speed) < 0.5 ? (window.__preso ?? 0) + 1 / 30 : 0
        if (window.__preso > 10) {
          window.__preso = 0
          window.__ajudas = (window.__ajudas ?? 0) + 1
          const [x, y] = points[i = Math.min(points.length - 4, i + 3)], [nx, ny] = points[i + 3]
          Object.assign(car, { x, y, z: undefined, tilt: undefined, heading: Math.atan2(nx - x, ny - y), speed: 0, side: 0, steer: 0 })
        }
        input.read = () => ({ x: now.wheel, y: perto && window.__espera < 4 ? car.speed > 0.5 ? -1 : 0 : now.gas, run: false, jump: false })
        tick(1 / 30)
        // Em máquina lenta a cidade demora a chegar e segura o carro. O prazo em si é conferido em taxi.test.ts.
        if (passo === 'instituto') mission.now.left = Math.max(60, mission.now.left)
        t += 1 / 30
        if (Math.round(t * 30) % 10 === 0) stream(performance.now())
      }
      input.read = read
      return { i, t }
    }, [points, i, t, passo]))) {
      if ((await state()).passo !== passo) done = t
      if (done === null && points.foto && t > points.foto) { points.foto = 0; await shot('3-corrida') }
      if (done !== null) return t
    }
    await shot("falha")
    return assert.fail(`não chegou: ${JSON.stringify([await state(), await page.evaluate(() => [window.__game.life.driving.x, window.__game.life.driving.y])])}`)
  }
  const box = (selector) => page.evaluate((selector) => {
    const all = [...document.querySelectorAll(selector)].filter((e) => e.checkVisibility()).map((e) => e.getBoundingClientRect())
    return { menor: Math.min(...all.map((r) => Math.min(r.width, r.height))), dentro: all.length > 0 && all.every((r) => r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight) && document.documentElement.scrollWidth <= innerWidth, quantos: all.length }
  }, selector)
  const ponto = { tainha: [-171.8, 197.2], rute: [-420.2, 391.5], instituto: [437.6, 8.9], ademar: [276.4, 731.8], beira: [-363.7, 1428.5], turistas: [-273.8, 1457.7], ponte: [-1148.2, 773.4] }

  if (pc) {
    await open(salvo('tainha'))
    await goal('Fale com o Tainha, no ponto de táxi da Avenida Paulo Fontes')
    await beside('tainha')
    await page.waitForTimeout(4000)
    await act('Conversar')
    assert.equal((await hear({ 0: '1-tainha' })).length, 4)

    // Embarque: passar direto não vale; parado, ela entra e some da calçada.
    await enter()
    await goal('Busque a Rute na Rua Francisco Tolentino')
    const ida = rota(ponto.tainha, ponto.rute)
    await place(ida, 12)
    await page.waitForTimeout(2500)
    await shot('2-embarque')
    assert.equal(await page.evaluate(() => { const { mission } = window.__game; return mission.present(mission.contacts.find((c) => c.id === 'rute')) }), true)
    await drive(ida)
    await page.waitForFunction(() => /^Rute/.test(document.getElementById('caption-who').textContent) && !document.getElementById('caption').hidden)
    assert.equal(await page.evaluate(() => { const { mission } = window.__game; return mission.present(mission.contacts.find((c) => c.id === 'rute')) }), false)
    await page.waitForSelector('#countdown:not([hidden])')
    assert.match(await page.textContent('#countdown'), /^Aula da Rute: 4:\d\d$/)

    // O prazo acaba: volta ao embarque, sem perder a missão.
    await place(ida, 40)
    await page.evaluate(() => { window.__game.mission.now.left = 0.1 })
    await goal('Busque a Rute')
    assert.match(await page.textContent('#toast'), /A aula começou sem a Rute/)
    await drive(ida)

    // A corrida inteira.
    await page.evaluate(() => {
      const { traffic } = window.__game.life
      traffic.update = () => {}
      traffic.cars.forEach((c, i) => { c.x = 9e4 + i * 50 })
    })
    const corrida = rota(ponto.rute, ponto.instituto)
    corrida.foto = 25
    const segundos = await drive(corrida), depois = await state()
    console.log(`  Rute: ${segundos.toFixed(0)} s de 290, pagamento ${(depois.saldo - 4000) / 100}`)
    // Uma batida de verdade pode acontecer: vale o combinado, 30 menos 5 por batida, até 10.
    const pago = async (antes) => {
      const { saldo } = await state(), ganho = saldo - antes
      assert.ok(ganho >= 1000 && ganho <= 3000 && ganho % 500 === 0, `pagou ${ganho}`)
      return saldo
    }
    assert.equal(depois.passo, 'ademar')
    await pago(4000)
    await page.waitForFunction(() => /Corrida de táxi/.test(document.getElementById('gain').textContent))

    // Seu Ademar: a primeira batida tem fala; a terceira quebra o vaso e volta ao embarque dele.
    const praca = rota(ponto.instituto, ponto.ademar)
    await place(praca, 12)
    await page.waitForTimeout(2500)
    await shot('3-ademar')
    await drive(praca)
    await goal('Deixe o Seu Ademar na Avenida Beira-Mar Norte, sem bater')
    await place(praca, 30)
    const batida = () => page.evaluate(() => { window.__game.mission.calm = 0; return window.__game.mission.bump(6) })
    await page.evaluate(() => { window.__game.mission.radio.length = 0; window.__game.hud.read = 0 })
    await batida()
    await page.waitForFunction(() => /Cuidado com o vaso/.test(document.getElementById('caption-text').textContent))
    await batida()
    assert.match(await batida(), /O vaso não aguentou/)
    assert.deepEqual([(await state()).passo, (await state()).saldo], ['ademar', depois.saldo])
    await drive(praca)
    const mar = rota(ponto.ademar, ponto.beira)
    await place(mar, 40)
    await drive(mar)
    const segunda = await pago(depois.saldo)

    // Turistas: esperam uma quadra adiante e mudam de ideia com o carro andando.
    await goal('Busque o casal de turistas na Avenida Beira-Mar Norte')
    const adiante = rota(ponto.beira, ponto.turistas)
    await place(adiante, 12)
    await page.waitForTimeout(2500)
    await shot('4-turistas')
    await drive(adiante)
    await goal('Leve o casal ao Mercado Público')
    const vista = rota(ponto.turistas, ponto.ponte)
    await place(vista, vista.length - 130)
    console.log(`  até mudarem de ideia: ${(await drive(vista)).toFixed(0)} s`)
    await goal('Deixe o casal na cabeceira da Ponte Hercílio Luz')
    await place(vista, 45)
    await page.waitForTimeout(4000)
    await drive(vista)
    await pago(segunda)
    await page.waitForTimeout(1500)
    await shot('5-ponte')

    // De volta, a pé até o Tainha; o telefone toca sozinho.
    await goal('Volte ao Tainha')
    const casa = rota(ponto.ponte, ponto.tainha)
    await place(casa, 6)
    await page.waitForTimeout(500)
    await act('Descer')
    await beside('tainha')
    await page.waitForTimeout(3000)
    await act('Conversar')
    const noite = await hear()
    assert.deepEqual(noite.map((s) => s.split(':')[0]), ['Tainha', 'Tainha', 'No sofá do Tainha', 'Dona Lurdes'])
    await shot('6-escolha')
    // Passar falas depressa não responde; as setas e o Enter, sim.
    await page.keyboard.press('KeyE')
    await page.keyboard.press('Enter')
    assert.deepEqual([(await state()).passo, await page.isVisible('#talk-answers')], ['lurdes', true])
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    assert.equal(await page.evaluate(() => document.activeElement.id), 'answer-2')
    await page.keyboard.press('Enter')
    assert.deepEqual((await state()).escolhas, { 'lurdes-1': 'atraso' })
    assert.match((await hear({}, 1))[0], /^Dona Lurdes: O Caio sempre se atrasa/)
    await page.waitForFunction(() => document.body.classList.contains('dark') && getComputedStyle(document.getElementById('dark')).opacity === '1')
    await shot('7-escuro')
    assert.match((await hear()).at(-1), /Dorme, Serrano! Amanhã a cidade te conhece\.$/)
    await page.waitForFunction(() => getComputedStyle(document.getElementById('dark')).opacity === '0')
    await goal('Fale com Seu Nilo, no vão do Mercado')
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('floripa-city:jogo')).partes.missoes.escolhas?.['lurdes-1'] === 'atraso')
    const ajudas = await page.evaluate(() => window.__ajudas ?? 0)
    console.log(`  preso no caminho: ${ajudas}`)
    assert.ok(ajudas < 6, `ficou preso ${ajudas} vezes`)
  } else {
    // Guardado com a Rute a bordo, longe do ponto: volta ao embarque dela, e aparece um táxi por perto.
    await open(salvo('instituto', { x: 150, y: 420 }))
    assert.equal((await state()).passo, 'rute')
    await enter()
    await goal('Busque a Rute')
    const ida = rota(ponto.tainha, ponto.rute)
    await place(ida, 20)
    await drive(ida)
    // A legenda, o relógio e os botões cabem juntos, sem um cobrir o outro.
    for (const width of [360, 320]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 640 })
      const cabe = await page.evaluate(() => {
        const { hud, mission } = window.__game
        hud.read = 0
        hud.captions(0, [{ quem: 'Seu Ademar', fala: 'Este vaso é tudo que sobrou da minha casa. Pediram o imóvel de volta, assim, de um dia pro outro.' }])
        document.getElementById('countdown').textContent = `Aula da Rute: ${mission.now.left > 0 ? '3:20' : ''}`
        const r = (id) => document.getElementById(id).getBoundingClientRect(), c = r('caption')
        const cruza = (id) => { const o = r(id); return o.width && c.left < o.right && c.right > o.left && c.top < o.bottom && c.bottom > o.top }
        return { cobre: ['where', 'corner', 'action', 'run', 'jump', 'speed'].filter(cruza), dentro: c.left >= 0 && c.right <= innerWidth }
      })
      assert.deepEqual(cabe, { cobre: [], dentro: true }, `${width}`)
      await shot(`1-corrida-${width}`)
    }
    await page.setViewportSize({ width: 360, height: 640 })

    // Descer não perde a passageira; chamar outro táxi, sim.
    await act('Descer')
    await goal('Entre no táxi')
    assert.equal((await state()).passo, 'instituto')
    // Pode haver outro carro ao lado, que vem antes.
    await page.locator('#drive button', { hasText: 'Chamar outro táxi' }).tap()
    await page.waitForFunction(() => /outro táxi/.test(document.getElementById('toast').textContent))
    assert.equal((await state()).passo, 'rute')
    await enter()
    // "Voltar ao Mercado" também não deixa ninguém sem saída.
    await page.tap('#pause')
    await page.tap('#restart')
    await goal('Entre no táxi')
    await enter()

    // A ligação, com o dedo, no celular em pé, na tela mais estreita e deitado.
    await open(salvo('lurdes'))
    assert.equal((await hear()).length, 2)
    for (const [width, height] of [[360, 640], [320, 568], [640, 360]]) {
      await page.setViewportSize({ width, height })
      const [caixa, respostas] = [await box('#talk'), await box('#talk-answers button')]
      assert.ok(caixa.dentro && respostas.dentro && respostas.quantos === 3 && respostas.menor >= 44, JSON.stringify([width, caixa, respostas]))
      await page.waitForTimeout(400)
      await shot(`2-escolha-${width}`)
    }
    await page.setViewportSize({ width: 360, height: 640 })
    await page.tap('#answer-3')
    assert.deepEqual((await state()).escolhas, { 'lurdes-1': 'verdade' })
    await hear({}, 1)
    // Quem pediu menos movimento não vê a tela escurecer aos poucos.
    await page.waitForFunction(() => document.body.classList.contains('dark'))
    assert.deepEqual(await page.evaluate(() => { const s = getComputedStyle(document.getElementById('dark')); return [s.transitionProperty, s.opacity] }), ['none', '1'])
    await hear()
    await goal('Fale com Seu Nilo')
    assert.equal(await page.isVisible('#talk'), false)
  }
  assert.deepEqual(errors, [])
  await browser.close()
  console.log('turno completo:', name)
}
