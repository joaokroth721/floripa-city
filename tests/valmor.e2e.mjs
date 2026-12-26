// Missão 4, "O nome errado". No PC, trabalhando: os três caixotes de um lado a outro do vão, saindo e continuando com um nas mãos.
// No celular, a resposta sem dinheiro nas telas estreitas, a que paga e a que vira as costas. Uso: npm run build && node tests/valmor.e2e.mjs [pc|celular]
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { jogar } from './missao.mjs'

const salvos = JSON.parse(readFileSync(new URL('./salvos/v4-valmor.json', import.meta.url), 'utf8'))
const salvo = (passo, dinheiro = 17200) => {
  const { partes, ...resto } = salvos.find((s) => s.passo === passo).salvo
  return { ...resto, partes: { ...partes, inventario: { ...partes.inventario, dinheiro } } }
}

await jogar('valmor', async (t) => {
  if (t.pc) {
    await t.open(salvo('pedido'))
    await t.goal('Fale com Seu Nilo, no vão do Mercado')
    await t.front(1.8)
    await t.act('Conversar')
    assert.deepEqual((await t.hear()).map((s) => s.split(':')[0]), ['Seu Nilo', 'Seu Nilo'])
    await t.goal('Fale com Seu Valmor, na outra ponta do vão do Mercado')
    await t.walk([[-274.1, 298.5], [-285.2, 306.2]], 2)
    await t.page.waitForTimeout(2500)
    await t.act('Conversar')
    assert.deepEqual((await t.hear({ 0: '1-valmor', 2: '2-respostas' })).map((s) => s.split(':')[0]), ['Seu Valmor', 'Davi', 'Seu Valmor'])
    await t.page.keyboard.press('Digit2')
    assert.match((await t.hear())[0], /^Seu Valmor: Três caixotes/)
    assert.deepEqual([(await t.state()).escolhas.valmor, (await t.state()).saldo], ['trabalhar', 17200])

    for (const n of [1, 2, 3]) {
      await t.goal(n < 3 ? 'Pegue um caixote' : 'Pegue o último caixote')
      await t.walk(n > 1 ? [[-286, 307.8]] : [], 1.5)
      await t.act('Pegar o caixote')
      if (n < 3) assert.match((await t.hear())[0], n === 1 ? /Esse aí/ : /O outro também/)
      await t.goal('Leve o caixote para o outro lado do vão')
      assert.deepEqual([(await t.state()).maos, (await t.state()).jeito], [`caixote${n}`, 'carregando'])
      if (n === 2) {
        // Sai e continua com ele nos braços, no mesmo lugar.
        await t.open()
        await t.page.waitForFunction(() => window.__game.actions.now.name === 'carregando')
        assert.deepEqual([(await t.state()).passo, (await t.state()).maos], ['leva-2', 'caixote2'])
        assert.match(await t.page.textContent('#saved'), /favor para Seu Nilo/)
      }
      await t.walk([[-286, 307.8], [-290.1, 301]], 1.5)
      if (n === 1) {
        await t.page.evaluate(() => { const g = window.__game; g.player.heading = -2.4; g.input.yaw = 0.1; g.input.pitch = 0.3 })
        await t.page.waitForTimeout(1500)
        await t.shot('3-caixote')
      }
      await t.act('Largar o caixote')
      await t.page.waitForFunction(() => window.__game.actions.now.name === 'a pé')
      assert.equal(await t.page.isVisible('#talk'), false)
    }
    await t.goal('Fale com Seu Valmor')
    await t.walk([[-286, 307.8]], 2)
    await t.act('Conversar')
    assert.match((await t.hear()).join(' '), /mandrião.*ajudar uma família/)
  } else {
    // Sem dinheiro: a primeira resposta está lá, apagada, com o motivo. Cabe no celular em pé, na tela mais estreita e deitado.
    await t.open(salvo('valmor', 13000))
    await t.front(1.8)
    await t.page.waitForTimeout(2500)
    await t.act('Conversar')
    await t.hear()
    for (const [width, height] of [[360, 640], [320, 568], [640, 360]]) {
      await t.page.setViewportSize({ width, height })
      await t.page.waitForTimeout(500)
      const [caixa, respostas] = [await t.box('#talk'), await t.box('#talk-answers button')]
      assert.ok(caixa.dentro && respostas.dentro && respostas.quantos === 3 && respostas.menor >= 44, JSON.stringify([width, caixa, respostas]))
      await t.shot(`1-respostas-${width}`)
    }
    await t.page.setViewportSize({ width: 360, height: 640 })
    const pagar = t.page.getByRole('button', { name: /^Eu pago a dívida dele, R\$\s150\. Você não tem R\$\s150\.$/ })
    assert.equal(await pagar.getAttribute('aria-disabled'), 'true')
    await t.page.tap('#answer-1', { force: true })
    assert.deepEqual([(await t.state()).escolhas.valmor, await t.page.isVisible('#talk-answers')], [undefined, true])
    await t.page.tap('#answer-3')
    assert.match((await t.hear())[0], /não temos mais o que falar/)
    assert.deepEqual([(await t.state()).passo, (await t.state()).escolhas.valmor, (await t.state()).saldo], ['encomenda', 'problema-dele', 13000])

    // Com dinheiro, paga: sai do saldo, com o motivo na tela.
    await t.open(salvo('valmor'))
    await t.front(1.8)
    await t.act('Conversar')
    await t.hear()
    await t.page.tap('#answer-1')
    await t.page.waitForFunction(() => document.getElementById('gain').textContent === '−R$\u00a0150,00  Dívida do Caio')
    await t.hear()
    assert.deepEqual([(await t.state()).passo, (await t.state()).saldo], ['encomenda', 2200])
  }

  // O caixote do Nilo, e o que ele conta do Caio.
  await t.goal('Pegue o caixote do Seu Nilo')
  await t.walk([], 1.5)
  await t.act('Pegar o caixote')
  await t.goal('Leve o caixote ao Seu Nilo')
  await t.walk([[-286, 307.8], [-274.1, 298.5]], 2)
  await t.page.waitForTimeout(1500)
  await t.act('Conversar')
  assert.match((await t.hear({ 2: '4-nilo' })).at(-1), /^Seu Nilo: .*quem é que larga um cachorro\?$/)
  const fim = await t.state()
  assert.deepEqual([fim.maos, fim.jeito], [null, 'a pé'])
  await t.page.waitForFunction(() => JSON.parse(localStorage.getItem('floripa-city:jogo')).partes.missoes.andamento.valmor.estado === 'feita')
})
