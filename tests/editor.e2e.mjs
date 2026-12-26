// O editor de correções no navegador: apontar, corrigir, desfazer, guardar e copiar, no PC e no celular; e gravar com npm run dev.
// Uso: npm run build && node tests/editor.e2e.mjs [pc|teclado|pecas|terreno|celular|moldura|gravar]
// Sem nada, só os prédios no PC: o resto roda em editor-teclado, editor-pecas, editor-terreno, editor-celular e editor-gravar.e2e.mjs, para caber no tempo de cada trabalho do GitHub.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { holdable, photo, ouvir } from './foto.mjs'
const { chromium, devices } = createRequire(import.meta.url)('playwright')

const root = new URL('..', import.meta.url).pathname
// Por http, como no site: em file:// este navegador esquece o que foi guardado a cada recarga.
const site = createServer((req, res) => {
  if (!/^\/(\?|#|$)/.test(req.url)) return res.writeHead(204).end()
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.end(readFileSync(join(root, 'dist/index.html')))
})
await new Promise((done) => site.listen(0, '127.0.0.1', done))
const url = `http://127.0.0.1:${site.address().port}/`
mkdirSync(join(root, 'test-output/editor'), { recursive: true })
const args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
const { defaultBrowserType: _, ...phone } = devices['Pixel 7']

const setup = () => {
  Element.prototype.requestPointerLock = undefined
  try { if (!localStorage.getItem('floripa-city:opcoes')) localStorage.setItem('floripa-city:opcoes', JSON.stringify({ quality: 'baixa', weather: 'sol' })) } catch { /* moldura sem gravação */ }
}

/** Ferramentas de cada sessão. scope: a página, ou a moldura em que o jogo está. */
function kit(page, scope, name, touch) {
  const panel = scope.locator('#editor')
  const on = {
    page, panel,
    shot: (step) => photo({ evaluate: (f) => scope.evaluate(f), screenshot: (o) => page.screenshot(o) }, join(root, `test-output/editor/${name}-${step}.png`)),
    toml: () => scope.evaluate(() => window.__editor.model.toml()),
    fixes: () => scope.evaluate(() => window.__editor.model.fixes),
    chosen: () => scope.evaluate(() => { const t = window.__editor.chosen; return t && JSON.parse(JSON.stringify(t)) }),
    press: async (text, exact = true) => { const b = panel.getByRole('button', { name: text, exact }).first(); await b.scrollIntoViewIfNeeded(); await (touch ? b.tap() : b.click()) },
    frames: (n = 3) => scope.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n),
    /** Vai para um lugar e olha para um ponto. */
    async stand([x, y], [tx, ty], pitch = 0.05) {
      await scope.evaluate(([x, y, tx, ty, pitch]) => {
        const g = window.__game
        Object.assign(g.player, { x, y, speed: 0, floor: g.ground(x, y) })
        Object.assign(g.input, { yaw: Math.atan2(tx - x, ty - y), pitch })
        // Monta tudo de uma vez: esperar os quadros levaria um minuto nas máquinas do GitHub.
        g.city.focus([{ x, y, reach: 320 }])
        while (g.city.busy) g.city.work(50)
      }, [x, y, tx, ty, pitch])
      await scope.waitForFunction(() => !window.__game.city.busy, null, { timeout: 60000 })
      await on.frames(4)
    },
    /** Pixel em que aparece um ponto do mapa. */
    pixel: ([x, y], z = 0.09) => scope.evaluate(([x, y, z]) => {
      const { camera, height } = window.__game
      camera.updateMatrixWorld()
      const p = camera.position.clone().set(x, height(x, y) + z, -y).project(camera)
      return [(p.x + 1) / 2 * innerWidth, (1 - p.y) / 2 * innerHeight]
    }, [x, y, z]),
    point: ([x, y]) => (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y)),
    async at(spot, z) { await on.point(await on.pixel(spot, z)); await on.frames(2) },
    /** Um ponto da tela em que se vê um prédio que não é marco, fora do painel. */
    find: (want) => scope.evaluate((want) => {
      const e = window.__editor, box = document.getElementById('editor').getBoundingClientRect(), tall = innerWidth < innerHeight
      const [x0, x1, y0, y1] = tall ? [0.15, 0.85, 0.12, box.top / innerHeight - 0.05] : [(box.right + 40) / innerWidth, 0.8, 0.15, 0.8]
      for (let j = 0; j <= 12; j++) for (let i = 0; i <= 12; i++) {
        const p = [(x0 + ((x1 - x0) * i) / 12) * innerWidth, (y0 + ((y1 - y0) * j) / 12) * innerHeight], a = e.look(p), t = a?.thing
        if (document.elementFromPoint(...p)?.id !== 'view') continue
        if (want === 'chao' ? a && !t && !a.fixed && a.far < 22 && a.far > 7 : t?.kind === 'predio' && !t.b.n && a.far < 60 && (want !== 'quatro' || (t.b.p[0].length === 4 && t.b.h < 9))) return p
      }
      return null
    }, want),
    /** O que a mira diz é o prédio cuja malha está de verdade naquele pixel. */
    async checked(where) {
      const matched = await scope.evaluate(async () => {
        const e = window.__editor, g = window.__game, V = g.camera.position.constructor
        let seen = 0, right = 0
        const wrong = []
        // Triângulo a triângulo das paredes e dos telhados montados.
        const walls = []
        g.city.group.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && (o.material.name === 'reboco' || o.geometry.getAttribute('aBay') || (o.material.map && o.material.vertexColors))) walls.push(o) })
        const [a, b, c, u, v, n, q] = Array.from({ length: 7 }, () => new V())
        for (let i = 0; i < 40; i++) {
          const x = innerWidth * (0.1 + 0.8 * ((i * 0.618) % 1)), y = innerHeight * (0.05 + 0.5 * ((i * 0.377) % 1)), found = e.look([x, y])
          if (found?.thing?.kind !== 'predio' || found.thing.b.n) continue
          const o = g.camera.position, d = new V((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2, 0.5).unproject(g.camera).sub(o).normalize()
          let best = Infinity
          for (const m of walls) {
            const s = m.geometry.boundingSphere, off = s.center.clone().sub(o), along = off.dot(d)
            if (off.lengthSq() - along * along > s.radius ** 2) continue
            const p = m.geometry.getAttribute('position'), ix = m.geometry.index
            for (let t = 0; t < ix.count; t += 3) {
              a.fromBufferAttribute(p, ix.getX(t)); b.fromBufferAttribute(p, ix.getX(t + 1)); c.fromBufferAttribute(p, ix.getX(t + 2))
              u.subVectors(b, a); v.subVectors(c, a); n.crossVectors(d, v)
              const det = u.dot(n); if (det < 1e-9) continue
              q.subVectors(o, a); const s1 = q.dot(n) / det; if (s1 < 0 || s1 > 1) continue
              q.cross(u); const s2 = d.dot(q) / det; if (s2 < 0 || s1 + s2 > 1) continue
              const far = v.dot(q) / det; if (far > 0.1 && far < best) best = far
            }
          }
          if (!Number.isFinite(best)) continue
          seen++
          if (Math.abs(best - found.far) < 1.6) right++
          else wrong.push([Math.round(x), Math.round(y), Math.round(best * 10) / 10, Math.round(found.far * 10) / 10])
        }
        return { seen, right, wrong }
      })
      console.log(`  ${name}, ${where}: mira conferida com as malhas em ${matched.right} de ${matched.seen} pontos`, JSON.stringify(matched.wrong))
      assert.ok(matched.seen >= 8 && matched.right / matched.seen >= 0.9, JSON.stringify(matched))
    },
    /** Nada pode passar da tela nem ficar pequeno demais para o dedo. */
    async fits() {
      assert.deepEqual(await scope.evaluate(() => {
        const box = document.getElementById('editor'), out = []
        if (document.documentElement.scrollWidth > innerWidth || box.scrollWidth > box.clientWidth) out.push('largo demais')
        for (const e of box.querySelectorAll('button, select, input:not([type=radio]):not([type=checkbox])')) {
          const r = e.getBoundingClientRect()
          if (r.width && (r.width < 43.5 || r.height < 43.5 || r.right > innerWidth + 0.5 || r.left < 0)) out.push(`${e.textContent || e.getAttribute('aria-label')}: ${Math.round(r.width)}x${Math.round(r.height)}`)
        }
        return out
      }), [], name)
    },
  }
  return on
}

