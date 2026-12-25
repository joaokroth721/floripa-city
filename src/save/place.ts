import type { Walls } from '../collision.ts'
import { type Point, type Rings, within } from '../types.ts'

/** Raio de quem joga, passo da busca (menor que duas folgas: não pula parede), até onde procurar e até onde é preciso conseguir andar. */
const BODY = 0.35, STEP = 0.6, SEARCH = 40, OUT = 15

const inside = (rings: Rings, x: number, y: number) => rings.reduce((hit, ring) => hit !== within(ring, x, y), false)

/**
 * O ponto livre mais próximo de uma posição salva: o mapa pode ter ganhado uma parede, um prédio ou um limite ali.
 * Livre é caber em pé, fora de prédio, e conseguir sair andando. null se não houver nenhum a até 40 m.
 */
export function settle(x: number, y: number, walls: Walls, solids: Rings[], limit: Point[]): Point | null {
  const free = (px: number, py: number) => within(limit, px, py) && walls.clearance(px, py, BODY) >= BODY
    && !solids.some((rings) => inside(rings, px, py))
  // Lugares de onde já se viu que não há saída.
  const closed = new Set<string>()
  const opens = (px: number, py: number) => {
    const start = [Math.round(px / STEP), Math.round(py / STEP)], seen = new Set([start.join()])
    if (closed.has(start.join())) return false
    for (let edge = [start]; edge.length;) {
      const next: number[][] = []
      for (const [i, j] of edge) {
        if (Math.hypot(i * STEP - px, j * STEP - py) > OUT) return true
        for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
          const key = `${a},${b}`
          if (seen.has(key) || !free(a * STEP, b * STEP)) continue
          seen.add(key)
          next.push([a, b])
        }
      }
      edge = next
    }
    for (const key of seen) closed.add(key)
    return false
  }
  const good = (px: number, py: number) => free(px, py) && opens(px, py)
  if (good(x, y)) return [x, y]
  for (let r = 0.5; r <= SEARCH; r += 0.5) {
    const n = Math.ceil(r * 8)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, px = x + Math.sin(a) * r, py = y + Math.cos(a) * r
      if (good(px, py)) return [px, py]
    }
  }
  return null
}
