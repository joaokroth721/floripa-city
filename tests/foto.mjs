/**
 * Fotos com o jogo rodando. Em máquina lenta ele desenha sem parar e a foto nunca teria vez:
 * aqui os quadros ficam seguros só durante a foto. Chamar holdable antes de abrir a página.
 */
export const holdable = (target) => target.addInitScript(() => {
  const next = window.requestAnimationFrame.bind(window)
  let held = null
  window.requestAnimationFrame = (f) => held ? held.push(f) : next((t) => { if (held) held.push(f); else f(t) })
  window.__hold = () => { held ??= [] }
  window.__release = () => { const waiting = held ?? []; held = null; for (const f of waiting) next(f) }
})

export async function photo(page, path) {
  await page.evaluate(() => window.__hold())
  try { await page.screenshot({ path }) } finally { await page.evaluate(() => window.__release()) }
}
