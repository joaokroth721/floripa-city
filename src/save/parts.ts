import { CLIENTS, type Mission, TIME } from '../mission.ts'
import type { Weather } from '../weather.ts'
import { type Dict, isDict, isNumber, round } from './format.ts'
import type { Part } from './session.ts'

// Uma função por sistema. Os nomes dos campos são os do arquivo salvo: mudar um pede versão nova em format.ts.

/** Longe demais para ser um lugar de verdade, em metros. */
const FAR = 1e5
const near = (v: unknown): v is number => isNumber(v) && Math.abs(v) < FAR

/** ponte: em cima do tabuleiro, que passa por cima de outras ruas. piso: altura dele, em qualquer passagem; falta em quem está na rua e nos jogos antigos. */
export interface Stand { x: number; y: number; rumo: number; ponte: boolean; piso?: number }

/** Onde quem joga está. put confere se o lugar ainda serve; home leva ao começo. */
export const playerPart = (where: () => Stand, put: (at: Stand) => void, home: () => void): Part<Stand> => ({
  id: 'jogador',
  write() {
    const { x, y, rumo, ponte, piso } = where()
    return { x: round(x), y: round(y), rumo: round(Math.atan2(Math.sin(rumo), Math.cos(rumo)), 3), ponte, ...(piso === undefined ? {} : { piso: round(piso) }) }
  },
  check: (raw) => isDict(raw) && near(raw.x) && near(raw.y)
    ? { x: raw.x, y: raw.y, rumo: near(raw.rumo) ? raw.rumo : 0, ponte: raw.ponte === true, ...(near(raw.piso) ? { piso: raw.piso } : {}) } : null,
  apply: put,
  fresh: home,
})

const STATES = ['livre', 'entregando', 'voltando', 'feita'] as const
/** proximo: id de quem espera a entrega. resta: segundos de gelo. */
interface Progress { estado: Mission['state']; proximo?: string; resta?: number }
/** Por id de missão. outras: missões que esta versão não conhece, guardadas como vieram. */
interface Missions { recorde: number | null; entregas: Progress; outras: { recordes: Dict; andamento: Dict } }
const without = (raw: unknown, id: string): Dict => isDict(raw) ? Object.fromEntries(Object.entries(raw).filter(([key]) => key !== id)) : {}

export function missionPart(mission: Mission): Part<any> {
  let outras: Missions['outras'] = { recordes: {}, andamento: {} }
  return {
    id: 'missoes',
    write() {
      const { state, step, left, best } = mission
      const now: Progress = state === 'entregando' ? { estado: state, proximo: CLIENTS[step].id, resta: round(left) }
        : state === 'voltando' ? { estado: state, resta: round(left) } : { estado: state }
      return {
        recordes: { ...outras.recordes, ...best === null ? {} : { entregas: round(best) } },
        andamento: { ...outras.andamento, entregas: now },
      }
    },
    check(raw): Missions | null {
      if (!isDict(raw)) return null
      const best = isDict(raw.recordes) ? raw.recordes.entregas : null
      const now = isDict(raw.andamento) && isDict(raw.andamento.entregas) ? raw.andamento.entregas : {}
      const out: Missions = {
        recorde: isNumber(best) && best > 0 && best <= TIME ? best : null,
        entregas: { estado: 'livre' },
        outras: { recordes: without(raw.recordes, 'entregas'), andamento: without(raw.andamento, 'entregas') },
      }
      const estado = STATES.find((s) => s === now.estado) ?? 'livre'
      if (estado === 'livre' || estado === 'feita') out.entregas = { estado }
      else {
        const resta = isNumber(now.resta) && now.resta > 0 ? Math.min(TIME, now.resta) : null
        // Sem relógio, ou com um cliente que não existe mais, a missão volta ao começo em vez de travar.
        if (resta && (estado === 'voltando' || CLIENTS.some((c) => c.id === now.proximo))) out.entregas = { estado, resta, proximo: now.proximo as string }
      }
      return out
    },
    apply(saved: Missions) {
      const { recorde, entregas: { estado, proximo, resta } } = saved
      outras = saved.outras
      mission.best = recorde
      mission.state = estado
      mission.left = resta ?? TIME
      mission.step = estado === 'entregando' ? CLIENTS.findIndex((c) => c.id === proximo) : estado === 'voltando' ? CLIENTS.length : 0
    },
    // O recorde é de quem joga: dura entre um jogo e outro.
    fresh(saved: Missions | null) {
      outras = { recordes: saved?.outras.recordes ?? {}, andamento: {} }
      mission.cancel()
      mission.best = saved?.recorde ?? null
    },
  }
}

/** Relógio do jogo, em horas de 0 a 24. Quando o dia e a noite existirem, é só passar um a timePart. */
export interface Clock { hour(): number; set(hour: number): void; reset(): void }
interface Time { clima: ReturnType<Weather['state']> | null; hora: number | null }

export function timePart(weather: Weather, clock?: Clock): Part<any> {
  const first = weather.state()
  /** Hora de um arquivo feito com relógio, devolvida como veio enquanto não houver um. */
  let kept: number | null = null
  return {
    id: 'tempo',
    write() {
      const { raining, left, rain, wet } = weather.state(), hora = clock ? round(clock.hour(), 3) : kept
      return { clima: { chovendo: raining, resta: round(left), chuva: round(rain), molhado: round(wet) }, ...hora === null ? {} : { hora } }
    },
    check(raw): Time | null {
      if (!isDict(raw)) return null
      const c = raw.clima, hora = isNumber(raw.hora) && raw.hora >= 0 && raw.hora < 24 ? raw.hora : null
      const good = isDict(c) && typeof c.chovendo === 'boolean' && isNumber(c.resta) && isNumber(c.chuva) && isNumber(c.molhado)
      return { hora, clima: good ? { raining: c.chovendo as boolean, left: c.resta as number, rain: c.chuva as number, wet: c.molhado as number } : null }
    },
    apply({ clima, hora }: Time) {
      weather.restore(clima ?? first)
      kept = hora
      if (hora !== null) clock?.set(hora)
    },
    fresh() {
      weather.restore(first)
      kept = null
      clock?.reset()
    },
  }
}

/** passeio: já chegou à Alfândega no passeio do começo. marcador: o ponto que a pessoa marcou no mapa. */
export interface World { passeio: boolean; marcador: [number, number] | null }

export const worldPart = (get: () => World, set: (world: World) => void): Part<World> => ({
  id: 'mundo',
  write() {
    const { passeio, marcador } = get()
    return { passeio, marcador: marcador && [round(marcador[0]), round(marcador[1])] }
  },
  check(raw) {
    if (!isDict(raw)) return null
    const m = raw.marcador
    return { passeio: raw.passeio === true, marcador: Array.isArray(m) && near(m[0]) && near(m[1]) ? [m[0], m[1]] : null }
  },
  apply: set,
  fresh: () => set({ passeio: false, marcador: null }),
})
