/**
 * Montagem do jogo: tira os dados do mapa de dentro da página e grava cada um como um arquivo ao lado dela.
 *
 * quadra/  um arquivo por quadrado de 240 m: a versão completa.
 * leve/    a versão leve (uma caixa por prédio), por bloco de 3 x 3 quadrados, já com o nível do térreo de cada prédio.
 * vulto/   a mais simples (prédios juntados em poucas caixas), por bloco de 12 x 12: o que se vê a mais de um quilômetro.
 *
 * O nome de cada arquivo leva um resumo do conteúdo. No modo unico, tudo volta para dentro da página.
 */
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import type { Plugin } from 'vite'
import type { Index } from '../src/carga.ts'
import { footing } from '../src/relief.ts'
import { type Box, distance, essential, group, LEAN, SHADE, SIZE } from '../src/tiles.ts'
import type { Building, Fix, Point } from '../src/types.ts'

export interface Light { boxes: number[]; trees: number[]; looks?: Record<string, Fix>; feet?: number[] }
type Tile = { buildings: Building[] } & Record<string, unknown>
export interface City { tiles: Record<string, Tile>; far: Record<string, Light>; route: Point[] }

const MAP = new URL('../src/map/', import.meta.url)
const read = (path: string) => readFileSync(new URL(path, MAP), 'utf8')
export function readCity(): City {
  const tiles = Object.fromEntries(readdirSync(new URL('quadras/', MAP)).map((f) => [f.replace('.json', ''), JSON.parse(read(`quadras/${f}`)) as Tile]))
  return { tiles, far: JSON.parse(read('longe.json')), route: JSON.parse(read('base.json')).route }
}

const cm = (v: number) => Math.round(v * 100) / 100
/** O mesmo sorteio de src/buildings.ts e de tools/cut_map.py: identifica o prédio pelo primeiro canto. */
export const luck = ([x, y]: Point) => Math.abs(Math.floor(x * 73.13 + y * 191.7 + 0.5))
const square = (x: number, y: number, degrees: number, w: number, d: number): Point[] => {
  const a = (degrees * Math.PI) / 180, c = Math.cos(a) / 2, s = Math.sin(a) / 2
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x + c * w * i - s * d * j, y + s * w * i + c * d * j])
}

/** Nível do térreo e chão mais baixo de cada caixa, tirados do contorno de verdade: de longe e de perto o prédio tem a mesma altura. */
export function withFeet(light: Light, tile: Tile): Light {
  const real = new Map(tile.buildings.map((b) => [`${luck(b.p[0][0])} ${b.h}`, b.p[0]])), feet: number[] = []
  for (let i = 0; i < light.boxes.length; i += 8) {
    const [x, y, w, d, degrees, h, id] = light.boxes.slice(i, i + 8)
    const { base, low } = footing(real.get(`${id} ${h}`) ?? square(x, y, degrees, w, d))
    feet.push(cm(base), cm(low))
  }
  return { ...light, feet }
}

/** Prédios que aparecem sozinhos no vulto: os que passam desta altura, até tantos por quadrado. O resto é juntado de 80 em 80 m. */
const TOWER = 26, TOWERS = 6, LUMP = SIZE / 3
export function silhouette({ boxes, looks, feet }: Light): Light {
  const all = Array.from({ length: boxes.length / 8 }, (_, i) => ({ i, box: boxes.slice(i * 8, i * 8 + 8), base: feet![i * 2], low: feet![i * 2 + 1] }))
  const alone = new Set(all.filter(({ box }) => box[5] >= TOWER).sort((a, b) => b.box[5] - a.box[5]).slice(0, TOWERS))
  const lumps = new Map<string, typeof all>()
  for (const v of all) {
    const key = alone.has(v) ? `${v.i}` : `${Math.floor(v.box[0] / LUMP)} ${Math.floor(v.box[1] / LUMP)}`
    lumps.set(key, [...lumps.get(key) ?? [], v])
  }
  const out: Required<Light> = { boxes: [], trees: [], looks: {}, feet: [] }
  for (const list of lumps.values()) {
    const area = (v: (typeof all)[number]) => v.box[2] * v.box[3], total = list.reduce((s, v) => s + area(v), 0)
    const mean = (of: (v: (typeof all)[number]) => number) => list.reduce((s, v) => s + of(v) * area(v), 0) / total
    // O maior do grupo empresta cor, rumo e proporção.
    const main = list.reduce((a, b) => area(b) > area(a) ? b : a), grow = Math.sqrt(total / area(main)), [, , w, d, degrees, , id, plain] = main.box
    if (looks?.[main.i]) out.looks[out.boxes.length / 8] = looks[main.i]
    const ten = (v: number) => Math.round(v * 10) / 10
    out.boxes.push(ten(mean((v) => v.box[0])), ten(mean((v) => v.box[1])), ten(Math.min(LUMP, w * grow)), ten(Math.min(LUMP, d * grow)), degrees,
      ten(mean((v) => v.box[5])), id, list.length > 1 ? 0 : plain)
    out.feet.push(cm(mean((v) => v.base)), cm(Math.min(...list.map((v) => v.low))))
  }
  return out
}

function limits(key: string, { buildings }: Tile): Box {
  const [x, y] = key.split('_').map((v) => Number(v) * SIZE), points = buildings.flatMap((b) => b.p[0])
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1])
  return [Math.floor(Math.min(x, ...xs)), Math.floor(Math.min(y, ...ys)), Math.ceil(Math.max(x + SIZE, ...xs)), Math.ceil(Math.max(y + SIZE, ...ys))]
}

