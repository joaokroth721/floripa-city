import { Walls } from '../src/collision.ts'
import { drive } from '../src/drive.ts'
import { along, type Edge, legs, rise } from '../src/network.ts'
import { footings } from '../src/overpass.ts'
import { type Passage, passages } from '../src/passages.ts'
import { slope } from '../src/relief.ts'
import { stairs } from '../src/stairs.ts'
import { type Point, within } from '../src/types.ts'
import { park } from '../src/vagas.ts'
import { read, tiles, wholeCity } from './cidade.ts'

// Caminho de carro pelas ruas do jogo e quem dirige por ele: servem aos testes e ao roteiro do navegador.

const map = wholeCity(), STEP = 2
/** Trecho curto de rua em um sentido. contra: na contramão, que dá para fazer mas ninguém escolhe. */
interface Trecho { from: string; to: string; points: Point[]; cost: number; contra: boolean }

const trechos: Trecho[] = [], saem = new Map<string, Trecho[]>()
for (const edge of read('malha.json').roads as Edge[]) for (const contra of [false, true]) {
  const flip = { ...edge, f: edge.r === 0 ? 0 : 1, r: edge.f === 0 ? 0 : 1, o: -(edge.o ?? 0) }
  if (contra && edge.f !== 0 && edge.r !== 0) continue
  for (const leg of legs([contra ? flip : edge])) {
    const parts = Math.max(1, Math.round(leg.length / 20))
    // No meio da rua o nó é o ponto do eixo, o mesmo nos dois sentidos: dá para fazer a volta ali.
    const name = (k: number) => k === 0 ? `${leg.from}` : k === parts ? `${leg.to}` : along(leg, (leg.length * k) / parts, 0).map(Math.round).join()
    for (let k = 0; k < parts; k++) {
      const points: Point[] = [], a = (leg.length * k) / parts, b = (leg.length * (k + 1)) / parts
      let livre = true
      for (let s = a; s < b; s += STEP) {
        points.push(along(leg, s, leg.edge.o ?? 0))
        if (rise(leg, s) === null && !within(map.limit, ...points.at(-1)!)) livre = false
      }
      if (!livre) continue
      const t = { from: name(k), to: name(k + 1), points, cost: (b - a) * (contra ? 4 : 1), contra }
      trechos.push(t)
      saem.set(t.from, [...saem.get(t.from) ?? [], t])
    }
  }
}

const longe = (t: Trecho, at: Point) => Math.min(...t.points.map((p) => Math.hypot(p[0] - at[0], p[1] - at[1])))
const perto = (at: Point) => trechos.filter((t) => !t.contra).reduce((a, b) => longe(a, at) <= longe(b, at) ? a : b)

/** O caminho mais curto pelas ruas, de 2 em 2 metros, sem sair do mapa; null se não houver. */
export function rota(de: Point, ate: Point): Point[] | null {
  const first = perto(de), reach = longe(perto(ate), ate) + 0.5, cost = new Map([[first, 0]]), before = new Map<Trecho, Trecho>(), open = new Set([first])
  let last: Trecho | null = null
  while (open.size && !last) {
    const now = [...open].reduce((a, b) => cost.get(a)! <= cost.get(b)! ? a : b)
    open.delete(now)
    // Chega-se pelo lado que vier primeiro.
    if (now !== first && longe(now, ate) < reach) last = now
    for (const next of saem.get(now.to) ?? []) {
      const c = cost.get(now)! + next.cost + (next.to === now.from ? 60 : 0)
      if (c >= (cost.get(next) ?? Infinity)) continue
      cost.set(next, c)
      before.set(next, now)
      open.add(next)
    }
  }
  if (!last) return null
  const all = [last]
  while (all[0] !== first) all.unshift(before.get(all[0])!)
  const points = all.flatMap((t) => t.points), near = (at: Point) => points.reduce((best, p, i) => Math.hypot(p[0] - at[0], p[1] - at[1]) < Math.hypot(points[best][0] - at[0], points[best][1] - at[1]) ? i : best, 0)
  return points.slice(near(de), near(ate) + 1)
}

