import * as THREE from 'three'
import { chunks } from './chunks.ts'
import { arch, facing, Kit, PAINT, slab } from './landmarks.ts'
import type { Edge } from './network.ts'
import { type Figure, standing } from './pessoas/elenco.ts'
import type { Patch } from './street.ts'
import type { Building, Point } from './types.ts'
import { bulbs, daylit, follows } from './glow.ts'
import { falas, texto } from './textos/index.ts'

/**
 * As duas alas do Mercado por dentro, pelas fotos 06 a 17 de docs/referencias-street-view/03-mercado-publico: corredor no
 * meio, bancas dos dois lados, telha aparente em tesouras verde-escuras e lanternim. Tudo no espaço do modelo: x ao
 * longo do Mercado, z atravessado. As paredes de colisão, com as mesmas medidas, vêm de market_walls (tools/build_map.py).
 */
export const COURT = 8.4
/** Parede, meia largura do corredor, meio das passagens para o vão e a rua, meia largura delas e das portas. */
const WALL = 0.5, HALL = 2.5, PASS = 14.1, GAP = 1.5, DOOR = 1.1
const DOOR_HIGH = 4.2
/** Distância entre tesouras; as lâmpadas ficam nelas. */
const TRUSS = 6.6
const WHITE = 0xf1eee7, GREEN = 0x2a5d51, SLAT = 0xa5684a, WOOD = 0x8a6242, STEEL = 0xaeb3b4

interface Wing { s: number; z0: number; z1: number; mid: number }
const wings = (W: number): Wing[] => [-1, 1].map((s) => {
  const [z0, z1] = s < 0 ? [-W / 2, -COURT] : [COURT, W / 2]
  return { s, z0, z1, mid: (z0 + z1) / 2 }
})

/** Parede com portas em arco abertas até o chão. at: +z para fora, no meio da parede; doors: posição de cada porta; r e high: meia largura e altura. */
export function pierced(kit: Kit, at: THREE.Matrix4, length: number, height: number, doors: number[], color: number, depth = WALL, back = 0, r = DOOR, high = DOOR_HIGH) {
  const s = new THREE.Shape(), half = length / 2
  s.moveTo(-half, 0)
  for (const d of [...doors].sort((a, b) => a - b)) {
    s.lineTo(d - r, 0); s.lineTo(d - r, high - r)
    s.absarc(d, high - r, r, Math.PI, 0, true)
    s.lineTo(d + r, 0)
  }
  s.lineTo(half, 0); s.lineTo(half, height); s.lineTo(-half, height); s.lineTo(-half, 0)
  kit.add(slab(s, depth).translate(0, 0, -depth - back), color, at)
}

/** Faixa em volta de um retângulo, sem tampa no meio. */
function strip(kit: Kit, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, out: number, color: number) {
  const w = WALL + out
  kit.box(x0 - out, x1 + out, y0, y1, z0 - out, z0 - out + w, color)
  kit.box(x0 - out, x1 + out, y0, y1, z1 + out - w, z1 + out, color)
  kit.box(x0 - out, x0 - out + w, y0, y1, z0, z1, color)
  kit.box(x1 + out - w, x1 + out, y0, y1, z0, z1, color)
}

/** As quatro paredes de uma ala: parede em sentido anti-horário visto de cima, comprimento e portas. */
function sides(x: number, { s, z0, z1, mid }: Wing) {
  const doors = [-PASS, PASS], turn = (z0 + z1) / 2 - mid
  return [
    { wall: [-x, z1, x, z1], length: x * 2, doors }, { wall: [x, z0, -x, z0], length: x * 2, doors },
    { wall: [x, z1, x, z0], length: z1 - z0, doors: [turn] }, { wall: [-x, z0, -x, z1], length: z1 - z0, doors: [turn] },
  ].map((side, i) => ({ ...side, wall: side.wall as [number, number, number, number], court: i === (s > 0 ? 1 : 0) }))
}

