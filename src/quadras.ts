import { carga } from './baixados.ts'
import { middle, taken } from './places/index.ts'
import { distance, type TileData } from './tiles.ts'

// Os quadrados da cidade, um arquivo por quadrado, baixados quando alguém chega perto (src/carga.ts).

const files = carga(), PLACE = 'quadra/'
export const tileKeys = files.list('quadra')
export const hasTile = (key: string) => files.has(PLACE + key)
/** Lê um quadrado que já chegou. */
export function readTile(key: string): TileData {
  const tile = JSON.parse(files.read(PLACE + key)) as TileData
  return { ...tile, buildings: tile.buildings.filter((b) => !taken(middle(b.p[0]))) }
}
/** Troca um quadrado só nesta visita: é o editor mostrando uma correção. */
export const writeTile = (key: string, data: TileData) => files.put(PLACE + key, JSON.stringify(data))
/** Pede quadrados, no lugar do que who tinha pedido antes. */
export const wishTiles = (who: string, list: { key: string; rank: number }[]) => files.wish(who, list.map(({ key, rank }) => ({ name: PLACE + key, rank })))
/** Espera os quadrados em volta de um ponto; null se já chegaram todos. */
export function bringTiles(x: number, y: number): Promise<void> | null {
  const missing = tileKeys.filter((key) => !hasTile(key) && (distance(key, x, y) < 60 || solidDistance(key, x, y) < 15))
  return missing.length ? Promise.all(missing.map((key) => files.ready(PLACE + key))).then(() => {}) : null
}
/** Distância até o que um quadrado traz, contando os prédios que passam da divisa. */
export function solidDistance(key: string, x: number, y: number): number {
  const [west, south, east, north] = files.index.bounds[key]
  return Math.hypot(Math.max(west - x, 0, x - east), Math.max(south - y, 0, y - north))
}
