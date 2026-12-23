import { closest } from './collision.ts'
import type { MapData, Point, Rings } from './types.ts'

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const SCALE = 2 // pixels por metro no mapa pré-desenhado

export class Hud {
  private chart = document.createElement('canvas')
  private mini = byId<HTMLCanvasElement>('minimap')
  private timer = 0
  private origin: Point

  constructor(private map: MapData, private goal: Point) {
    const size = map.radius * 2 * SCALE
    this.origin = [map.center[0] - map.radius, map.center[1] + map.radius]
    this.chart.width = this.chart.height = size
    const c = this.chart.getContext('2d')!
    const fill = (areas: Rings[], color: string) => {
      c.fillStyle = color
      c.beginPath()
      for (const ring of areas.flat()) {
        ring.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](...this.pixel(p)))
        c.closePath()
      }
      c.fill('evenodd')
    }
    fill(map.water, '#4d8fa3')
    fill(map.green, '#9db870')
    fill(map.roads, '#a7a3a6')
    fill(map.paved, '#fff6e0')
    fill(map.buildings.filter((b) => !b.n).map((b) => b.p), '#b98a72')
    fill(map.buildings.filter((b) => b.n).map((b) => b.p), '#e0962a')
    this.mini.width = this.mini.height = 264
  }

  private pixel([x, y]: Point): Point {
    return [(x - this.origin[0]) * SCALE, (this.origin[1] - y) * SCALE]
  }

  street(x: number, y: number) {
    let best = 28, name = 'Centro'
    for (const s of this.map.streets) for (const line of s.l) for (let i = 1; i < line.length; i++) {
      const [cx, cy] = closest([...line[i - 1], ...line[i]], x, y)
      const d = Math.hypot(x - cx, y - cy)
      if (d < best) [best, name] = [d, s.n]
    }
    byId('street').textContent = name
  }

  objective(text: string) { byId('goal').textContent = text }

  toast(text: string, seconds = 4) {
    const box = byId('toast')
    box.textContent = text
    box.classList.add('on')
    clearTimeout(this.timer)
    this.timer = window.setTimeout(() => box.classList.remove('on'), seconds * 1000)
  }

  minimap(x: number, y: number, yaw: number, heading: number, showGoal: boolean) {
    const c = this.mini.getContext('2d')!, half = 132, zoom = 0.9
    const [px, py] = this.pixel([x, y])
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, 264, 264)
    c.translate(half, half)
    c.rotate(-yaw)
    c.scale(zoom, zoom)
    c.drawImage(this.chart, -px, -py)
    if (showGoal) {
      let dx = (this.goal[0] - x) * SCALE, dy = (y - this.goal[1]) * SCALE
      const edge = Math.min(1, 122 / zoom / (Math.hypot(dx, dy) || 1))
      dx *= edge; dy *= edge
      c.fillStyle = '#ffd23f'; c.strokeStyle = '#17323d'; c.lineWidth = 4
      c.beginPath(); c.arc(dx, dy, 11, 0, 7); c.fill(); c.stroke()
    }
    c.rotate(heading)
    c.fillStyle = '#d8432f'; c.strokeStyle = '#fff'; c.lineWidth = 4
    c.beginPath(); c.moveTo(0, -17); c.lineTo(12, 13); c.lineTo(0, 6); c.lineTo(-12, 13); c.closePath(); c.stroke(); c.fill()
  }
}
