// Missão 5, "Cadê o Pirão?". No PC, inteira: quem joga corre atrás do cachorro pelos comandos de verdade, sai e continua no meio da corrida, e faz carinho
// na porta da Rua Trajano. No celular, os toques, o latido de quem ficou longe, a tela em silêncio e o Pirão solto, no carro e no banco.
// Quem passa na rua é sorteado: nada aqui depende disso. Uso: npm run build && node tests/pirao.e2e.mjs [pc|celular]
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { jogar } from './missao.mjs'

const salvos = JSON.parse(readFileSync(new URL('./salvos/v4-pirao.json', import.meta.url), 'utf8')), salvo = (passo) => salvos.find((s) => s.passo === passo).salvo

await jogar('pirao', async (t) => {
  const dog = () => t.page.evaluate(() => {
    const { mission, player, life } = window.__game, { at: [x, y] } = mission.contacts.find((c) => c.id === 'pirao')
    return { x, y, gap: Math.hypot(x - player.x, y - player.y), visto: life.sight.to(x, player.floor + 0.4, -y, 0.8) < 1e9 }
  })
  /** Sem trânsito: quem corre aqui só sabe seguir o rastro, e um carro parado em cima dele não tem volta. */
  const calm = () => t.page.evaluate(() => {
    const { traffic } = window.__game.life
    traffic.update = () => {}
    traffic.cars.forEach((c, i) => { c.x = 9e4 + i * 50 })
  })
  /** Corre atrás dele, por onde ele passou, até o passo mudar ou por tantos segundos de jogo. Devolve o tempo e a maior distância. */
  const chase = async (limit = 120) => {
    const passo = (await t.state()).passo
    let time = 0, most = 0
    while (time < limit && (await t.state()).passo === passo) {
      const { t: more, max } = await t.page.evaluate(([passo, limit]) => {
        const { mission, player, input, tick, stream } = window.__game, read = input.read, { at } = mission.contacts.find((c) => c.id === 'pirao'), start = performance.now(), trail = window.__rastro ??= []
        let t = 0, max = 0
        for (; t < limit && performance.now() - start < 1500 && mission.now.roteiro.passos[mission.now.step].id === passo; t += 1 / 30) {
          trail.push([...at])
          while (trail.length > 1 && Math.hypot(trail[0][0] - player.x, trail[0][1] - player.y) < 1.4) trail.shift()
          const [x, y] = trail[0], go = Math.hypot(x - player.x, y - player.y) > 1.3
          input.yaw = Math.atan2(x - player.x, y - player.y)
          input.read = () => ({ x: 0, y: go ? 1 : 0, run: true, jump: false })
          tick(1 / 30)
          max = Math.max(max, Math.hypot(at[0] - player.x, at[1] - player.y))
          if (Math.round(t * 30) % 10 === 0) stream(performance.now())
        }
        input.read = read
        return { t, max }
      }, [passo, limit - time])
      time += more
      most = Math.max(most, max)
    }
    await t.page.evaluate(() => { window.__rastro = [] })
    if (limit === 120) assert.notEqual((await t.state()).passo, passo, `não chegou: ${JSON.stringify([await dog(), await t.page.evaluate(() => [window.__game.player.x, window.__game.player.y])])}`)
    return { time, most }
  }
  const beacon = () => t.page.evaluate(() => window.__game.scene.children.find((o) => o.children[0]?.geometry?.type === 'CylinderGeometry' && o.children[1]?.geometry?.type === 'RingGeometry').visible)

  if (t.pc) {
    await t.open(salvo('cheiro'))
    await calm()
    await t.goal('Fale com Seu Nilo, no vão do Mercado')
    await t.front(1.7, -0.5)
    await t.page.waitForTimeout(3500)
    assert.ok((await dog()).gap < 1.6, 'veio cheirar a jaqueta')
    await t.act('Conversar')
    assert.deepEqual((await t.hear({ 1: '1-cheiro' })).map((s) => s.split(':')[0]), ['Seu Nilo', 'Davi', 'Seu Nilo'])

    // No meio da corrida, sai e continua: ele está logo ali.
    await t.goal('Siga o Pirão (')
    await chase(5)
    await t.page.evaluate(() => { const { input, mission, player } = window.__game, { at } = mission.guide; input.yaw = Math.atan2(at[0] - player.x, at[1] - player.y); input.pitch = 0.12 })
    await t.shot('2-corrida')
    const antes = await dog()
    // O Davi corre um pouco mais: pode estar quase alcançando.
    assert.ok(antes.gap > 1.5 && antes.gap < 16, JSON.stringify(antes))
    await t.open()
    await calm()
    assert.match(await t.page.textContent('#saved'), /atrás do Pirão/)
    const depois = await dog()
    assert.ok((await t.state()).passo === 'largo' && depois.gap < 16, JSON.stringify([antes, depois]))
    const largo = await chase()

    await t.goal('Fale com Dona Zenaide, no Largo da Alfândega')
    await t.front(2, 0.5)
    await t.page.waitForTimeout(2500)
    await t.shot('3-largo')
    await t.act('Conversar')
    assert.match((await t.hear())[0], /^Dona Zenaide: Esse aí espera o dono todo dia/)
    const figueira = await chase()
    await t.goal('Fale com Seu Didi, na Velha Figueira')
    await t.front(2, 0.5)
    await t.page.waitForTimeout(2500)
    await t.shot('4-figueira')
    await t.act('Conversar')
    assert.match((await t.hear())[0], /^Seu Didi: O dono dele joga mal/)
    const trajano = await chase()
    console.log(`  correndo atrás: ${[largo, figueira, trajano].map(({ time, most }) => `${time.toFixed(0)} s, até ${most.toFixed(0)} m`).join('; ')}`)
  } else {
    // Guardado longe do caminho: ele espera e late, com legenda, e o alvo do mapa o mostra.
    const longe = salvo('figueira')
    await t.open({ ...longe, partes: { ...longe.partes, jogador: { ...longe.partes.jogador, x: -240, y: 300 } } })
    await t.goal('Siga o Pirão (')
    await t.page.waitForFunction(() => /^Pirão$/.test(document.getElementById('caption-who').textContent) && !document.getElementById('caption').hidden)
    assert.match(await t.page.textContent('#caption-text'), /^Au! Au! \((à frente|à direita|à esquerda|atrás de ti)\)$/)
    assert.ok(await beacon())
    assert.ok((await t.box('#caption')).dentro)
    await t.shot('1-latido')
    assert.ok((await dog()).gap > 35)
    await t.open(salvo('carinho'))
  }

  // Na porta: nada na tela além de quem está ali. A Duda não está.
  await t.page.waitForTimeout(800)
  assert.equal((await t.state()).passo, 'carinho')
  assert.deepEqual([await t.page.textContent('#goal'), await beacon(), await t.page.evaluate(() => window.__game.hud.goal)], ['', false, null])
  await t.page.evaluate(() => {
    const { player, input, mission } = window.__game, { at } = mission.contacts.find((c) => c.id === 'pirao'), f = -1.01
    player.stand(at[0] + Math.sin(f) * 1.7, at[1] + Math.cos(f) * 1.7)
    input.yaw = f + Math.PI + 0.5
    input.pitch = 0.15
  })
  await t.page.waitForTimeout(1500)
  await t.shot('5-porta')
  assert.deepEqual(await t.page.evaluate(() => window.__game.actions.options().map((o) => o.text)), ['Fazer carinho'])
  await t.act('Fazer carinho')
  await t.page.waitForTimeout(3500)
  await t.shot('6-carinho')
  assert.ok((await dog()).gap < 1.1)
  assert.deepEqual(await t.hear(), ['Davi: Ele também não veio te buscar, né?'])

  // Até o armário, que não abre. Ninguém fala da chave; o objetivo já é o da missão seguinte.
  await t.goal('Siga o Pirão (')
  if (!t.pc) await t.open(salvo('armario'))
  else await chase()
  await t.goal('Veja o que o Pirão achou')
  await t.front(1.4, 0.7)
  await t.page.waitForTimeout(2500)
  await t.shot('7-armario')
  await t.act('Abrir o armário')
  const fim = await t.hear()
  assert.ok(/Trancado/.test(fim[0]) && !/chave|Marlene/.test(fim.join()), fim.join())
  await t.goal('Fale com Dona Marlene, em frente à Catedral')
  await t.page.waitForFunction(() => JSON.parse(localStorage.getItem('floripa-city:jogo')).partes.missoes.andamento.pirao.estado === 'feita')

  // Solto: continua depois de sair e voltar, chega por fora da vista e anda ao lado.
  await t.open()
  await t.page.waitForFunction(() => { const { mission, player } = window.__game, { at } = mission.contacts.find((c) => c.id === 'pirao'); return Math.hypot(at[0] - player.x, at[1] - player.y) < 5 }, null, { timeout: 60000 })
  await t.page.evaluate(() => {
    const { player, input, tick } = window.__game, read = input.read
    player.stand(-241, 272)
    for (const [x, y] of [[-222, 268], [-200, 254]]) for (let i = 0; i < 400 && Math.hypot(x - player.x, y - player.y) > 0.8; i++) {
      input.yaw = Math.atan2(x - player.x, y - player.y)
      input.read = () => ({ x: 0, y: 1, run: true, jump: false })
      tick(1 / 30)
    }
    input.read = read
  })
  // Ele vem atrás, senta ao lado e aparece na tela.
  // O salto até a rua o deixou longe: são uns 15 s de jogo, que em máquina lenta levam bem mais.
  for (let i = 0; i < 120 && ((await dog()).gap > 2 || i < 3); i++) await t.page.waitForTimeout(1000)
  const lado = await dog()
  assert.ok(lado.gap <= 2 && lado.visto, JSON.stringify(lado))
  await t.shot('8-ao-lado')
  if (t.pc) return
  await t.act('Fazer carinho')
  await t.page.waitForTimeout(1500)
  await t.shot('9-carinho')

  // No carro ele some de vista; ao descer, volta por trás.
  await t.page.evaluate(() => {
    const { life, player } = window.__game, c = life.parked.filter((c) => !c.taxi).sort((a, b) => Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y))[0]
    player.stand(c.x + Math.cos(c.heading) * 1.8, c.y - Math.sin(c.heading) * 1.8)
  })
  await t.page.waitForFunction(() => window.__game.actions.options().some((o) => /^Entrar/.test(o.text)))
  await t.page.evaluate(() => window.__game.actions.options().find((o) => /^Entrar/.test(o.text)).act())
  await t.page.waitForFunction(() => { const { mission, player } = window.__game, { at } = mission.contacts.find((c) => c.id === 'pirao'); return Math.hypot(at[0] - player.x, at[1] - player.y) > 1000 }, null, { timeout: 60000 })
  await t.act('Descer')
  await t.page.waitForFunction(() => { const { mission, player } = window.__game, { at } = mission.contacts.find((c) => c.id === 'pirao'); return Math.hypot(at[0] - player.x, at[1] - player.y) < 14 }, null, { timeout: 60000 })
})
