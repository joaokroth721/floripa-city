import type { Point } from './types.ts'

/** Escadaria da Catedral, em leque: altura, degrau e raios do patamar e da base, em metros. */
export const RISE = 2.4, STEP = 0.2, TOP = 4.6, BOTTOM = 10.6, REACH = 1
/** Frente da Catedral no mapa: meio da fachada e direção para fora. */
const FRONT: Point = [57.8, 372.5], OUT: Point = [-0.41, -0.912]

/** Altura do piso na escadaria; fora dela, zero. */
export function stairs(x: number, y: number): number {
  const dx = x - FRONT[0], dy = y - FRONT[1], out = dx * OUT[0] + dy * OUT[1]
  if (out < 0 || out > BOTTOM) return 0
  const side = Math.abs(dx * OUT[1] - dy * OUT[0]), d = Math.hypot(Math.max(0, side - REACH), out)
  if (d >= BOTTOM) return 0
  const n = Math.round(RISE / STEP)
  return Math.min(n, Math.ceil(((BOTTOM - d) / (BOTTOM - TOP)) * n)) * STEP
}
