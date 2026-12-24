import type { Walls } from './collision.ts'
import { along, dice, wrap, type Edge, type Leg, Network, rise } from './network.ts'
import { ground, height } from './relief.ts'

const NEAR = 25, FAR = 125

export interface Person {
  /** z: altura do piso. */
  x: number; y: number; z: number; heading: number; speed: number; phase: number; look: number; size: number
  leg: Leg; s: number; pace: number; side: number; rest: number; retry: number
  /** Tempo parado diante de um obstáculo, e quanto ainda falta para contorná-lo. */
  stuck: number; dodge: number
}
/**
 * z: altura do piso. tilt: em uma passagem, quanto ela sobe por metro para a frente; fora delas quem manda é o terreno.
 * width em metros e mass em toneladas; sem eles, vale um carro comum.
 */
export interface Mover { x: number; y: number; z: number; tilt?: number; heading: number; speed: number; length: number; width?: number; mass?: number }
/** Um em cima do viaduto e o outro embaixo? */
export const apart = (a: { z: number }, b: { z: number }) => Math.abs(a.z - b.z) > 2.2

/** Pedestres em volta de quem joga; quem fica longe reaparece em outro caminho próximo. */
export class Crowd {
  readonly people: Person[] = []
  private net: Network
  private random = dice(2026)
  private walls: Walls

  constructor(edges: Edge[], walls: Walls, count: number, x: number, y: number) {
    this.net = new Network(edges)
    this.walls = walls
    for (let i = 0; i < count; i++) {
      const p = { look: i, size: 0.92 + this.random() * 0.14, phase: this.random() * 6 } as Person
      this.place(p, x, y, 4)
      this.people.push(p)
    }
  }

  private place(p: Person, x: number, y: number, near: number) {
    let best = Infinity
    const legs = this.net.near(x, y, FAR)
    // Sorteia alguns lugares e aceita o primeiro na faixa certa de distância.
    for (let i = 0; i < 60 && best > 0; i++) {
      const leg = legs[Math.floor(this.random() * legs.length)], s = this.random() * leg.length
      const [px, py] = along(leg, s, 0), d = Math.hypot(px - x, py - y)
      const miss = d < near ? near - d + FAR : Math.max(0, d - FAR * 0.8)
      if (miss < best) {
        best = miss
        Object.assign(p, { leg, s, x: px, y: py })
      }
    }
    const [ax, ay] = along(p.leg, p.s + 1, 0), [bx, by] = along(p.leg, p.s - 1, 0)
    p.heading = Math.atan2(ax - bx, ay - by)
    p.z = rise(p.leg, p.s) ?? ground(p.x, p.y)
    p.pace = 0.9 + this.random() * 0.7
    p.side = (this.random() * 0.9 + 0.1) * (p.leg.edge.w ?? 1)
    p.speed = p.pace
    p.rest = p.retry = p.stuck = p.dodge = 0
  }

  /** x, y, z: quem joga. */
  update(dt: number, x: number, y: number, cars: Mover[], z = height(x, y)) {
    for (const p of this.people) {
      if (Math.hypot(p.x - x, p.y - y) > FAR) {
        // Onde não há caminho por perto, não adianta sortear a cada quadro.
        if ((p.retry -= dt) > 0) continue
        this.place(p, x, y, NEAR * 2)
        p.retry = 1.5
      }
      if (p.rest > 0) p.rest -= dt
      else {
        p.s += p.pace * dt
        if (this.random() < dt * 0.012) p.rest = 2 + this.random() * 6
      }
      if (p.s > p.leg.length) {
        const next = this.net.next(p.leg, this.random, true)
        p.s -= p.leg.length
        if (next) {
          p.leg = next
          p.side = Math.min(p.side, next.edge.w ?? 1)
        } else this.place(p, x, y, NEAR)
      }
      // Mantém-se à direita do caminho, sem entrar em parede.
      const [cx, cy] = along(p.leg, p.s, 0), [ox, oy] = along(p.leg, p.s, p.side + 0.4)
      const room = this.walls.sight(cx, cy, ox, oy, p.z + 0.6)
      const k = Math.max(0, room * (p.side + 0.4) - 0.4) / (p.side + 0.4)
      let tx = cx + (ox - cx) * k, ty = cy + (oy - cy) * k

      const ax = p.x - x, ay = p.y - y, d = Math.hypot(ax, ay), reach = 1.1
      if (d < reach && d > 1e-3 && Math.abs(p.z - z) < 3) {
        tx += (ax / d) * (reach - d) * 1.6
        ty += (ay / d) * (reach - d) * 1.6
      }
      for (const c of cars) {
        if (Math.abs(p.x - c.x) + Math.abs(p.y - c.y) > 32 || apart(p, c)) continue
        const ahead = (p.x - c.x) * Math.sin(c.heading) + (p.y - c.y) * Math.cos(c.heading)
        const lateral = (p.x - c.x) * Math.cos(c.heading) - (p.y - c.y) * Math.sin(c.heading)
        // Sai da frente de um carro em movimento, para o lado em que já está.
        if (Math.abs(lateral) < 1.7 && ahead > -c.length / 2 - 0.4 && ahead < c.length / 2 + 0.5 + Math.abs(c.speed) * 0.8) {
          const push = (lateral >= 0 ? 1 : -1) * (2.1 - Math.abs(lateral))
          tx += Math.cos(c.heading) * push * 2
          ty -= Math.sin(c.heading) * push * 2
        }
      }
      // Contorna bancos e postes andando de lado; se nada resolver, passa por cima.
      if ((p.dodge -= dt) > 0) {
        const hx = tx - p.x, hy = ty - p.y, turn = p.look % 2 ? 1 : -1
        tx = p.x + hx * 0.3 - hy * turn
        ty = p.y + hy * 0.3 + hx * turn
      }
      const dx = tx - p.x, dy = ty - p.y, gap = Math.hypot(dx, dy)
      const step = Math.min(gap, Math.max(p.pace * 1.15, gap * 1.6, 0) * dt, 4 * dt)
      const before = [p.x, p.y], up = rise(p.leg, p.s)
      if (gap > 1e-3) [p.x, p.y] = this.walls.move(p.x, p.y, (dx / gap) * step, (dy / gap) * step, 0.25, p.stuck > 4 ? 9 : up === null ? 0 : Math.max(0, p.z - height(p.x, p.y)), up === null ? undefined : p.z)
      p.z = up ?? ground(p.x, p.y)
      const moved = Math.hypot(p.x - before[0], p.y - before[1])
      if (gap > 0.6 && moved < step * 0.35) {
        p.stuck += dt
        if (p.stuck > 0.4 && p.dodge <= -1) p.dodge = 0.9
      } else p.stuck = Math.max(0, p.stuck - dt * 0.7)
      p.speed += (moved / Math.max(dt, 1e-3) - p.speed) * Math.min(1, dt * 6)
      p.phase += moved * 3.6
      if (moved > 0.25 * dt) p.heading += wrap(Math.atan2(p.x - before[0], p.y - before[1]) - p.heading) * Math.min(1, dt * 7)
      // Ficou para trás (cercado por carros, por exemplo): espera em vez de correr.
      if (gap > 3) p.s = Math.max(0, p.s - p.pace * dt)
    }
  }
}
