import * as THREE from 'three'
import net from './map/malha.json' with { type: 'json' }
import { BULB, paintMaterial } from './glow.ts'
import { once } from './shared.ts'
import { chunks } from './chunks.ts'
import { drape } from './drape.ts'
import { lamp } from './props.ts'
import type { Ficha } from './places/ficha.ts'
import { FICHAS, spot } from './places/index.ts'
import { palm } from './seafront.ts'
import { type Contact, type P3, Solid } from './solid.ts'
import type { Patch } from './street.ts'
import type { Edge } from './network.ts'
import { STANDS } from './bikes.ts'
import { byTile, postsOf } from './postes.ts'
import { seam, type TileData } from './tiles.ts'
import type { MapData, Point } from './types.ts'

const CLOTH = 0x2456b8, GOODS = [0xd9573f, 0xf0e2c4, 0x3f7f8c, 0xe5ab3c, 0x8a5a86, 0x6d9a4a]

/** Tenda azul de feirante, com mesa e mercadorias. */
function tent(s: Solid, x: number, y: number, a: number, id: number) {
  const f: Point = [Math.sin(a), Math.cos(a)], r: Point = [f[1], -f[0]]
  const at = (i: number, j: number, h: number): P3 => [x + f[0] * i + r[0] * j, y + f[1] * i + r[1] * j, h]
  const ring: Point[] = [[-1.4, -1.4], [-1.4, 1.4], [1.4, 1.4], [1.4, -1.4]]
  ring.forEach(([i, j], k) => {
    const [m, n] = ring[(k + 1) % 4], p = at(i, j, 0)
    s.box(p[0], p[1], f, 0.06, 0.06, 0, 2.2, 0xd6d8d6)
    // Aba e pano, com avesso para quem está embaixo.
    for (const quad of [[at(i, j, 1.95), at(m, n, 1.95), at(m, n, 2.25), at(i, j, 2.25)], [at(i, j, 2.25), at(m, n, 2.25), at(0, 0, 3)]]) {
      s.face(quad, CLOTH)
      s.face([...quad].reverse(), 0x1c4694)
    }
  })
  s.box(x, y, f, 2.3, 1.5, 0.05, 0.8, id % 3 ? 0xf1eee6 : CLOTH)
  for (let i = -2; i <= 2; i++) for (const j of [-0.45, 0.1, 0.5]) {
    const p = at(i * 0.44, j, 0)
    s.box(p[0], p[1], f, 0.3, 0.28, 0.8, 0.92 + ((i + id + 3) % 3) * 0.09, GOODS[(i * 5 + id + Math.round(j * 9) + 20) % 6])
  }
}

/** Barco de passeio de dois cascos, atracado no Trapiche. */
function catamaran(s: Solid, x: number, y: number, dir: Point) {
  const side: Point = [-dir[1], dir[0]], white = 0xf1f3f2
  const at = (i: number, j: number): Point => [x + dir[0] * i + side[0] * j, y + dir[1] * i + side[1] * j]
  for (const k of [-2.6, 2.6]) {
    s.box(...at(0, k), dir, 19, 1.9, -2.2, 0.7, white)
    const [a, b, c] = [at(9.5, k - 0.95), at(9.5, k + 0.95), at(12, k)]
    for (const [p, q] of [[a, c], [c, b]]) s.face([[...p, -2.2], [...q, -1.2], [...q, 0.7], [...p, 0.7]], white)
    s.face([[...a, 0.7], [...c, 0.7], [...b, 0.7]], white)
  }
  s.box(...at(-0.5, 0), dir, 17, 6.8, 0.5, 0.9, white)
  s.box(...at(-1, 0), dir, 13, 6, 0.9, 3, 0x2f6f78)
  s.box(...at(-1, 0), dir, 13.6, 6.6, 3, 3.2, white)
  s.box(...at(1.5, 0), dir, 4, 3.4, 3.2, 5, 0x2f6f78)
  s.box(...at(0.5, 0), dir, 8, 5, 5, 5.15, white)
  for (let i = -7; i <= 5; i += 1.5) for (const k of [-3.2, 3.2]) s.box(...at(i, k), dir, 0.06, 0.06, 3.2, 4.2, 0xd6d8d6)
  for (const k of [-3.2, 3.2]) s.box(...at(-1, k), dir, 13, 0.06, 4.15, 4.22, 0xd6d8d6)
}

