// Missão 6, "A chave da Marlene". No PC, a partir do jogo salvo de cada favor: a conversa no banco, o bolo que entorta, se perde e chega, e as pedras com o Pirão.
// No celular, a pergunta nas telas estreitas, o armário, a foto e a mochila. Uso: npm run build && node tests/chave.e2e.mjs [pc|celular]
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { jogar } from './missao.mjs'

const salvos = JSON.parse(readFileSync(new URL('./salvos/v4-chave.json', import.meta.url), 'utf8'))
const salvo = (passo, feitos = '') => salvos.find((s) => s.passo === passo && s.feitos.join().startsWith(feitos)).salvo

await jogar('chave', async (t) => {
  const espera = () => t.page.waitForTimeout(3000)
  /** Anda ou corre para um lado, pelos comandos, por tantos segundos. */
  const anda = (seconds, run) => t.page.evaluate(([seconds, run]) => {
    const { input, tick } = window.__game, read = input.read
    input.read = () => ({ x: 0, y: 1, run, jump: false })
    for (let n = 0; n < seconds * 30; n++) tick(1 / 30)
    input.read = read
  }, [seconds, run])
  /** Quem está na tela, acima da caixa: o rosto da pessoa da conversa e o do Davi. */
  const rostos = async () => {
    const caixa = await t.page.evaluate(() => document.getElementById('talk').getBoundingClientRect().top / innerHeight)
    const { pessoa, davi } = await t.page.evaluate(() => {
      const { mission, player, camera, ground } = window.__game, sentado = !!mission.seat, { at: [x, y] } = mission.seat ?? mission.speaker
      const tela = (x, y) => { const v = camera.position.clone().set(x, ground(x, y) + (sentado ? 1.15 : 1.55), -y).project(camera); return [(v.x + 1) / 2, (1 - v.y) / 2] }
      return { pessoa: tela(x, y), davi: tela(player.x, player.y) }
    })
    for (const [x, y] of [pessoa, davi]) assert.ok(x > 0.05 && x < 0.95 && y > 0 && y < caixa, JSON.stringify([pessoa, davi, caixa]))
  }

  if (t.pc) {
    await t.open(salvo('pedido'))
    await t.goal('Fale com Dona Marlene, em frente à Catedral')
    await t.front(1.8)
    await t.act('Conversar')
    assert.equal((await t.hear()).length, 6)
    await t.goal('Favor da Marlene')
    await t.act('Sentar com ela')
    await espera()
    await rostos()
    await t.shot('1-banco')
    assert.equal((await t.hear()).length, 7)
    assert.deepEqual([(await t.state()).passo, (await t.state()).jeito], ['bolo', 'a pé'], 'o mais perto agora')

    // Continua com um favor feito, do que o próprio jogo guardou. O bolo: correndo, três vezes, e se perde.
    await t.open()
    await t.goal('Favor da igreja: pegue o bolo')
    await t.walk([[64, 343], [66, 331], [71, 329.5]], 1.9)
    await t.act('Conversar')
    assert.match((await t.hear())[1], /Rua Presidente Nereu Ramos/)
    await t.goal('Entregue o bolo na Igreja do Rosário, sem correr. Descuidos: 0 de 3')
    await t.page.evaluate(() => { window.__game.input.yaw = -2.1 })
    await anda(5, false)
    await anda(1, true)
    await t.goal('Entregue o bolo na Igreja do Rosário, sem correr. Descuidos: 1 de 3')
    await t.page.waitForFunction(() => document.getElementById('caption-text').textContent.startsWith('Capaz que entortou'))
    await t.page.evaluate(() => { const g = window.__game; g.input.yaw = g.player.heading + 2.5; g.input.pitch = 0.15 })
    await t.page.waitForTimeout(1500)
    await t.shot('2-bolo')
    // Os descuidos também ficam guardados.
    await t.open()
    await t.goal('Entregue o bolo na Igreja do Rosário, sem correr. Descuidos: 1 de 3')
    assert.deepEqual([(await t.state()).maos, (await t.state()).jeito], ['bolo', 'carregando'])
    await anda(1, true)
    await anda(4, false)
    await anda(1, true)
    await t.page.waitForFunction(() => document.getElementById('toast').textContent.startsWith('O bolo desmanchou'))
    await t.goal('Favor da igreja: pegue o bolo')
    await t.front(1.8)
    await t.act('Conversar')
    assert.match((await t.hear())[0], /virou pirão|Virou pirão/)

    // Bolo inteiro, na porta da igreja.
    await t.page.evaluate(() => { const { mission: { target: { at: [x, y] } }, player, city } = window.__game; city.ensure(x, y); player.stand(x - 4, y - 9) })
    await espera()
    await t.walk([], 1.8)
    await t.page.waitForFunction(() => document.getElementById('street').textContent === 'Rua Presidente Nereu Ramos')
    await t.act('Conversar')
    await espera()
    await rostos()
    assert.match((await t.hear())[0], /^Moça da igreja: Que coza max quirida/)
    assert.equal((await t.state()).maos, null)

    // As pedras: o Pirão acha, senta e late; a legenda diz o lado.
    await t.open(salvo('pedra-1'))
    await t.goal('Ache as pedras em volta da Figueira: 0 de 3')
    for (const n of [1, 2, 3]) {
      await t.page.evaluate((n) => { const { mission, player, input } = window.__game, { at: [x, y] } = mission.contacts.find((c) => c.id === `pedra${n}`); player.stand(x - 1.5, y - 0.7); input.yaw = 0; input.pitch = 0.3 }, n)
      await t.page.waitForFunction((n) => { const { mission } = window.__game, [a, b] = ['pirao', `pedra${n}`].map((id) => mission.contacts.find((c) => c.id === id).at); return Math.hypot(a[0] - b[0], a[1] - b[1]) < 1.2 }, n, { timeout: 120000 }) // tempo de jogo: em máquina lenta leva bem mais
      if (n === 1) {
        await t.page.waitForFunction(() => /^Au! Au!/.test(document.getElementById('caption-text').textContent) && !document.getElementById('caption').hidden)
        await t.shot('3-pedra')
      }
      await t.act('Pegar a pedra')
      if (n < 3) await t.goal(`Ache as pedras em volta da Figueira: ${n} de 3`)
      assert.equal(await t.page.isVisible('#talk'), false)
    }
    await t.goal('Devolva as pedras ao Seu Didi')
    await t.front(1.8)
    await t.act('Conversar')
    assert.match((await t.hear())[0], /A dupla de seis!/)
    return
  }

  // A pergunta: com os três favores feitos, em pé, na tela mais estreita e deitado.
  await t.open(salvo('conversa', 'didi'))
  await t.goal('Favor da Marlene')
  await t.front(1.8)
  await t.act('Sentar com ela')
  await espera()
  await rostos()
  await t.shot('1-banco')
  await t.hear()
  await t.goal('Volte à Dona Marlene')
  await t.act('Conversar')
  await espera()
  await rostos()
  for (const [width, height] of [[360, 640], [320, 568], [640, 360]]) {
    await t.page.setViewportSize({ width, height })
    await t.page.waitForTimeout(500)
    const [caixa, respostas] = [await t.box('#talk'), await t.box('#talk-answers button')]
    assert.ok(caixa.dentro && respostas.dentro && respostas.quantos === 3 && respostas.menor >= 44, JSON.stringify([width, caixa, respostas]))
    await t.shot(`2-pergunta-${width}`)
  }
  await t.page.setViewportSize({ width: 360, height: 640 })
  await t.page.tap('#answer-1')
  assert.match((await t.hear()).join(' '), /Qual é o teu nome\? Davi: Davi\. Dona Marlene: Então vai lá, Davi\./)
  assert.equal((await t.state()).escolhas['marlene-1'], 'ouvir')

  // As legendas mais compridas da missão, na tela mais estreita, também com uma letra mais larga.
  await t.page.setViewportSize({ width: 320, height: 568 })
  for (const letra of ['', '"DejaVu Sans"']) {
    await t.page.evaluate((letra) => { document.body.style.fontFamily = letra; window.__game.mission.radio.push({ quem: 'Davi', fala: 'Bah. Agora entortou. Mais uma dessas e vira pudim.' }) }, letra)
    await t.page.waitForFunction(() => document.getElementById('caption-text').textContent.startsWith('Bah.') && !document.getElementById('caption').hidden)
    assert.ok((await t.box('#caption')).dentro)
    const cobre = await t.page.evaluate(() => {
      document.getElementById('goal').textContent = 'Entregue o bolo na Igreja do Rosário, sem correr. Descuidos: 2 de 3 (190 m)'
      const [a, ...outros] = ['caption', 'where', 'corner', 'run', 'jump', 'stick'].map((id) => document.getElementById(id)).filter((e) => e.checkVisibility()).map((e) => [e.id, e.getBoundingClientRect()])
      return outros.filter(([, r]) => a[1].left < r.right && a[1].right > r.left && a[1].top < r.bottom && a[1].bottom > r.top).map(([id]) => id)
    })
    assert.deepEqual(cobre, [], letra)
    await t.shot(`3-legenda${letra && '-dejavu'}`)
    await t.page.waitForFunction(() => document.getElementById('caption').hidden)
  }

  // O armário, a foto e a mochila, no jogo guardado com a chave.
  await t.open(salvo('armario'))
  await t.goal('Abra o armário do Caio, no vão do Mercado')
  await t.front(1.5)
  await espera()
  await t.act('Abrir o armário')
  assert.match(await t.page.textContent('#talk-text'), /Davi e Caio/)
  for (const [width, height, letra] of [[360, 640, ''], [320, 568, '"DejaVu Sans"'], [640, 360, '']]) {
    await t.page.setViewportSize({ width, height })
    await t.page.evaluate((letra) => { document.body.style.fontFamily = letra }, letra)
    await t.page.waitForTimeout(400)
    const [foto, caixa] = await t.page.evaluate(() => ['#picture svg > path', '#talk'].map((s) => { const { top, bottom, left, right, width } = document.querySelector(s).getBoundingClientRect(); return { top, bottom, left, right, width } }))
    assert.ok(foto.top >= 0 && foto.left >= 0 && foto.right <= width && foto.bottom <= caixa.top + 12 && foto.width > 160, JSON.stringify([width, foto, caixa]))
    await t.shot(`4-foto-${width}`)
  }
  await t.page.setViewportSize({ width: 360, height: 640 })
  assert.equal((await t.hear()).length, 5)
  assert.equal(await t.page.isVisible('#picture'), false)
  await t.goal('Despeça-se do Nilo')
  await t.page.evaluate(() => { const { player, input } = window.__game; player.stand(-256.4, 293.3); input.yaw = 0.75; input.pitch = 0.1 })
  await espera()
  await t.shot('5-armario')
  await t.page.tap('#bag')
  assert.equal(await t.page.locator('#bag-list > li').count(), 3)
  await t.page.tap('#bag-list summary')
  assert.ok(await t.page.isVisible('#bag-list details svg'))
  await t.shot('6-mochila')
  await t.page.tap('[data-name=mochila] [data-back]')
  await t.page.waitForFunction(() => JSON.parse(localStorage.getItem('floripa-city:jogo')).partes.missoes.andamento.chave.estado === 'feita')
})