async function session(name, options, run) {
  const browser = await chromium.launch({ args })
  try {
    const context = await browser.newContext(options), page = await context.newPage(), errors = []
    page.setDefaultTimeout(60000)
    await context.addInitScript(setup)
    await holdable(context)
    page.on('pageerror', (e) => errors.push(e.stack ?? e.message))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    await run(page, context).catch((e) => { if (errors.length) console.error('erros na página:', errors); throw e })
    assert.deepEqual(errors, [])
    console.log('ok:', name)
  } finally { await browser.close() }
}
const street = async (scope, press = 'click') => {
  await scope.waitForFunction(() => window.__game?.renderer.info.render.frame > 2)
  // Depois de recarregar há um jogo guardado: Direto perguntaria antes de substituí-lo.
  const saved = scope.locator('#continue')
  const again = await saved.isVisible()
  await (again ? saved : scope.locator('#direct'))[press]()
  await scope.waitForFunction(() => window.__game.stage() === 'playing')
  if (!again) await ouvir(scope)
}
const START = [-313, 361], OPEN = [-390, 190]

/** Todas as operações, do mesmo jeito no PC e no celular. */
async function operations(page, name, touch) {
  const on = kit(page, page, name, touch)
  await buildings(on, page, name, touch)
  await pieces(on, page, name, touch)
  await land(on, page, name, touch)
  await copy(on, page, name)
  return on
}

