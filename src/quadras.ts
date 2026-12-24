import type { TileData } from './tiles.ts'

// Texto cru: cada quadrado só vira objeto quando é usado. Tirar eager daqui faz cada um ser baixado à parte.
const files = import.meta.glob('./map/quadras/*.json', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const texts = new Map(Object.entries(files).map(([path, text]) => [path.split('/').pop()!.replace('.json', ''), text]))

export const tileKeys = [...texts.keys()]
export const readTile = (key: string) => JSON.parse(texts.get(key)!) as TileData
/** Troca um quadrado só nesta visita: é o editor mostrando uma correção. */
export const writeTile = (key: string, data: TileData) => { texts.set(key, JSON.stringify(data)) }
