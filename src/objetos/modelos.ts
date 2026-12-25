import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { BULB } from '../glow.ts'
import { type P3, Solid } from '../solid.ts'
import type { Point } from '../types.ts'
import type { Draw } from './ficha.ts'

// Desenhos dos objetos de rua, conferidos com as fotos de docs/referencias-street-view; medidas aproximadas.
// x = comprimento, y = para a esquerda de quem olha na direção da peça, z = altura.

const IRON = 0x26302f, WOOD = 0x9a6238, PLANK = 0x8a6242, STONE = 0xc9c0b2, GALVANIZED = 0x9aa1a3, CONCRETE = 0xaca79e
const STEEL = 0xd6d8d6, DARK = 0x3b4045, WHITE = 0xe9ebe8, TEAL = 0x0b5d7a, BLUE = 0x2f7fc0, CLOTH = 0x2456b8
const GOODS = [0xd9573f, 0xf0e2c4, 0x3f7f8c, 0xe5ab3c, 0x8a5a86, 0x6d9a4a]
const EAST: Point = [1, 0]

/** Desenho pronto como geometria, para juntar a partes com outro acabamento. */
export const painted = (draw: Draw) => (look: number) => {
  const s = new Solid()
  draw(s, look)
  return s.geometry()
}

/** Bola irregular: folhas, flores e globos. */
function ball(s: Solid, x: number, y: number, z: number, r: number, detail: number, color: THREE.ColorRepresentation, squash = 0.8) {
  const p = new THREE.IcosahedronGeometry(r, detail).getAttribute('position')
  for (let i = 0; i < p.count; i += 3)
    s.face([0, 1, 2].map((k): P3 => [x + p.getX(i + k), y - p.getZ(i + k), z + p.getY(i + k) * squash]), color)
}
const globe = (s: Solid, x: number, y: number, z: number, detail = 1) => ball(s, x, y, z, 0.19, detail, BULB, 1)

/** Vara entre dois pontos quaisquer, de seção triangular. */
function rod(s: Solid, a: P3, b: P3, r: number, color: number) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
  const u = new THREE.Vector3(0, 0, 1).cross(d)
  if (u.lengthSq() < 1e-4) u.set(1, 0, 0)
  u.normalize()
  const v = d.clone().cross(u), at = (p: P3, k: number): P3 => {
    const t = (k * Math.PI * 2) / 3, c = Math.cos(t) * r, e = Math.sin(t) * r
    return [p[0] + u.x * c + v.x * e, p[1] + u.y * c + v.y * e, p[2] + u.z * c + v.z * e]
  }
  for (let k = 0; k < 3; k++) s.face([at(a, k), at(a, k + 1), at(b, k + 1), at(b, k)], color)
}

export const poste: Draw = (s) => {
  s.cone(0, 0, 0, 0.25, 0.2, 0.17, 8, IRON)
  s.cone(0, 0, 0.25, 0.9, 0.11, 0.07, 8, IRON)
  s.cone(0, 0, 0.9, 3.3, 0.05, 0.04, 6, IRON)
  // Quatro globos em braços curvos e um no alto, como na Felipe Schmidt.
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2, dx = Math.cos(a), dy = Math.sin(a)
    s.box(dx * 0.24, dy * 0.24, [dx, dy], 0.5, 0.05, 3.05, 3.11, IRON)
    s.cone(dx * 0.46, dy * 0.46, 3.11, 3.2, 0.05, 0.09, 6, IRON)
    globe(s, dx * 0.46, dy * 0.46, 3.36)
  }
  s.cone(0, 0, 3.3, 3.5, 0.05, 0.09, 6, IRON)
  globe(s, 0, 0, 3.68)
}
export const posteLonge: Draw = (s) => {
  s.cone(0, 0, 0, 0.9, 0.17, 0.08, 4, IRON)
  s.cone(0, 0, 0.9, 3.5, 0.05, 0.05, 3, IRON)
  for (const d of [EAST, [0, 1]] as Point[]) s.box(0, 0, d, 0.92, 0.05, 3.05, 3.14, IRON)
  for (const [x, y, z] of GLOBES) globe(s, x, y, z, 0)
}
/** Os cinco globos do poste. */
const GLOBES: P3[] = [[0.46, 0, 3.36], [0, 0.46, 3.36], [-0.46, 0, 3.36], [0, -0.46, 3.36], [0, 0, 3.68]]