/** Casca de uma ala, no lugar do bloco maciço: paredes, embasamento, cornijas, telhado e molduras das portas abertas. */
export function shell(kit: Kit, x: number, W: number, h: number, color: number, tile: number) {
  for (const wing of wings(W)) {
    const { z0, z1, mid } = wing, ridge = (z1 - z0) * 0.2
    for (const { wall, length, doors } of sides(x, wing)) {
      const at = facing(...wall, length / 2)
      pierced(kit, at, length, h, doors, color)
      // Embasamento de pedra, interrompido nas portas.
      const cuts = [-length / 2 - 0.1, ...doors.flatMap((d) => [d - DOOR - 0.3, d + DOOR + 0.3]), length / 2 + 0.1]
      for (let i = 0; i < cuts.length; i += 2) kit.add(new THREE.BoxGeometry(cuts[i + 1] - cuts[i], 0.6, 0.12).translate((cuts[i] + cuts[i + 1]) / 2, 0.3, 0.05), PAINT.stone, at)
      for (const d of doors) {
        const frame = arch((DOOR + 0.3) * 2, DOOR_HIGH + 0.3), hole = arch(DOOR * 2 - 0.02, DOOR_HIGH - 0.01).getPoints(6).map((p) => new THREE.Vector2(p.x, p.y + 0.004))
        frame.holes.push(new THREE.Path(hole))
        kit.add(slab(frame, 0.16).translate(d, 0, 0), PAINT.trim, at)
        // Folhas abertas para dentro, encostadas nas ombreiras.
        for (const e of [-1, 1]) kit.add(new THREE.BoxGeometry(0.08, DOOR_HIGH - DOOR, 1).translate(d + e * (DOOR + 0.06), (DOOR_HIGH - DOOR) / 2, -WALL - 0.5), PAINT.wood, at)
      }
    }
    strip(kit, -x, x, z0, z1, h - 1.25, h - 0.95, 0.3, PAINT.trim)
    strip(kit, -x, x, z0, z1, h - 0.15, h + 0.12, 0.15, PAINT.trim)
    kit.hip(-x + 0.5, x - 0.5, z0 + 0.5, z1 - 0.5, h + 0.1, 3, tile)
    // Lanternim: um segundo telhado, mais alto e estreito, ao longo da ala.
    for (const e of [-1, 1]) {
      kit.box(-x + 5.1, x - 5.1, h + 1.2, h + 2.9, mid + e * ridge - 0.06, mid + e * ridge + 0.06, PAINT.wood)
      kit.box(e * (x - 5.1) - 0.06, e * (x - 5.1) + 0.06, h + 1.2, h + 2.9, mid - ridge, mid + ridge, PAINT.wood)
    }
    kit.hip(-x + 4.5, x - 4.5, mid - ridge - 0.6, mid + ridge + 0.6, h + 2.9, 1.5, tile)
  }
}

type Kind = 'peixe' | 'fruta' | 'graos' | 'bar' | 'frios' | 'cesto' | 'fechado'
/** Cor e mercadoria de cada banca; os nomes, na mesma ordem, estão em textos/80-letreiros.toml. */
const NAMES: [string, string, Kind][] = ([
  ['#1f4f86', 'peixe'], ['#3d7a3a', 'fruta'], ['#5b3a26', 'bar'], ['#8a5a1c', 'graos'],
  ['#12708a', 'peixe'], ['#a32f2a', 'frios'], ['#6b4a7a', 'cesto'], ['#2f6b4f', 'graos'],
  ['#c0661c', 'bar'], ['#4f7d2a', 'fruta'], ['#31434f', 'frios'], ['#2a6e86', 'peixe'],
] as [string, Kind][]).map(([color, kind], i) => [falas('letreiros.bancas')[i], color, kind])

/** Uma banca: meio da frente no corredor, para que lado ela olha e o que vende. */
interface Stall { x: number; z: number; look: number; w: number; n: number; name: number; kind: Kind; inner: boolean }
function stalls(L: number, W: number): Stall[] {
  const list: Stall[] = [], end = L / 2 - WALL
  for (const { s, mid } of wings(W)) for (const e of [-1, 1]) {
    for (const [a, b] of [[-end, -PASS - GAP], [-PASS + GAP, PASS - GAP], [PASS + GAP, end]]) {
      const count = Math.round((b - a) / 4.1), w = (b - a) / count
      for (let i = 0; i < count; i++) {
        const n = list.length, name = (n * 5 + (n >> 3)) % NAMES.length
        list.push({ x: a + w * (i + 0.5), z: mid + e * HALL, look: -e, w, n, name, kind: n % 11 === 7 ? 'fechado' : NAMES[name][2], inner: e * s < 0 })
      }
    }
  }
  return list
}
const frame = ({ x, z, look }: Stall) => new THREE.Matrix4().makeRotationY(look > 0 ? 0 : Math.PI).setPosition(x, 0, z)

const FRUIT = [0xe58a2b, 0x8fae3a, 0xd9402f, 0xe9c43a, 0x5c8a35, 0xb8513f]
const JARS = [0xb98a4a, 0x8a4f2c, 0xd9c08a, 0x6f7d3c, 0xa33f2a, 0xe6dcc0, 0x3f5a4a]

/** Até onde, em metros, as mercadorias são desenhadas uma a uma; adiante, cada fileira vira manchas das mesmas cores. */
const GOODS = 24

