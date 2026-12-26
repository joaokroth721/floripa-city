import { closest } from './collision.ts'
import { type Chart, SCALE } from './chart.ts'
import type { Fala } from './textos/compor.ts'
import { type MapData, type Point, within } from './types.ts'
import { texto } from './textos/index.ts'

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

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

/** Botões das ações, da melhor opção para a pior. */
export const ACTIONS = ['action', 'action-2', 'action-3']

export class Hud {
  /** Intervalo mínimo entre desenhos do minimapa, em ms; Infinity desliga. */
  pace = 33
  private drawn = -Infinity
  /** Para onde a missão manda ir; null se não há aonde. */
  goal: Point | null = null
  /** Outros alvos que servem agora, menores. */
  others: Point[] = []
  marker: Point | null = null
  private mini = byId<HTMLCanvasElement>('minimap')
  private timer = 0
  /** Segundos que a legenda ainda fica na tela. */
  private read = 0

  constructor(private map: MapData, readonly chart: Chart) {
    this.mini.width = this.mini.height = 264
  }

  /** known: nome já sabido, para não procurar a rua mais próxima. above: viadutos que estão por cima, e não são a rua em que se está. */
  street(x: number, y: number, known = '', above: string[] = []) {
    if (known) return write('street', known)
    let best = 28, name = this.map.zones?.find((z) => within(z.r, x, y))?.n ?? texto('jogo.sem_rua')
    for (const s of this.map.streets) if (!above.includes(s.n)) for (const line of s.l) for (let i = 1; i < line.length; i++) {
      const [cx, cy] = closest([...line[i - 1], ...line[i]], x, y)
      const d = Math.hypot(x - cx, y - cy)
      if (d < best) [best, name] = [d, s.n]
    }
    write('street', name)
  }

  /** Opções de ação, na ordem das teclas, e velocidade em m/s, se houver. */
  action(options: { text: string }[], speed: number | null) {
    ACTIONS.forEach((id, i) => {
      write(`${id}-label`, options[i]?.text ?? '')
      hide(id, !options[i])
    })
    hide('speed', speed === null)
    if (speed !== null) write('speed', texto('jogo.velocidade', { velocidade: Math.round(Math.abs(speed) * 3.6) }))
  }

  /** Tempo restante da missão, já formatado; vazio esconde. */
  countdown(text: string, hurry: boolean) {
    hide('countdown', !text)
    write('countdown', text)
    byId('countdown').classList.toggle('hurry', hurry)
  }

  /** Legenda do que se ouve ao volante: uma fala de cada vez, com tempo de ler. */
  captions(dt: number, queue: Fala[]) {
    if ((this.read -= dt) > 0) return
    const line = queue.shift()
    hide('caption', !line)
    if (!line) return
    write('caption-who', line.quem)
    write('caption-text', line.fala)
    this.read = 2.5 + line.fala.length * 0.06
  }

  objective(text: string) { write('goal', text) }

  /** Distância até o marcador; o texto some quando não há marcador. */
  pin(x: number, y: number) {
    const m = this.marker
    hide('pin', !m)
    if (m) write('pin', texto('jogo.marcador', { metros: Math.round(Math.hypot(m[0] - x, m[1] - y)) }))
  }

  toast(text: string, seconds = 4) {
    const box = byId('toast')
    box.textContent = text
    box.classList.add('on')
    clearTimeout(this.timer)
    this.timer = window.setTimeout(() => box.classList.remove('on'), seconds * 1000)
  }

  minimap(x: number, y: number, yaw: number, heading: number, cars: { x: number; y: number; heading: number }[] = []) {
    const now = performance.now()
    if (now - this.drawn < this.pace) return
    this.drawn = now
    const c = this.mini.getContext('2d')!, half = 132, zoom = 1.2
    const { image, at } = this.chart.patch([x, y])
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, 264, 264)
    c.translate(half, half)
    c.rotate(-yaw)
    c.scale(zoom, zoom)
    c.drawImage(image, -at[0], -at[1])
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
    for (const at of this.others) {
      c.fillStyle = '#ffd23f'; c.strokeStyle = '#17323d'; c.lineWidth = 3
      c.beginPath(); c.arc(...spot(at), 6, 0, 7); c.fill(); c.stroke()
    }
    if (this.goal) {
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
