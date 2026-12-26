// Missão 7, "Carona", e o fim do capítulo 1. No PC, da despedida ao passeio livre, com a cena inteira; o carro aparece perto dos pontos em que algo acontece.
// No celular, com menos movimento: os jogos salvos no meio, as telas estreitas e a cena parada, que se pula com o dedo.
// Uso: npm run build && node tests/carona.e2e.mjs [pc|celular]
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { rota, volante } from './estrada.ts'
import { holdable, photo } from './foto.mjs'
import { jogo } from './servidor.mjs'
const { chromium, devices } = createRequire(import.meta.url)('playwright')

mkdirSync('test-output/carona', { recursive: true })
const salvos = JSON.parse(readFileSync(new URL('./salvos/v4-carona.json', import.meta.url), 'utf8'))
// As amostras são de antes das missões 4 a 6; quem chega à carona hoje já as fez.
for (const { salvo: { partes: { missoes: { andamento } } } } of salvos) for (const id of ['valmor', 'pirao', 'chave']) andamento[id] = { estado: 'feita' }
const salvo = (passo) => JSON.stringify(salvos.find((s) => s.passo === passo).salvo)
const { defaultBrowserType: _, ...phone } = devices['Pixel 7']
const TAXI = [-174, 189.5], VISTA = [-749, 1315.7], caminho = rota(TAXI, VISTA)