/** Desenha uma banca. body: o que recebe luz; glow: lâmpadas e fundos acesos; goods: mercadoria miúda; blur: a mesma, vista de longe. */
function stall(body: Kit, glow: Kit, goods: Kit, blur: Kit, s: Stall) {
  const at = frame(s), { w, n, kind } = s, half = w / 2, deep = 2.7, top = 2.7
  const box = (x: number, y: number, z: number, sx: number, sy: number, sz: number, color: number, kit = body) => kit.add(new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z), color, at)
  let seed = n * 97 + 13
  const luck = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  // Pilares, caixa da porta de aço, testeira do letreiro e parede de cima.
  for (const e of [-1, 1]) box(e * (half - 0.07), 2.75, -0.05, 0.14, 5.5, 0.3, WHITE)
  box(0, top + 0.14, -0.06, w - 0.28, 0.28, 0.2, STEEL)
  box(0, 3.4, -0.1, w - 0.28, 0.95, 0.16, WHITE)
  if (s.inner) { // ripado de madeira inclinado sobre as bancas do lado do vão
    box(0, 4.7, -0.32, w - 0.28, 1.6, 0.05, 0x4a2c20)
    for (let k = 0, m = Math.floor(w / 0.3); k < m; k++) body.add(new THREE.BoxGeometry(0.13, 1.7, 0.07).rotateX(-0.16).translate(-half + 0.25 + k * 0.3, 4.72, -0.16), SLAT, at)
  } else {
    box(0, 4.7, -0.1, w - 0.28, 1.65, 0.14, WHITE)
    box(0, 4.75, -0.01, w - 1, 0.5, 0.06, 0x3a4448)
    for (let k = 0; k < 4; k++) box(0, 4.57 + k * 0.12, 0.03, w - 1, 0.03, 0.04, 0xc9ccca)
  }
  box(0, 5.55, -0.08, w, 0.12, 0.36, WHITE)
  if (kind === 'fechado') {
    for (let y = 0.06; y < top; y += 0.13) box(0, y + 0.05, -0.08, w - 0.28, 0.1, 0.05, 0x8d9294)
    return
  }
  // Miolo: fundo, laterais, forro, piso e luz.
  const lining = { peixe: 0xe9eef0, fruta: 0xe4dcc8, graos: 0xb98a5c, bar: 0xa56f48, frios: 0xe8e0d0, cesto: 0xcdb48c, fechado: 0 }[kind]
  box(0, top / 2, -deep, w, top, 0.06, lining)
  for (const e of [-1, 1]) box(e * (half - 0.03), top / 2, -deep / 2, 0.06, top, deep, lining)
  box(0, top - 0.02, -deep / 2, w, 0.05, deep, WHITE)
  box(0, 0.03, -deep / 2, w, 0.05, deep, 0xcfc8bb)
  for (const x of [-w / 4, w / 4]) box(x, top - 0.07, -1.3, w / 3, 0.05, 0.22, 0xfff3d6, glow)
  /** Manchas lado a lado no lugar de uma fileira. */
  const smear = (n: number, each: (k: number, wide: number) => void) => { for (let k = 0; k < n; k++) each(k, (w - 0.4) / n) }
  const shelves = (rows: number, y0: number, step: number, colors: number[], round: boolean) => {
    for (let r = 0; r < rows; r++) {
      const y = y0 + r * step
      box(0, y, -deep + 0.25, w - 0.2, 0.04, 0.42, WOOD)
      for (let x = -half + 0.32; x < half - 0.25; x += 0.34) {
        const t = 0.16 + luck() * 0.16, color = colors[Math.floor(luck() * colors.length)]
        if (round) goods.add(new THREE.CylinderGeometry(0.1, 0.11, t, 6).translate(x, y + 0.02 + t / 2, -deep + 0.25), color, at)
        else box(x, y + 0.02 + t / 2, -deep + 0.25, 0.24, t, 0.24, color, goods)
      }
      smear(4, (k, wide) => box(-half + 0.2 + wide * (k + 0.5), y + 0.12, -deep + 0.25, wide * 0.8, 0.2, 0.2, colors[(k * 3 + r) % colors.length], blur))
    }
  }
  const counter = (color: number, front: number, high = 0.95) => {
    box(0, high / 2, -0.5, w - 0.3, high, 0.72, color)
    box(0, high + 0.03, -0.5, w - 0.24, 0.06, 0.82, front)
  }
  if (kind === 'peixe') {
    counter(0xe6e8e8, 0xf6f8f8, 0.72)
    box(0, 0.14, -0.13, w - 0.3, 0.16, 0.04, 0x2f6fb0)
    // Gelo inclinado para o corredor, com peixes, camarões e ostras, e o vidro por cima.
    body.add(new THREE.BoxGeometry(w - 0.36, 0.1, 0.78).rotateX(0.2).translate(0, 0.86, -0.5), 0xeaf3f6, at)
    for (let r = 0; r < 3; r++) for (let x = -half + 0.42; x < half - 0.35; x += 0.36) {
      const tray = Math.floor((x + half) / 0.95), color = [0x9fb0b8, 0xe58a6a, 0xc9ced0, 0xd9603f, 0x7d8f98][(tray + r + n) % 5]
      goods.add(new THREE.SphereGeometry(0.15, 5, 3).scale(1.15, 0.3, 0.5).rotateY(0.5 + luck() * 0.3).rotateX(0.2).translate(x, 0.965 - r * 0.045, -0.72 + r * 0.22), color, at)
    }
    smear(4, (k, wide) => blur.add(new THREE.BoxGeometry(wide * 0.72, 0.05, 0.52).rotateX(0.2).translate(-half + 0.2 + wide * (k + 0.5), 0.93, -0.5), [0x9fb0b8, 0xe58a6a, 0xc9ced0, 0xd9603f, 0x7d8f98][(k + 1 + n) % 5], at))
    box(0, 1.36, -0.24, w - 0.36, 0.03, 0.3, 0xd5dadb)
    for (const e of [-1, 0, 1]) box(e * (half - 0.2), 1.12, -0.14, 0.03, 0.5, 0.03, 0xd5dadb)
    body.add(new THREE.CylinderGeometry(0.17, 0.17, 0.07, 12).rotateX(Math.PI / 2).translate(half - 0.8, 1.95, -0.6), 0xf0efe9, at)
    box(half - 0.8, 2.35, -0.6, 0.02, 0.6, 0.02, 0x55595a)
    shelves(1, 1.7, 0.4, [0xcfd6d8, 0x3f79ad, 0xe8eaea], false)
  } else if (kind === 'fruta') {
    // Caixotes em degraus, o primeiro já no corredor.
    for (let r = 0; r < 3; r++) {
      const y = 0.38 + r * 0.32, z = 0.28 - r * 0.52
      for (let k = 0, m = Math.floor((w - 0.5) / 0.72); k < m; k++) {
        const x = (k - (m - 1) / 2) * 0.72, color = FRUIT[(k + r * 2 + n) % FRUIT.length]
        box(x, y / 2, z, 0.68, y, 0.48, r ? 0xa9804f : 0xb98f5c)
        box(x, y + 0.01, z, 0.6, 0.04, 0.4, 0x5b4030)
        for (let i = 0; i < 6; i++) goods.add(new THREE.IcosahedronGeometry(0.105, 0).rotateY(luck() * 3).translate(x - 0.19 + (i % 3) * 0.19, y + 0.1, z + (i > 2 ? 0.09 : -0.1)), color, at)
        box(x, y + 0.08, z, 0.54, 0.14, 0.34, color, blur)
      }
    }
    shelves(3, 1.15, 0.45, FRUIT, true)
  } else if (kind === 'graos') {
    counter(WOOD, 0x8a6240)
    for (let x = -half + 0.5; x < half - 0.35; x += 0.55) goods.add(new THREE.CylinderGeometry(0.2, 0.17, 0.3, 8).translate(x, 1.16, -0.5), JARS[Math.floor(luck() * JARS.length)], at)
    smear(4, (k, wide) => box(-half + 0.2 + wide * (k + 0.5), 1.14, -0.5, wide * 0.8, 0.26, 0.3, JARS[(k * 2 + n) % JARS.length], blur))
    shelves(5, 0.5, 0.42, JARS, true)
  } else if (kind === 'bar') {
    counter(0x7d5236, 0xa9764c, 1.04)
    box(0, 1.3, -deep + 0.06, w - 0.4, 1.9, 0.02, 0xd99a4a, glow)
    shelves(4, 0.7, 0.45, [0x3f6b3a, 0x8a4a22, 0xd9b25a, 0x2f4a5a, 0xc9c2a8], true)
    for (let x = -half + 0.6; x < half - 0.4; x += 0.85) { // banquetas
      body.add(new THREE.CylinderGeometry(0.17, 0.17, 0.06, 10).translate(x, 0.72, 0.28), 0xa8362c, at)
      body.add(new THREE.CylinderGeometry(0.03, 0.15, 0.7, 6).translate(x, 0.35, 0.28), 0x3a3a3c, at)
    }
  } else if (kind === 'frios') {
    counter(0xc99a3a, 0xe9e3d3)
    for (let x = -half + 0.5; x < half - 0.4; x += 0.42) goods.add(new THREE.CylinderGeometry(0.17, 0.17, 0.12 + luck() * 0.08, 10).translate(x, 1.07, -0.5), [0xe8c35a, 0xf0dca0, 0xd99a3a][Math.floor(luck() * 3)], at)
    for (let x = -half + 0.4; x < half - 0.3; x += 0.24) goods.add(new THREE.CapsuleGeometry(0.045, 0.3, 1, 5).translate(x, 2.15 - luck() * 0.12, -0.55), luck() > 0.4 ? 0x8a2f28 : 0xb9684a, at)
    box(0, 2.42, -0.55, w - 0.3, 0.03, 0.03, STEEL)
    smear(3, (k, wide) => {
      box(-half + 0.2 + wide * (k + 0.5), 1.06, -0.5, wide * 0.8, 0.14, 0.28, [0xe8c35a, 0xf0dca0, 0xd99a3a][k], blur)
      box(-half + 0.2 + wide * (k + 0.5), 2.09, -0.55, wide * 0.8, 0.36, 0.05, k % 2 ? 0xb9684a : 0x8a2f28, blur)
    })
    shelves(3, 1.1, 0.45, JARS, false)
  } else {
    counter(0x9c7a4c, 0xc9a874)
    for (let x = -half + 0.5; x < half - 0.4; x += 0.6) goods.add(new THREE.CylinderGeometry(0.24, 0.17, 0.24, 9).translate(x, 1.13, -0.5), [0xb98a4a, 0xd9b878, 0x8a5f34][Math.floor(luck() * 3)], at)
    smear(4, (k, wide) => box(-half + 0.2 + wide * (k + 0.5), 1.12, -0.5, wide * 0.7, 0.22, 0.34, [0xb98a4a, 0xd9b878, 0x8a5f34][k % 3], blur))
    for (let x = -half + 0.5; x < half - 0.4; x += 0.7) box(x, 2.1, -0.4, 0.5, 0.7, 0.02, [0xf4f0e6, 0xe9dcc4, 0xc9d6dc][Math.floor(luck() * 3)])
    shelves(4, 0.6, 0.48, [0xc9a874, 0xf0e8d8, 0xa3512f, 0x4f7f8b], false)
  }
}

