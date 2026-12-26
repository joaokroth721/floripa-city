/**
 * Montagem do jogo: separa os dados do mapa do código, para a página abrir antes de tudo chegar.
 *
 * quadra/  um arquivo por quadrado de 240 m: a versão completa.
 * leve/    a versão leve (uma caixa por prédio), por bloco de 3 x 3 quadrados, já com o nível do térreo de cada prédio.
 * gente/   corpo e movimentos do Davi e dos pedestres detalhados (src/pessoas); rosto/, a textura de cada um.
 * vulto/   a mais simples (prédios juntados em poucas caixas), por bloco de 12 x 12: o que se vê a mais de um quilômetro.
 *
 * Por padrão vai tudo dentro da página, um bloco por arquivo. Com partes, cada um é um arquivo ao lado, com um resumo do conteúdo no nome.
 */
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { build, type Plugin, type Rolldown } from 'vite'
import type { Index } from '../src/carga.ts'
import { footing } from '../src/relief.ts'
import { type Box, distance, essential, group, LEAN, SHADE, SIZE } from '../src/tiles.ts'
import { CUT, type Passage, TUNNEL } from '../src/passages.ts'
import type { Building, Fix, Point } from '../src/types.ts'
import { textos } from './textos/gerar.ts'

export interface Light { boxes: number[]; trees: number[]; looks?: Record<string, Fix>; feet?: number[]; decks?: [w: number, t: number, line: number[][], flags: number[], piers: number[][]][] }
type Tile = { buildings: Building[]; passages?: Passage[] } & Record<string, unknown>
export interface City { tiles: Record<string, Tile>; far: Record<string, Light>; route: Point[] }

const MAP = new URL('../src/map/', import.meta.url), PEOPLE = new URL('../src/pessoas/', import.meta.url)
/** Tipo de cada arquivo que não é JSON. */
const kind = (name: string) => name === 'solo' || name.startsWith('rosto/') ? 'webp' : name.startsWith('gente/') ? 'bin' : 'json'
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
export function silhouette({ boxes, looks, feet, decks }: Light): Light {
  const all = Array.from({ length: boxes.length / 8 }, (_, i) => ({ i, box: boxes.slice(i * 8, i * 8 + 8), base: feet![i * 2], low: feet![i * 2 + 1] }))
  const alone = new Set(all.filter(({ box }) => box[5] >= TOWER).sort((a, b) => b.box[5] - a.box[5]).slice(0, TOWERS))
  const lumps = new Map<string, typeof all>()
  for (const v of all) {
    const key = alone.has(v) ? `${v.i}` : `${Math.floor(v.box[0] / LUMP)} ${Math.floor(v.box[1] / LUMP)}`
    lumps.set(key, [...lumps.get(key) ?? [], v])
  }
  const out = { boxes: [] as number[], trees: [], looks: {} as Record<string, Fix>, feet: [] as number[], ...decks && { decks } }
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

function limits(key: string, { buildings, passages = [] }: Tile): Box {
  const [x, y] = key.split('_').map((v) => Number(v) * SIZE), points = [...buildings.flatMap((b) => b.p[0]), ...passages.flatMap(({ s, walls }) => [...s, ...walls.map((v) => [v[4], v[5], v[0], v[1]])].flatMap((v): Point[] => [[v[0], v[1]], [v[2], v[3]]]))]
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1])
  return [Math.floor(Math.min(x, ...xs)), Math.floor(Math.min(y, ...ys)), Math.ceil(Math.max(x + SIZE, ...xs)), Math.ceil(Math.max(y + SIZE, ...ys))]
}

