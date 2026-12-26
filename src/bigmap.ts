import opening from './map/abertura.json'
import type { Chart } from './chart.ts'
import { drawArrow, drawPin } from './hud.ts'
import { Crowd, MapView, streetLabels, type StreetLabel } from './mapview.ts'
import type { Place } from './places/index.ts'
import { texto } from './textos/index.ts'
import type { MapData, Point } from './types.ts'

const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif'
const TAP = 8 // até quantos pixels de tremida ainda contam como toque

export interface Whereabouts { x: number; y: number; heading: number; goal: Point | null; others: Point[]; marker: Point | null
  /** Missões extras que esperam: nome e lugar. */
  extras: { name: string; at: Point }[] }

/** Mapa em tela cheia, com o norte para cima. */
export class BigMap {
  private canvas = document.getElementById('bigmap') as HTMLCanvasElement
  private status = document.getElementById('map-status')!
  private remove = document.getElementById('map-remove') as HTMLButtonElement
  readonly view: MapView
  private streets: StreetLabel[]
  private landmarks: Place[]
  /** Nomes do mapa que não têm ficha. */
  private others: MapData['places']
  private bridge = opening.bridge as Point[]
  private touches = new Map<number, Point>()
  private travel = 0
  private queued = 0
  private filling = 0

  constructor(private map: MapData, places: Place[], private chart: Chart, private read: () => Whereabouts,
    private mark: (point: Point | null) => void) {
    this.view = new MapView(map.bounds, map.limit)
    this.streets = streetLabels(map.streets)
    this.landmarks = places.filter((p) => p.map)
    this.others = map.places.filter(({ n }) => !places.some((p) => p.name === n))
    const c = this.canvas
    c.addEventListener('pointerdown', (e) => this.down(e))
    c.addEventListener('pointermove', (e) => this.move(e))
    c.addEventListener('pointerup', (e) => this.up(e))
    c.addEventListener('pointercancel', (e) => { this.touches.delete(e.pointerId); this.travel = Infinity })
    c.addEventListener('contextmenu', (e) => e.preventDefault())
    c.addEventListener('keydown', (e) => this.key(e))
    for (const kind of ['focus', 'blur']) c.addEventListener(kind, () => this.redraw())
    c.addEventListener('wheel', (e) => {
      e.preventDefault()
      const lines = e.deltaMode === 1 ? 18 : 1
      this.view.zoom(Math.exp(-Math.max(-240, Math.min(240, e.deltaY * lines)) * (e.ctrlKey ? 0.01 : 0.002)), ...this.spot(e))
      this.redraw()
    }, { passive: false })
    const tap = (id: string, act: () => void) => document.getElementById(id)!.addEventListener('click', () => { act(); this.redraw() })
    tap('map-in', () => this.view.zoom(1.5))
    tap('map-out', () => this.view.zoom(1 / 1.5))
    tap('map-me', () => { const me = this.read(); this.view.look([me.x, me.y]) })
    this.remove.addEventListener('click', () => {
      c.focus() // o botão some em seguida
      this.setMark(null)
    })
    new ResizeObserver(() => this.resize()).observe(c)
  }

  open() {
    this.touches.clear()
    this.resize()
    const me = this.read()
    this.view.look([me.x, me.y], Math.max(1.6, this.view.minScale))
    this.describe()
    this.redraw()
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas
    if (!w || !h) return
    const ratio = Math.min(devicePixelRatio, 2)
    this.canvas.width = Math.round(w * ratio)
    this.canvas.height = Math.round(h * ratio)
    this.view.resize(w, h)
    this.draw()
  }

  private redraw() {
    this.queued ||= requestAnimationFrame(() => { this.queued = 0; this.draw() })
  }

  /** Completa o mapa aos poucos, um pedaço por quadro, enquanto ele estiver aberto. */
  private fill() {
    this.filling ||= requestAnimationFrame(() => {
      this.filling = 0
      if (!this.canvas.clientWidth) return
      const { changed, more } = this.chart.work(8)
      if (changed) this.draw()
      if (more) this.fill()
    })
  }

