import { closest } from './collision.ts'
import type { TileData } from './tiles.ts'
import type { MapData, Point, Rings } from './types.ts'

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
export const SCALE = 1.5 // pixels por metro no mapa pré-desenhado

/** Seta de quem joga, apontando para cima. */
export function drawArrow(c: CanvasRenderingContext2D, size = 1) {
  c.scale(size, size)
  c.fillStyle = '#d8432f'; c.strokeStyle = '#fff'; c.lineWidth = 4
  c.beginPath(); c.moveTo(0, -17); c.lineTo(12, 13); c.lineTo(0, 6); c.lineTo(-12, 13); c.closePath(); c.stroke(); c.fill()
}

/** Marcador pessoal: um losango, para não depender só da cor. */
export function drawPin(c: CanvasRenderingContext2D, size = 1) {
  c.scale(size, size)
  c.fillStyle = '#0b5d7a'; c.strokeStyle = '#fff'; c.lineWidth = 4
  c.beginPath(); c.moveTo(0, -13); c.lineTo(13, 0); c.lineTo(0, 13); c.lineTo(-13, 0); c.closePath(); c.stroke(); c.fill()
}

/** Só mexe na página quando o texto muda. */
const written = new Map<string, string>()
function write(id: string, text: string) {
  if (written.get(id) === text) return
  written.set(id, text)
  byId(id).textContent = text
}
function hide(id: string, hidden: boolean) {
  const e = byId(id)
  if (e.hidden !== hidden) e.hidden = hidden
}

export class Hud {
  /** Intervalo mínimo entre desenhos do minimapa, em ms; Infinity desliga. */
  pace = 33
  private drawn = -Infinity
  marker: Point | null = null
  readonly chart = document.createElement('canvas')
  private mini = byId<HTMLCanvasElement>('minimap')
  private timer = 0
  private origin: Point

  constructor(private map: MapData, public goal: Point) {
    const [west, south, east, north] = map.bounds
    this.origin = [west, north]
    this.chart.width = Math.ceil((east - west) * SCALE)
    this.chart.height = Math.ceil((north - south) * SCALE)
    const c = this.chart.getContext('2d')!
    c.fillStyle = '#4d8fa3'
    c.fillRect(0, 0, this.chart.width, this.chart.height)
    this.fill([map.area], '#e9dcc6')
    this.marks()
    this.mini.width = this.mini.height = 264
  }

  private fill(areas: Rings[], color: string) {
    const c = this.chart.getContext('2d')!
    c.fillStyle = color
    c.beginPath()
    for (const ring of areas.flat()) {
      ring.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](...this.pixel(p)))
      c.closePath()
    }
    c.fill('evenodd')
  }

  /** O que fica por cima de qualquer quadrado. */
  private marks() {
    this.fill(this.map.pier, '#a9795a')
    // Onde há passagem, só as paredes reais: o vão do Mercado aparece aberto.
    this.fill(this.map.buildings.flatMap((b) => b.c ?? [b.p]), '#e0962a')
  }

  /** Desenha um quadrado no mapa da tela. */
  paint(tile: TileData) {
    this.fill(tile.water, '#4d8fa3')
    this.fill(tile.green, '#9db870')
    this.fill(tile.parking, '#bdb9ba')
    this.fill(tile.sand, '#f3dfae')
    this.fill(tile.roads, '#a7a3a6')
    for (const ground of [tile.paved, tile.cobble, tile.blocks]) this.fill(ground, '#fff6e0')
    this.fill(tile.canopies.map((v) => v.p), '#9fb0b3')
    this.fill(tile.cycle, '#d08a72')
    this.fill(tile.buildings.map((b) => b.p), '#b98a72')
    this.marks()
  }

  private pixel([x, y]: Point): Point {
    return [(x - this.origin[0]) * SCALE, (this.origin[1] - y) * SCALE]
  }

  /** known: nome já sabido, para não procurar a rua mais próxima. */
  street(x: number, y: number, known = '') {
    if (known) return write('street', known)
    let best = 28, name = 'Centro'
    for (const s of this.map.streets) for (const line of s.l) for (let i = 1; i < line.length; i++) {
      const [cx, cy] = closest([...line[i - 1], ...line[i]], x, y)
      const d = Math.hypot(x - cx, y - cy)
      if (d < best) [best, name] = [d, s.n]
    }
    write('street', name)
  }

  /** Ação disponível agora (vazio esconde) e velocidade em m/s, se houver. */
  action(text: string, speed: number | null) {
    write('action-label', text)
    hide('action', !text)
    hide('speed', speed === null)
    if (speed !== null) write('speed', `${Math.round(Math.abs(speed) * 3.6)} km/h`)
  }

  /** Tempo restante da missão, já formatado; vazio esconde. */
  countdown(text: string, hurry: boolean) {
    hide('countdown', !text)
    write('countdown', text)
    byId('countdown').classList.toggle('hurry', hurry)
  }

  objective(text: string) { write('goal', text) }

  /** Distância até o marcador; o texto some quando não há marcador. */
  pin(x: number, y: number) {
    const m = this.marker
    hide('pin', !m)
    if (m) write('pin', `Marcador a ${Math.round(Math.hypot(m[0] - x, m[1] - y))} m`)
  }

  toast(text: string, seconds = 4) {
    const box = byId('toast')
    box.textContent = text
    box.classList.add('on')
    clearTimeout(this.timer)
    this.timer = window.setTimeout(() => box.classList.remove('on'), seconds * 1000)
  }

  minimap(x: number, y: number, yaw: number, heading: number, showGoal: boolean, cars: { x: number; y: number; heading: number }[] = []) {
    const now = performance.now()
    if (now - this.drawn < this.pace) return
    this.drawn = now
    const c = this.mini.getContext('2d')!, half = 132, zoom = 1.2
    const [px, py] = this.pixel([x, y])
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, 264, 264)
    c.translate(half, half)
    c.rotate(-yaw)
    c.scale(zoom, zoom)
    c.drawImage(this.chart, -px, -py)
    // O que está longe fica preso na borda, na direção certa.
    const spot = (p: Point): Point => {
      const dx = (p[0] - x) * SCALE, dy = (y - p[1]) * SCALE
      const edge = Math.min(1, 118 / zoom / (Math.hypot(dx, dy) || 1))
      return [dx * edge, dy * edge]
    }
    // Carros estacionados; o mais próximo aparece mesmo fora do alcance.
    const far = cars.map((v) => Math.hypot(v.x - x, v.y - y)), nearest = Math.min(...far)
    cars.forEach((v, i) => {
      if (far[i] > 118 / zoom / SCALE && far[i] > nearest) return
      c.save()
      c.translate(...spot([v.x, v.y]))
      c.rotate(v.heading)
      c.fillStyle = '#0b5d7a'; c.strokeStyle = '#fff'; c.lineWidth = 3
      c.beginPath(); c.roundRect(-6, -10, 12, 20, 4); c.fill(); c.stroke()
      c.restore()
    })
    if (showGoal) {
      c.fillStyle = '#ffd23f'; c.strokeStyle = '#17323d'; c.lineWidth = 4
      c.beginPath(); c.arc(...spot(this.goal), 11, 0, 7); c.fill(); c.stroke()
    }
    if (this.marker) {
      c.save()
      c.translate(...spot(this.marker))
      c.rotate(yaw)
      drawPin(c)
      c.restore()
    }
    c.rotate(heading)
    drawArrow(c)
  }
}