/** Os arquivos do mapa, por nome. */
export function pack({ tiles, far, route }: City) {
  const out: Record<string, string | Buffer> = { relevo: read('relevo.json').trim(), malha: read('malha.json').trim(), solo: readFileSync(new URL('solo.webp', MAP)) }
  for (const f of readdirSync(PEOPLE)) if (/\.(bin|webp)$/.test(f)) out[f.replace(/(.*)\.(bin|webp)$/, (_, id, ext) => `${ext === 'bin' ? 'gente' : 'rosto'}/${id}`)] = readFileSync(new URL(f, PEOPLE))
  const blocks: Record<string, Record<string, Light>> = {}
  for (const [key, tile] of Object.entries(tiles)) out[`quadra/${key}`] = JSON.stringify(tile)
  for (const [key, light] of Object.entries(far)) {
    const full = withFeet(light, tiles[key])
    ;(blocks[`leve/${group(key, LEAN)}`] ??= {})[key] = full
    ;(blocks[`vulto/${group(key, SHADE)}`] ??= {})[key] = silhouette(full)
  }
  for (const [name, block] of Object.entries(blocks)) out[name] = JSON.stringify(block)
  const bounds = Object.fromEntries(Object.entries(tiles).map(([key, tile]) => [key, limits(key, tile)]))
  const cuts = Object.values(far).flatMap(({ decks = [] }) => decks).flatMap(([w, , line, flags]) => flags.flatMap((flag, i) => {
    const [a, b] = [line[i], line[i + 1]], r = w / 2 + 1
    // Boca de túnel: o recorte exato, pelo eixo e pela meia largura. O resto do túnel fica embaixo do morro inteiro.
    if (flag & TUNNEL) return flag & CUT ? [[a[0], a[1], b[0], b[1], w / 2]] : []
    return flag & (CUT | TUNNEL) ? [[Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - r, Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + r].map(Math.round)] : []
  }))
  // O que a primeira cena usa: o chão, as ruas, os quadrados do começo do percurso e a cidade em volta, em vulto.
  const near = essential(Object.keys(tiles), route[0]).map((key) => `quadra/${key}`)
  const shades = Object.keys(blocks).filter((name) => name.startsWith('vulto/') && distance(name.slice(6), route[0][0], route[0][1], SIZE * SHADE) < 2500)
  return { files: out, bounds, cuts, start: route[0], first: ['relevo', 'malha', 'solo', ...shades, ...near] }
}

const digest = (content: string | Uint8Array) => createHash('sha256').update(content).digest('hex').slice(0, 10)

/** Os dados que o jogo lê uma vez, ao começar, vêm da carga (src/carga.ts), e não de dentro do código. */
const supply: Plugin = {
  name: 'dados-entrega', enforce: 'pre',
  resolveId(id) {
    const file = /\/map\/(relevo\.json|malha\.json|longe\.json|solo\.webp)$/.exec(id)
    if (file) return `\0dado:${file[1].split('.')[0]}`
  },
  load(id) {
    if (id === '\0dado:solo') return `export default globalThis.__carga.url('solo')`
    // Só o editor lê a versão leve da cidade toda; ele abre depois que tudo chegou.
    if (id === '\0dado:longe') return `const c = globalThis.__carga; export default Object.assign({}, ...c.list('leve').map((k) => JSON.parse(c.read('leve/' + k))))`
    if (id.startsWith('\0dado:')) return `export default JSON.parse(globalThis.__carga.take('${id.slice(6)}'))`
  },
}

/** O jogo inteiro em um código só, para entrar na página quando os dados do começo já estão à mão. */
async function game(): Promise<{ code: string; css: string }> {
  const made = await build({ configFile: false, logLevel: 'warn', plugins: [supply], build: { write: false, modulePreload: false, chunkSizeWarningLimit: 5000, rollupOptions: { input: 'src/main.ts', output: { codeSplitting: false } } } })
  const files = (Array.isArray(made) ? made : [made as Rolldown.RolldownOutput]).flatMap((m) => m.output), code = files.filter((f) => f.type === 'chunk')
  if (code.length !== 1) throw new Error(`o jogo saiu em ${code.length} partes`)
  return { code: code[0].code, css: files.flatMap((f) => f.type === 'asset' && f.fileName.endsWith('.css') ? String(f.source) : []).join('') }
}

/** Texto que cabe dentro de <script> sem fechá-lo antes da hora. */
const tame = (code: string) => code.replaceAll('</script', '<\\/script').replaceAll('<!--', '<\\!--')
const block = (name: string, text: string) => `<script type="text/plain" id="dado:${name}">${name === 'jogo' ? tame(text) : text.replaceAll('<', '\\u003c')}</script>\n`

/**
 * partes: os dados ficam em arquivos ao lado da página, baixados quando preciso. Sem ela, vão todos dentro da página, em ordem de
 * uso, e o jogo começa quando os primeiros chegam. city: troca a cidade, só para os testes.
 */