/** Os arquivos do mapa, por nome. */
export function pack({ tiles, far, route }: City) {
  const out: Record<string, string | Buffer> = { relevo: read('relevo.json').trim(), malha: read('malha.json').trim(), solo: readFileSync(new URL('solo.webp', MAP)) }
  const blocks: Record<string, Record<string, Light>> = {}
  for (const [key, tile] of Object.entries(tiles)) out[`quadra/${key}`] = JSON.stringify(tile)
  for (const [key, light] of Object.entries(far)) {
    const full = withFeet(light, tiles[key])
    ;(blocks[`leve/${group(key, LEAN)}`] ??= {})[key] = full
    ;(blocks[`vulto/${group(key, SHADE)}`] ??= {})[key] = silhouette(full)
  }
  for (const [name, block] of Object.entries(blocks)) out[name] = JSON.stringify(block)
  const bounds = Object.fromEntries(Object.entries(tiles).map(([key, tile]) => [key, limits(key, tile)]))
  // O que a primeira cena usa: o chão, as ruas, os quadrados do começo do percurso e a cidade em volta, em vulto.
  const near = essential(Object.keys(tiles), route[0]).map((key) => `quadra/${key}`)
  const shades = Object.keys(blocks).filter((name) => name.startsWith('vulto/') && distance(name.slice(6), route[0][0], route[0][1], SIZE * SHADE) < 2500)
  return { files: out, bounds, first: ['relevo', 'malha', 'solo', ...shades, ...near] }
}

const PLACEHOLDER = 'JOGO-AQUI'
const digest = (content: string | Uint8Array) => createHash('sha256').update(content).digest('hex').slice(0, 10)

/** city: troca a cidade, só para os testes. */
export function dados(options: { unico: boolean; city?: () => City }): Plugin {
  let inline = options.unico
  const { files, bounds, first } = pack((options.city ?? readCity)())
  const ending = (name: string) => name === 'solo' ? 'webp' : 'json'
  const path = (name: string) => `dados/${name.replace('/', '-')}.${digest(files[name])}.${ending(name)}`
  const index = (): Index => ({
    files: Object.fromEntries([...Object.entries(files).map(([name, content]) => [name, [path(name), Buffer.byteLength(content)]]), ...inline ? [] : [['jogo', [PLACEHOLDER, 0]]]]),
    bounds, first: inline ? first : ['jogo', ...first],
    ...inline && { inline: Object.fromEntries(Object.entries(files).map(([name, c]) => [name, typeof c === 'string' ? c : `data:image/webp;base64,${c.toString('base64')}`])) },
  })
  return {
    name: 'dados', enforce: 'pre',
    // No modo de desenvolvimento, tudo fica na página: uma mudança no mapa aparece ao reiniciar.
    config(_, { command }) {
      if (command === 'serve') inline = true
      return inline ? {} : { build: { modulePreload: false, rollupOptions: { input: { index: 'index.html', jogo: 'src/main.ts' }, output: { entryFileNames: 'dados/[name].[hash].js' } } } }
    },
    resolveId(id) {
      if (id.startsWith('virtual:')) return `\0${id}`
      const file = /\/map\/(relevo\.json|malha\.json|solo\.webp)$/.exec(id)
      if (file) return `\0dado:${file[1].split('.')[0]}`
    },
    load(id) {
      if (id === '\0virtual:dados') return `export default JSON.parse(${JSON.stringify(JSON.stringify(index()))})`
      if (id === '\0virtual:partida') return inline ? `export const run = () => import('/src/main.ts')`
        // O jogo chega como texto, com o andamento à vista, e entra como script da página: não é baixado de novo.
        : `export const run = async (carga) => { const s = document.createElement('script'); s.type = 'module'; s.textContent = carga.take('jogo'); document.head.append(s) }`
      if (id === '\0dado:solo') return `export default globalThis.__carga.url('solo')`
      if (id.startsWith('\0dado:')) return `export default JSON.parse(globalThis.__carga.take('${id.slice(6)}'))`
    },
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        if (inline) return
        const all = Object.values(bundle), html = all.find((f) => f.fileName.endsWith('.html'))!
        const start = all.find((f) => f.type === 'chunk' && f.name === 'index')!, game = all.find((f) => f.type === 'chunk' && f.name === 'jogo')!
        const css = all.filter((f) => f.fileName.endsWith('.css'))
        if (html.type !== 'asset' || start.type !== 'chunk' || game.type !== 'chunk' || start.imports.length || game.imports.length || all.length !== 3 + css.length)
          this.error(`montagem inesperada: ${all.map((f) => f.fileName).join(', ')}`)
        const code = start.code.replace(PLACEHOLDER, game.fileName).replace(/(\\?"jogo\\?":\[[^\]]*?,)0\]/, `$1${Buffer.byteLength(game.code)}]`)
        if (!code.includes(`${Buffer.byteLength(game.code)}]`)) this.error('o tamanho do jogo não entrou no índice')
        const style = css.map((f) => f.type === 'asset' ? f.source : '').join('')
        html.source = String(html.source)
          .replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${style}</style>`)
          .replace(/<script type="module"[^>]*><\/script>\s*/, '')
          // Por último: a tela de carregamento já apareceu quando o script começa.
          .replace('</body>', () => `<script type="module">${code.replaceAll('</script', '<\\/script')}</script>\n</body>`)
        delete bundle[start.fileName]
        for (const f of css) delete bundle[f.fileName]
        for (const [name, source] of Object.entries(files)) this.emitFile({ type: 'asset', fileName: path(name), source })
      },
    },
  }
}