/** Concreto fino, braço sobre o asfalto e a luminária na ponta. */
export const posteRua: Draw = (s) => {
  s.cone(0, 0, 0, 7.5, 0.13, 0.08, 6, 0xb3aea5)
  s.box(1, 0, EAST, 2.1, 0.07, 7.32, 7.4, 0x8f9496)
  s.box(2.1, 0, EAST, 0.7, 0.26, 7.34, 7.46, 0x7d8284)
  s.box(2.1, 0, EAST, 0.56, 0.18, 7.29, 7.34, BULB)
}
export const posteOrla: Draw = (s) => {
  s.cone(0, 0, 0, 0.5, 0.17, 0.12, 6, WHITE)
  s.cone(0, 0, 0.5, 8, 0.1, 0.065, 6, WHITE)
  s.box(0, 0, EAST, 2.6, 0.08, 7.9, 8, WHITE)
  for (const k of [-1, 1]) s.box(k * 1.3, 0, EAST, 0.62, 0.24, 7.8, 7.92, BULB)
}

export const banco: Draw = (s) => {
  for (const e of [-0.7, 0.7]) s.box(e, 0, EAST, 0.08, 0.5, 0, 0.42, IRON)
  for (const t of [-0.17, 0, 0.17]) s.box(0, t, EAST, 1.75, 0.13, 0.42, 0.47, WOOD)
  for (const z of [0.58, 0.76]) s.box(0, 0.28, EAST, 1.75, 0.05, z, z + 0.13, WOOD)
  for (const e of [-0.7, 0.7]) s.box(e, 0.24, EAST, 0.06, 0.05, 0.4, 0.9, IRON)
}
export const bancoLonge: Draw = (s) => {
  s.box(0, 0, EAST, 1.75, 0.47, 0.4, 0.47, WOOD)
  s.box(0, 0.28, EAST, 1.75, 0.05, 0.58, 0.89, WOOD)
  for (const e of [-0.7, 0.7]) s.box(e, 0, EAST, 0.08, 0.5, 0, 0.42, IRON)
}
/** O encosto fica do lado de terra. */
export const bancoOrla: Draw = (s) => {
  s.box(0, 0, EAST, 1.8, 0.45, 0.42, 0.5, PLANK)
  s.box(0, -0.25, EAST, 1.8, 0.07, 0.55, 0.95, PLANK)
  for (const k of [-0.7, 0.7]) s.box(k, 0, EAST, 0.1, 0.42, 0, 0.42, DARK)
}
/** Banco comprido das plataformas do terminal, que são um palmo mais altas que a rua. */
export const bancoTerminal: Draw = (s) => {
  s.box(0, 0, EAST, 2.2, 0.45, 0.58, 0.66, TEAL)
  for (const e of [-0.9, 0.9]) s.box(e, 0, EAST, 0.08, 0.4, 0.16, 0.58, 0x8d979c)
}

const FLOWERS = [0xd9476a, 0xf0b63a, 0xe9e2d2]
export const vaso: Draw = (s, look) => {
  s.cone(0, 0, 0, 0.55, 0.42, 0.56, 8, STONE)
  s.cone(0, 0, 0.55, 0.63, 0.61, 0.61, 8, 0xddd5c8)
  ball(s, 0, 0, 0.9, 0.5, 0, 0x55803f)
  ball(s, 0.25, 0, 1.05, 0.34, 0, 0x6d9a4a)
  for (let i = 0; i < 6; i++) ball(s, Math.cos(i + look) * 0.36, Math.sin(i + look) * 0.36, 1.05 + (i % 3) * 0.1, 0.09, 0, FLOWERS[look % 3])
}
export const vasoLonge: Draw = (s, look) => {
  s.cone(0, 0, 0, 0.6, 0.42, 0.6, 6, STONE)
  ball(s, 0, 0, 0.95, 0.52, 0, 0x5d8a43)
  for (let i = 0; i < 6; i += 2) ball(s, Math.cos(i + look) * 0.36, Math.sin(i + look) * 0.36, 1.1, 0.12, 0, FLOWERS[look % 3])
}