  private describe(problem?: string) {
    const me = this.read()
    this.remove.hidden = !me.marker
    this.status.textContent = problem ?? (me.marker
      ? texto('jogo.marcador', { metros: Math.round(Math.hypot(me.marker[0] - me.x, me.marker[1] - me.y)) })
      : texto('mapa.como_marcar'))
  }

  private setMark(point: Point | null) {
    if (point && !this.view.walkable(point)) return this.describe(texto('mapa.longe_demais'))
    this.mark(point)
    this.describe()
    this.redraw()
  }

  private spot(e: MouseEvent): Point {
    const box = this.canvas.getBoundingClientRect()
    return [e.clientX - box.left, e.clientY - box.top]
  }

  private down(e: PointerEvent) {
    if (e.button) return
    this.canvas.setPointerCapture(e.pointerId)
    // Depois de uma pinça, soltar o segundo dedo não pode virar marcador.
    this.travel = this.touches.size ? Infinity : 0
    this.touches.set(e.pointerId, this.spot(e))
  }

  private move(e: PointerEvent) {
    const before = this.touches.get(e.pointerId)
    if (!before) return
    const now = this.spot(e)
    const other = [...this.touches].find(([id]) => id !== e.pointerId)?.[1]
    if (other) {
      const reach = (p: Point) => Math.max(20, Math.hypot(p[0] - other[0], p[1] - other[1]))
      this.view.pan((now[0] - before[0]) / 2, (now[1] - before[1]) / 2)
      this.view.zoom(reach(now) / reach(before), (now[0] + other[0]) / 2, (now[1] + other[1]) / 2)
    } else {
      this.travel += Math.hypot(now[0] - before[0], now[1] - before[1])
      if (this.travel <= TAP) return // guarda o ponto inicial: a tremida não se perde se virar arrasto
      this.view.pan(now[0] - before[0], now[1] - before[1])
    }
    this.touches.set(e.pointerId, now)
    this.redraw()
  }

  private up(e: PointerEvent) {
    if (!this.touches.delete(e.pointerId) || this.touches.size || this.travel > TAP) return
    const at = this.spot(e), { marker } = this.read()
    const pin = marker && this.view.toScreen(marker)
    this.setMark(pin && Math.hypot(pin[0] - at[0], pin[1] - at[1]) < 22 ? null : this.view.toMap(...at))
  }

  private key(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const step = 60
    const act: Record<string, () => void> = {
      ArrowLeft: () => this.view.pan(step, 0), ArrowRight: () => this.view.pan(-step, 0),
      ArrowUp: () => this.view.pan(0, step), ArrowDown: () => this.view.pan(0, -step),
      '+': () => this.view.zoom(1.25), '=': () => this.view.zoom(1.25), '-': () => this.view.zoom(1 / 1.25),
      Enter: () => this.setMark([this.view.x, this.view.y]),
      Delete: () => this.setMark(null), Backspace: () => this.setMark(null),
    }
    if (!act[e.key]) return
    e.preventDefault()
    act[e.key]()
    this.redraw()
  }

