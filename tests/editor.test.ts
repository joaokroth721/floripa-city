// O editor contra as ferramentas de verdade: o que ele exporta passa por tools/correcoes.py e dá o mapa que ele mostrou.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { appendFileSync, cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { type Block, dressed, type Entry, homeOf, Model, type NewFix, type OldFix, origin, type Spot, type SpotFix } from '../src/editor/modelo.ts'
import type { TileData } from '../src/tiles.ts'
import type { Building, MapData, Point } from '../src/types.ts'
import { read, tiles } from './cidade.ts'

const root = new URL('..', import.meta.url).pathname
const base = read('base.json') as MapData, far = read('longe.json')
const make = () => new Model({ keys: [...tiles.keys()], read: (k) => tiles.get(k)!, far, base })
const python = ['python3', 'python'].find((p) => spawnSync(p, ['-c', 'import tomllib, shapely']).status === 0)

const sorted = (list: unknown[]) => list.map((v) => JSON.stringify(v)).sort()
/** Conteúdo de um quadrado sem contar a ordem das listas nem a dos campos. */
const plain = (t: TileData) => ({
  buildings: sorted(t.buildings.map((b) => [b.p, b.h, b.k, b.s ?? 0, b.x ? Object.entries(b.x).sort() : 0])), rim: sorted(t.rim.map((b) => [b.p, b.h])),
  ...Object.fromEntries((['trees', 'shade', 'royal', 'globes'] as const).map((k) => [k, sorted(t[k])])),
  ...Object.fromEntries((['lamps', 'benches', 'palms'] as const).map((k) => [k, sorted(t.orla[k])])),
})
const change = (m: Model, old: Entry | undefined, put: Entry | null) => {
  const result = m.change(old, put)
  assert.ok(typeof result !== 'string', `${result} ${JSON.stringify(put)}`)
  return result
}
const all = (m: Model) => [...tiles.keys()].flatMap((k) => m.blocks(k))
const every = (m: Model) => [...tiles.keys()].flatMap((k) => m.spots(k))
const old = (m: Model, b: Block, look: Partial<OldFix>): OldFix => ({ kind: 'predio', ponto: m.pointIn(b.b)!, canto: b.b.p[0][0], ...look })

test('sem rascunho, os vizinhos e a versão leve são os do mapa', () => {
  const m = make()
  for (const key of tiles.keys()) {
    assert.deepEqual(sorted(m.rim(key, (k) => m.original(k)).map((b) => [b.p, b.h])), sorted(m.original(key).rim.map((b) => [b.p, b.h])), key)
    assert.deepEqual(m.far(key), { boxes: far[key]?.boxes ?? [], trees: far[key]?.trees ?? [], ...(far[key]?.looks ? { looks: far[key].looks } : {}), ...(far[key]?.decks ? { decks: far[key].decks } : {}) }, key)
  }
})

test('correção que já está no mapa não conta como mudança', () => {
  const b = { p: [[[0, 0], [9, 0], [9, 9], [0, 9]]], h: 7, k: 1, x: { cor: 1, telhado: 'laje' }, s: 1 } as unknown as Building
  assert.equal(JSON.stringify(dressed(b, { sem_loja: true, telhado: 'laje' })), JSON.stringify(b))
})

test('quase todo prédio tem um ponto que só é dele', () => {
  const m = make(), lost = all(m).filter(({ b }) => !m.pointIn(b))
  assert.ok(lost.length < 5, `${lost.length} sem ponto: ${JSON.stringify(lost.slice(0, 5).map(({ b }) => b.p[0]))}`)
})

test('desfazer, refazer e guardar o rascunho', () => {
  const m = make(), block = all(m)[50], key = homeOf(block.b), was = JSON.stringify(m.tile(key))
  assert.deepEqual(change(m, undefined, old(m, block, { cor: '#112233' })), [key])
  const now = JSON.stringify(m.tile(key)), saved = JSON.parse(JSON.stringify(m.fixes))
  assert.notEqual(now, was)
  assert.deepEqual(m.undo(), [key])
  assert.equal(JSON.stringify(m.tile(key)), was)
  assert.deepEqual(m.redo(), [key])
  assert.equal(JSON.stringify(m.tile(key)), now)
  // Um rascunho guardado volta igual; o que não faz mais sentido sai.
  const other = make()
  const back = other.restore([...saved, { ...saved[0], canto: [0, 0] }, { kind: 'arvore', tipo: 'comum', em: [1, 1], remover: true }, { kind: 'x' }, null])
  assert.deepEqual([back.changed, back.dropped, JSON.stringify(other.tile(key))], [[key], 4, now])
})