export const lixeira: Draw = (s) => {
  s.cone(0, 0, 0.08, 0.85, 0.2, 0.25, 9, 0x2f6d5b)
  s.cone(0, 0, 0.85, 0.92, 0.28, 0.28, 9, IRON)
}
/** Cesto de grade em cima de um pé, na frente das casas: fica fora do alcance dos cachorros. */
export const lixeiraCasa: Draw = (s, look) => {
  const color = [0x4c6b57, 0x7d8386, 0x3d4f63][look % 3]
  for (const e of [-0.28, 0.28]) s.box(e, 0, EAST, 0.05, 0.05, 0, 0.8, color)
  s.box(0, 0, EAST, 0.8, 0.42, 0.78, 0.82, color)
  // Varetas do cesto e, dentro dele, os sacos.
  for (const z of [0.95, 1.18]) for (const [x, y, d, w] of [[0, -0.21, EAST, 0.8], [0, 0.21, EAST, 0.8], [-0.4, 0, [0, 1], 0.42], [0.4, 0, [0, 1], 0.42]] as [number, number, Point, number][])
    s.box(x, y, d, w, 0.03, z, z + 0.035, color)
  for (let i = 0; i < 5; i++) for (const y of [-0.21, 0.21]) s.box(-0.4 + i * 0.2, y, EAST, 0.025, 0.025, 0.8, 1.2, color)
  if (look) ball(s, -0.16, 0, 0.98, 0.19, 0, 0x24282b, 0.9)
  if (look > 1) ball(s, 0.18, 0.02, 0.96, 0.17, 0, 0x2f5a8a, 0.9)
}
export const lixeiraCasaLonge: Draw = (s, look) => {
  const color = [0x4c6b57, 0x7d8386, 0x3d4f63][look % 3]
  for (const e of [-0.28, 0.28]) s.box(e, 0, EAST, 0.05, 0.05, 0, 0.8, color)
  s.box(0, 0, EAST, 0.8, 0.42, 0.78, 0.86, color)
  s.box(0, 0, EAST, 0.8, 0.42, 1.14, 1.2, color)
}

/** Banca de rua com toldo, sem marca nem títulos de verdade. */
export const banca: Draw = (s) => {
  s.box(0, 0, EAST, 2.6, 1.7, 0, 2.35, 0x2f6d5b)
  s.box(0, 0, EAST, 3, 2.1, 2.35, 2.5, 0xe9dfca)
  for (const side of [-1, 1]) {
    s.box(0, side * 0.86, EAST, 2.2, 0.06, 0.9, 2.1, 0x3a2b22)
    for (let r = 0; r < 3; r++) for (let i = 0; i < 7; i++)
      s.box(-0.93 + i * 0.31, side * 0.91, EAST, 0.24, 0.03, 0.96 + r * 0.38, 1.27 + r * 0.38, GOODS[(i * 3 + r * 2) % 5])
    const e: P3[] = [1.4, -1.4].map((a): P3 => [a * side, side * 0.86, 2.3]), o = e.map(([a, b]): P3 => [a, b + side * 0.8, 1.98])
    const front: P3[] = [o[0], o[1], e[1], e[0]]
    s.face(front, 0xd9a13a)
    s.face([...front].reverse(), 0x9a6a2a)
  }
}
export const bancaLonge: Draw = (s) => {
  s.box(0, 0, EAST, 2.6, 1.8, 0, 2.35, 0x2f6d5b)
  s.box(0, 0, EAST, 3, 2.1, 2.35, 2.5, 0xe9dfca)
  for (const side of [-1, 1]) {
    s.box(0, side * 0.9, EAST, 2.2, 0.06, 0.9, 2.0, 0x9a6a50)
    s.box(0, side * 1.2, EAST, 2.8, 0.7, 2.05, 2.2, 0xd9a13a)
  }
}

