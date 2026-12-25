// Uma cidade dez vezes maior (tests/cidade10.config.ts) não pesa dez vezes mais: abertura, memória e desenho têm teto.
// Uso: npm run build:partes && node tests/cidade10.e2e.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { holdable } from './foto.mjs'
import { servir } from './servidor.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')

// No GitHub a cidade de teste já vem montada; aqui é refeita, para nunca ficar velha.
const vite = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url))
if (existsSync(vite)) execFileSync(process.execPath, [vite, 'build', '--config', 'tests/cidade10.config.ts', '--logLevel', 'error'], { cwd: fileURLToPath(new URL('..', import.meta.url)), stdio: 'inherit' })
mkdirSync('test-output', { recursive: true })

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--js-flags=--expose-gc', '--enable-precise-memory-info'] })
async function measure(pasta) {
  const server = await servir({ pasta }), page = await browser.newPage({ viewport: { width: 640, height: 360 } }), errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await holdable(page)
  await page.addInitScript(() => {
    Element.prototype.requestPointerLock = undefined
    localStorage.setItem('floripa-city:opcoes', JSON.stringify({ quality: 'media', weather: 'sol' }))
  })
  await page.goto(server.url)
  await page.waitForFunction(() => window.__game?.renderer.info.render.frame > 0, null, { timeout: 120000 })
  const start = await page.evaluate(() => {
    const first = window.__game.carga.index.first, { files } = window.__game.carga.index
    return { indispensavel: first.reduce((n, name) => n + files[name][1], 0), quadrados: window.__game.city.info().total, aberturaMs: Math.round(performance.now()) }
  })
  await page.click('#play')
  const run = await page.evaluate(async () => {
    const g = window.__game, spots = {}
    g.renderer.setAnimationLoop(null)
    let now = performance.now() + 1e6
    const look = async (name) => {
      for (let i = 0; i < 2000; i++) {
        g.stream(now += 300)
        const { faltam } = g.city.info()
        if (!g.city.busy && !faltam) break
        await new Promise((done) => setTimeout(done, faltam ? 10 : 0))
      }
      g.show(0.016)
      g.draw()
      const { triangles, calls } = g.renderer.info.render, { montados, leves, vultos, caixasLeves, caixasVulto, maiorEtapaMs } = g.city.info()
      window.gc?.()
      spots[name] = { triangulos: triangles, desenhos: calls, montados, leves, vultos, caixasLeves, caixasVulto, maiorEtapaMs, geometrias: g.renderer.info.memory.geometries, memoriaMB: Math.round(performance.memory.usedJSHeapSize / 2 ** 20) }
    }
    for (const t of [12, 17]) {
      while (g.flight() < t) g.tick(0.05)
      await look(`voo ${t} s`)
    }
    while (g.stage() !== 'playing') g.tick(0.05)
    for (const [x, y] of [[-313, 361], [-420, 1440]]) {
      Object.assign(g.player, { x, y })
      await look(`${x} ${y}`)
    }
    // Atravessa a cidade de ponta a ponta: o que ficou para trás precisa sair.
    for (let x = -3000; x <= 5000; x += 1000) {
      Object.assign(g.player, { x, y: 900 })
      await look('travessia')
    }
    Object.assign(g.player, { x: -313, y: 361 })
    await look('de volta')
    return spots
  })
  assert.deepEqual(errors, [])
  await page.close()
  return { ...start, ...run }
}
const now = await measure('dist-partes'), big = await measure('dist-teste')
for (const [name, value] of Object.entries(big)) console.log(name.padEnd(14), 'hoje:', JSON.stringify(now[name]), '\n'.padEnd(15), '10 vezes:', JSON.stringify(value))
assert.ok(big.quadrados > now.quadrados + 400, `${big.quadrados} quadrados`)
assert.ok(big.indispensavel < now.indispensavel * 1.15, 'a abertura baixa mais em uma cidade maior')
// A travessia passa por onde a cidade de hoje já acabou: a memória se compara com o momento mais pesado dela.
const most = Math.max(...Object.values(now).map((a) => a.memoriaMB ?? 0))
for (const [name, a] of Object.entries(now)) if (a.triangulos) {
  const b = big[name]
  // A cidade inteira teria 47 mil caixas na versão leve.
  assert.ok(b.caixasLeves < 20000 && b.caixasVulto < 8000, `${name}: ${JSON.stringify(b)}`)
  assert.ok(b.triangulos < a.triangulos + 350000, `${name}: ${b.triangulos} triângulos, hoje ${a.triangulos}`)
  assert.ok(b.memoriaMB < most + 30, `${name}: ${b.memoriaMB} MB, hoje no máximo ${most}`)
}
assert.ok(big['de volta'].memoriaMB < big['-313 361'].memoriaMB + 15 && big['de volta'].geometrias <= big['-313 361'].geometrias + 10, 'atravessar a cidade deixou coisa para trás')
await browser.close()
console.log('cidade dez vezes maior ok')