/** Mudar, desfazer, refazer e remover um prédio que já existe. */
async function buildings(on, page, name, touch) {
  await on.stand(START, [-330, 420])
  await on.fits()
  await on.shot('01-aberto')

  await on.checked('no plano')

  // Prédio: cor, andares, telhado, vãos, sem loja.
  const spot = await on.find('quatro') ?? await on.find('predio')
  assert.ok(spot, 'nenhum prédio à vista')
  await on.point(spot)
  await on.frames()
  const before = await on.chosen()
  assert.equal(before?.kind, 'predio')
  await on.fits()
  await on.shot('02-predio-escolhido')
  await on.press('Azul claro')
  await on.shot('03-cor')
  assert.equal((await on.chosen()).b.x.cor, 0xa9bfe0)
  await on.press('Andares: mais')
  await on.press('Andares: mais')
  const taller = await on.chosen()
  assert.ok(taller.b.h > before.b.h + 3)
  await on.shot('04-andares')
  await page.locator('#editor').getByRole('radio', { name: 'Telha' }).check()
  await page.locator('#editor').getByLabel('Janelas de cima, primeiro vão').selectOption('arco')
  await page.locator('#editor').getByLabel('Janelas de cima, segundo vão').selectOption('sacada')
  await page.locator('#editor').getByLabel('Térreo, primeiro vão').selectOption('portaArco')
  await on.shot('05-telhado-e-vaos')
  await page.locator('#editor').getByLabel('Tem loja no térreo').click()
  await page.locator('#editor').getByLabel('Marquise sobre a calçada').click()
  await page.locator('#editor').getByText('Detalhes com volume').click()
  await page.locator('#editor').getByLabel('Pedras brancas nos cantos').setChecked(true)
  const edges = await on.chosen()
  assert.ok(edges.b.x.elementos.includes('cunhais') && typeof edges.b.x.marquise === 'boolean')
  await on.shot('05-detalhes')
  const done = await on.chosen()
  assert.deepEqual([done.b.x.telhado, done.b.x.janelas, done.b.x.terreo[0]], ['telha', ['arco', 'sacada'], 'portaArco'])
  assert.equal((await on.fixes()).length, 1)
  // O que está em cena é o que o modelo diz: paredes de colisão, malha e versão leve.
  const drawn = await page.evaluate(() => {
    const e = window.__editor, g = window.__game, { b } = e.chosen, key = e.model.near(...b.p[0][0], 0)[0]
    const mesh = [...g.city.tiles.get(key).group.children].flatMap((c) => c.children ?? []).filter((m) => m.geometry?.getAttribute('aBay'))
    let top = 0
    const xs = b.p[0].map((p) => p[0]), ys = b.p[0].map((p) => p[1])
    for (const m of mesh) { const p = m.geometry.getAttribute('position'); for (let i = 0; i < p.count; i++) if (p.getX(i) > Math.min(...xs) - 0.05 && p.getX(i) < Math.max(...xs) + 0.05 && -p.getZ(i) > Math.min(...ys) - 0.05 && -p.getZ(i) < Math.max(...ys) + 0.05) top = Math.max(top, p.getY(i)) }
    return { top, h: b.h }
  })
  assert.ok(drawn.top >= drawn.h - 0.1, JSON.stringify(drawn))

  // Desfazer e refazer.
  const last = await on.toml()
  await on.press('Desfazer')
  assert.notEqual(await on.toml(), last)
  await on.press('Refazer')
  assert.equal(await on.toml(), last)
  if (!touch) { // pelo teclado, com o foco na cena
    await page.locator('#view').focus()
    await page.keyboard.press('Control+z')
    assert.notEqual(await on.toml(), last)
    await page.keyboard.press('Control+y')
    assert.equal(await on.toml(), last)
  }

  // Remover, com a versão leve junto.
  await on.press('Remover prédio')
  await on.shot('06-removido')
  assert.match(await on.toml(), /remover = true/)
  await on.press('Desfazer')
  assert.equal(await on.toml(), last)

}