/** Tenda azul de feirante, com mesa e mercadorias. */
export const tenda: Draw = (s, look) => {
  const ring: Point[] = [[-1.4, 1.4], [-1.4, -1.4], [1.4, -1.4], [1.4, 1.4]]
  ring.forEach(([i, j], k) => {
    const [m, n] = ring[(k + 1) % 4]
    s.box(i, j, EAST, 0.06, 0.06, 0, 2.2, STEEL)
    // Aba e pano, com avesso para quem está embaixo.
    for (const quad of [[[i, j, 1.95], [m, n, 1.95], [m, n, 2.25], [i, j, 2.25]], [[i, j, 2.25], [m, n, 2.25], [0, 0, 3]]] as P3[][]) {
      s.face(quad, CLOTH)
      s.face([...quad].reverse(), 0x1c4694)
    }
  })
  s.box(0, 0, EAST, 2.3, 1.5, 0.05, 0.8, look % 3 ? 0xf1eee6 : CLOTH)
  for (let i = -2; i <= 2; i++) for (const j of [-0.45, 0.1, 0.5])
    s.box(i * 0.44, -j, EAST, 0.3, 0.28, 0.8, 0.92 + ((i + look + 3) % 3) * 0.09, GOODS[(i * 5 + look + Math.round(j * 9) + 20) % 6])
}

/** Abrigo de ônibus; a rua fica do lado y. */
export const ponto: Draw = (s) => {
  s.box(0, 0, EAST, 3.8, 1.5, 2.45, 2.55, TEAL)
  s.box(0, -0.65, EAST, 3.5, 0.06, 0.35, 2.2, 0x9fb7bf)
  for (const k of [-1.7, 1.7]) s.box(k, -0.65, EAST, 0.09, 0.09, 0, 2.45, 0x8d979c)
  s.box(0, -0.3, EAST, 2.6, 0.4, 0.42, 0.5, PLANK)
}

/** Folhas em arco: três segmentos que caem para fora. */
const palm = (royal: boolean, far = false): Draw => (s, look) => {
  const LEAF = [0x5f8e4c, 0x6f9c50, 0x54803f], tall = royal ? 10.4 : 7.6, lean = royal ? 0.1 : [0.55, 0.95][look % 2], around = 11, rings = far ? 3 : 8
  for (let i = 0; i < rings; i++) {
    const [t, u] = [i / rings, (i + 1) / rings], thick = (royal ? 0.28 : 0.2) - t * 0.08
    s.cone((lean * (t * t + u * u)) / 2, 0, tall * t, tall * u + 0.05, thick, thick - (far ? 0.02 : royal ? 0.005 : 0.01), far ? 4 : 6, royal ? 0xc3bcae : 0x8d7458)
  }
  // Na imperial, o palmito verde fica entre o tronco e as folhas.
  if (royal) s.cone(lean, 0, tall - 1.1, tall + 0.2, 0.2, 0.12, far ? 4 : 6, 0x7fa350)
  for (let i = 0; i < around; i++) {
    const a = (i * Math.PI * 2) / around, dx = Math.cos(a), dy = Math.sin(a), low = i % 2 ? 0.7 : 0, color = LEAF[(look + i) % 3]
    const line: Point[] = [[0, tall], [1.2, tall + 0.7 - low * 0.6], [2.4, tall + 0.3 - low], [3.2, tall - 0.9 - low]], wide = [0.12, 0.34, 0.28, 0.03]
    // De longe, dois segmentos por folha.
    for (const [k, m] of far ? [[0, 2], [2, 3]] : [[0, 1], [1, 2], [2, 3]]) {
      const [r0, h0] = line[k], [r1, h1] = line[m], [w0, w1] = [wide[k] + (far && !k ? 0.1 : 0), wide[m]]
      const p = (r: number, w: number, h: number): P3 => [lean + dx * r - dy * w, dy * r + dx * w, h]
      const leaf = [p(r0, -w0, h0), p(r0, w0, h0), p(r1, w1, h1), p(r1, -w1, h1)]
      s.face(leaf, color)
      s.face(leaf.reverse(), color)
    }
  }
}
export const palmeira = palm(false), palmeiraImperial = palm(true), palmeiraLonge = palm(false, true), palmeiraImperialLonge = palm(true, true)

/** Pedra em volta dos canteiros; o módulo tem 4 m. */
export const mureta: Draw = (s) => s.box(0, 0, EAST, 4.06, 0.28, -0.05, 0.3, 0xa99c86)
/** Guarda-corpo de postes azuis do Trapiche; o módulo vai de um poste ao outro. */
export const guardaCorpo: Draw = (s) => {
  for (const h of [0.35, 0.72, 1.1]) s.box(0, 0, EAST, 2.2, 0.06, h, h + 0.06, STEEL)
  for (const e of [-1.1, 1.1]) s.box(e, 0, EAST, 0.16, 0.16, 0.1, 1.24, BLUE)
}

