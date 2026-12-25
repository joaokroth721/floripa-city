import type { Passage } from './passages.ts'
import type { MapData, Point } from './types.ts'

/** Lado de cada quadrado da cidade, em metros; igual a SIZE em tools/cut_map.py. */
export const SIZE = 240

/** Um quadrado tem o mesmo formato do mapa inteiro, só com o que está nele. rim: vizinhos de parede de fora. */
export type TileData = Omit<MapData, 'area' | 'bounds' | 'limit' | 'route' | 'fig' | 'streets' | 'places' | 'coast' | 'pier'>
  & { area: MapData['area'][]; rim: MapData['buildings']; passages?: Passage[]; /** Postes que já iluminam logo depois da divisa: x, y e a que distância outro pode ficar. */ nearby?: number[][] }

/** Ponto em volta do qual a cidade precisa estar pronta. */
export interface Focus { x: number; y: number; reach: number }

/** Caixa no mapa: oeste, sul, leste, norte. */
export type Box = [number, number, number, number]

export const tileAt = (x: number, y: number) => `${Math.floor(x / SIZE)}_${Math.floor(y / SIZE)}`
export const corner = (key: string): Point => key.split('_').map((v) => Number(v) * SIZE) as Point

/** Distância de um ponto até a borda do quadrado; dentro dele, zero. side: lado, para os blocos de quadrados. */
export function distance(key: string, x: number, y: number, side = SIZE): number {
  const [west, south] = key.split('_').map((v) => Number(v) * side)
  return Math.hypot(Math.max(west - x, 0, x - west - side), Math.max(south - y, 0, y - south - side))
}

/** Quadrados por lado em cada bloco da versão leve e do vulto. */
export const LEAN = 3, SHADE = 12
/** Bloco de span x span quadrados em que um quadrado está. */
export const group = (key: string, span: number) => key.split('_').map((v) => Math.floor(Number(v) / span)).join('_')

/** Quadrados que precisam estar à mão antes do primeiro quadro: em volta do começo do percurso. */
export const essential = (keys: string[], start: Point) => keys.filter((key) => distance(key, ...start) < 100)

/** Sobra além do alcance antes de soltar um quadrado: quem anda na divisa não o monta e desmonta sem parar. */
export const SLACK = 90

/** O que montar, na ordem, e o que soltar. Os primeiros pontos têm preferência. */
export function plan(keys: Iterable<string>, held: (key: string) => boolean, focus: Focus[]): { load: string[]; drop: string[] } {
  const load: { key: string; rank: number }[] = [], drop: string[] = []
  for (const key of keys) {
    let rank = Infinity, close = false
    focus.forEach(({ x, y, reach }, i) => {
      const d = distance(key, x, y)
      if (d <= reach) rank = Math.min(rank, i * 1e4 + d)
      if (d <= reach + SLACK) close = true
    })
    if (held(key)) { if (!close) drop.push(key) }
    else if (rank < Infinity) load.push({ key, rank })
  }
  return { load: load.sort((a, b) => a.rank - b.rank).map((v) => v.key), drop }
}

/** A aresta está na divisa entre quadrados? Ela vem do corte, não existe na rua. */
export const seam = (a: Point, b: Point) => [0, 1].some((k) => a[k] === b[k] && a[k] % SIZE === 0)