/** Letreiros: um quadro por nome e, embaixo, os números das bancas. */
function signTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 1024; canvas.height = 1024
  const c = canvas.getContext('2d')!
  c.textAlign = 'center'; c.textBaseline = 'middle'
  NAMES.forEach(([word, color], i) => {
    const x = (i % 3) * 340, y = Math.floor(i / 3) * 84
    c.fillStyle = color; c.fillRect(x, y, 340, 84)
    c.strokeStyle = '#f6efdc66'; c.lineWidth = 3; c.strokeRect(x + 6, y + 6, 328, 72)
    c.fillStyle = '#f6efdc'; c.font = 'bold 42px "Trebuchet MS", Arial, sans-serif'
    c.fillText(word, x + 170, y + 44, 300)
  })
  for (let n = 0; n < 72; n++) {
    const x = (n % 16) * 64, y = 768 + Math.floor(n / 16) * 48
    c.fillStyle = '#e9b52c'; c.fillRect(x, y, 64, 48)
    c.fillStyle = '#26221c'
    c.font = 'bold 15px Arial, sans-serif'; c.fillText(texto('letreiros.box'), x + 32, y + 12)
    c.font = 'bold 24px Arial, sans-serif'; c.fillText(String(n + 1), x + 32, y + 33)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

function signs(list: Stall[]): THREE.Mesh {
  const position: number[] = [], uv: number[] = [], p = new THREE.Vector3()
  const quad = (at: THREE.Matrix4, x: number, w: number, u0: number, v0: number, u1: number, v1: number) => {
    const corner = [[x - w / 2, 3.06, u0, v0], [x + w / 2, 3.06, u1, v0], [x + w / 2, 3.72, u1, v1], [x - w / 2, 3.72, u0, v1]]
    for (const k of [0, 1, 2, 0, 2, 3]) {
      position.push(...p.set(corner[k][0], corner[k][1], 0).applyMatrix4(at).toArray())
      uv.push(corner[k][2], corner[k][3])
    }
  }
  for (const s of list) {
    const at = frame(s), wide = s.w - 1.3, u = (s.n % 16) / 16, v = 1 - (768 + Math.floor(s.n / 16) * 48) / 1024
    quad(at, -s.w / 2 + 0.58, 0.72, u, v - 48 / 1024, u + 1 / 16, v)
    const left = ((s.name % 3) * 340 + 1) / 1024, row = 1 - (Math.floor(s.name / 3) * 84 + 1) / 1024
    quad(at, 0.42, wide, left, row - 82 / 1024, left + 338 / 1024, row)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  // Sem navegador (testes), fica só a forma.
  return new THREE.Mesh(g, follows(new THREE.MeshBasicMaterial(typeof document === 'undefined' ? {} : { map: signTexture(), color: 0xd8d4cc }), 'L_ROOM'))
}

/** Luz de dentro: nada de sol, pouca luz do céu e a poça quente de cada lâmpada. */
function indoorMaterial(): THREE.Material {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, name: 'interior' })
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = `varying vec3 vRoom;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoom = position;')
    shader.fragmentShader = `varying vec3 vRoom;\n${shader.fragmentShader}`.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      reflectedLight.directDiffuse = vec3(0.0);
      reflectedLight.indirectDiffuse *= 0.5;
      float pool = 0.5 + 0.5 * cos(vRoom.x * ${(Math.PI * 2 / TRUSS).toFixed(4)});
      float low = smoothstep(9.0, 3.5, vRoom.y);
      totalEmissiveRadiance += diffuseColor.rgb * L_ROOM * tom(1.0, 0.90, 0.74) * mix(0.24, 0.34 + 0.24 * pool, low);`)
  }
  return m
}