/** Peças da rua, novas e do mapa. */
async function pieces(on, page, name, touch) {
  // Peças novas no chão. Um lugar aberto, ao sul do Mercado.
  await on.stand(OPEN, [-330, 260], 0.25)
  for (const [i, [kind, label]] of [['arvore', 'Árvore'], ['poste', 'Poste'], ['banco', 'Banco']].entries()) {
    await on.press(label)
    if (!i) await on.shot('07-acrescentar')
    const floor = await on.find('chao')
    assert.ok(floor, 'sem chão à vista')
    await on.point([floor[0] + i * (touch ? 55 : 90), floor[1] + 6])
    await on.frames()
    const t = await on.chosen()
    assert.equal(t?.kind, kind, await page.locator('#editor .aviso').textContent())
    await on.shot(`08-${kind}`)
    if (kind === 'poste') {
      await page.locator('#editor').getByLabel('Tipo').selectOption('orla')
      assert.equal((await on.chosen()).tipo, 'orla')
    }
    if (kind === 'banco') {
      const was = t.rumo
      await on.press('Olha para: mais')
      await on.press('Olha para: mais')
      assert.equal((await on.chosen()).rumo, (was + 30) % 360)
      await on.shot('09-banco-girado')
      await on.press('Mudar de lugar')
      const [x, y] = await on.pixel((await on.chosen()).at)
      await on.point([x - 40, y + 14])
      await on.frames()
      const moved = await on.chosen()
      assert.ok(moved.at.join() !== t.at.join() && moved.rumo === (was + 30) % 360)
      await on.shot('10-banco-mudado')
    }
    await on.press('Pronto')
  }

  // Uma árvore do mapa: muda de lugar, volta, e sai.
  const tree = await page.evaluate(() => {
    const m = window.__editor.model, [x, y] = [-60, 420]
    return m.near(x, y, 200).flatMap((k) => m.spots(k)).filter((s) => s.kind === 'arvore' && s.tipo === 'comum').map((s) => ({ s, d: Math.hypot(s.at[0] - x, s.at[1] - y) })).sort((a, b) => a.d - b.d)[0].s
  })
  const beside = await page.evaluate(([x, y]) => {
    const { walls } = window.__game
    for (let a = 0; a < 16; a++) {
      const p = [x + Math.sin(a * 0.39) * 9, y + Math.cos(a * 0.39) * 9]
      if (walls.clearance(...p, 2) >= 2 && walls.sight(x, y, x + Math.sin(a * 0.39) * 16, y + Math.cos(a * 0.39) * 16) === 1) return p
    }
  }, tree.at)
  assert.ok(beside, 'sem lugar para ver a árvore')
  await on.stand(beside, tree.at, 0.12)
  await on.at(tree.at, 1.2)
  assert.deepEqual((await on.chosen())?.at, tree.at)
  await on.shot('11-arvore-do-mapa')
  await on.press('Mudar de lugar')
  const [tx, ty] = await on.pixel(tree.at)
  await on.point([tx + (touch ? 60 : 110), ty + (touch ? -8 : 25)])
  await on.frames()
  assert.notDeepEqual((await on.chosen())?.at, tree.at)
  await on.shot('12-arvore-mudada')
  await on.press('Voltar ao original')
  assert.deepEqual((await on.chosen())?.at, tree.at)
  await on.press('Remover árvore')
  assert.match(await on.toml(), /\[\[arvore\]\]\nem = .*\nremover = true/)
  await on.shot('13-arvore-removida')

}