test('recusa o que as ferramentas recusariam', () => {
  const m = make(), block = all(m).find(({ b }) => b.p[0].length === 4)!, inside = m.pointIn(block.b)!
  const rect: NewFix = { kind: 'novo_predio', ponto: inside, largura: 8, fundo: 8, rumo: 0, andares: 2 }
  assert.match(String(m.change(undefined, rect)), /já existe outro prédio/)
  assert.match(String(m.change(undefined, { ...rect, ponto: [9000, 9000] })), /alvo|fora/)
  assert.match(String(m.change(undefined, { ...rect, ponto: base.route[5] })), /percurso|já existe/)
  assert.match(String(m.change(undefined, { kind: 'arvore', tipo: 'comum', acrescentar: inside })), /dentro de um prédio/)
  assert.deepEqual(m.fixes, [])
  // Remover o prédio libera o lugar; desfazer só a remoção deixaria o novo por cima, e por isso é recusado.
  const gone = old(m, block, { remover: true })
  change(m, undefined, gone)
  change(m, undefined, { ...rect, largura: 3, fundo: 3 })
  assert.match(String(m.change(gone, null)), /já existe outro prédio/)
})

/** Lugar livre para uma peça ou um prédio, perto de um ponto. */
function free(m: Model, near: Point, put: (p: Point) => Entry): Entry {
  for (let r = 4; r < 220; r += 4) for (let a = 0; a < 12; a++) {
    const f = put([near[0] + Math.round(Math.cos(a * 0.5236) * r * 10) / 10, near[1] + Math.round(Math.sin(a * 0.5236) * r * 10) / 10].map((v) => Math.round(v * 10) / 10) as Point)
    if (typeof m.change(undefined, f) !== 'string') { m.undo(); return f }
  }
  throw new Error('sem lugar livre')
}

/** Mexe em tudo o que o editor sabe mexer. */
function work(m: Model): Set<string> {
  const touched = new Set<string>(), go = (o: Entry | undefined, p: Entry | null) => change(m, o, p).forEach((k) => touched.add(k))
  const list = all(m).filter(({ b }) => m.pointIn(b)), nth = (i: number) => list[(i * 397) % list.length]
  go(undefined, old(m, nth(1), { cor: '#a8c6e0' }))
  go(undefined, old(m, nth(2), { andares: 7 }))
  go(undefined, old(m, nth(3), { altura: 11.3, andares: 2, telhado: 'telha', janelas: ['varanda', 'sacada'], marquise: true, elementos: ['cunhais', 'curva'], terreo: ['portaArco', 'vitrine'] }))
  go(undefined, old(m, nth(4), { sem_loja: true, telhado: 'laje' }))
  go(undefined, old(m, nth(5), { sem_loja: false, altura: 6, elementos: [], marquise: false }))
  // Na divisa entre quadrados, a versão do vizinho também muda.
  const edge = [...tiles.keys()].flatMap((k) => m.tile(k).rim.slice(0, 1).map((r) => list.find(({ b }) => b.p[0][0].join() === r.p[0][0].join())!)).filter(Boolean)
  go(undefined, old(m, edge[3], { andares: 9 }))
  go(undefined, old(m, edge[8], { remover: true }))
  // Tirar um prédio e pôr outro no lugar dele.
  const small = list.find(({ b }) => b.p[0].length === 4 && b.h < 8 && Math.hypot(b.p[0][0][0] - b.p[0][2][0], b.p[0][0][1] - b.p[0][2][1]) > 14)!
  go(undefined, old(m, small, { remover: true }))
  go(undefined, { kind: 'novo_predio', ponto: m.pointIn(small.b)!, largura: 5, fundo: 4, rumo: 35, andares: 3, cor: '#ffffff', telhado: 'platibanda' })
  go(undefined, free(m, [300, 500], (ponto) => ({ kind: 'novo_predio', ponto, largura: 7.5, fundo: 6, rumo: 120, altura: 9.4, andares: 2, janelas: ['deco', 'deco'], sem_loja: true })))
  go(undefined, { kind: 'predio', marco: 'Casa da Alfândega', ponto: [0, 0], canto: base.buildings.find((b) => b.n === 'Casa da Alfândega')!.p[0][0], altura: 10.4 })

  const pieces = every(m), of = (kind: string, tipo: string, i: number): Spot => pieces.filter((s) => s.kind === kind && s.tipo === tipo)[i]
  for (const [kind, tipo] of [['arvore', 'comum'], ['arvore', 'alta'], ['arvore', 'imperial'], ['arvore', 'palmeira'], ['poste', 'globo'], ['poste', 'orla'], ['banco', 'orla']] as const) {
    const [a, b] = [of(kind, tipo, 0), of(kind, tipo, 5)]
    go(undefined, free(m, a.at, (para) => ({ kind, tipo, em: a.at, para }) as SpotFix))
    go(undefined, { kind, tipo, em: b.at, remover: true })
    go(undefined, free(m, b.at, (acrescentar) => ({ kind, tipo, acrescentar, ...(tipo === 'orla' ? { rumo: 200 } : {}) }) as SpotFix))
  }
  const seat = of('banco', 'orla', 9)
  go(undefined, { kind: 'banco', tipo: 'orla', em: seat.at, para: seat.at, rumo: 90 })
  assert.equal(m.spots([...tiles.keys()].find((k) => m.spots(k).some((s) => s.at.join() === seat.at.join()))!).find((s) => s.kind === 'banco' && s.at.join() === seat.at.join())!.rumo, 90)
  return touched
}