for (const [name, options] of [['pc', { viewport: { width: 960, height: 540 } }], ['celular', { ...phone, viewport: { width: 360, height: 640 }, deviceScaleFactor: 1, reducedMotion: 'reduce' }]]) {
  if (process.argv[2] && process.argv[2] !== name) continue
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const context = await browser.newContext(options), errors = [], pc = name === 'pc'
  await holdable(context)
  // Com o mouse preso, o navegador sem tela acumula quadros até travar; só menu.e2e.mjs testa isso.
  await context.addInitScript(() => {
    Element.prototype.requestPointerLock = undefined
    localStorage.setItem('floripa-city:opcoes', JSON.stringify({ weather: 'sol', time: 'tarde' }))
  })
  let page
  const shot = (step) => photo(page, `test-output/carona/${name}-${step}.png`)
  /** Abre o jogo guardado neste passo e continua. */
  const open = async (passo) => {
    if (page) {
      await page.evaluate(() => { window.__game.session.active = false }) // esta página não grava mais nada
      await page.close({ runBeforeUnload: false })
    }
    page = await context.newPage()
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    await page.addInitScript((raw) => { if (!sessionStorage.posto) { localStorage.setItem('floripa-city:jogo', raw); sessionStorage.posto = 1 } }, salvo(passo))
    await page.goto(jogo)
    await page.waitForFunction(() => window.__game?.renderer.info.render.frame > 1)
    await (pc ? page.click('#continue') : page.tap('#continue'))
    await page.waitForFunction(() => window.__game.stage() !== 'menu')
    await page.evaluate(`{ const STEP = 2; window.__volante = ${volante} }`)
  }
  const step = () => page.evaluate(() => { const { roteiro, step } = window.__game.mission.now; return roteiro.passos[step].id })
  const goal = (text) => page.waitForFunction((text) => document.getElementById('goal').textContent.startsWith(text), text)
  const act = async (label) => {
    const button = page.locator('#drive button', { hasText: label })
    await button.waitFor()
    // O foco no botão gastaria o espaço, que é o freio.
    await (pc ? page.keyboard.press({ action: 'KeyE', 'action-2': 'KeyQ', 'action-3': 'KeyR' }[await button.getAttribute('id')]) : button.tap())
  }
  /** Passa as falas até o fim. */
  const hear = async (photoOf) => {
    await page.waitForSelector('#talk:not([hidden])')
    if (photoOf) { await page.waitForTimeout(1500); await shot(photoOf) }
    const said = []
    while (await page.isVisible('#talk')) {
      said.push(`${await page.textContent('#talk-who')}: ${await page.textContent('#talk-text')}`)
      await (pc ? page.keyboard.press('KeyE') : page.tap('#talk-next'))
    }
    return said
  }
  /** A pé, na frente de alguém. */
  const beside = async (who) => {
    await page.evaluate((who) => {
      const { mission, player, input, city } = window.__game, { at: [x, y], facing } = mission.contacts.find((c) => c.id === who)
      player.stand(x + Math.sin(facing) * 2, y + Math.cos(facing) * 2)
      input.yaw = facing + Math.PI + 0.5
      city.ensure(player.x, player.y)
    }, who)
    await page.waitForTimeout(3000)
  }
  const present = (who) => page.evaluate((who) => { const { mission } = window.__game; return mission.present(mission.contacts.find((c) => c.id === who)) }, who)
  const enter = async () => {
    await goal('Entre no carro')
    await page.waitForFunction(() => window.__game.mission.cab)
    const text = await page.evaluate(() => {
      const { mission, player, input, city, life } = window.__game, car = life.parked.find((c) => c.x === mission.cab.at[0] && c.y === mission.cab.at[1])
      player.stand(car.x + Math.cos(car.heading) * 1.7, car.y - Math.sin(car.heading) * 1.7)
      input.yaw = car.heading - 0.6
      city.ensure(player.x, player.y)
      return car.ficha.enter
    })
    return text
  }
  /** Espera uma fala. A fila anda em tempo de jogo: em máquina lenta, 15 s dela levam bem mais que 30 de relógio. */
  const legenda = (text) => page.waitForFunction((text) => !document.getElementById('caption').hidden && document.getElementById('caption-text').textContent.includes(text), text, { timeout: 120000 })
  /** Põe o carro a tantos metros de um ponto do caminho e dirige até o passo mudar, sem trânsito. */
  const drive = async (points, from) => {
    const passo = await step()
    await page.evaluate(([[x, y], [nx, ny]]) => {
      const { life: { driving: car, traffic }, input, city } = window.__game
      traffic.update = () => {}
      traffic.cars.forEach((c, i) => { c.x = 9e4 + i * 50 })
      Object.assign(car, { x, y, z: undefined, tilt: undefined, heading: Math.atan2(nx - x, ny - y), speed: 0, side: 0, steer: 0 })
      city.ensure(x, y)
      input.yaw = car.heading
    }, [points.at(-from), points.at(3 - from)])
    for (let i = Math.max(0, points.length - from), t = 0; await step() === passo; ({ i, t } = await page.evaluate(([points, i, t, passo]) => {
      const { life, input, tick, mission, stream } = window.__game, car = life.driving, read = input.read, start = performance.now()
      while (performance.now() - start < 1500 && mission.now.roteiro.passos[mission.now.step].id === passo) {
        const now = window.__volante(car, points, i, 0.7)
        i = now.i
        input.read = () => ({ x: now.wheel, y: now.gas, run: false, jump: false })
        tick(1 / 30)
        t += 1 / 30
        if (Math.round(t * 30) % 10 === 0) stream(performance.now())
      }
      input.read = read
      return { i, t }
    }, [points, i, t, passo]))) if (t > 150) { await shot('falha'); assert.fail(`não chegou: ${passo}`) }
  }
  const flight = (t) => page.waitForFunction((t) => window.__game.flight() > t, t, { timeout: 90000 })
  const camera = () => page.evaluate(() => window.__game.camera.position.toArray())
  /** O meio do vão da ponte e as duas torres, na tela: de 0 a 1. */
  const ponte = () => page.evaluate(() => {
    const { camera, deck } = window.__game, [[ax, ay], [bx, by]] = [[-1962.6, 581.3], [-1167.2, 767.9]], l = Math.hypot(bx - ax, by - ay)
    return [222, 392, 562].map((s) => { const v = camera.position.clone().set(ax + ((bx - ax) * s) / l, 55, -ay - ((by - ay) * s) / l).project(camera); return v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 })
  })
  const boxes = (ids) => page.evaluate((ids) => {
    const all = ids.map((id) => [id, document.getElementById(id)]).filter(([, e]) => e.checkVisibility()).map(([id, e]) => [id, e.getBoundingClientRect()]), hits = []
    all.forEach(([a, r], i) => { for (const [b, o] of all.slice(i + 1)) if (r.left < o.right && r.right > o.left && r.top < o.bottom && r.bottom > o.top) hits.push(`${a} e ${b}`) })
    return { vistos: all.map(([id]) => id), cobre: hits, fora: all.filter(([, r]) => r.left < 0 || r.right > innerWidth + 0.5 || r.top < 0 || r.bottom > innerHeight).map(([id]) => id) }
  }, ids)
  const livre = async () => {
    await page.waitForFunction(() => window.__game.stage() === 'playing')
    await goal('Passeio livre. Seu Nilo tem mais entregas')
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('floripa-city:jogo')).partes.missoes.andamento.carona.estado === 'feita')
  }

  if (pc) {
    // Guardado depois do adeus ao Nilo: falta a Marlene; a ligação espera a vez, e ninguém precisa dos outros.
    await open('ligar')
    await goal('Despeça-se do Nilo, do Tainha e da Marlene, se quiser, e ligue para a Duda')
    await beside('marlene')
    await act('Conversar')
    assert.deepEqual(await hear('1-despedida'), ['Dona Marlene: Chegar é fácil, Davi. Difícil é ter pra quem voltar.'])
    await act('Ligar para a Duda')
    assert.equal((await hear()).length, 2)
    await goal('Encontre a Duda na Rua Trajano')
    await beside('duda')
    await act('Conversar')
    assert.equal((await hear('2-porta')).length, 2)
    // Ela não some na frente de quem joga.
    assert.deepEqual([await present('duda'), await present('duda2')], [true, true])
    const entrar = await enter()
    await page.waitForFunction(() => window.__game.mission.speaker === null)
    assert.deepEqual([await present('duda'), await present('duda2')], [false, true])
    await page.waitForTimeout(3000)
    await shot('3-carro')
    await act(entrar)
    await page.waitForFunction(() => window.__game.mission.aboard)
    // Com alguém passando na vaga, o carro espera um pouco adiante: aí se vai buscar a Duda.
    if (await page.evaluate(() => { const { life: { driving: car }, mission } = window.__game, { roteiro, step } = mission.now; return roteiro.passos[step].id === 'embarque' && Math.hypot(car.x + 174, car.y - 189.5) > 14 })) {
      await goal('Busque a Duda no ponto de táxi')
      await page.evaluate(() => { const { life: { driving: car }, input } = window.__game; Object.assign(car, { x: -174, y: 189.5, z: undefined, tilt: undefined, heading: 0.58, speed: 0, side: 0, steer: 0 }); input.yaw = car.heading })
    }
    await legenda('É no Rio Vermelho')
    assert.deepEqual([await step(), await present('duda2')], ['pergunta', false])
    await goal('Pare o carro na Avenida Beira-Mar Norte')
    await legenda('Rio Vermelho? É caminho meu!')
    await shot('4-conversa')

    // A pergunta vem com o carro andando; a resposta também.
    const meio = caminho.findIndex(([x, y]) => Math.hypot(x - VISTA[0], y - VISTA[1]) < 800)
    await drive(caminho.slice(0, meio + 30), 60)
    await legenda('E no armário, só tinha o recibo? Nada escrito?')
    await page.waitForFunction(() => document.getElementById('action-3-label').textContent === 'Só o recibo.')
    await shot('5-pergunta')
    await act('Como sabes disso?')
    await legenda('O Mercado inteiro sabe, amor.')
    assert.equal(await page.isVisible('#action-2'), false)

    // Chega com o freio de mão apertado: a cena não é pulada por isso.
    await page.keyboard.down('Space')
    await drive(caminho, 45)
    assert.equal(await step(), 'encerramento')
    await page.waitForFunction(() => window.__game.stage() === 'opening')
    await page.keyboard.down('Space')
    await page.keyboard.up('Space')
    const [, baixo] = await camera()
    assert.ok(await page.isVisible('#skip'))
    assert.equal(await page.textContent('#skip'), 'Pular cena')
    // Fechar o jogo no meio da cena volta a ela.
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('floripa-city:jogo')).partes.missoes.andamento.carona.passo === 'encerramento')
    await flight(2.5)
    await shot('6-sobe')
    await legenda('Está contigo?')
    assert.ok((await camera())[1] > baixo + 15)
    assert.deepEqual((await boxes(['caption', 'skip'])).cobre, [])
    await shot('7-ponte')
    await page.waitForFunction(() => document.getElementById('title').classList.contains('on'), null, { timeout: 90000 })
    assert.equal(await page.textContent('#title'), 'Capítulo 2: O quarto dos fundosContinua')
    await page.waitForFunction(() => getComputedStyle(document.getElementById('title')).opacity === '1')
    assert.deepEqual(await ponte(), [true, true, true])
    await shot('8-titulo')
    await livre()
    assert.deepEqual(await page.evaluate(() => window.__game.mission.escolhas['armario-1']), 'desconfiou')
    // Continua ao volante, onde parou.
    await act('Descer')
    await page.waitForFunction(() => !window.__game.life.driving)
    // Rever a abertura depois da cena traz o nome do jogo de volta.
    await page.keyboard.press('Escape')
    await page.click('#replay')
    assert.deepEqual([await page.textContent('#title'), await page.textContent('#skip')], ['Floripa CityCentro de Florianópolis', 'Pular abertura'])
    await page.keyboard.press('Escape')
    await livre()
  } else {
    // Guardado com a Duda a bordo, longe do ponto de táxi: aparece um carro ali perto, e ela espera no embarque.
    await open('beira-mar')
    assert.equal(await step(), 'embarque')
    const entrar = await enter()
    assert.ok(await page.evaluate(() => { const { player } = window.__game; return Math.hypot(player.x + 900, player.y - 1262) < 150 }))
    await act(entrar)
    await goal('Busque a Duda no ponto de táxi')
    // A pergunta, as respostas e os botões cabem juntos, na letra do jogo e em uma mais larga. No arquivo guardado a pergunta já tinha resposta.
    await page.evaluate(() => { const { mission } = window.__game; mission.escolhas = {}; mission.now.step = 4 })
    await page.waitForFunction(() => document.getElementById('action-3-label').textContent === 'Só o recibo.')
    for (const [width, height, font] of [[360, 640, ''], [320, 568, ''], [320, 568, 'DejaVu Sans'], [640, 360, ''], [640, 360, 'DejaVu Sans']]) {
      await page.setViewportSize({ width, height })
      await page.evaluate((font) => {
        document.body.style.fontFamily = font
        const { hud } = window.__game
        hud.read = 0
        hud.captions(0, [{ quem: 'Duda', fala: 'E no armário, só tinha o recibo? Nada escrito?' }])
        hud.read = 60
      }, font)
      const { cobre, fora, vistos } = await boxes(['where', 'radar', 'pause', 'bag', 'caption', 'action', 'action-2', 'action-3', 'run', 'jump', 'speed'])
      await shot(`1-pergunta-${width}${font && '-larga'}`)
      assert.deepEqual([cobre, fora, vistos.includes('caption') && vistos.includes('action-3')], [[], [], true], `${width} ${font}`)
    }
    await page.setViewportSize({ width: 360, height: 640 })
    await act('Só o recibo.')
    assert.deepEqual(await page.evaluate(() => window.__game.mission.escolhas), { 'armario-1': 'respondeu' })

    // Guardado na cena: ela recomeça, sem movimento, já com a ponte à vista.
    await open('encerramento')
    await page.waitForFunction(() => window.__game.stage() === 'opening')
    await flight(0.5)
    const antes = await camera()
    assert.deepEqual(await ponte(), [true, true, true])
    await legenda('Está contigo?')
    assert.deepEqual(await camera(), antes)
    await page.waitForTimeout(500)
    await shot('2-ponte')
    for (const font of ['', 'DejaVu Sans']) {
      await page.setViewportSize({ width: 320, height: 568 })
      await page.evaluate((font) => { document.body.style.fontFamily = font }, font)
      const { cobre, fora } = await boxes(['caption', 'skip', 'credits'])
      assert.deepEqual([cobre, fora], [[], []], font)
    }
    await page.evaluate(() => { document.body.style.fontFamily = '' })
    await page.setViewportSize({ width: 360, height: 640 })
    await page.waitForFunction(() => document.getElementById('title').classList.contains('on'), null, { timeout: 90000 })
    await shot('3-titulo')
    await page.setViewportSize({ width: 320, height: 568 })
    assert.ok(await page.evaluate(() => { const b = document.querySelector('#title b'); return b.scrollWidth <= innerWidth && b.getBoundingClientRect().left >= 0 }))
    await page.tap('#skip')
    await livre()
    assert.equal(await page.isVisible('#skip'), false)
  }
  assert.deepEqual(errors, [])
  await browser.close()
  console.log('carona completa:', name)
}
