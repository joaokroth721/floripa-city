// Fotografa pontos fixos da rua para comparar o visual antes e depois de uma mudança.
// Uso: npm run build && node tests/visual.mjs depois [arquivo-unico.html] [celular] [ponto,ponto] [hora]
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { ouvir } from './foto.mjs'
import { jogo } from './servidor.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')

const [name = 'depois', file = 'dist', device = 'pc', only, hour = ''] = process.argv.slice(2)
// x, y, direção do olhar em graus (0 = norte, 90 = leste), inclinação da câmera
const views = {
  inicio: [-313, 361.7, 121, 0.12],
  meio: [-262, 330, 121, 0.05],
  mercado: [-236, 312, 268, 0.1],
  lojas: [-262, 327, 60, 0.05],
  alfandega: [-206, 293, 135, 0.1],
  volta: [-199, 291.5, 301, 0.1],
  portao: [-229, 272, 301, 0.08],
  alto: [-240, 316, 301, 0.75],
  teatro: [186, 527, 208, 0.02],
  praca: [128, 512, 105, 0.02],
  getulio: [352, 725, 340, 0.1],
  hercilio: [400, 385, 62, 0.1],
  iee: [250, 130, 110, 0.1],
  mauroramos: [660, 600, 5, 0.1],
  ifsc: [690, 690, 70, 0.1],
  // Mesmos pontos das fotos em docs/referencias-street-view.
  largo_norte: [-222, 268, 20, 0.02],
  largo_leste: [-222, 268, 100, 0.02],
  largo_oeste: [-215, 268, 285, 0.02],
  vao_mercado: [-294, 311, 121, 0.02],
  catedral: [50, 341, 15, -0.12],
  escadaria: [45, 352, 25, -0.1],
  palacio: [22, 318, 305, -0.12],
  praca_xv: [30, 270, 200, 0.02],
  felipe: [-150, 402, 300, 0.02],
  trapiche: [-698.5, 1462, 345, 0.1],
  ciclovia: [-400, 1436, 65, 0.05],
  paulofontes: [-215, 222, 115, 0.05],
  cabeceira: [-1140, 778, 255, 0.12],
  ponte: [-1255, 790, 250, 0.05],
  vao: [-1330, 733, 258, 0.1],
  mirante: [-1290, 1000, 215, 0.05],
  parque: [-1060, 800, 330, 0.1],
  avenida: [-1225, 850, 195, 0.05],
}
const dir = 'test-output/visual'
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 960, height: 540 }, hasTouch: device === 'celular', isMobile: device === 'celular' })
page.on('pageerror', (e) => console.error('ERRO', e.message))
page.on('console', (m) => m.type() === 'error' && console.error(m.text().slice(0, 900)))
// Qualidade fixa: na automática, a máquina lenta dos testes perderia as sombras.
await page.addInitScript((quality) => localStorage.setItem('floripa-city:opcoes', JSON.stringify({ quality, weather: 'sol', time: 'tarde' })), device === 'celular' ? 'media' : 'alta')
await page.goto(file === 'dist' ? jogo : pathToFileURL(file).href)
await page.waitForFunction(() => window.__game?.renderer.info.render.frame > 1)
await page.click('#direct')
await ouvir(page)
for (const [view, pose] of Object.entries(views)) {
  if (only && !only.split(',').includes(view)) continue
  const frame = await page.evaluate(([x, y, deg, pitch, hour]) => {
    const { player, input, renderer, time } = window.__game
    // Hora de 0 a 24; sem ela, o fim de tarde da abertura.
    if (hour) Object.assign(time, { hour: Number(hour), update() {} })
    Object.assign(player, { x, y, heading: (deg * Math.PI) / 180 })
    // A vista do vão é de cima da ponte.
    player.floor = x === -1330 ? 30 : window.__game.ground(x, y)
    Object.assign(input, { yaw: (deg * Math.PI) / 180, pitch })
    return renderer.info.render.frame
  }, [...pose, hour])
  await page.waitForFunction((n) => window.__game.renderer.info.render.frame > n + 8, frame)
  const shot = await page.evaluate(() => {
    const { draw, renderer } = window.__game
    const t = performance.now()
    draw()
    const url = renderer.domElement.toDataURL('image/png')
    const { triangles, calls } = renderer.info.render
    return { url, info: { triangles, calls, ms: Math.round(performance.now() - t) } }
  })
  writeFileSync(`${dir}/${view}-${name}.png`, Buffer.from(shot.url.split(',')[1], 'base64'))
  console.log(view.padEnd(10), JSON.stringify(shot.info))
}
if (process.env.PESOS) console.log(await page.evaluate(() => window.__game.player.body.parent.children.flatMap((o) => {
  const list = []
  o.traverse((m) => m.geometry && list.push((m.geometry.index ?? m.geometry.attributes.position).count / 3 * (m.count ?? 1) * (m.castShadow ? 2 : 1)))
  return list.map(Math.round)
}).filter((n) => n > 500).join(' ')))
await browser.close()