/** Tudo o que só se vê de dentro das alas. */
export function interior(L: number, W: number, h: number): THREE.Group {
  const body = new Kit(), glow = new Kit(), panel = new Kit(), x = L / 2, group = new THREE.Group()
  group.userData.room = true
  // Quem está em uma das alas vê tudo; de fora, pelas portas, só o que é grande.
  group.userData.inside = wings(W).map(({ z0, z1 }) => new THREE.Box3(new THREE.Vector3(-x, -3, z0), new THREE.Vector3(x, h + 4, z1)))
  const beam = (a: number[], b: number[], w: number, color: number) => {
    const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), d = q.clone().sub(p)
    body.add(new THREE.BoxGeometry(w, w * 1.4, d.length()), color, new THREE.Matrix4().lookAt(q, p, new THREE.Vector3(0, 1, 0.001)).setPosition(p.add(q).multiplyScalar(0.5)))
  }
  /** Face com a frente para baixo e para dentro. */
  const sheet = (points: number[][], color: number, kit = body) => {
    const [a, b, c] = points.map((p) => new THREE.Vector3(...p)), inward = new THREE.Vector3(0, h - 3, wing.mid)
    const turned = b.clone().sub(a).cross(c.clone().sub(a)).dot(inward.setX(a.x * 0.9).sub(a)) < 0 ? [...points].reverse() : points
    const g = new THREE.BufferGeometry(), order = points.length > 3 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]
    g.setAttribute('position', new THREE.Float32BufferAttribute(order.flatMap((k) => turned[k]), 3))
    g.computeVertexNormals()
    kit.add(g, color)
  }
  let wing!: Wing
  for (wing of wings(W)) {
    const { z0, z1, mid } = wing, ridge = (z1 - z0) * 0.2
    // Reboco branco por dentro das paredes de fora.
    for (const { wall, length, doors } of sides(x, wing)) pierced(body, facing(...wall, length / 2), length - WALL * 2, h, doors, WHITE, 0.04, WALL)
    // Piso de cerâmica do corredor e das passagens.
    const tile = 1.25, floor = (x0: number, x1: number, a: number, b: number) => {
      const n = Math.round((x1 - x0) / tile), m = Math.max(1, Math.round((b - a) / tile))
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
        const u = x0 + ((x1 - x0) * i) / n, v = a + ((b - a) * j) / m, g = new THREE.PlaneGeometry((x1 - x0) / n - 0.025, (b - a) / m - 0.025).rotateX(-Math.PI / 2)
        body.add(g.translate(u + (x1 - x0) / n / 2, 0.03, v + (b - a) / m / 2), [0x8a7f73, 0x93877a, 0x82776b][(i * 7 + j * 3) % 3])
      }
      body.add(new THREE.PlaneGeometry(x1 - x0, b - a).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0.012, (a + b) / 2), 0x4f4942)
    }
    floor(-x, x, mid - HALL, mid + HALL)
    for (const p of [-PASS, PASS]) {
      floor(p - GAP, p + GAP, z0, mid - HALL)
      floor(p - GAP, p + GAP, mid + HALL, z1)
      // Paredes da passagem, com a testeira verde por cima.
      for (const [a, b] of [[z0 + WALL, mid - HALL], [mid + HALL, z1 - WALL]]) {
        for (const e of [-1, 1]) body.box(p + e * (GAP + 0.04) - 0.05, p + e * (GAP + 0.04) + 0.05, 0, 5.55, a, b, WHITE)
        const face = Math.abs(a - mid) < Math.abs(b - mid) ? a : b
        body.box(p - GAP, p + GAP, 3.7, 5.55, face - 0.08, face + 0.08, GREEN)
      }
    }
    // Telha aparente: quatro águas até a boca do lanternim, caibros e o próprio lanternim.
    const X = x - 0.5, a0 = z0 + 0.5, a1 = z1 - 0.5, run = a1 - mid - ridge, up = h + run * (3 / (a1 - mid)) - 0.12, low = h - 0.1, inner = X - run, red = 0xc07a56
    for (const [edge, lip] of [[a0, mid - ridge], [a1, mid + ridge]]) {
      sheet([[-X, low, edge], [X, low, edge], [inner, up, lip], [-inner, up, lip]], red)
      for (let k = -X + 0.8; k < X; k += 1.1) {
        const t = Math.min(1, (X - Math.abs(k)) / run)
        beam([k, low - 0.05, edge], [k, low + (up - low) * t - 0.05, edge + (lip - edge) * t], 0.07, 0x5e3f30)
      }
      for (const t of [0.25, 0.5, 0.75]) beam([-X + run * t, low + (up - low) * t - 0.1, edge + (lip - edge) * t], [X - run * t, low + (up - low) * t - 0.1, edge + (lip - edge) * t], 0.06, 0x6b4836)
      // Venezianas claras do lanternim: é por aí que entra o dia.
      sheet([[-inner, up, lip], [inner, up, lip], [inner, h + 2.85, lip], [-inner, h + 2.85, lip]], GREEN)
      const into = Math.sign(mid - lip) * 0.05
      for (let k = -inner + 1; k < inner - 1; k += 1.65) panel.box(k, k + 1.2, up + 0.25, h + 2.7, lip + into - 0.02, lip + into + 0.02, 0xe4edf0)
      sheet([[-inner, h + 2.85, lip], [inner, h + 2.85, lip], [inner, h + 4.1, mid], [-inner, h + 4.1, mid]], red)
    }
    for (const e of [-1, 1]) {
      sheet([[e * X, low, a0], [e * X, low, a1], [e * inner, up, mid + ridge], [e * inner, up, mid - ridge]], red)
      sheet([[e * inner, up, mid - ridge], [e * inner, up, mid + ridge], [e * inner, h + 2.85, mid + ridge], [e * inner, h + 2.85, mid - ridge]], GREEN)
      sheet([[e * inner, h + 2.85, mid - ridge], [e * inner, h + 2.85, mid + ridge], [e * inner, h + 4.1, mid]], GREEN)
    }
    // Tesouras verde-escuras, lâmpadas de campânula e as gaivotas penduradas.
    for (let k = -Math.floor(X / TRUSS); k <= Math.floor(X / TRUSS); k++) {
      const at = k * TRUSS, tie = h - 0.55, open = Math.min(1, (X - Math.abs(at)) / run)
      const lift = (t: number) => low + (up - low) * Math.min(t, open) - 0.18
      beam([at, tie, a0], [at, tie, a1], 0.13, GREEN)
      for (const [edge, lip] of [[a0, mid - ridge], [a1, mid + ridge]]) {
        beam([at, tie, edge], [at, lift(1), edge + (lip - edge) * open], 0.12, GREEN)
        beam([at, tie, (edge + lip) / 2], [at, lift(1), edge + (lip - edge) * open], 0.08, GREEN)
        beam([at, tie, (edge + lip) / 2], [at, lift(0.5), (edge + lip) / 2 + 0.001], 0.08, GREEN)
        if (open === 1) beam([at, lift(1), lip], [at, h + 3.8, mid], 0.09, GREEN)
      }
      beam([at, tie, mid], [at, lift(1), mid + 0.001], 0.09, GREEN)
      body.box(at - 0.012, at + 0.012, 5.5, tie, mid - 0.012, mid + 0.012, 0x33393a)
      body.add(new THREE.CylinderGeometry(0.1, 0.34, 0.42, 12, 1, true).translate(at, 5.35, mid), 0xe9ebe8)
      glow.add(new THREE.SphereGeometry(0.17, 8, 6).translate(at, 5.2, mid), 0xfff1cf)
    }
    for (let i = 0; i < 16; i++) {
      const gx = wing.s * (18 + i * 1.05), gy = 5 + ((i * 7) % 5) * 0.32, gz = mid - 1.5 + ((i * 5) % 7) * 0.5
      for (const e of [-1, 1]) body.add(new THREE.BoxGeometry(0.34, 0.02, 0.13).translate(0.17, 0, 0).rotateZ(0.45).rotateY(e > 0 ? 0 : Math.PI).rotateY(i).translate(gx, gy, gz), 0xf7f5ef)
      body.add(new THREE.SphereGeometry(0.06, 5, 4).scale(1, 0.8, 2.2).rotateY(i).translate(gx, gy, gz), 0xf7f5ef)
    }
  }
  const list = stalls(L, W)
  // Mercadoria por trechos do corredor: perto, peça por peça; adiante, em manchas.
  const spans = new Map<string, [Kit, Kit]>()
  for (const s of list) {
    const key = `${Math.floor(s.x / 13.5)} ${s.z > 0}`, [goods, blur] = spans.get(key) ?? spans.set(key, [new Kit(), new Kit()]).get(key)!
    stall(body, glow, goods, blur, s)
  }
  for (const [px, pz] of tables(L, W)) {
    body.box(px - 0.42, px + 0.42, 0.72, 0.77, pz - 0.32, pz + 0.32, 0x9c6236)
    body.box(px - 0.04, px + 0.04, 0.03, 0.72, pz - 0.04, pz + 0.04, 0x33302c)
    for (const e of [-1, 1]) {
      body.box(px + e * 0.62 - 0.17, px + e * 0.62 + 0.17, 0.42, 0.46, pz - 0.17, pz + 0.17, 0x8a2f28)
      body.box(px + e * 0.78 - 0.02, px + e * 0.78 + 0.02, 0.46, 0.88, pz - 0.17, pz + 0.17, 0x9c6236)
      for (const k of [-0.14, 0.14]) body.box(px + e * 0.62 + k - 0.015, px + e * 0.62 + k + 0.015, 0.03, 0.42, pz - 0.14, pz + 0.14, 0x5a3b26)
    }
  }
  const solid = body.mesh(), lamps = glow.mesh()
  solid.material = indoorMaterial()
  lamps.material = bulbs(0xffffff, true)
  const windows = panel.mesh()
  windows.material = daylit()
  group.add(solid, lamps, windows, signs(list))
  for (const pair of spans.values()) pair.forEach((kit, i) => {
    const mesh = kit.mesh(), part = chunks(mesh, Infinity).children[0] as THREE.Mesh
    part.material = solid.material
    part.userData[i ? 'from' : 'far'] = GOODS
    group.add(part)
  })
  group.traverse((o) => {
    // Só aparece de perto e fica fora da versão simples do Mercado (src/places/scene.ts).
    o.userData.indoor = true
    o.castShadow = o.receiveShadow = false
  })
  return group
}

