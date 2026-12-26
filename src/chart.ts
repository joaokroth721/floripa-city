/** Mapa da tela em ladrilhos: um desenho pequeno por quadrado da cidade, feito quando aparece e reaproveitado depois. */
import type { Store } from './city.ts'
import { outline } from './passages.ts'
import { corner, distance, SIZE, type TileData } from './tiles.ts'
import type { MapData, Point, Rings } from './types.ts'

export const SCALE = 1.5 // pixels por metro nos ladrilhos
/** Lado do ladrilho, em pixels: inteiro, para o corte entre quadrados cair sempre na divisa de um pixel. */
export const SIDE = SIZE * SCALE
/** Sobra desenhada em volta: a suavização de um ladrilho enxerga o começo do vizinho, e a emenda some. */
export const GUTTER = 8
/** Ladrilhos guardados ao mesmo tempo; cada um ocupa 0,54 MB. */
export const KEEP = { touch: 28, desk: 48 }
/** Teto de pixels da versão reduzida do mapa inteiro; se a cidade crescer, ela perde detalhe em vez de crescer junto. */
export const SMALL_BUDGET = 2.6e6
/** Quadrados com os contornos guardados; com a cidade maior, os lidos há mais tempo saem e são lidos de novo se preciso. */
const SHAPES = 320

const WATER = '#4d8fa3', DECK = '#bcb7ba', EDGE = '#6d686c', WALKWAY = '#fff6e0'
type Box = [west: number, south: number, east: number, north: number]

/** Quadrados tocados por uma caixa em metros, do mais perto do centro dela ao mais longe. */
export function covered([west, south, east, north]: Box): string[] {
  const out: string[] = [], x = (west + east) / 2, y = (south + north) / 2
  for (let j = Math.floor(south / SIZE); j * SIZE < north; j++)
    for (let i = Math.floor(west / SIZE); i * SIZE < east; i++) out.push(`${i}_${j}`)
  const d = new Map(out.map((key) => [key, distance(key, x, y)]))
  return out.sort((a, b) => d.get(a)! - d.get(b)!)
}

/** O quadrado e os oito em volta: prédios passam da divisa e a sobra mostra o vizinho. */
export function around(key: string): string[] {
  const [i, j] = key.split('_').map(Number)
  return [0, 1, -1].flatMap((dj) => [0, 1, -1].map((di) => `${i + di}_${j + dj}`))
}

/** Lado de um quadrado na versão reduzida, em pixels inteiros: no máximo metade do ladrilho e dentro do teto. */
export const smallSide = (columns: number, rows: number) => Math.max(1, Math.min(SIDE / 2, Math.floor(Math.sqrt(SMALL_BUDGET / (columns * rows)))))

/** Usar a versão reduzida? Quando ela já tem um ponto por pixel, ou quando os ladrilhos à vista não caberiam na memória. */
export const useSmall = (density: number, side: number, visible: number, keep: number) => density * SIZE <= side || visible > keep

/** Onde um quadrado cai na tela, em pixels inteiros: o fim de um é sempre o começo do outro, em qualquer zoom. */
export function place(key: string, density: number, left: number, top: number): [x: number, y: number, w: number, h: number] {
  const [west, south] = corner(key)
  const x = Math.round(left + west * density), y = Math.round(top - (south + SIZE) * density)
  return [x, y, Math.round(left + (west + SIZE) * density) - x, Math.round(top - south * density) - y]
}

/** Guarda só os usados há menos tempo; quem sai é devolvido, para ser reaproveitado. */
export class Recent<T> {
  private items = new Map<string, T>()
  readonly limit: number
  constructor(limit: number) { this.limit = limit }
  get size() { return this.items.size }
  peek(key: string) { return this.items.get(key) }
  get(key: string) {
    const item = this.items.get(key)
    if (item === undefined) return
    this.items.delete(key)
    this.items.set(key, item)
    return item
  }
  /** Com a coleção cheia, tira o mais antigo antes de entrar um novo. */
  spare(): T | undefined {
    if (this.items.size < this.limit) return
    const [key, item] = this.items.entries().next().value!
    this.items.delete(key)
    return item
  }
  set(key: string, item: T) { this.items.set(key, item) }
}

type Layer = [color: string, path: Path2D, rule: CanvasFillRule]
interface Cell { canvas: HTMLCanvasElement; done: boolean }