/** Prédio novo, ladeira e marco. */
async function land(on, page, name, touch) {
  // Prédio novo em um lugar vazio.
  await on.stand(OPEN, [-330, 260], 0.3)
  await on.press('Prédio')
  const floor = await page.evaluate(() => {
    const e = window.__editor, { x, y } = window.__game.player, before = e.model.fixes
    for (let r = 10; r < 60; r += 2) for (let a = 0; a < 24; a++) {
      const p = [Math.round(x + Math.sin(a / 4) * r), Math.round(y + Math.cos(a / 4) * r)]
      if (typeof e.model.change(undefined, { kind: 'novo_predio', ponto: p, largura: 10, fundo: 10, rumo: 0, andares: 2 }) !== 'string') { e.model.undo(); return p }
    }
    return before && null
  })
  assert.ok(floor, 'sem terreno livre')
  await on.stand(OPEN, floor, 0.3)
  await on.at(floor)
  assert.equal((await on.chosen())?.fix?.kind, 'novo_predio', await page.locator('#editor .aviso').textContent())
  await on.press('Largura: mais')
  await on.press('Frente: mais')
  await on.press('Pêssego')
  await on.fits()
  await on.shot('14-predio-novo')
  const fresh = await on.chosen()
  assert.deepEqual([fresh.fix.largura, fresh.fix.cor], [8.5, '#e6b78e'])
  // Por cima de outro prédio não dá.
  const taken = await page.evaluate(([x, y]) => { const m = window.__editor.model; return m.blocks(m.near(x, y, 0)[0]).find(({ b, fix }) => !b.n && !fix).b.p[0][0] }, START)
  await on.press('Mudar de lugar')
  await page.evaluate((p) => window.__editor.put({ at: [...p, 0], far: 9 }), taken)
  assert.match(await page.locator('#editor .aviso').textContent(), /já existe outro prédio|fecharia/)
  await on.shot('15-lugar-ocupado')
  await on.press('Cancelar')

  // Em ladeira: a mira, um prédio mais alto, uma árvore e um prédio novos assentados no terreno.
  await on.stand([-250, 922], [-180, 910], 0.12)
  await on.checked('na ladeira')
  await on.press('Pronto')
  await on.point(await on.find('predio'))
  await on.frames()
  await on.press('Andares: mais')
  await on.press('Terracota')
  await on.shot('16-ladeira-predio')
  await on.press('Pronto')
  await on.press('Árvore')
  await on.point(await on.find('chao'))
  await on.frames()
  const uphill = await on.chosen()
  assert.equal(uphill?.kind, 'arvore', await page.locator('#editor .aviso').textContent())
  const trunk = await page.evaluate(([x, y]) => {
    const g = window.__game, key = window.__editor.model.near(x, y, 0)[0]
    let best = null
    g.city.tiles.get(key).group.traverse((o) => {
      if (!o.isInstancedMesh) return
      for (let i = 0; i < o.count; i++) { const [a, z, b] = o.instanceMatrix.array.slice(i * 16 + 12, i * 16 + 15); if (Math.hypot(a - x, -b - y) < 0.05) best = z }
    })
    return { best, floor: g.height(x, y) }
  }, uphill.at)
  assert.ok(trunk.floor > 1 && Math.abs(trunk.best - trunk.floor) < 0.05, JSON.stringify(trunk))
  await on.shot('16-ladeira-arvore')
  await on.press('Pronto')

  // Marco: só a altura.
  await on.stand([-318, 330], [-285, 312], 0.02)
  const market = () => page.evaluate(() => { const o = window.__game.landmarks.models[0].full; let top = 0; o.traverse((m) => { if (m.geometry) { m.geometry.computeBoundingBox(); top = Math.max(top, m.geometry.boundingBox.max.y) } }); return top })
  const roof = await market()
  await page.evaluate(() => { const e = window.__editor; e.choose(e.model.landmarks().find(({ b }) => b.n.startsWith('Mercado'))) })
  assert.deepEqual(await page.locator('#editor .corpo').getByRole('button').evaluateAll((l) => l.map((b) => b.getAttribute('aria-label') ?? b.textContent)), ['Altura: menos', 'Altura: mais', 'Pronto'])
  await on.press('Altura: mais')
  assert.match(await on.toml(), /marco = "Mercado Público Aldírio Simões"\naltura = 8\.5/)
  assert.ok(await market() > roof + 0.2, 'o marco não mudou em cena')
  const slow = await page.evaluate(() => { const e = window.__editor, { x, y } = window.__game.player, from = performance.now(); e.repaint([e.model.near(x, y, 0)[0]]); return Math.round(performance.now() - from) })
  console.log(`  ${name}: refazer um quadrado leva ${slow} ms nesta máquina`)
  await on.shot('16-marco')
  await on.press('Pronto')
  await on.shot('17-rascunho')
  await on.fits()

}