/** Poste de esquina com as duas placas azuis; o texto entra por cima, em letreiro. */
export const placa: Draw = (s) => {
  s.cone(0, 0, 0, 3.02, 0.04, 0.04, 6, GALVANIZED)
  s.box(BLADE.off, 0, EAST, BLADE.long, 0.03, 2.72, 2.96, 0x1f4f9a)
  s.box(0, BLADE.off, [0, 1], BLADE.long, 0.03, 2.42, 2.66, 0x1f4f9a)
}
const BLADE = { long: 1.15, off: 0.6 }
/** Os quatro lados escritos: os da primeira rua com u de 0 a 1, os da segunda com u de 2 a 3. */
export function placaTexto(): THREE.BufferGeometry {
  const s = new Solid(), { long, off } = BLADE, a = off - long / 2 + 0.03, b = off + long / 2 - 0.03, out = 0.019
  const quad = (first: boolean, side: number) => {
    const [z0, z1] = first ? [2.735, 2.945] : [2.435, 2.645], u = first ? 0 : 2
    const [from, to] = (first ? side < 0 : side > 0) ? [a, b] : [b, a]
    const at = (t: number, z: number): P3 => first ? [t, side * out, z] : [side * out, t, z]
    s.face([at(from, z0), at(to, z0), at(to, z1), at(from, z1)], 0xffffff, [[u, 0], [u + 1, 0], [u + 1, 1], [u, 1]])
  }
  for (const first of [true, false]) for (const side of [-1, 1]) quad(first, side)
  return s.geometry()
}

/** Focos do semáforo, o do braço e o da coluna, vistos por quem vem de frente (x cresce na direção de quem dirige). */
export const semaforo: Draw = (s) => {
  const post = 0x4a5052, box = 0x1d2021
  s.cone(0, 0, 0, 5.7, 0.1, 0.07, 8, post)
  s.box(0, 1.9, [0, 1], 3.9, 0.09, 5.45, 5.55, post)
  for (const [y, z] of [[3.5, 4.72], [0.28, 2.75]]) {
    s.box(0.02, y, EAST, 0.2, 0.34, z, z + 1, box)
    s.box(-0.09, y, EAST, 0.02, 0.5, z - 0.06, z + 1.06, box)
    ;[0x2c5a3c, 0xffc23a, 0x6d2420].forEach((color, i) => {
      const lit = new THREE.Color(color)
      if (i === 1) lit.multiplyScalar(1.6)
      const h = z + 0.19 + i * 0.31, at = (k: number): P3 => [-0.108, y - Math.cos((k * Math.PI) / 4) * 0.11, h + Math.sin((k * Math.PI) / 4) * 0.11]
      s.face([0, 1, 2, 3, 4, 5, 6, 7].map(at), lit)
      s.box(-0.17, y, EAST, 0.16, 0.25, h + 0.11, h + 0.13, box)
    })
  }
}