/** Mesinhas dos bares, em um lado do corredor. */
function tables(L: number, W: number): Point[] {
  return stalls(L, W).filter((s) => s.kind === 'bar' && s.inner).map((s): Point => [s.x, s.z + s.look * 0.95])
}

/** Do espaço do modelo para o mapa. O Mercado é simétrico: basta o contorno. */
function placed(building: Building) {
  const ring = building.p[0], side = (i: number) => Math.hypot(ring[(i + 1) % 4][0] - ring[i][0], ring[(i + 1) % 4][1] - ring[i][1])
  const first = side(0) > side(1) ? 0 : 1, p = ring[first], q = ring[first + 1], r = ring[(first + 2) % 4], L = side(first), W = side(first + 1)
  const c = (q[0] - p[0]) / L, s = (q[1] - p[1]) / L, mx = (p[0] + r[0]) / 2, my = (p[1] + r[1]) / 2
  return { L, W, c, s, at: (x: number, z: number): Point => [mx + x * c + z * s, my + x * s - z * c] }
}

/** Corpos das caixas de fruta, banquetas e mesinhas que avançam no corredor. */
export function clutter(building: Building, street: Patch) {
  const { L, W, c, s, at } = placed(building), dir: Point = [c, s]
  for (const { x, z, look, w, kind } of stalls(L, W)) {
    if (kind === 'fruta') street.block(...at(x, z + look * 0.26), dir, w - 0.4, 0.52, 0.5)
    if (kind === 'bar') street.block(...at(x, z + look * 0.24), dir, w - 0.6, 0.42, 0.74)
  }
  // As lâmpadas do corredor iluminam quem passa.
  for (const { mid } of wings(W)) for (let x = -L / 2 + 5; x < L / 2; x += 10) street.light(...at(x, mid), 4.6, 9, 0.45, true)
  for (const [x, z] of tables(L, W)) street.block(...at(x, z), dir, 1.6, 0.66, 0.77)
}

