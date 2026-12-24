import data from './map/relevo.json' with { type: 'json' }
import { climb, toe } from './stairs.ts'
import type { Point } from './types.ts'

/**
 * Altura do chão, em metros; 0 é o nível da orla e do Mercado. Sem Three.js. Quem precisa de altura chama este arquivo:
 * o desenho (src/drape.ts) corta os pisos nestas mesmas dobras, então o que se vê é exatamente onde se pisa.
 *
 * O terreno é uma grade de tools/build_relief.py. Cada célula tem dois triângulos planos, divididos pela diagonal
 * que vai do canto noroeste ao sudeste: ela cai sempre onde (x + y) é múltiplo da célula.
 */
interface Grid { cell: number; x: number; y: number; cols: number; rows: number; h: Float32Array }
const load = ({ cell, x, y, h }: { cell: number; x: number; y: number; h: number[][] }): Grid =>
  ({ cell, x, y, cols: h[0].length, rows: h.length, h: Float32Array.from(h.flat(), (v) => v / 10) })
/** Grade da área jogável, com folga em volta, e a do entorno, mais aberta. Na divisa as duas coincidem. */
export const near = load(data.fino), far = load(data.longe)

/** Lado da célula na área jogável; divide o quadrado de src/tiles.ts, e a divisa entre quadrados é sempre uma dobra. */
export const FOLD = near.cell

const spot = { grid: near, n: 0, a: 0, b: 0 }
/** Acha a célula e a posição (0 a 1) dentro dela. Reaproveita o mesmo objeto, para não criar lixo a cada consulta. */
function find(x: number, y: number) {
  const inside = x >= near.x && y >= near.y && x < near.x + (near.cols - 1) * near.cell && y < near.y + (near.rows - 1) * near.cell
  const g = spot.grid = inside ? near : far
  const u = Math.min(g.cols - 1.0001, Math.max(0, (x - g.x) / g.cell)), v = Math.min(g.rows - 1.0001, Math.max(0, (y - g.y) / g.cell))
  const i = Math.floor(u), j = Math.floor(v)
  spot.n = j * g.cols + i
  spot.a = u - i
  spot.b = v - j
}

/** Altura do terreno. */
export function height(x: number, y: number): number {
  find(x, y)
  const { grid: { h, cols }, n, a, b } = spot
  return a + b <= 1 ? h[n] + (h[n + 1] - h[n]) * a + (h[n + cols] - h[n]) * b
    : h[n + cols + 1] + (h[n + cols] - h[n + cols + 1]) * (1 - a) + (h[n + 1] - h[n + cols + 1]) * (1 - b)
}

/** Quanto o terreno sobe por metro para leste e para norte. */
export function slope(x: number, y: number): Point {
  find(x, y)
  const { grid: { h, cols, cell }, n, a, b } = spot
  return a + b <= 1 ? [(h[n + 1] - h[n]) / cell, (h[n + cols] - h[n]) / cell]
    : [(h[n + cols + 1] - h[n + cols]) / cell, (h[n + cols + 1] - h[n + 1]) / cell]
}

/** Diz a visit todos os pisos que há em um ponto. open: ali o terreno foi aberto e deixa de existir. */
export type Floor = (x: number, y: number, visit: (z: number, open: boolean) => void) => void
/** Pisos acima e abaixo do terreno; hoje, só as passagens de src/passages.ts. */
export const FLOORS: Floor[] = []
/** O que se sobe andando, sem pular. */
export const STEP = 0.5

const pick = { from: 0, best: -Infinity, low: Infinity, open: false }
const consider = (z: number, open: boolean) => {
  if (z <= pick.from + STEP && z > pick.best) pick.best = z
  if (z < pick.low) pick.low = z
  if (open) pick.open = true
}

/**
 * Altura de onde se pisa: terreno, escadaria ou passagem. from é a altura em que os pés estavam: vale o piso mais alto
 * que se alcança dali. Sem from, é o nível da rua: o terreno, ou o fundo de uma rua em corte.
 */
export function ground(x: number, y: number, from?: number): number {
  const step = climb(x, y)
  let floor = height(x, y)
  if (step) floor = Math.max(floor, height(...toe(step.flight)) + step.up)
  pick.from = from ?? floor
  pick.best = -Infinity
  pick.low = Infinity
  pick.open = false
  for (const each of FLOORS) each(x, y, consider)
  if (pick.low === Infinity) return floor
  if (from === undefined && pick.open) return pick.low
  // De longe demais do terreno para subir nele, mas com um piso por baixo: é quem está em um túnel.
  if (!pick.open && (floor <= pick.from + STEP || pick.best === -Infinity)) return Math.max(floor, pick.best)
  return pick.best === -Infinity ? pick.low : pick.best
}

/** Parte que fica enterrada, no lado alto, de um prédio em ladeira. */
const BURIED = 0.7
/** Nível do térreo de um prédio e o ponto mais baixo do chão em volta dele: o que passa disso no lado baixo é porão. */
export function footing(ring: Point[]): { base: number; low: number } {
  let low = Infinity, high = -Infinity
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10))
    for (let k = 0; k < n; k++) {
      const z = height(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n)
      low = Math.min(low, z)
      high = Math.max(high, z)
    }
  })
  return { base: high - Math.min(BURIED, (high - low) / 2), low }
}