/** Poste de rua: concreto fino, braço sobre o asfalto e a luminária na ponta. */
const pole = (s: Solid) => {
  s.cone(0, 0, 0, 7.5, 0.13, 0.08, 6, 0xb3aea5)
  s.box(1, 0, [1, 0], 2.1, 0.07, 7.32, 7.4, 0x8f9496)
  s.box(2.1, 0, [1, 0], 0.7, 0.26, 7.34, 7.46, 0x7d8284)
  s.box(2.1, 0, [1, 0], 0.56, 0.18, 7.29, 7.34, BULB)
}

/** Diante de uma escadaria a vista fica livre: ali quem ilumina é o próprio monumento. */
const open = (Object.values(FICHAS) as Ficha[]).flatMap(({ stairs }): [Point, number][] => stairs ? [[stairs.at, 70]] : []).concat(STANDS.map(({ at, bikes }): [Point, number] => [at, bikes * 0.5 + 1.5]))

/** Iluminação pública de um quadrado; posição em src/postes.ts. */
export function createPosts(key: string, data: TileData, route: Point[], street: Patch) {
  const at = once('malha por quadrado', () => ({ roads: byTile(net.roads as Edge[]), walks: byTile(net.paths as Edge[]) }))
  const posts = postsOf(key, data, at.roads.get(key) ?? [], at.walks.get(key) ?? [], route, open)
  for (const { at: [x, y], to } of posts.street) street.stand('posteRua', x, y, to, pole)
  // Rua estreita demais para um poste: a claridade das janelas e portas.
  for (const [x, y] of posts.tight) street.light(x, y, 4.5, 20, 0.45, true)
  for (const { at: [x, y], to } of posts.walk) street.stand('poste', x, y, to, (s) => lamp(s, 0, 0, [1, 0], 0))
}

/** O que as fotos mostram na rua: tendas, palmeiras-imperiais, postes de globo, canteiros e o barco. */
export function createStreetLife(map: MapData, scene: THREE.Object3D, contact: Contact, street: Patch): THREE.Group {
  const s = new Solid()
  map.tents.forEach(([x, y, a], i) => { tent(s, x, y, a, i); contact.spot(x, y, 2.2, 0.4) })
  map.royal.forEach(([x, y], i) => { palm(s, x, y, i * 5, true); contact.spot(x, y, 0.9, 0.45); street.post(x, y, 0.3) })
  for (const [x, y] of map.globes) street.stand('poste', x, y, [1, 0], (own) => lamp(own, 0, 0, [1, 0], 0))
  // Mureta de pedra em volta dos canteiros.
  for (const [ring] of map.beds) ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], length = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (length <= 0.15) return
    street.block((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, [(b[0] - a[0]) / length, (b[1] - a[1]) / length], length + 0.12, 0.28, 0.3)
    s.box((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, [(b[0] - a[0]) / length, (b[1] - a[1]) / length], length + 0.12, 0.28, 0, 0.3, 0xa99c86)
  })
  // Faixa branca nas bordas da ciclovia.
  for (const rings of map.cycle) for (const ring of rings) ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], length = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (length < 0.2 || seam(a, b)) return
    const n: Point = [(-(b[1] - a[1]) / length) * 0.16, ((b[0] - a[0]) / length) * 0.16]
    s.face([[a[0], a[1], 0.118], [b[0], b[1], 0.118], [b[0] + n[0], b[1] + n[1], 0.118], [a[0] + n[0], a[1] + n[1], 0.118]], 0xf1eee6)
  })
  if (map.pier.length) {
    const { at, facing } = spot('trapiche', 'atracadouro')
    catamaran(s, ...at, [Math.sin(facing), Math.cos(facing)])
  }
  const mesh = new THREE.Mesh(drape(s.geometry()), once('pintura', paintMaterial))
  mesh.castShadow = mesh.receiveShadow = true
  const group = chunks(mesh, 90, 420)
  scene.add(group)
  return group
}
