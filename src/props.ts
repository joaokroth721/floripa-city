import { Walls } from './collision.ts'
import type { ObjetoId } from './objetos/catalogo.ts'
import { inside, span } from './solid.ts'
import type { Patch } from './street.ts'
import type { MapData, Point } from './types.ts'

/** Mobiliário nas laterais do percurso, fora do caminho principal. */
export function createProps(map: MapData, street: Patch) {
  const walls = new Walls(map.buildings.map((b) => b.p)), { route } = map
  // O contorno inteiro barra as peças no vão do Mercado; os portões, nos lados curtos, também ficam livres.
  const gates = map.buildings.filter((b) => b.c).flatMap(({ p: [r] }) => r.map((a, i): [number, Point] => {
    const b = r[(i + 1) % r.length]
    return [span(a, b), [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]]
  }).sort((a, b) => a[0] - b[0]).slice(0, 2).map(([, mid]) => mid))
  const order: [ObjetoId, number][] = [['poste', 0.6], ['vaso', 0.9], ['banco', 0.9], ['poste', 0.6], ['lixeira', 0.5], ['banco', 0.9], ['vaso', 0.9]]
  // De 3,4 m do eixo para fora: os pedestres usam até 3 m de cada lado.
  const used: Point[] = map.trees.slice()
  const place = (id: ObjetoId, i: number, side: number, need: number, min: number, max: number): boolean => {
    const a = route[i], b = route[Math.min(i + 1, route.length - 1)], l = span(a, b) || 1
    const dir: Point = [((b[0] - a[0]) / l) * side, ((b[1] - a[1]) / l) * side], n: Point = [-dir[1], dir[0]]
    for (let d = max; d >= min; d -= 0.2) {
      const p: Point = [a[0] + n[0] * d, a[1] + n[1] * d]
      if (walls.sight(a[0], a[1], p[0], p[1]) < 1 || walls.clearance(p[0], p[1], need) < need) continue
      if (map.roads.some(([ring, ...holes]) => inside(p, ring) && !holes.some((h) => inside(p, h)))) continue
      if (gates.some((q) => span(p, q) < 8)) continue
      if (used.some((q) => span(p, q) < need + 1.2)) continue
      street.stand(id, p[0], p[1], dir)
      used.push(p)
      return true
    }
    return false
  }
  for (const [i, side] of [[4, 1], [19, -1]]) place('banca', i, side, 1.9, 5, 7)
  let k = 0
  for (let i = 1; i < route.length - 2; i++) for (const side of [-1, 1]) {
    if ((i + (side > 0 ? 1 : 0)) % 2) continue
    const [id, need] = order[k % order.length]
    if (place(id, i, side, need, 3.4, 4.6)) k++
  }
  // As lojas do percurso clareiam o calçadão de ponta a ponta.
  for (let i = 0; i < route.length; i += 2) street.light(route[i][0], route[i][1], 3.2, 13, 0.32, true)
}