  private draw() {
    const c = this.canvas.getContext('2d')!, v = this.view, { map } = this, me = this.read()
    const ratio = this.canvas.width / v.width
    const [left, top] = v.toScreen([0, 0])
    this.chart.draw(c, v.scale * ratio, left * ratio, top * ratio)
    this.fill()
    c.setTransform(ratio, 0, 0, ratio, 0, 0)

    // Fora do limite, o mapa fica apagado.
    const edge = () => { map.limit.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](...v.toScreen(p))); c.closePath() }
    c.fillStyle = '#17323d8c'
    c.beginPath(); c.rect(0, 0, v.width, v.height); edge(); c.fill('evenodd')
    c.strokeStyle = '#fff'; c.lineWidth = 3; c.setLineDash([12, 8])
    c.beginPath(); edge(); c.stroke()
    c.setLineDash([])

    // A ponte passa por cima da água e do limite.
    for (const [color, width] of [['#17323d', 13], ['#c9ced2', 9]] as const) {
      c.strokeStyle = color; c.lineWidth = Math.max(3, width * v.scale)
      c.beginPath(); c.moveTo(...v.toScreen(this.bridge[0])); c.lineTo(...v.toScreen(this.bridge[1])); c.stroke()
    }

    this.names(c, me)

    // Um anel, para não parecer o destino da história.
    for (const { at } of me.extras) {
      const [x, y] = v.toScreen(at)
      c.strokeStyle = '#17323d'; c.lineWidth = 9
      c.beginPath(); c.arc(x, y, 8, 0, 7); c.stroke()
      c.strokeStyle = '#ffd23f'; c.lineWidth = 5
      c.stroke()
    }
    for (const [at, size] of [...me.others.map((o) => [o, 6] as const), ...me.goal ? [[me.goal, 9] as const] : []]) {
      c.fillStyle = '#ffd23f'; c.strokeStyle = '#17323d'; c.lineWidth = 3
      c.beginPath(); c.arc(...v.toScreen(at), size, 0, 7); c.fill(); c.stroke()
    }
    if (me.marker) this.place(c, me.marker, () => drawPin(c, 1))
    this.place(c, [me.x, me.y], () => { c.rotate(me.heading); drawArrow(c, 0.85) })

    // Mira para quem usa o teclado.
    if (this.canvas.matches(':focus-visible')) {
      const [x, y] = [v.width / 2, v.height / 2]
      for (const [color, width] of [['#fff', 5], ['#17323d', 2]] as const) {
        c.strokeStyle = color; c.lineWidth = width
        c.beginPath()
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          c.moveTo(x + dx * 16, y + dy * 16)
          c.lineTo(x + dx * 28, y + dy * 28)
        }
        c.stroke()
      }
    }
  }

  private place(c: CanvasRenderingContext2D, at: Point, paint: () => void) {
    c.save()
    c.translate(...this.view.toScreen(at))
    paint()
    c.restore()
  }

  private names(c: CanvasRenderingContext2D, me: Whereabouts) {
    const v = this.view, crowd = new Crowd()
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.lineJoin = 'round'
    const write = (text: string, x: number, y: number, angle: number, color: string, halo: string) => {
      c.save()
      c.translate(x, y)
      c.rotate(angle)
      c.strokeStyle = halo; c.lineWidth = 4; c.strokeText(text, 0, 0)
      c.fillStyle = color; c.fillText(text, 0, 0)
      c.restore()
    }
    for (const spot of [[me.x, me.y] as Point, me.goal, me.marker, ...me.extras.map((e) => e.at)]) if (spot) crowd.claim(...v.toScreen(spot), 0, 26, 26)
    // Os botões de zoom ficam por cima do canto direito.
    crowd.claim(v.width - 36, v.height - 92, Math.PI / 2, 168, 80)
    c.font = `700 16px ${FONT}`
    for (const { short: name, at } of [...this.landmarks, ...me.extras.map(({ name, at }) => ({ short: name, at }))]) {
      const [x, y] = v.toScreen(at), width = c.measureText(name).width
      // Desvia do personagem, do destino e do marcador.
      const free = [0, 26, -26, 44, -44].find((shift) => crowd.claim(x, y + shift, 0, width, 20))
      write(name, x, y + (free ?? 26), 0, '#fff', '#17323d')
    }
    // Os outros lugares só aparecem de perto e onde couberem.
    c.font = `700 13px ${FONT}`
    if (v.scale > 0.9) for (const { n, at } of this.others) {
      const [x, y] = v.toScreen(at)
      if (crowd.claim(x, y, 0, c.measureText(n).width, 16)) write(n, x, y, 0, '#fff', '#17323d')
    }
    c.font = `600 14px ${FONT}`
    for (const { name, length, anchors } of this.streets) {
      const width = c.measureText(name).width
      if (length * v.scale < width * 1.1) continue
      const used: Point[] = []
      for (const { at, angle } of anchors) {
        const [x, y] = v.toScreen(at)
        const w = Math.abs(Math.cos(angle) * width) / 2 + 8, h = Math.abs(Math.sin(angle) * width) / 2 + 8
        if (x < w || y < h || x > v.width - w || y > v.height - h) continue
        if (used.some((p) => Math.hypot(p[0] - x, p[1] - y) < width + 260)) continue
        if (!crowd.claim(x, y, angle, width, 16)) continue
        used.push([x, y])
        write(name, x, y, angle, '#17323d', '#fff6e0')
      }
    }
  }
}
