/**
 * Freio para o navegador sem tela. Sem placa de vídeo, e mais ainda com o mouse preso, ele pede quadros sem esperar
 * os anteriores: a fila de desenho cresce até a foto e os cliques não terem mais vez. Aqui cada quadro só termina
 * quando o desenho dele termina, e as fotos seguram os quadros. Chamar holdable antes de abrir a página.
 */
export const holdable = (target) => target.addInitScript(() => {
  const next = window.requestAnimationFrame.bind(window), point = new Uint8Array(4)
  let held = null, drawn = 0
  // Ler um ponto obriga a placa a terminar tudo o que foi pedido.
  const settle = () => {
    const renderer = window.__game?.renderer, frame = renderer?.info.render.frame
    if (!renderer || frame === drawn) return
    drawn = frame
    const gl = renderer.getContext()
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, point)
  }
  window.requestAnimationFrame = (f) => held ? held.push(f) : next((t) => {
    if (held) return held.push(f)
    f(t)
    settle()
  })
  window.__hold = () => { held ??= []; settle() }
  window.__release = () => { const waiting = held ?? []; held = null; for (const f of waiting) next(f) }
})

export async function photo(page, path) {
  await page.evaluate(() => window.__hold())
  try { await page.screenshot({ path, timeout: 90000 }) } finally { await page.evaluate(() => window.__release()) }
}

/** Passa o áudio do Caio, que abre sozinho em todo jogo novo. */
export async function ouvir(page) {
  await page.waitForSelector('#talk:not([hidden])')
  await page.evaluate(() => { while (!document.getElementById('talk').hidden) document.getElementById('talk-next').click() })
}

/** Cumpre a missão da chegada sem andar por ela, para os roteiros que começam nas entregas. */
export async function chegar(page) {
  await ouvir(page)
  await page.evaluate(() => {
    const { mission } = window.__game
    mission.reach(...mission.target.at)
    mission.talk(mission.target)
    mission.call()
    mission.reach(...mission.target.at)
  })
}