/** Caminhos dos fregueses: os dois corredores e as passagens até a rua e o vão. */
export function marketPaths(building: Building): Edge[] {
  const { L, W, at } = placed(building), edges: Edge[] = [], ids = new Map<string, number>()
  // Números bem acima dos cruzamentos da cidade: os caminhos de dentro não se misturam com os da malha.
  const node = (x: number, z: number) => {
    const key = `${x.toFixed(1)},${z.toFixed(1)}`
    if (!ids.has(key)) ids.set(key, 1e6 + ids.size)
    return ids.get(key)!
  }
  const join = (x0: number, z0: number, x1: number, z1: number, w: number) => edges.push({ a: node(x0, z0), b: node(x1, z1), p: [at(x0, z0), at((x0 + x1) / 2, (z0 + z1) / 2), at(x1, z1)], w })
  for (const { s, mid } of wings(W)) {
    // Trechos longos: gente demais aqui dentro faria falta na rua.
    const stops = [-L / 2 - 2.5, -PASS, PASS, L / 2 + 2.5]
    for (let i = 1; i < stops.length; i++) join(stops[i - 1], mid, stops[i], mid, 0.75)
    for (const p of [-PASS, PASS]) {
      join(p, mid, p, s * (W / 2 + 2), 0.35)
      join(p, mid, p, s * 6.5, 0.35)
    }
  }
  for (const p of [-PASS, PASS]) join(p, -6.5, p, 6.5, 0.5)
  return edges
}

/** Quem atende: lugar e rumo de uma pessoa atrás do balcão de cada banca aberta. */
export function vendors(building: Building): Figure[] {
  const who = ['jorge', 'lia', 'ivo', 'carla', 'gil', 'nina', 'oto', 'ana'] as const
  const { L, W, c, s, at } = placed(building)
  return stalls(L, W).filter(({ kind }) => kind !== 'fechado').map(({ x, z, look, w, n, kind }) => {
    const [px, py] = at(x + ((n % 3) - 1) * w * 0.22, z - look * (kind === 'fruta' ? 1.75 : 1.4))
    return standing(who[n % who.length], px, py, Math.atan2(look * s, -look * c), { far: 85 })
  })
}