/** As paredes da cidade inteira, com viadutos; chamar uma vez. */
export function paredes(): Walls {
  const walls = new Walls(map.buildings.flatMap((b) => b.c ?? [b.p])), all: Passage[] = [...tiles.values()].flatMap((t) => t.passages ?? [])
  passages.add(all)
  for (const p of all) {
    walls.barriers(p.walls)
    for (const { ring, low, high } of footings(p)) walls.pillar(ring, low, high)
  }
  return walls
}

/** O que fazer agora com o acelerador e o volante para seguir os pontos a partir do número i. calma: 1 = perto do limite dos pneus. */
export function volante(car: { x: number; y: number; heading: number; speed: number }, points: Point[], i: number, calma = 1) {
  const last = points.length - 1, away = (k: number) => Math.hypot(points[k][0] - car.x, points[k][1] - car.y), turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
  while (i < last && away(i + 1) <= away(i) + 0.01) i++
  // Retorno fechado: quem já está mais perto do que vem logo depois da curva segue dali, em vez de dar voltas.
  for (let k = Math.min(last, i + 12); k > i + 1; k--) if (away(k) < away(i)) { i = k; break }
  const way = (k: number) => { const a = points[Math.min(last - 1, k)], b = points[Math.min(last, k + 3)]; return Math.atan2(b[0] - a[0], b[1] - a[1]) }
  let top = Math.min(19 * calma, Math.sqrt(10 * Math.max(0, (last - i) * STEP - 2)) + 0.6)
  for (let k = 0; k < 30 && i + k < last; k++) top = Math.min(top, Math.sqrt(Math.min(400, (4 * calma ** 2) / Math.max(0.01, Math.abs(turn(way(i + k + 3) - way(i + k))) / (3 * STEP))) + 10 * k * STEP))
  let far = Math.min(last, i + 2 + Math.round(Math.abs(car.speed) * 0.3))
  while (far < last && away(far) < 4.5) far++
  const [x, y] = points[far], off = turn(Math.atan2(x - car.x, y - car.y) - car.heading)
  // Muito fora do rumo, devagar: senão ele dá voltas em torno do ponto.
  if (Math.abs(off) > 0.7) top = Math.min(top, 3.5)
  return { i, gas: car.speed < top - 0.4 ? 1 : car.speed > top + 0.4 ? -1 : 0, wheel: Math.max(-1, Math.min(1, off * 2.5)), chegou: away(last) < 7 && Math.abs(car.speed) < 1.4 }
}

/** Leva um táxi pelos pontos, sem trânsito. Devolve os segundos, as batidas e se foi barrado no caminho. */
export function dirigir(points: Point[], walls: Walls, calma = 1) {
  const car = park('taxi', ...points[0], Math.atan2(points[2][0] - points[0][0], points[2][1] - points[0][1]), 0), dt = 1 / 30
  let i = 0, batidas = 0, barrado = ''
  for (let t = 0; t < 600; t += dt) {
    const now = volante(car, points, i, calma), [east, north] = slope(car.x, car.y)
    if (now.chegou) return { segundos: t, batidas, barrado, fim: [car.x, car.y] as Point }
    i = now.i
    if (drive(car, now.gas, now.wheel, dt, walls, [], car.tilt ?? east * Math.sin(car.heading) + north * Math.cos(car.heading)) > 3) batidas++
    const on = passages.on(car.x, car.y, car.z)
    if (on?.k === 'pe' || (on ? passages.closed(on, car.x, car.y) : !within(map.limit, car.x, car.y)) || stairs(car.x, car.y) > 0) barrado ||= `${car.x.toFixed(0)}, ${car.y.toFixed(0)}`
  }
  return { segundos: Infinity, batidas, barrado, fim: [car.x, car.y] as Point }
}