/** Sem os objetos por regra: as ferramentas os põem de novo em volta do que mudou, e o editor não os mostra até lá. */
const ruled = ({ objetos: _, nearby: __, ...rest }: any) => rest

test('o que o editor exporta dá, nas ferramentas, exatamente o mapa que ele mostra', { skip: !python && 'precisa de Python com shapely' }, () => {
  const folder = mkdtempSync(join(tmpdir(), 'editor-'))
  const run = (...args: string[]) => spawnSync(python!, args, { cwd: folder, encoding: 'utf8' })
  const disk = (path: string) => JSON.parse(readFileSync(join(folder, 'src/map', path), 'utf8'))
  try {
    cpSync(join(root, 'tools'), join(folder, 'tools'), { recursive: true })
    cpSync(join(root, 'src/map'), join(folder, 'src/map'), { recursive: true })
    const m = make(), touched = work(m), before = readFileSync(join(folder, 'tools/correcoes.toml'), 'utf8')
    const compare = (model: Model, note: string) => {
      const wrong = readdirSync(join(folder, 'src/map/quadras')).map((f) => f.replace('.json', '')).filter((k) => {
        try { assert.deepEqual(plain(disk(`quadras/${k}.json`)), plain(model.tile(k))); return false } catch (e) { console.error(k, (e as Error).message.slice(0, 800)); return true }
      })
      assert.deepEqual(wrong, [], note)
      assert.deepEqual(disk('base.json').buildings.map((b: { h: number }) => b.h), model.landmarks().map(({ b }) => b.h))
      // A versão leve: a mesma, menos o lado que se chama de largura nos prédios novos.
      const light = disk('longe.json')
      const boxes = (t: { boxes: number[]; looks?: object }) => t.boxes.flatMap((_, i) => {
        if (i % 8) return []
        const [x, y, w, d, a, h, l, s] = t.boxes.slice(i, i + 8), turn = w < d
        return [[x, y, turn ? d : w, turn ? w : d, s ? Math.abs((a + (turn ? 90 : 0)) % 180) : a, h, l, s, Object.entries((t.looks as Record<string, object>)?.[i / 8] ?? {}).sort()]]
      })
      for (const k of tiles.keys()) {
        const [a, b] = [boxes(light[k] ?? { boxes: [] }), boxes(model.far(k))]
        assert.deepEqual(a, b, `${note}, longe ${k}`)
        const pairs = (list: number[]) => sorted(list.flatMap((x, i) => i % 2 ? [] : [[x, list[i + 1]]]))
        assert.deepEqual(pairs(light[k]?.trees ?? []), pairs(model.far(k).trees), `${note}, árvores ao longe ${k}`)
      }
    }
    const saved = run('tools/gravar_correcoes.py', '--conferir')
    assert.equal(saved.status, 0, saved.stderr)
    const write = spawnSync(python!, ['tools/gravar_correcoes.py'], { cwd: folder, encoding: 'utf8', input: m.toml() })
    assert.equal(write.status, 0, write.stderr)
    const after = readFileSync(join(folder, 'tools/correcoes.toml'), 'utf8')
    assert.ok(after.startsWith(before) && after.endsWith(m.toml()), 'o que já existia tem de continuar igual')
    const applied = run('tools/mapa.py', '--correcoes')
    assert.equal(applied.status, 0, applied.stderr)
    compare(m, 'primeira gravação')
    assert.ok(touched.size > 5)
    // Só os quadrados que o editor disse que mudaram são diferentes do original.
    for (const k of tiles.keys()) if (!touched.has(k)) assert.deepEqual(ruled(disk(`quadras/${k}.json`)), ruled(JSON.parse(JSON.stringify(tiles.get(k)))), k)

    // Um segundo dia de trabalho, por cima do mapa já corrigido: mexe nas mesmas coisas de novo.
    const next = new Model({ keys: [...tiles.keys()], read: (k) => disk(`quadras/${k}.json`), far: disk('longe.json'), base: disk('base.json') })
    const stale = next.restore(m.fixes)
    assert.equal(stale.changed.length, 0, `rascunho já gravado que se aplicou outra vez: ${JSON.stringify(next.fixes)}`)
    const news = all(next).filter(({ b }) => m.fixes.some((f) => f.kind === 'novo_predio' && Math.hypot(b.p[0][0][0] - f.ponto[0], b.p[0][0][1] - f.ponto[1]) < 6 && b.x))
    assert.ok(news.length >= 2)
    change(next, undefined, old(next, news[0], { andares: 1, cor: '#123456' }))
    change(next, undefined, old(next, news[1], { remover: true }))
    const again = all(next).find(({ b }) => b.h === 11.3 && b.x?.andares === 2)!
    change(next, undefined, old(next, again, { andares: 4 }))
    const tree = every(next).find((s) => s.kind === 'arvore' && m.fixes.some((f) => 'para' in f && f.para?.join() === s.at.join()))!
    change(next, undefined, { kind: 'arvore', tipo: tree.tipo, em: tree.at, remover: true })
    change(next, undefined, { kind: 'predio', marco: 'Casa da Alfândega', ponto: [0, 0], canto: base.buildings.find((b) => b.n === 'Casa da Alfândega')!.p[0][0], altura: 12 })
    const second = spawnSync(python!, ['tools/gravar_correcoes.py'], { cwd: folder, encoding: 'utf8', input: next.toml() })
    assert.equal(second.status, 0, second.stderr)
    assert.equal(run('tools/mapa.py', '--correcoes').status, 0)
    compare(next, 'segunda gravação')

    // O que está errado não chega ao arquivo.
    const good = readFileSync(join(folder, 'tools/correcoes.toml'), 'utf8')
    for (const bad of ['[[predio]]\nponto = [9999, 9999]\naltura = 5\n', '[[predio]\n', '[outra]\na = 1\n', '', 'x = """\n']) {
      const refused = spawnSync(python!, ['tools/gravar_correcoes.py'], { cwd: folder, encoding: 'utf8', input: bad })
      assert.ok(refused.status !== 0 && refused.stderr.startsWith('Erro:'), `${bad}: ${refused.stderr}`)
      assert.equal(readFileSync(join(folder, 'tools/correcoes.toml'), 'utf8'), good)
    }
    // Um arquivo sem quebra de linha no fim também não se estraga.
    writeFileSync(join(folder, 'tools/correcoes.toml'), before.trimEnd())
    appendFileSync(join(folder, 'tools/correcoes.toml'), ' # fim')
    assert.equal(spawnSync(python!, ['tools/gravar_correcoes.py'], { cwd: folder, input: m.toml() }).status, 0)
  } finally { rmSync(folder, { recursive: true, force: true }) }
})

test('a origem de cada prédio é a do bairro', () => {
  const origins = read('origem.json') as Record<string, number[]>, centro = read('centro.json') as { buildings: { id?: string; n?: string; p: Point[][] }[] }
  const named = new Map(centro.buildings.map((b) => [JSON.stringify(b.p[0]), !b.id]))
  const wrong = all(make()).filter(({ b }) => named.has(JSON.stringify(b.p[0])) && named.get(JSON.stringify(b.p[0])) !== !!origins[homeOf(b)]?.includes(origin(b)))
  assert.ok(wrong.length < 3, `${wrong.length} com origem trocada`)
})