/** Alturas dos fios no poste: três de força na cruzeta, dois de luz e os feixes de telefone. x = para dentro da rua. */
export const WIRES: [number, number, number][] = [[-0.75, 8.78, 0.018], [0.05, 8.78, 0.018], [0.75, 8.78, 0.018], [0.14, 7.35, 0.022], [0.16, 6.05, 0.05], [0.16, 5.7, 0.035]]
/** Poste de concreto; a rua fica do lado x. */
export const posteFiacao: Draw = (s, look) => {
  s.cone(0, 0, 0, 9, 0.17, 0.1, 8, CONCRETE)
  s.box(0, 0.12, EAST, 1.7, 0.1, 8.5, 8.62, 0x6d5d4b)
  for (const [x, z] of WIRES) if (z > 8) s.cone(x, 0.12, 8.62, 8.78, 0.05, 0.03, 5, 0xe9e4d8)
  s.box(0.12, 0, [0, 1], 0.5, 0.05, 5.6, 6.2, 0x4b4f50)
  // Braço da luminária.
  rod(s, [0.08, 0, 6.7], [1.7, 0, 7.45], 0.035, GALVANIZED)
  s.box(1.95, 0, EAST, 0.62, 0.24, 7.42, 7.54, 0x8b9294)
  s.box(1.98, 0, EAST, 0.46, 0.18, 7.39, 7.42, BULB)
  if (look === 0) { // transformador
    s.cone(-0.42, 0, 6.6, 7.55, 0.27, 0.27, 9, 0x8f9694)
    s.box(-0.2, 0, EAST, 0.3, 0.12, 6.9, 7.0, 0x4b4f50)
    for (const y of [-0.12, 0.12]) s.cone(-0.42, y, 7.55, 7.75, 0.04, 0.03, 5, 0x7a4a34)
  }
}
export const posteFiacaoLonge: Draw = (s) => {
  s.cone(0, 0, 0, 9, 0.17, 0.1, 4, CONCRETE)
  s.box(0, 0.12, EAST, 1.7, 0.1, 8.5, 8.7, 0x6d5d4b)
  s.box(0.9, 0, EAST, 1.7, 0.06, 7.1, 7.18, GALVANIZED)
  s.box(1.95, 0, EAST, 0.62, 0.24, 7.4, 7.54, BULB)
}
/** Fios de um poste ao outro, com um metro de comprimento para esticar; a barriga desce no meio. */
const span = (N: number): Draw => (s) => {
  // A direção do vão é x; a rua fica do lado -y (é onde sai o braço do poste).
  for (const [side, z, r] of WIRES) {
    const drop = z > 8 ? 0.35 : z > 7 ? 0.42 : 0.62
    const at = (i: number): [number, number] => [i / N - 0.5, z - drop * (1 - (2 * i / N - 1) ** 2)]
    for (let i = 0; i < N; i++) {
      const [[x0, z0], [x1, z1]] = [at(i), at(i + 1)]
      const ring = [[0, r], [-r, -r / 2], [r, -r / 2]]
      ring.forEach(([y, h], k) => {
        const [y1, h1] = ring[(k + 1) % 3]
        s.face([[x0, y - side, z0 + h], [x0, y1 - side, z0 + h1], [x1, y1 - side, z1 + h1], [x1, y - side, z1 + h]], 0x17191b)
      })
    }
  }
}

export const fios = span(6), fiosLonge = span(3)

/** Orelhão: concha de fibra em cima de um poste, aberta para o lado x. */
export const orelhao: Draw = (s, look) => {
  const shell = [0x2b62b0, 0xe07b28][look % 2], inner = 0xe8e6df, R = 0.46, rows = 5, cols = 10
  s.cone(-0.3, 0, 0, 2.05, 0.05, 0.05, 6, GALVANIZED)
  const at = (i: number, j: number, k: number): P3 => {
    // j percorre a volta, deixando a boca aberta; i sobe da borda ao alto.
    const a = 0.95 + ((2 * Math.PI - 1.9) * j) / cols, t = i / rows, up = t < 0.5 ? t * 2 * 0.62 : 0.62 + Math.sin((t - 0.5) * Math.PI) * 0.36
    const r = (t < 0.5 ? 1 : Math.cos((t - 0.5) * Math.PI)) * R * k
    return [Math.cos(a) * r, Math.sin(a) * r, 1.12 + up * (k < 1 ? 0.98 : 1)]
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const quad = (k: number) => [at(i, j, k), at(i, j + 1, k), at(i + 1, j + 1, k), at(i + 1, j, k)]
    s.face(quad(1), shell)
    s.face(quad(0.95).reverse(), inner)
  }
  // Aparelho, com teclado e fone.
  s.box(-0.24, 0, EAST, 0.16, 0.26, 1.18, 1.62, 0x2a4f86)
  s.box(-0.155, 0.03, EAST, 0.02, 0.12, 1.26, 1.42, 0xc9ccd0)
  s.box(-0.14, -0.09, EAST, 0.06, 0.05, 1.3, 1.55, 0x1c1f22)
}
export const orelhaoLonge: Draw = (s, look) => {
  s.cone(-0.3, 0, 0, 1.2, 0.05, 0.05, 4, GALVANIZED)
  s.cone(-0.04, 0, 1.12, 1.75, 0.45, 0.45, 7, [0x2b62b0, 0xe07b28][look % 2])
  s.cone(-0.04, 0, 1.75, 2.1, 0.45, 0.1, 7, [0x2b62b0, 0xe07b28][look % 2])
}