export function dados(options: { partes?: boolean; city?: () => City } = {}): Plugin[] {
  let serving = false, packed: ReturnType<typeof pack>, made: Awaited<ReturnType<typeof game>>
  const load = () => { packed = pack((options.city ?? readCity)()) }
  const text = (name: string) => { const c = packed.files[name]; return typeof c === 'string' ? c : `data:${kind(name) === 'webp' ? 'image/webp' : 'application/octet-stream'};base64,${c.toString('base64')}` }
  const path = (name: string) => name === 'jogo' ? `dados/jogo.${digest(made.code)}.js` : `dados/${name.replace('/', '-')}.${digest(packed.files[name])}.${kind(name)}`
  const index = (): Index => {
    const { files, bounds, cuts, first } = packed, names = Object.keys(files)
    if (serving) return { files: Object.fromEntries(names.map((name) => [name, ['', text(name).length]])), bounds, cuts, first, inline: Object.fromEntries(names.map((name) => [name, text(name)])) }
    const size = (name: string) => options.partes ? Buffer.byteLength(name === 'jogo' ? made.code : files[name]) : name === 'jogo' ? made.code.length : text(name).length
    return { files: Object.fromEntries(['jogo', ...names].map((name) => [name, [options.partes ? path(name) : '', size(name)]])), bounds, cuts, first: ['jogo', ...first], ...!options.partes && { page: true } }
  }
  /** Primeiro o que abre o jogo; depois a cidade, do começo do percurso para fora. */
  const order = () => {
    const [x, y] = packed.start, far = (name: string) => /^(gente|rosto)\//.test(name) ? name.endsWith('/davi') ? -1e4 : SIZE : name.includes('/') ? distance(name.split('/')[1], x, y, SIZE * (name.startsWith('leve/') ? LEAN : name.startsWith('vulto/') ? SHADE : 1)) - (name.startsWith('quadra/') ? 0 : 1e5) : -1e6
    return [...packed.first, ...Object.keys(packed.files).filter((name) => !packed.first.includes(name)).sort((a, b) => far(a) - far(b))]
  }
  const page: Plugin = {
    name: 'dados', enforce: 'pre',
    config(_, { command }) {
      serving = command === 'serve'
      return serving ? {} : { build: { modulePreload: false, rollupOptions: { input: 'index.html' } } }
    },
    async buildStart() {
      load()
      if (!serving) made = await game()
    },
    resolveId: (id) => id.startsWith('virtual:') ? `\0${id}` : undefined,
    load(id) {
      if (id === '\0virtual:dados') {
        // No desenvolvimento, relê o mapa a cada recarga: o editor acabou de mudá-lo.
        if (serving) load()
        return `export default JSON.parse(${JSON.stringify(JSON.stringify(index()))})`
      }
      if (id === '\0virtual:partida') return serving ? `export const run = () => import('/src/main.ts')`
        // O jogo chega como texto, com o andamento à vista, e entra como script da página.
        : `export const run = async (carga) => { const s = document.createElement('script'); s.type = 'module'; s.textContent = carga.take('jogo'); document.head.append(s) }`
    },
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const all = Object.values(bundle), html = all.find((f) => f.fileName.endsWith('.html')), code = all.filter((f) => f.type === 'chunk')
        const css = all.filter((f) => f.type === 'asset' && f.fileName.endsWith('.css'))
        if (html?.type !== 'asset' || code.length !== 1 || all.length !== 2 + css.length) this.error(`montagem inesperada: ${all.map((f) => f.fileName).join(', ')}`)
        const style = css.map((f) => f.type === 'asset' ? String(f.source) : '').join('') + made.css
        const data = options.partes ? '' : block('jogo', made.code) + order().map((name) => block(name, text(name))).join('')
        html.source = String(html.source)
          .replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${style}</style>`)
          .replace(/<script type="module"[^>]*><\/script>\s*/, '')
          // A tela de carregamento vem antes de tudo, e o que a move roda sem esperar o resto da página.
          .replace('</body>', () => `<script type="module" async>${tame(code[0].code)}</script>\n${data}</body>`)
        for (const f of [...code, ...css]) delete bundle[f.fileName]
        if (!options.partes) return
        this.emitFile({ type: 'asset', fileName: path('jogo'), source: made.code })
        for (const [name, source] of Object.entries(packed.files)) this.emitFile({ type: 'asset', fileName: path(name), source })
      },
    },
  }
  return [textos(), supply, page]
}
