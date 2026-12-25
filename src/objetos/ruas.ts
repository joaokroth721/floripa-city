import type { Patch } from '../street.ts'
import { span } from '../solid.ts'
import type { MapData, Point } from '../types.ts'
import { ficha } from './catalogo.ts'

/** Frente de um rumo do mapa (radianos a partir do norte, no sentido horário) e a direita dele. */
const ahead = (a: number): Point => [Math.sin(a), Math.cos(a)], right = (a: number): Point => [Math.cos(a), -Math.sin(a)]

/** Põe na rua todos os objetos que o mapa traz: as listas próprias de cada tipo e, em objetos, qualquer um do catálogo, pelo nome. */
export function putObjects(map: MapData, street: Patch) {
  for (const [x, y] of map.trees) street.stand('arvore', x, y)
  for (const [x, y] of map.shade) street.stand('arvoreAlta', x, y)
  for (const [x, y] of map.royal) street.stand('palmeiraImperial', x, y)
  for (const [x, y] of map.orla.palms) street.stand('palmeira', x, y)
  for (const [x, y] of map.globes) street.stand('poste', x, y)
  for (const [x, y, sea] of map.orla.lamps) street.stand('posteOrla', x, y, ahead(sea))
  for (const [x, y, sea] of map.orla.benches) street.stand('bancoOrla', x, y, right(sea))
  for (const [x, y, a] of map.tents) street.stand('tenda', x, y, ahead(a))
  for (const [x, y, a] of map.stops) street.stand('ponto', x, y, right(a))
  for (const [ring] of map.beds) ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]
    if (span(a, b) > 0.15) street.line('mureta', a, b)
  })
  for (const [id, list] of Object.entries(map.objetos ?? {})) for (const [x, y, a = 0, b = 0, ...names] of list) {
    // De um ponto a outro, ou em um ponto e com um rumo.
    if (ficha(id)?.step !== undefined) street.line(id, [x, y] as Point, [a, b] as Point)
    else street.stand(id, x as number, y as number, ahead(a as number), typeof b === 'string' ? [b, ...names as string[]] : undefined)
  }
}