/** Aros em U; de longe, só eles. */
export const bicicletarioLonge: Draw = (s) => {
  for (let i = 0; i < 4; i++) {
    const x = -1.2 + i * 0.8
    for (const y of [-0.35, 0.35]) s.box(x, y, EAST, 0.05, 0.05, 0, 0.8, STEEL)
    s.box(x, 0, [0, 1], 0.75, 0.05, 0.78, 0.83, STEEL)
  }
}
/** Com até três bicicletas presas. */
export const bicicletario: Draw = (s, look) => {
  bicicletarioLonge(s, look)
  for (let k = 0; k < look + 1; k++) bike(s, -1.08 + k * 0.8 + (k % 2) * 0.8, [0xb8322a, 0x2f6f9c, 0x3c3f42, 0xd9a02a][(k + look) % 4], k % 2 ? -1 : 1)
}
/** Bicicleta parada, atravessada: a roda da frente fica do lado y vezes way. */
function bike(s: Solid, x: number, color: number, way: number) {
  const at = (y: number, z: number): P3 => [x, y * way, z], R = 0.33
  for (const y of [-0.52, 0.52]) for (let i = 0; i < 12; i++) {
    const p = (k: number) => at(y + Math.cos((k * Math.PI) / 6) * R, R + Math.sin((k * Math.PI) / 6) * R)
    rod(s, p(i), p(i + 1), 0.022, 0x1d1f20)
    if (i % 3 === 0) rod(s, at(y, R), p(i), 0.006, 0xb9bdbf)
  }
  const crank = at(-0.08, 0.3), seat = at(-0.2, 0.8), head = at(0.36, 0.78)
  for (const [a, b] of [[crank, seat], [seat, head], [crank, head], [at(-0.52, R), crank], [at(-0.52, R), at(-0.17, 0.72)], [head, at(0.52, R)]] as [P3, P3][]) rod(s, a, b, 0.02, color)
  rod(s, head, at(0.33, 0.98), 0.016, GALVANIZED)
  s.box(x, 0.33 * way, EAST, 0.5, 0.03, 0.97, 1, 0x1d1f20)
  s.box(x, -0.22 * way, EAST, 0.13, 0.26, 0.8, 0.86, 0x1d1f20)
}

/** Tufo de folhas irregular: escuro embaixo e por dentro, claro no alto. */
function tuft(r: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, 1)
  const p = g.getAttribute('position'), v = new THREE.Vector3(), color: number[] = []
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    const bump = 1 + 0.16 * Math.sin(v.x * 4.1 + x * 9) * Math.sin(v.y * 3.7 + z * 7) + 0.12 * Math.sin(v.z * 5.3 + y)
    v.multiplyScalar(bump)
    v.y *= 0.78
    p.setXYZ(i, v.x + x, v.y + y, v.z + z)
    const lit = THREE.MathUtils.smoothstep(v.y + y, 2.6, 5.8), inner = 0.55 + 0.7 * lit
    color.push(inner * (0.92 + 0.2 * lit), inner, inner * 0.8)
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  g.deleteAttribute('uv')
  g.computeVertexNormals()
  return g
}
/** Tronco com três galhos abertos até a copa. */
export function tronco(): THREE.BufferGeometry {
  const wood = new Solid(), bark = 0x7a6350
  wood.cone(0, 0, 0, 0.35, 0.34, 0.2, 7, bark)
  wood.cone(0, 0, 0.35, 2.6, 0.2, 0.13, 7, bark)
  for (const [dx, dy] of [[0.9, -0.3], [-0.8, 0.5], [0.1, 0.8]]) for (const s of [0, 1]) {
    const w = 0.09, side: Point = s ? [-w, w] : [w, w]
    wood.face([[-side[0], -side[1], 2.3], [side[0], side[1], 2.3], [dx + side[0] / 2, dy + side[1] / 2, 3.9], [dx - side[0] / 2, dy - side[1] / 2, 3.9]], bark)
  }
  return wood.geometry()
}
export const copa = () => mergeGeometries([tuft(1.75, 0, 4.9, 0), tuft(1.35, 1.35, 4.1, 0.5), tuft(1.3, -1.1, 4.2, -0.8)])
/** De longe a copa é um tufo só. */
export const copaLonge = () => tuft(2.3, 0, 4.7, 0)
