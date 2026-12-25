// Limites de peso: monta cada quadrado da cidade e acusa o que passou do teto (src/peso.ts), em quê e por causa de quê.
// Conta trabalho, não tempo: o resultado não depende da máquina. Uso: npm run build && node tests/peso.e2e.mjs [tabela]
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { holdable, photo, ouvir } from './foto.mjs'
import { mkdirSync } from 'node:fs'
const { chromium } = createRequire(import.meta.url)('playwright')

const table = process.argv[2] === 'tabela', problems = []
mkdirSync('test-output/peso', { recursive: true })
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
for (const [device, options] of Object.entries({ pc: { viewport: { width: 640, height: 360 } }, celular: { viewport: { width: 740, height: 360 }, hasTouch: true, isMobile: true } })) {
  const page = await browser.newPage(options), errors = []
  await holdable(page)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.addInitScript(() => localStorage.setItem('floripa-city:opcoes', JSON.stringify({ quality: matchMedia('(pointer: coarse)').matches ? 'media' : 'alta', weather: 'sol', time: 'noite', fps: true })))
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  await page.waitForFunction(() => window.__game?.renderer.info.render.frame > 1)
  await page.evaluate(() => window.__game.renderer.setAnimationLoop(null))
  const { limits, tiles } = await page.evaluate(async (device) => {
    const { city, tileKeys, peso, carga } = window.__game, tiles = []
    await carga.whole()
    for (const key of tileKeys) {
      const report = city.measure(key, peso.SEEN[device])
      const top = Object.fromEntries(Object.keys(report.total).map((m) => [m, m === 'etapa' ? '' : peso.heaviest(report, m)]))
      tiles.push({ key, total: report.total, top, said: peso.complaints(report, device) })
      // Uma pausa de vez em quando, para a aba não parecer travada.
      if (tiles.length % 10 === 0) await new Promise((r) => setTimeout(r))
    }
    return { limits: peso.LIMITS[device], tiles }
  }, device)
  assert.ok(tiles.length > 10)
  if (table) for (const { key, total } of [...tiles].sort((a, b) => b.total.triangulos - a.total.triangulos))
    console.log(device, key.padEnd(6), Object.entries(total).map(([m, v]) => `${m} ${Math.round(v)}`).join('  '))
  for (const m of Object.keys(limits)) {
    const worst = tiles.reduce((a, b) => b.total[m] > a.total[m] ? b : a)
    console.log(`${device} ${m}: teto ${limits[m]}, maior ${Math.round(worst.total[m])} em ${worst.key} (${worst.top[m]}), média ${Math.round(tiles.reduce((s, t) => s + t.total[m], 0) / tiles.length)}`)
  }
  problems.push(...tiles.flatMap((t) => t.said))

  // O que se desenha de uma vez nos pontos mais cheios.
  await page.click('#direct')
  await page.evaluate(() => window.__game.tick(0.01)) // os quadros estão parados
  await ouvir(page)
  for (const name of await page.evaluate(() => Object.keys(window.__game.peso.SCENES))) {
    const { seen, most } = await page.evaluate(([name, device]) => {
      const g = window.__game, { at: [x, y, degrees], ...most } = g.peso.SCENES[name], yaw = (degrees * Math.PI) / 180
      g.player.stand(x, y)
      window.later ??= 1e7
      // Só para quando a versão leve terminou de dar lugar à completa: podem ser muitas voltas, e o relógio segue de onde parou.
      for (let i = 0; i < 5 || g.city.busy; i++) { g.stream(window.later += 1000); g.city.work(200) }
      for (let i = 0; i < 6; i++) { g.tick(0.05); Object.assign(g.input, { yaw, pitch: 0.05 }) }
      // Gente e carros andam ao acaso: ficam fora da conta.
      g.life.group.visible = false
      // À noite há um pouco mais a desenhar: é a hora que vale.
      g.time.jump(21.5)
      g.show(0.05); g.show(0.05)
      for (const sun of g.suns) sun.shadow.needsUpdate = true
      g.draw()
      g.life.group.visible = true
      const { triangles, calls } = g.renderer.info.render
      return { seen: [triangles, calls], most: most[device] }
    }, [name, device])
    console.log(`${device} ${name}: ${seen[0]} triângulos (teto ${most[0]}), ${seen[1]} desenhos (teto ${most[1]})`)
    for (const i of [0, 1]) if (seen[i] > most[i]) problems.push(`${name}, ${device === 'pc' ? 'no PC' : 'no celular'}: ${i ? 'desenhos' : 'triângulos'} de uma vez acima do teto, ${seen[i]} para ${most[i]}.`)
  }

  // O resumo que aparece com a opção de quadros por segundo.
  const text = await page.evaluate(() => {
    const g = window.__game
    for (let now = 1e7, i = 0; i < 3 || g.city.busy; i++) { g.stream(now += 1000); g.city.work(200) }
    g.tick(0.05); g.show(0.05); g.draw()
    for (let i = 1; i < 40; i++) g.medidor.frame(performance.now() + i * 40, 40)
    return { shown: document.getElementById('medidor').innerText, copied: g.medidor.text() }
  })
  assert.match(text.shown, /quadrado -?\d+_-?\d+: [\d.,]+( mil)? triângulos, [\d,]+ MB/)
  assert.match(text.copied, /\d+ fps[\s\S]*na tela: [\s\S]*memória: [\s\S]*qualidade: (alta|media)[\s\S]*navegador: /)
  await photo(page, `test-output/peso/${device}-medidor.png`)
  if (device === 'celular') {
    await page.click('#copy-stats')
    await page.waitForFunction(() => /Copiado|Não deu/.test(document.getElementById('copy-stats').textContent))
  }
  assert.deepEqual(errors, [])
  console.log(device, 'medidor ok:', text.shown.replaceAll('\n', ' | '))
  await page.close()
}
await browser.close()
if (problems.length) {
  // No GitHub, cada aviso aparece também no resumo da execução.
  for (const p of problems) console.log(process.env.GITHUB_ACTIONS ? `::error::${p}` : p)
  console.error(`\n${problems.length} aviso(s) de peso. O que fazer: docs/PLANO.md, "Aviso de peso".`)
  process.exit(1)
}
console.log('Todos os quadrados cabem no teto.')
