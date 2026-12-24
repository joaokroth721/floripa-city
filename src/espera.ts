import type { City } from './city.ts'
import { carga } from './baixados.ts'
import type { Mover } from './crowd.ts'
import type { Intent, Player } from './player.ts'
import type { Focus } from './tiles.ts'
import type { Point } from './types.ts'

/** Até onde se chega de uma parede que ainda não chegou: a pé e de carro, em metros. */
const FOOT = 1.5, CAR = 5
/** Quantos segundos à frente se pede a cidade, no rumo de quem anda. */
const AHEAD = 14

/** Força do passo a uma distância do que falta: inteira longe, zero na borda. */
export const pace = (gap: number) => { const t = Math.max(0, Math.min(1, (gap - FOOT) / 10)); return t * t * (3 - 2 * t) }
/** Velocidade máxima de um carro que vai na direção do que falta, em m/s: freia como quem vê um sinal fechado. */
export const limit = (gap: number) => Math.max(0, (gap - CAR) * 0.8)

/** Com rede lenta, a rua pode não ter chegado: quem joga desacelera antes dela e espera. Quem anda para o outro lado fica livre. */
export class Wait {
  private blocked = 0
  private since = 0
  private last = { x: 0, y: 0, at: 0, vx: 0, vy: 0 }
  private box = document.getElementById('net')!

  private city: Pick<City, 'gap'>

  constructor(city: Pick<City, 'gap'>) { this.city = city }

  /** Antes do passo: suaviza a chegada a um pedaço que falta. */
  ease(player: Player, car: Mover | null, intent: Intent, yaw: number) {
    this.blocked = 0
    if (player.aloft) return
    const gap = this.city.gap(player.x, player.y)
    if (gap > 40) return
    const way = car ? car.heading + (car.speed < 0 ? Math.PI : 0) : yaw + Math.atan2(intent.x, intent.y)
    if (this.city.gap(player.x + Math.sin(way) * 0.5, player.y + Math.cos(way) * 0.5) >= gap && gap > 0) return
    if (car) {
      const top = limit(gap)
      if (Math.abs(car.speed) > top) {
        car.speed = Math.sign(car.speed) * top
        this.blocked = 1
      }
    } else if (Math.hypot(intent.x, intent.y) > 0.08) {
      const k = pace(gap)
      intent.x *= k
      intent.y *= k
      this.blocked = 1 - k
    }
  }

  /** Depois do passo: verdadeiro se ele entrou onde ainda pode haver parede, e precisa ser desfeito. */
  stop(from: Point, player: Player, car: Mover | null): boolean {
    if (player.aloft) return false
    const gap = this.city.gap(player.x, player.y), edge = car ? CAR - 1.5 : FOOT / 2
    return gap < edge && (player.x !== from[0] || player.y !== from[1]) && (gap === 0 || gap < this.city.gap(...from))
  }

  /** Para onde se vai, para baixar com antecedência. */
  ahead({ x, y }: { x: number; y: number }, now: number): Focus[] {
    const l = this.last, dt = (now - l.at) / 1000
    if (dt <= 0) return []
    const vx = (x - l.x) / dt, vy = (y - l.y) / dt, fast = Math.hypot(vx, vy)
    // Um salto (recomeçar) não é rumo.
    if (fast < 25) { l.vx += (vx - l.vx) * 0.3; l.vy += (vy - l.vy) * 0.3 } else l.vx = l.vy = 0
    Object.assign(l, { x, y, at: now })
    return Math.hypot(l.vx, l.vy) < 0.5 ? [] : [{ x: x + l.vx * AHEAD, y: y + l.vy * AHEAD, reach: 420 }]
  }

  /** Aviso discreto: só quando a espera se nota ou a rede falhou mais de uma vez. */
  show(stage: string) {
    const now = performance.now(), { tries, gone } = carga().trouble()
    if (this.blocked < 0.5) this.since = now
    const text = gone ? 'Saiu uma versão nova do jogo. Recarregue a página para continuar.'
      : stage === 'playing' && now - this.since > 300 ? 'A próxima quadra ainda está chegando…'
      : tries > 1 ? 'Conexão fraca. O resto da cidade chega aos poucos.' : ''
    if (this.box.textContent !== text) this.box.textContent = text
    this.box.hidden = !text
  }
}
