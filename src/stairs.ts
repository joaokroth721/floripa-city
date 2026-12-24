import { type Fichas, FICHAS, type Flight } from './places/index.ts'
import type { Point } from './types.ts'

/** Escadaria da Catedral, em leque: altura, degrau e raios do patamar e da base, em metros. */
export const RISE = FICHAS.catedral.floor, { step: STEP, top: TOP, bottom: BOTTOM, reach: REACH } = FICHAS.catedral.stairs

export const flightsOf = (fichas: Fichas) => Object.values(fichas).flatMap(({ stairs, floor = 0 }) => stairs ? [{ ...stairs, floor }] : [])
const FLIGHTS = flightsOf(FICHAS)

/** Meio do pé de uma escadaria: a altura do terreno ali é o nível de onde ela sobe. */
export const toe = ({ at, out, bottom }: Flight): Point => [at[0] + out[0] * bottom, at[1] + out[1] * bottom]

/** Degrau das escadarias dos lugares neste ponto: quanto sobe a partir do pé dela, e qual é. Fora delas, null. */
export function climb(x: number, y: number, flights = FLIGHTS): { up: number; flight: Flight } | null {
  for (const flight of flights) {
    const { at, out: [ox, oy], step, top, bottom, reach, floor } = flight
    const dx = x - at[0], dy = y - at[1], out = dx * ox + dy * oy
    const side = Math.abs(dx * oy - dy * ox)
    if (out <= 0) {
      const room = flight.hall?.find(([half, from, to]) => side <= half && -out >= from && -out <= to)
      if (room) return { up: floor + (room[3] ?? 0), flight }
    }
    if (out < 0 || out > bottom) continue
    const d = Math.hypot(Math.max(0, side - reach), out)
    if (d >= bottom) continue
    const n = Math.round(floor / step)
    return { up: Math.min(n, Math.ceil(((bottom - d) / (bottom - top)) * n)) * step, flight }
  }
  return null
}

export const stairs = (x: number, y: number, flights = FLIGHTS): number => climb(x, y, flights)?.up ?? 0