function layer(color: string, areas: Rings[], rule: CanvasFillRule = 'evenodd'): Layer {
  const path = new Path2D()
  for (const ring of areas.flat()) {
    ring.forEach(([x, y], i) => path[i ? 'lineTo' : 'moveTo'](x, y))
    path.closePath()
  }
  return [color, path, rule]
}

function sheet(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

export class Chart {
  /** Contornos de cada quadrado, já lidos: cada arquivo só é interpretado uma vez. */
  private shapes = new Map<string, Layer[]>()
  private keys: Set<string>
  private unread: Set<string>
  /** Quadrados onde há algo além de água. */
  private cells: Set<string>
  private land: Layer
  /** Terra firme onde ainda não há bairro. */
  private wild: Layer
  private marks: Layer[]
  private tiles: Recent<Cell>
  /** Versão reduzida do mapa inteiro; só existe depois que o mapa grande é aberto. */
  private small: { canvas: HTMLCanvasElement; side: number; left: number; top: number; done: Set<string> } | null = null
  private grid: { columns: number; rows: number; west: number; north: number }
  /** O que a última vista pediu. */
  private want: string[] = []
  private wantSmall = false
  private scratch = sheet(320, 320)

  private store: Pick<Store, 'has' | 'read' | 'wish'>
  /** O que falta baixar para a vista atual. */
  private lack = new Set<string>()

  /** spans: passagens que nunca saem de cena, como a ponte. */
  constructor(map: MapData, keys: string[], store: Pick<Store, 'has' | 'read' | 'wish'>, [x, y]: Point, keep: number, spans: Point[][] = []) {
    this.store = store
    this.keys = new Set(keys)
    this.unread = new Set([...keys].sort((a, b) => distance(a, x, y) - distance(b, x, y)))
    this.tiles = new Recent(keep)
    this.land = layer('#e9dcc6', [map.area])
    this.wild = layer('#b9c49a', map.wild ?? [])
    // Onde há passagem, só as paredes reais: o vão do Mercado aparece aberto.
    const marks: [string, Rings[]][] = [['#a9795a', map.pier], ['#e0962a', map.buildings.flatMap((b) => b.c ?? [b.p])], [DECK, [spans]]]
    this.marks = marks.map(([color, areas]) => layer(color, areas))
    this.cells = new Set(keys)
    // Todo quadrado com terra tem arquivo; só o trapiche e os marcos podem passar para a água.
    for (const ring of marks.flatMap(([, areas]) => areas.flat())) {
      const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1])
      for (const key of covered([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)])) this.cells.add(key)
    }
    const spots = [...this.cells].map(corner), xs = spots.map((p) => p[0]), ys = spots.map((p) => p[1])
    const west = Math.min(...xs), north = Math.max(...ys) + SIZE
    this.grid = { west, north, columns: (Math.max(...xs) - west) / SIZE + 1, rows: (north - Math.min(...ys)) / SIZE }
  }

  /** Aproveita um quadrado que outra parte do jogo acabou de ler. */
  feed(key: string, tile: TileData) {
    if (!this.unread.delete(key)) return
    if (this.shapes.size >= SHAPES) {
      const old = this.shapes.keys().next().value!
      this.shapes.delete(old)
      this.unread.add(old)
    }
    const whole = (tile.passages ?? []).filter((p) => p.f.length)
    this.shapes.set(key, [
      layer(WATER, tile.water), layer('#9db870', tile.green), layer('#bdb9ba', tile.parking), layer('#f3dfae', tile.sand), layer('#a7a3a6', tile.roads),
      ...[tile.paved, tile.cobble, tile.blocks].map((ground) => layer('#fff6e0', ground)),
      layer('#9fb0b3', tile.canopies.map((v) => v.p)), layer('#d08a72', tile.cycle), layer('#b98a72', tile.buildings.map((b) => b.p)),
      // Passagens por cima de tudo, com a borda escura que as separa da rua de baixo.
      layer(EDGE, [whole.map((p) => outline(p))], 'nonzero'), layer(DECK, [whole.filter((p) => p.k === 'carro').map((p) => outline(p, 0.7))], 'nonzero'),
      layer(WALKWAY, [whole.filter((p) => p.k === 'pe').map((p) => outline(p, 0.5))], 'nonzero'),
    ])
  }

  /** Um passo do que falta: ler um arquivo ou desenhar um quadrado. Diz se mudou algo que está à vista; null quando não há o que fazer agora. */
  step(): boolean | null {
    const lack = new Set<string>(), done = this.advance(lack)
    // Só pede de novo quando a lista muda.
    if (lack.size !== this.lack.size || [...lack].some((key) => !this.lack.has(key)))
      this.store.wish([...this.lack = lack].map((key, i) => ({ key, rank: 300 + i })))
    return done
  }

  private advance(lack: Set<string>): boolean | null {
    const near = (key: string) => around(key).find((k) => this.unread.has(k))
    /** O quadrado já chegou? Se não, entra na lista do que baixar. */
    const here = (key: string) => this.store.has(key) || !lack.add(key)
    if (!this.wantSmall) for (const key of this.want) {
      const cell = this.tiles.peek(key)
      if (cell?.done) continue
      // Primeiro só com o próprio quadrado, para aparecer logo; de novo quando os vizinhos chegarem.
      const missing = this.unread.has(key) ? key : cell ? near(key) : undefined
      if (missing) {
        if (here(missing)) return this.load(missing)
        for (const k of around(key)) if (this.unread.has(k)) here(k)
        continue
      }
      this.paint(key, !near(key))
      return true
    }
    if (this.small) for (const key of this.cells) if (!this.small.done.has(key)) {
      const missing = near(key)
      if (missing) {
        if (here(missing)) return this.load(missing)
        // Os próximos já vêm junto: a rede atende vários por vez.
        for (const k of around(key)) if (this.unread.has(k)) here(k)
        if (lack.size > 24) break
        continue
      }
      const { canvas, side, left, top, done } = this.small
      this.render(canvas.getContext('2d')!, key, side / SIZE, left, top, 0)
      done.add(key)
      return this.wantSmall
    }
    // Com tempo livre, adianta a leitura do que já chegou por outro motivo.
    if (this.shapes.size < SHAPES) for (const key of this.unread) if (this.store.has(key)) return this.load(key)
    return null
  }

  /** Trabalha por até ms milissegundos, sempre ao menos um passo. */
  work(ms: number): { changed: boolean; more: boolean } {
    const end = performance.now() + ms
    let changed = false
    do {
      const step = this.step()
      if (step === null) return { changed, more: this.lack.size > 0 }
      changed ||= step
    } while (performance.now() < end)
    return { changed, more: true }
  }

  private load(key: string) {
    this.feed(key, this.store.read(key))
    return false
  }

  private paint(key: string, done: boolean) {
    const size = SIDE + GUTTER * 2, [west, south] = corner(key)
    const canvas = this.tiles.get(key)?.canvas ?? this.tiles.spare()?.canvas ?? sheet(size, size)
    this.render(canvas.getContext('2d')!, key, SCALE, GUTTER - west * SCALE, GUTTER + (south + SIZE) * SCALE, GUTTER)
    this.tiles.set(key, { canvas, done })
  }

  /** Desenha um quadrado e a sobra dele. density: pixels por metro; left e top: onde cai a origem do mapa. */
  private render(c: CanvasRenderingContext2D, key: string, density: number, left: number, top: number, gutter: number) {
    const [x, y, w, h] = place(key, density, left, top)
    c.save()
    c.beginPath()
    c.rect(x - gutter, y - gutter, w + gutter * 2, h + gutter * 2)
    c.clip()
    c.fillStyle = WATER
    c.fillRect(x - gutter, y - gutter, w + gutter * 2, h + gutter * 2)
    c.setTransform(density, 0, 0, -density, left, top)
    const fill = ([color, path, rule]: Layer) => { c.fillStyle = color; c.fill(path, rule) }
    fill(this.wild)
    fill(this.land)
    const sets = around(key).map((k) => this.shapes.get(k)).filter((v) => v !== undefined)
    for (let i = 0; i < (sets[0]?.length ?? 0); i++) for (const set of sets) fill(set[i])
    this.marks.forEach(fill)
    c.restore()
  }

  /** Fundo do mapa: água e, onde ainda não há bairro, a terra firme em verde. */
  private back(c: CanvasRenderingContext2D, width: number, height: number, density: number, left: number, top: number) {
    c.fillStyle = WATER
    c.fillRect(0, 0, width, height)
    c.save()
    c.setTransform(density, 0, 0, -density, left, top)
    c.fillStyle = this.wild[0]
    c.fill(this.wild[1], this.wild[2])
    c.restore()
  }

  /** Terra e marcos direto na tela, para o que ainda não foi desenhado. */
  private outline(c: CanvasRenderingContext2D, density: number, left: number, top: number) {
    c.save()
    c.setTransform(density, 0, 0, -density, left, top)
    for (const [color, path, rule] of [this.wild, this.land, ...this.marks]) { c.fillStyle = color; c.fill(path, rule) }
    c.restore()
  }

  /** Mapa com o norte para cima. density: pixels da tela por metro; left e top: onde cai a origem do mapa, em pixels da tela. */
  draw(c: CanvasRenderingContext2D, density: number, left: number, top: number) {
    const { width, height } = c.canvas
    c.save()
    c.setTransform(1, 0, 0, 1, 0, 0)
    this.back(c, width, height, density, left, top)
    c.imageSmoothingQuality = 'high'
    this.want = this.visible([-left / density, (top - height) / density, (width - left) / density, top / density])
    const small = this.small ??= this.reduced()
    this.wantSmall = useSmall(density, small.side, this.want.length, this.tiles.limit)
    if (this.wantSmall) {
      const k = density * SIZE / small.side
      c.drawImage(small.canvas, left - small.left * k, top - small.top * k, small.canvas.width * k, small.canvas.height * k)
    } else {
      if (this.want.some((key) => !this.tiles.peek(key))) this.outline(c, density, left, top)
      const k = density / SCALE, size = (SIDE + GUTTER * 2) * k
      for (const key of this.want) {
        const cell = this.tiles.get(key)
        if (!cell) continue
        const [west, south] = corner(key)
        // O recorte cai em pixels inteiros; a imagem fica na posição exata.
        c.save()
        c.beginPath()
        c.rect(...place(key, density, left, top))
        c.clip()
        c.drawImage(cell.canvas, left + west * density - GUTTER * k, top - (south + SIZE) * density - GUTTER * k, size, size)
        c.restore()
      }
    }
    c.restore()
  }

  /**
   * Pedaço em volta de um ponto, montado sem escala nem giro: quem gira recebe uma imagem só, sem emendas.
   * at: onde o ponto caiu nela, em pixels.
   */
  patch([x, y]: Point): { image: HTMLCanvasElement; at: Point } {
    const { width, height } = this.scratch, c = this.scratch.getContext('2d')!
    const left = width / 2 - Math.floor(x * SCALE), top = height / 2 - Math.floor(-y * SCALE)
    // Um pouco além da borda: quem anda encontra o próximo quadrado já desenhado.
    const reach = width / 2 / SCALE + 60
    this.want = this.visible([x - reach, y - reach, x + reach, y + reach])
    this.wantSmall = false
    this.back(c, width, height, SCALE, left, top)
    if (this.want.some((key) => !this.tiles.peek(key))) this.outline(c, SCALE, left, top)
    for (const key of this.want) {
      const cell = this.tiles.get(key)
      if (cell) c.drawImage(cell.canvas, GUTTER, GUTTER, SIDE, SIDE, ...place(key, SCALE, left, top))
    }
    return { image: this.scratch, at: [left + x * SCALE, top - y * SCALE] }
  }

  info() {
    const bytes = (canvas: HTMLCanvasElement) => canvas.width * canvas.height * 4
    const side = SIDE + GUTTER * 2
    return {
      ladrilhos: this.tiles.size, limite: this.tiles.limit, lidos: this.shapes.size, total: this.keys.size, reduzido: this.wantSmall,
      megabytes: (this.tiles.size * side * side * 4 + bytes(this.scratch) + (this.small ? bytes(this.small.canvas) : 0)) / 2 ** 20,
    }
  }

  private visible(box: Box) { return covered(box).filter((key) => this.cells.has(key)) }

  private reduced() {
    const { columns, rows, west, north } = this.grid, side = smallSide(columns, rows), k = side / SIZE
    const canvas = sheet(columns * side, rows * side), left = -west * k, top = north * k, c = canvas.getContext('2d')!
    c.fillStyle = WATER
    c.fillRect(0, 0, canvas.width, canvas.height)
    this.outline(c, k, left, top)
    return { canvas, side, left, top, done: new Set<string>() }
  }
}

