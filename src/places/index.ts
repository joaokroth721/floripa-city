import { type Building, type MapData, type Point, within } from '../types.ts'
import type { Ficha, Spot } from './ficha.ts'
import { FICHAS } from './fichas.ts'

// Consultas às fichas, sem nada de desenho: servem aos testes e a qualquer parte do jogo.

export type { Ficha, Flight, Spot } from './ficha.ts'
export { FICHAS }
export type Fichas = Record<string, Ficha>
export type PlaceId = keyof typeof FICHAS
export type SpotName<K extends PlaceId> = (typeof FICHAS)[K] extends { spots: infer S } ? keyof S & string : never

/** Ficha já encaixada no mapa. */
export interface Place extends Ficha { id: string; at: Point; building: Building | null }

/** Ponto de encontro de um lugar. Id ou nome errado nem compila. */
export const spot = <K extends PlaceId>(id: K, name: SpotName<K>): Spot => (FICHAS[id] as Ficha).spots![name]

/** Meio do retângulo que contém o contorno. */
export function middle(ring: Point[]): Point {
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1])
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
}

/** Mapa com os prédios que as próprias fichas trazem. */
export function furnish<M extends Pick<MapData, 'buildings'>>(map: M, fichas: Fichas = FICHAS): M {
  const own = Object.values(fichas).flatMap(({ name, plot }): Building[] => plot ? [{ ...plot, k: 1, n: name }] : [])
  return own.length ? { ...map, buildings: [...map.buildings, ...own] } : map
}

/** Encaixa as fichas no mapa, na ordem delas. */
export function locate(map: Pick<MapData, 'buildings'>, fichas: Fichas = FICHAS): Place[] {
  return Object.entries(fichas).map(([id, ficha]) => {
    const building = map.buildings.find((b) => b.n === ficha.name) ?? (ficha.plot ? { ...ficha.plot, k: 1, n: ficha.name } : null), at = ficha.at ?? (building && middle(building.p[0]))
    if (!at) throw new Error(`Lugar ${id}: nenhum prédio chamado "${ficha.name}" no mapa; a ficha precisa de at ou plot`)
    return { ...ficha, id, at, building }
  })
}

/** O prédio comum com meio neste ponto deu lugar ao prédio de uma ficha? */
export const taken = ([x, y]: Point, fichas: Fichas = FICHAS) => Object.values(fichas).some(({ plot }) => !!plot && within(plot.p[0], x, y))

/** Altura do letreiro, ou null se o lugar não tiver. */
export const signOf = ({ sign, building }: Place): number | null => sign === false ? null : sign ?? (building && building.h + 9)

/** Contornos em que não chove. */
export const roofs = (places: Place[]): Point[][] => places.flatMap(({ cover, building }) => cover === true ? building ? [building.p[0]] : [] : cover ? [cover] : [])

/** Troncos e outros corpos redondos. */
export const trunks = (places: Place[]) => places.flatMap(({ at, trunk }) => trunk ? [{ at, r: trunk }] : [])

/** Distância até o lugar mais próximo com este som; sem nenhum, Infinity. */
export const earshot = (places: Place[], sound: Ficha['sound'], x: number, y: number) =>
  Math.min(...places.filter((p) => p.sound === sound).map(({ at }) => Math.hypot(x - at[0], y - at[1])))
