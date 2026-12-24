import { type Fichas, FICHAS } from './places/index.ts'

/** Escadaria da Catedral, em leque: altura, degrau e raios do patamar e da base, em metros. */
export const RISE = FICHAS.catedral.floor, { step: STEP, top: TOP, bottom: BOTTOM, reach: REACH } = FICHAS.catedral.stairs

export const flightsOf = (fichas: Fichas) => Object.values(fichas).flatMap(({ stairs, floor = 0 }) => stairs ? [{ ...stairs, floor }] : [])
const FLIGHTS = flightsOf(FICHAS)

/** Altura do piso nas escadarias dos lugares; fora delas, zero. */
export function stairs(x: number, y: number, flights = FLIGHTS): number {
  for (const { at, out: [ox, oy], step, top, bottom, reach, floor } of flights) {
    const dx = x - at[0], dy = y - at[1], out = dx * ox + dy * oy
    if (out < 0 || out > bottom) continue
    const side = Math.abs(dx * oy - dy * ox), d = Math.hypot(Math.max(0, side - reach), out)
    if (d >= bottom) continue
    const n = Math.round(floor / step)
    return Math.min(n, Math.ceil(((bottom - d) / (bottom - top)) * n)) * step
  }
  return 0
}
