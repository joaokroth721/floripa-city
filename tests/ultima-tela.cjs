// Fotografa as páginas abertas quando um roteiro falha. O GitHub usa assim, e serve aqui também:
// node --require ./tests/ultima-tela.cjs tests/city.e2e.mjs
const { mkdirSync } = require('node:fs')
const { chromium } = require('playwright')

const open = new Set(), launch = chromium.launch.bind(chromium)
let count = 0

async function photograph(browser) {
  open.delete(browser)
  mkdirSync('test-output/falha', { recursive: true })
  for (const page of browser.contexts().flatMap((context) => context.pages())) {
    // Roteiros que usam tests/foto.mjs deixam segurar os quadros; sem isso, a foto pode nunca ter vez.
    await page.evaluate(() => window.__hold?.()).catch(() => {})
    await page.screenshot({ path: `test-output/falha/${++count}.png`, timeout: 10000 }).catch((e) => console.error('sem foto:', e.message.split('\n')[0]))
  }
}

chromium.launch = async (options) => {
  const browser = await launch(options), close = browser.close.bind(browser)
  open.add(browser)
  // Alguns roteiros fecham o navegador antes de contar que falharam: a foto sai logo antes de fechar.
  browser.close = async (...args) => {
    if (open.has(browser)) await photograph(browser)
    return close(...args)
  }
  return browser
}

process.on('uncaughtException', async (error) => {
  console.error(error)
  process.exitCode = 1
  for (const browser of [...open]) await photograph(browser)
  process.exit(1)
})
