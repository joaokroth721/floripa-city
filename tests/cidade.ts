import { readdirSync, readFileSync } from 'node:fs'
import type { TileData } from '../src/tiles.ts'
import type { MapData } from '../src/types.ts'

const at = (path: string) => new URL(`../src/map/${path}`, import.meta.url)
export const read = (path: string) => JSON.parse(readFileSync(at(path), 'utf8'))
export const tiles = new Map<string, TileData>(readdirSync(at('quadras')).map((f) => [f.replace('.json', ''), read(`quadras/${f}`)]))

/** A cidade inteira como o jogo a monta, com as correções à mão: a base e todos os quadrados. */
export function wholeCity(): MapData {
  const city = read('base.json'), all = [...tiles.values()]
  const names = [...new Set(all.flatMap((t) => Object.keys(t.objetos ?? {})))]
  city.objetos = Object.fromEntries(names.map((n) => [n, all.flatMap((t) => t.objetos?.[n] ?? [])]))
  for (const [name, value] of Object.entries(all[0])) {
    if (['area', 'rim', 'objetos', 'passages', 'nearby'].includes(name)) continue
    city[name] = name === 'orla' ? Object.fromEntries(Object.keys(value).map((k) => [k, all.flatMap((t) => t.orla[k as keyof TileData['orla']])]))
      : [...(name === 'buildings' ? city.buildings : []), ...all.flatMap((t) => t[name as 'trees'])]
  }
  return city
}