/** Copiar: o texto que aparece é o que vale. */
async function copy(on, page, name) {
  await on.press(/^Copiar/, false)
  await page.locator('#editor textarea').waitFor()
  assert.equal(await page.locator('#editor textarea').inputValue(), await on.toml())
  await on.shot('18-copiado')
  writeFileSync(join(root, `test-output/editor/${name}-correcoes.toml`), await on.toml())
}

/** As ferramentas do mapa aceitam o que o navegador exportou? */
const python = ['python3', 'python'].find((p) => spawnSync(p, ['-c', 'import tomllib, shapely']).status === 0)
function copyOfProject() {
  const folder = mkdtempSync(join(tmpdir(), 'editor-'))
  for (const path of ['tools', 'src', 'textos', 'index.html', 'package.json', 'vite.config.ts', 'tsconfig.json']) cpSync(join(root, path), join(folder, path), { recursive: true })
  symlinkSync(join(root, 'node_modules'), join(folder, 'node_modules'))
  return folder
}
function accepted(name) {
  if (!python) return console.log('  sem Python com shapely: não conferi o texto com tools/correcoes.py')
  const folder = copyOfProject()
  try {
    const { status, stdout, stderr } = spawnSync(python, ['tools/gravar_correcoes.py'], { cwd: folder, encoding: 'utf8', input: readFileSync(join(root, `test-output/editor/${name}-correcoes.toml`)) })
    assert.equal(status, 0, stderr)
    console.log(`  ${name}: ${stdout.trim()}`)
  } finally { rmSync(folder, { recursive: true, force: true }) }
}

const runs = {
  pc: () => session('pc', { viewport: { width: 1100, height: 640 } }, async (page) => {
    // Quem só joga não tem nada do editor na página.
    await page.goto(url)
    await street(page)
    assert.equal(await page.evaluate(() => !!document.getElementById('editor') || !!window.__editor), false)
    await page.keyboard.press('Control+Alt+e')
    await page.locator('#editor').waitFor()
    const on = kit(page, page, 'pc', false)
    await buildings(on, page, 'pc', false)
    await copy(on, page, 'pc')
    accepted('pc')
  }),

  teclado: () => session('teclado', { viewport: { width: 1100, height: 640 } }, async (page) => {
    await page.goto(`${url}#editor`)
    await street(page)
    await page.locator('#editor').waitFor()
    const on = kit(page, page, 'teclado', false)
    // Uma correção no rascunho, para conferir que ele continua depois de sair e de recarregar.
    await on.stand(START, [-330, 420])
    await on.point(await on.find('predio'))
    await on.frames()
    await on.press('Azul claro')
    assert.equal((await on.fixes()).length, 1)
    await page.locator('#view').focus()
    await page.keyboard.press('Escape')
    assert.equal(await on.chosen(), null)

    // Arrastar olha em volta e não escolhe nada; as teclas andam.
    const yaw = await page.evaluate(() => window.__game.input.yaw)
    await page.mouse.move(800, 300)
    await page.mouse.down()
    await page.mouse.move(900, 300, { steps: 4 })
    await page.mouse.up()
    assert.ok(Math.abs(await page.evaluate(() => window.__game.input.yaw) - yaw) > 0.2)
    assert.equal(await on.chosen(), null)
    const place = () => page.evaluate(() => [window.__game.player.x, window.__game.player.y])
    await on.stand(START, [-313, 420])
    const from = await place()
    await page.keyboard.down('KeyW')
    await page.waitForTimeout(1500)
    await page.keyboard.up('KeyW')
    assert.ok(Math.hypot(...(await place()).map((v, i) => v - from[i])) > 0.5)
    // Só com o teclado: a mira do meio, Enter e Esc.
    await page.mouse.move(100, 300)
    await on.frames(6)
    assert.equal(await page.locator('#ed-mira').isVisible(), true)
    const aimed = await page.evaluate(() => { for (let a = 0; a < 40; a++) { window.__game.input.yaw += 0.16; window.__game.show(0.01); if (window.__editor.look(null)?.thing?.kind === 'predio') return true } return false })
    assert.ok(aimed)
    await page.locator('#view').focus()
    await on.frames(2)
    await page.keyboard.press('Enter')
    assert.equal((await on.chosen())?.kind, 'predio')
    assert.equal(await page.evaluate(() => document.getElementById('editor').contains(document.activeElement)), true)
    await on.shot('19-teclado')
    await page.keyboard.press('Escape')
    assert.equal(await on.chosen(), null)
    assert.equal(await page.evaluate(() => document.querySelector('#menu').open), false)
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => document.querySelector('#menu').open)
    await page.click('#resume')

    // Fechar e abrir de novo na mesma visita, e depois recarregar: o rascunho continua.
    const saved = await on.toml()
    await on.press('Sair')
    assert.equal(await page.locator('#editor').count(), 0)
    assert.equal(await page.evaluate(() => window.__game.player.body.visible && !window.__game.input.free), true)
    await page.keyboard.press('Control+Alt+e')
    await page.locator('#editor').waitFor()
    assert.equal(await on.toml(), saved)
    await page.goto(`${url}#editor`)
    await page.reload()
    await street(page)
    await page.locator('#editor').waitFor()
    assert.equal(await on.toml(), saved)
    await on.stand(START, [-330, 420])
    await on.shot('20-rascunho-de-volta')
    await on.press('Apagar o rascunho')
    assert.equal(await on.toml(), '')
  }),

  pecas: () => session('pecas', { viewport: { width: 1100, height: 640 } }, async (page) => {
    await page.goto(`${url}#editor`)
    await street(page)
    await page.locator('#editor').waitFor()
    const on = kit(page, page, 'pecas', false)
    await pieces(on, page, 'pecas', false)
    await copy(on, page, 'pecas')
    accepted('pecas')
  }),

  terreno: () => session('terreno', { viewport: { width: 1100, height: 640 } }, async (page) => {
    await page.goto(`${url}#editor`)
    await street(page)
    await page.locator('#editor').waitFor()
    const on = kit(page, page, 'terreno', false)
    await land(on, page, 'terreno', false)
    await copy(on, page, 'terreno')
    accepted('terreno')
  }),

  celular: () => session('celular', phone, async (page) => {
    await page.goto(url)
    await street(page, 'tap')
    // Sem teclado: cinco toques no título de Controles.
    await page.tap('#pause')
    await page.tap('#menu [data-open=controles]')
    for (let i = 0; i < 5; i++) await page.tap('#h-controles')
    await page.locator('#editor').waitFor()
    const on = await operations(page, 'celular', true)
    await on.press('Recolher')
    await on.shot('19-recolhido')
    await on.press('Mostrar')
    accepted('celular')
  }),

  // Como no site publicado: moldura sem acesso a gravação nem à área de transferência.
  moldura: () => session('moldura', { viewport: { width: 1000, height: 640 } }, async (page) => {
    const file = join(root, 'test-output/editor/moldura.html')
    writeFileSync(file, '<body style="margin:0"><iframe sandbox="allow-scripts" src="../../dist/index.html" style="border:0;width:100vw;height:100vh;display:block"></iframe>')
    await page.goto(new URL(`file://${file}`).href)
    const frame = await (await page.waitForSelector('iframe')).contentFrame()
    await street(frame)
    await page.keyboard.press('Control+Alt+e')
    await frame.locator('#editor').waitFor()
    const on = kit(page, frame, 'moldura', false)
    await on.stand(START, [-330, 420])
    await on.point(await on.find('predio'))
    await on.frames()
    await on.press('Creme')
    assert.match(await frame.locator('#editor .aviso').textContent(), /não guarda o rascunho/)
    await on.press(/^Copiar/, false)
    await on.shot('copiar')
    const text = await on.toml(), area = frame.locator('#editor textarea')
    assert.equal(await area.inputValue(), text)
    const said = await frame.locator('#editor .aviso').textContent()
    console.log('  moldura:', said)
    assert.equal(await frame.locator('#editor').getByRole('button', { name: 'Gravar', exact: true }).count(), 0)
  }),

  // npm run dev em uma cópia do projeto: o botão Gravar escreve no arquivo, refaz o mapa e volta ao mesmo lugar.
  async gravar() {
    if (!python) return console.log('pulado: gravar precisa de Python com shapely')
    const folder = copyOfProject(), port = 5391, origin = `http://localhost:${port}`
    const server = spawn(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), '--port', String(port), '--strictPort', '--host', 'localhost'], { cwd: folder, stdio: 'pipe' })
    try {
      let log = ''
      for (const s of [server.stdout, server.stderr]) s.on('data', (d) => { log += d })
      for (let i = 0; i < 100 && !log.includes('localhost:'); i++) await new Promise((done) => setTimeout(done, 200))
      const file = join(folder, 'tools/correcoes.toml'), before = readFileSync(file, 'utf8')
      // Outra página, outro endereço ou outro tipo de pedido não gravam.
      const body = '[[arvore]]\nacrescentar = [-290, 330]\n', post = (headers, method = 'POST') => fetch(`${origin}/__editor/gravar`, { method, headers, ...(method === 'POST' ? { body } : {}) }).then((r) => r.status)
      assert.deepEqual([await post({ 'Content-Type': 'application/toml', Origin: 'http://exemplo.com' }), await post({ 'Content-Type': 'text/plain', Origin: origin }), await post({ 'Content-Type': 'application/toml' }), await post({}, 'GET')], [403, 403, 403, 403])
      assert.equal(readFileSync(file, 'utf8'), before)
      await session('gravar', { viewport: { width: 1000, height: 640 } }, async (page) => {
        await page.goto(`${origin}/#editor`)
        await street(page)
        await page.locator('#editor').waitFor()
        const on = kit(page, page, 'gravar', false)
        await on.stand(START, [-330, 420])
        const spot = await on.find('predio')
        await on.point(spot)
        await on.frames()
        await on.press('Verde')
        await on.press('Andares: mais')
        const { b } = await on.chosen(), text = await on.toml()
        await on.shot('antes')
        await page.evaluate(() => { window.__antes = true })
        await on.press('Gravar')
        await page.waitForFunction(() => !window.__antes && window.__editor, null, { timeout: 180000 }) // as ferramentas refazem a cidade toda
        const after = readFileSync(file, 'utf8')
        assert.ok(after.startsWith(before) && after.endsWith(text))
        // De volta ao mesmo lugar, com o prédio já corrigido no mapa e o rascunho vazio.
        const now = await page.evaluate((first) => {
          const { model } = window.__editor, { x, y } = window.__game.player
          const found = model.near(...first[0], 60).flatMap((k) => model.blocks(k)).find(({ b }) => b.p[0].join() === first.join())
          return { b: found.b, fixes: model.fixes.length, at: [x, y] }
        }, b.p[0])
        assert.deepEqual([now.b.h, now.b.x, now.fixes], [b.h, b.x, 0])
        assert.ok(Math.hypot(now.at[0] - START[0], now.at[1] - START[1]) < 3, String(now.at))
        await page.evaluate(() => { const { city } = window.__game; while (city.busy) city.work(50) })
        await on.frames()
        await on.shot('depois')

        // Gravar de novo o mesmo prédio soma; o que as ferramentas recusam aparece na tela e não muda o arquivo.
        await page.evaluate((first) => { const e = window.__editor; e.choose(e.model.near(...first[0], 60).flatMap((k) => e.model.blocks(k)).find(({ b }) => b.p[0].join() === first.join())) }, b.p[0])
        await on.press('Rosa')
        await page.evaluate(() => { window.__antes = true })
        await on.press('Gravar')
        await page.waitForFunction(() => !window.__antes && window.__editor, null, { timeout: 180000 }) // as ferramentas refazem a cidade toda
        const twice = readFileSync(file, 'utf8')
        assert.ok(twice.startsWith(after) && twice.length > after.length)
        await page.evaluate(() => { const e = window.__editor; e.model.toml = () => '[[predio]]\nponto = [9999, 9999]\naltura = 5\n'; e.model.fixes = [{ kind: 'arvore', tipo: 'comum', em: [0, 0], remover: true }]; e.draw() })
        const failed = page.waitForEvent('console', (m) => m.type() === 'error')
        await on.press('Gravar')
        await failed
        await page.waitForFunction(() => /não há prédio neste ponto/.test(document.querySelector('#editor .aviso').textContent))
        await on.shot('recusado')
        assert.equal(readFileSync(file, 'utf8'), twice)
      }).catch((e) => { if (!/Failed to load resource/.test(e.message)) throw e; console.log('ok: gravar (com a recusa esperada)') })
    } finally {
      server.kill()
      rmSync(folder, { recursive: true, force: true })
    }
  },
}
for (const name of (process.argv[2] ?? 'pc').split(',')) await runs[name]()
site.close()
