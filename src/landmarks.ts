import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { BOTTOM, REACH, RISE, STEP, toe, TOP } from './stairs.ts'
import { floodlit } from './glow.ts'
import { body, furniture, interior as nave } from './cathedral.ts'
import { clutter, interior, shell } from './market.ts'
import { assembly, busStation, conventions, culture, mall, villa } from './marcos-aterro.ts'
import { lagoonChurch, lookout } from './lagoa.ts'
import { footing, height } from './relief.ts'
import { outward, Solid } from './solid.ts'
import { belfry, events, library, rectory, trinity } from './ufsc.ts'
import type { Patch } from './street.ts'
import type { Place } from './places/index.ts'
import type { Point } from './types.ts'

// Cores, vãos e ornamentos conferidos com as fotos de docs/referencias-street-view; medidas aproximadas.
export const PAINT = { market: 0xf0c765, customs: 0xf1c98a, trim: 0xf7f3e8, tile: 0xb5613f, wood: 0x24504a, teal: 0x2f6f69, dark: 0x2b2a2c, stone: 0xa08f7a, floor: 0xb9a892, church: 0xf0bf7c, palace: 0xd9878a, slate: 0x8d8780, marketTile: 0x94553f, cloth: 0xefe9dc, theatre: 0xf0dca4, brown: 0x9c6c3e, roof: 0x2a2c33, niche: 0x9a5a45 }

/** Junta peças coloridas em uma malha só. */
export class Kit {
  private parts: THREE.BufferGeometry[] = []

  add(geometry: THREE.BufferGeometry, color: number, matrix?: THREE.Matrix4) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry
    g.deleteAttribute('uv')
    if (matrix) g.applyMatrix4(matrix)
    const c = new THREE.Color(color), n = g.getAttribute('position').count
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3))
    this.parts.push(g)
  }

  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: number) {
    this.add(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), color)
  }

  /** Telhado de quatro águas. */
  hip(x0: number, x1: number, z0: number, z1: number, y: number, rise: number, color = PAINT.tile) {
    const long = x1 - x0 >= z1 - z0, half = Math.min(x1 - x0, z1 - z0) / 2, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2
    const a: P3 = long ? [x0 + half, y + rise, cz] : [cx, y + rise, z0 + half]
    const b: P3 = long ? [x1 - half, y + rise, cz] : [cx, y + rise, z1 - half]
    const [p, q, r, s]: P3[] = [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]]
    const faces: P3[][] = long
      ? [[p, q, b], [p, b, a], [q, r, b], [r, s, a], [r, a, b], [s, p, a]]
      : [[p, q, b], [q, r, a], [q, a, b], [r, s, a], [s, p, b], [s, b, a]]
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(faces.flat(2), 3))
    g.computeVertexNormals()
    this.add(g, color)
  }

  mesh(name = 'reboco'): THREE.Mesh {
    const geometry = mergeGeometries(this.parts)
    // Tamanho de cada peça: a versão vista de longe dispensa as miúdas (src/places/scene.ts).
    geometry.userData.parts = this.parts.map((g) => g.getAttribute('position').count)
    const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true, name }))
    mesh.castShadow = mesh.receiveShadow = true
    return mesh
  }
}
type P3 = [number, number, number]

export const arch = (w: number, h: number) => {
  const r = w / 2, s = new THREE.Shape()
  s.moveTo(-r, 0); s.lineTo(r, 0); s.lineTo(r, h - r); s.absarc(0, h - r, r, 0, Math.PI, false); s.lineTo(-r, 0)
  return s
}
export const slab = (shape: THREE.Shape, depth: number) => new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 5 })

/** Vão em arco aplicado à parede: moldura, folha e bandeira. */
export function opening(kit: Kit, at: THREE.Matrix4, w: number, h: number, base: number, color: number, frame = PAINT.trim) {
  const up = at.clone().multiply(new THREE.Matrix4().makeTranslation(0, base, 0))
  kit.add(slab(arch(w + 0.6, h + 0.3), 0.16), frame, up)
  kit.add(slab(arch(w, h), 0.2), color, up)
  const leaf = up.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.2))
  const rise = h - w / 2
  kit.add(new THREE.BoxGeometry(w, 0.12, 0.08).translate(0, rise, 0.02), PAINT.trim, leaf)
  kit.add(new THREE.BoxGeometry(0.08, h - 0.1, 0.06).translate(0, h / 2, 0.02), PAINT.trim, leaf)
}

/** Porta de madeira com bandeira escura em arco e moldura de pedra. */
function door(kit: Kit, at: THREE.Matrix4, w: number, h: number) {
  opening(kit, at, w, h, 0, PAINT.dark, PAINT.stone)
  const low = h - w / 2 - 0.1
  kit.add(new THREE.BoxGeometry(w, low, 0.1).translate(0, low / 2, 0.24), PAINT.teal, at)
  kit.add(new THREE.BoxGeometry(0.05, low, 0.04).translate(0, low / 2, 0.3), PAINT.wood, at)
}

/** Óculo oval com moldura de pedra. */
function oculus(kit: Kit, at: THREE.Matrix4, r: number, y: number, frame = PAINT.stone) {
  for (const [k, z, color] of [[1.42, 0.08, frame], [1, 0.12, PAINT.dark]])
    kit.add(new THREE.CylinderGeometry(r * k, r * k, z * 2, 18).rotateX(Math.PI / 2).scale(1.2, 1, 1).translate(0, y, 0), color, at)
}

/** Ameias baixas em volta de um retângulo. */
function crenels(kit: Kit, x0: number, x1: number, z0: number, z1: number, y: number) {
  const step = 1.5, w = 0.75
  for (let a = x0; a <= x1 - w + 0.01; a += step) for (const z of [z0, z1]) kit.box(a, a + w, y, y + 0.55, z - 0.16, z + 0.16, PAINT.trim)
  for (let a = z0 + step; a <= z1 - step; a += step) for (const x of [x0, x1]) kit.box(x - 0.16, x + 0.16, y, y + 0.55, a, a + w, PAINT.trim)
}

/** Cantos com pedras brancas alternadas. */
function quoins(kit: Kit, xs: number[], zs: number[], y0: number, y1: number, size = 0.5) {
  for (const x of xs) for (const z of zs) for (let y = y0, i = 0; y < y1 - 0.2; y += 0.62, i++) {
    const w = i % 2 ? size * 0.62 : size
    kit.box(x - w, x + w, y, Math.min(y1, y + 0.5), z - w, z + w, PAINT.trim)
  }
}

/** Platibanda de balaústres, com pedestais e vasos ou estátuas. */
function balustrade(kit: Kit, a: [number, number], b: [number, number], y: number, statues: boolean) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / length, dz = (b[1] - a[1]) / length
  const at = (t: number, w: number, y0: number, y1: number) => {
    const px = a[0] + dx * t, pz = a[1] + dz * t
    kit.box(px - w, px + w, y + y0, y + y1, pz - w, pz + w, PAINT.trim)
  }
  for (const h of [0, 0.85]) kit.box(Math.min(a[0], b[0]) - 0.16, Math.max(a[0], b[0]) + 0.16, y + h, y + h + 0.16, Math.min(a[1], b[1]) - 0.16, Math.max(a[1], b[1]) + 0.16, PAINT.trim)
  for (let t = 0.45; t < length - 0.2; t += 0.45) at(t, 0.08, 0.16, 0.85)
  const n = Math.max(1, Math.round(length / 4.2))
  for (let i = 0; i <= n; i++) {
    const t = (length * i) / n, px = a[0] + dx * t, pz = a[1] + dz * t
    at(t, 0.3, 0, 1.15)
    if (statues && (i === 0 || i === n)) {
      kit.add(new THREE.CylinderGeometry(0.14, 0.3, 1.25, 7).translate(px, y + 1.8, pz), PAINT.trim)
      kit.add(new THREE.SphereGeometry(0.17, 7, 5).translate(px, y + 2.55, pz), PAINT.trim)
    } else {
      kit.add(new THREE.CylinderGeometry(0.34, 0.14, 0.45, 8).translate(px, y + 1.4, pz), PAINT.trim)
      kit.add(new THREE.SphereGeometry(0.24, 7, 5).translate(px, y + 1.7, pz), PAINT.trim)
    }
  }
}

/** Triângulo de frontão. */
const gable = (w: number, rise: number) => {
  const s = new THREE.Shape()
  s.moveTo(-w, 0); s.lineTo(w, 0); s.lineTo(0, rise); s.lineTo(-w, 0)
  return s
}

/** Matriz que põe +z para fora da parede que vai de a até b (planta em x, z). */
export function facing(ax: number, az: number, bx: number, bz: number, along: number): THREE.Matrix4 {
  const length = Math.hypot(bx - ax, bz - az), t = along / length
  return new THREE.Matrix4().makeRotationY(-Math.atan2(bz - az, bx - ax))
    .setPosition(ax + (bx - ax) * t, 0, az + (bz - az) * t)
}

/** Fileira de vãos igualmente espaçados; skip deixa livre uma faixa no meio. */
function row(kit: Kit, wall: [number, number, number, number], step: number, w: number, h: number, base: number, color: number, skip = 0, open: number[] = []) {
  const length = Math.hypot(wall[2] - wall[0], wall[3] - wall[1]), n = Math.max(1, Math.floor(length / step))
  for (let i = 0; i < n; i++) {
    const along = (length * (i + 0.5)) / n
    if (Math.abs(along - length / 2) < skip || open.some((d) => Math.abs(along - length / 2 - d) < 2.4)) continue
    opening(kit, facing(...wall, along), w, h, base, color)
  }
}

/** Corpo retangular com embasamento, cornija, platibanda e telhado recuado. */
function block(kit: Kit, x0: number, x1: number, z0: number, z1: number, h: number, color: number, roof = 2, tile = PAINT.tile) {
  kit.box(x0, x1, 0, h, z0, z1, color)
  kit.box(x0 - 0.1, x1 + 0.1, 0, 0.6, z0 - 0.1, z1 + 0.1, PAINT.stone)
  kit.box(x0 - 0.3, x1 + 0.3, h - 1.25, h - 0.95, z0 - 0.3, z1 + 0.3, PAINT.trim)
  kit.box(x0 - 0.15, x1 + 0.15, h - 0.15, h + 0.12, z0 - 0.15, z1 + 0.15, PAINT.trim)
  if (roof) kit.hip(x0 + 0.5, x1 - 0.5, z0 + 0.5, z1 - 0.5, h + 0.1, roof, tile)
}

/** Aquecedores e colunas da cobertura no vão central, no espaço do modelo. */
const HEATERS: Point[] = [[-20.8, 3.4], [-2.6, -3.4], [20.8, 3.4]]
const POSTS = [-19.5, -6.5, 6.5, 19.5]
/** Portas entre as alas, o vão e a rua, a partir do meio do Mercado. */
const DOORS = [-14.1, 14.1]
/** Mesas compridas do vão central, no espaço do modelo; na frente das portas o caminho fica livre. */
const TABLES = [-5, -4, -2, -1, 0, 1, 2, 4, 5].flatMap((k): Point[] => [[k * 5.2, -5.2], [k * 5.2, 5.2]])

/** Mercado: duas alas, vão central coberto e, em cada ponta, um corpo de dois andares entre torres com mirante. */
function market(L: number, W: number, H: number): THREE.Mesh {
  const kit = new Kit(), c = PAINT.market, tile = PAINT.marketTile, x = L / 2, z = W / 2
  const court = 8.4, gate = 7.2, end = x - 9.5, mouth = 4.7
  const h = H - 0.6
  shell(kit, x, W, h, c, tile)
  for (const s of [-1, 1]) {
    const [z0, z1] = s < 0 ? [-z, -court] : [court, z]
    crenels(kit, -x, x, z0, z1, h + 0.1)
    quoins(kit, [-x, x], [s * z], 0, h - 1.3)
    // Fachada da rua e fachada voltada para o vão central.
    const out: [number, number, number, number] = s > 0 ? [-x + 1, z, x - 1, z] : [x - 1, -z, -x + 1, -z]
    const inn: [number, number, number, number] = s > 0 ? [end, court, -end, court] : [-end, -court, end, -court]
    // As portas abertas para as alas, em DOORS, são de shell.
    row(kit, out, 4.4, 2.2, 4.4, 0, PAINT.wood, 0, DOORS)
    row(kit, inn, 4.4, 2.2, 4.2, 0, PAINT.dark, 0, DOORS)
    for (const e of [-1, 1]) {
      const side: [number, number, number, number] = (e > 0) === (s > 0) ? [e * x, s * (z - 1), e * x, s * 11.6] : [e * x, s * 11.6, e * x, s * (z - 1)]
      const span = Math.abs(side[3] - side[1]), mid = (court + z) / 2
      for (const w of [mid - 4.6, mid + 4.6]) opening(kit, facing(...side, Math.abs(s * w - side[1]) / span * span), 2.2, 4.4, 0, PAINT.wood)
      // Torre: corpo amarelo com cantos brancos, ameias e mirante aberto de telhado escuro.
      const tx = e * (x - 1.9), tz = s * 9.3, r = 2.1, top = h + 5.2
      kit.box(tx - r, tx + r, 0, top, tz - r, tz + r, c)
      quoins(kit, [tx - r, tx + r], [tz - r, tz + r], 0, top - 0.6, 0.42)
      for (const y of [h - 1.1, h + 2.2, top - 0.35]) kit.box(tx - r - 0.25, tx + r + 0.25, y, y + 0.35, tz - r - 0.25, tz + r + 0.25, PAINT.trim)
      crenels(kit, tx - r, tx + r, tz - r, tz + r, top)
      for (const a of [-1, 1]) for (const b of [-1, 1]) kit.box(tx + a * 1.7 - 0.12, tx + a * 1.7 + 0.12, top, top + 2, tz + b * 1.7 - 0.12, tz + b * 1.7 + 0.12, PAINT.wood)
      kit.box(tx - 2.9, tx + 2.9, top + 1.86, top + 2, tz - 2.9, tz + 2.9, PAINT.roof)
      kit.hip(tx - 2.9, tx + 2.9, tz - 2.9, tz + 2.9, top + 2, 1.3, PAINT.roof)
      const faceX = new THREE.Matrix4().makeRotationY((e * Math.PI) / 2).setPosition(tx + e * r, 0, tz)
      opening(kit, faceX, 1.5, 4, 0, PAINT.wood)
      opening(kit, faceX, 0.9, 1.9, h - 0.6, PAINT.dark)
      opening(kit, faceX, 0.9, 1.3, h + 2.9, PAINT.dark)
    }
  }
  for (const e of [-1, 1]) {
    // Boca do vão: dois arcos bem abatidos com um pilar no meio; em cima, o andar das janelas.
    const [x0, x1] = e < 0 ? [-x, -end] : [end, x], high = h + 2.5
    for (const s of [-1, 1]) {
      const [g0, g1] = s < 0 ? [-court - 0.1, -gate] : [gate, court + 0.1]
      kit.box(x0, x1, 0, mouth + 0.6, g0, g1, c)
      const head = new THREE.Shape(), [a, b] = s < 0 ? [-gate, -0.45] : [0.45, gate], m = (a + b) / 2, half = (b - a) / 2
      head.moveTo(a, mouth + 0.6); head.lineTo(a, mouth - 1)
      for (let k = 0; k <= 10; k++) {
        const t = -1 + k / 5
        head.lineTo(m + half * t, mouth - 1 + 0.8 * Math.sqrt(Math.max(0, 1 - t * t)))
      }
      head.lineTo(b, mouth + 0.6)
      // A forma é desenhada em (z, y): girada, o lado +z fica do lado certo por ser simétrica no par.
      kit.add(slab(head, x1 - x0).rotateY(-Math.PI / 2).translate(x1, 0, 0), c)
    }
    const px = e * (x - 0.45)
    kit.box(px - 0.45, px + 0.45, 0, mouth, -0.45, 0.45, c)
    kit.box(px - 0.55, px + 0.55, 0, 0.5, -0.55, 0.55, PAINT.stone)
    kit.box(x0, x1, mouth + 0.6, high, -court, court, c)
    for (const y of [mouth + 0.5, high - 0.3]) kit.box(x0 - 0.25, x1 + 0.25, y, y + 0.35, -court, court, PAINT.trim)
    crenels(kit, x0, x1, -court + 1, court - 1, high)
    for (let i = 0; i < 6; i++) for (const out of [-1, 1]) {
      const wall = out * e > 0 ? e * x : e * end
      const at = new THREE.Matrix4().makeRotationY((out * Math.PI) / 2 * Math.sign(e)).setPosition(wall, 0, -5.6 + i * 2.24)
      opening(kit, at, 1.1, 2.3, mouth + 1.5, PAINT.dark)
    }
  }
  // Vão central pelas fotos de dentro: aduelas brancas em relevo nos arcos, portas verdes com luz na bandeira,
  // mesas de madeira de pé em X, cadeiras de lona e aquecedores.
  for (const s of [-1, 1]) {
    const inn: [number, number, number, number] = s > 0 ? [end, court, -end, court] : [-end, -court, end, -court]
    const length = end * 2, n = Math.floor(length / 4.4)
    for (let i = 0; i < n; i++) {
      const at = facing(...inn, (length * (i + 0.5)) / n), lit = i % 3 !== 1
      if (DOORS.some((d) => Math.abs((length * (i + 0.5)) / n - end - d) < 1)) continue
      for (let k = 0; k <= 10; k += 2) { // pedras alternadas, mais longas que a moldura
        const a = (Math.PI * k) / 10
        kit.add(new THREE.BoxGeometry(0.55, 0.42, 0.26).rotateZ(a).translate(Math.cos(a) * 1.36, 3.1 + Math.sin(a) * 1.36, 0.09), PAINT.trim, at)
      }
      kit.add(new THREE.CircleGeometry(1, 14, 0, Math.PI).translate(0, 3.12, 0.215), lit ? 0xf3c877 : PAINT.dark, at)
      for (const e of [-1, 1]) { // folhas da porta: abertas nas lojas, fechadas nas outras
        if (lit) kit.add(new THREE.BoxGeometry(0.07, 3, 0.85).translate(e * 1.1, 1.5, 0.6), PAINT.wood, at)
        else for (const y of [0.85, 2.3]) kit.add(new THREE.BoxGeometry(0.98, 1.36, 0.1).translate(e * 0.53, y, 0.2), PAINT.wood, at)
      }
      if (lit) { // balcão e prateleiras à mostra
        kit.add(new THREE.PlaneGeometry(2.1, 2.9).translate(0, 1.5, 0.205), 0xc99a5c, at)
        for (const y of [1.25, 1.75, 2.25, 2.7]) kit.add(new THREE.BoxGeometry(2, 0.05, 0.16).translate(0, y, 0.24), 0x6b4a30, at)
        for (let g = 0; g < 12; g++) kit.add(new THREE.BoxGeometry(0.24, 0.24 + (g % 3) * 0.05, 0.12).translate(-0.85 + (g % 4) * 0.56, 1.42 + Math.floor(g / 4) * 0.5, 0.26), [0xb9523f, 0xe3d6b8, 0x5d7d4c, 0xd19a3f, 0x7d5a48][(g + i) % 5], at)
        kit.add(new THREE.BoxGeometry(1.9, 1, 0.4).translate(0, 0.5, 0.36), i % 2 ? 0x2f5f9e : 0x6b4a30, at)
        kit.add(new THREE.BoxGeometry(1.96, 0.06, 0.5).translate(0, 1.02, 0.38), PAINT.cloth, at)
      }
      // Plaquinha preta e arandela entre os arcos.
      kit.add(new THREE.BoxGeometry(0.62, 0.42, 0.06).translate(1.98, 2.3, 0.05), 0x2a2d2a, at)
      kit.add(new THREE.BoxGeometry(0.14, 0.34, 0.2).translate(1.98, 3.3, 0.12), 0xf6dfa8, at)
    }
  }
  for (const [px, pz] of TABLES) {
    const i = Math.round(px / 5.2), s = Math.sign(pz), cloth = (i + s) % 4 === 0
    kit.box(px - 1.5, px + 1.5, 0.73, 0.8, pz - 0.45, pz + 0.45, cloth ? 0x2f5fb0 : 0x7a4b2c)
    if (cloth) for (const e of [-0.46, 0.46]) kit.box(px - 1.5, px + 1.5, 0.52, 0.76, pz + e - 0.01, pz + e + 0.01, 0x2f5fb0)
    for (const a of [-1.2, 1.2]) for (const turn of [-0.72, 0.72]) kit.add(new THREE.BoxGeometry(0.06, 1.0, 0.07).rotateX(turn).translate(px + a, 0.37, pz), 0x4a2f1e)
    for (const a of [-1, 0, 1]) for (const b of [-1, 1]) {
      kit.box(px + a - 0.2, px + a + 0.2, 0.42, 0.46, pz + b * 0.85 - 0.2, pz + b * 0.85 + 0.2, PAINT.cloth)
      kit.box(px + a - 0.2, px + a + 0.2, 0.62, 0.86, pz + b * 1.05 - 0.02, pz + b * 1.05 + 0.02, PAINT.cloth)
      for (const k of [-0.18, 0.18]) kit.box(px + a + k - 0.02, px + a + k + 0.02, 0, 0.8, pz + b * 1.02 - 0.03, pz + b * 1.02 + 0.03, 0x5a3b26)
    }
  }
  // Colunas azul-escuras da cobertura.
  for (const px of POSTS) {
    kit.add(new THREE.CylinderGeometry(0.3, 0.3, h - 0.4, 16).translate(px, (h - 0.4) / 2, 0), 0x1f2c44)
    kit.add(new THREE.CylinderGeometry(0.42, 0.46, 0.35, 16).translate(px, 0.18, 0), 0x2b3a56)
  }
  for (const [px, pz] of HEATERS) {
    kit.add(new THREE.CylinderGeometry(0.2, 0.26, 0.75, 10).translate(px, 0.38, pz), 0x3a3a3c)
    kit.add(new THREE.CylinderGeometry(0.04, 0.04, 1.4, 6).translate(px, 1.4, pz), 0x6b6d70)
    kit.add(new THREE.CylinderGeometry(0.13, 0.1, 0.26, 8).translate(px, 2.1, pz), 0x8a5a3a)
    kit.add(new THREE.CylinderGeometry(0.12, 0.5, 0.16, 12).translate(px, 2.3, pz), 0x3a3a3c)
  }
  const flags = new Kit()
  for (let i = -3; i <= 3; i++) for (let k = 0; k < 26; k++) {
    const t = k / 25, pz = -court + court * 2 * t
    flags.box(i * 7.8 - 0.01, i * 7.8 + 0.01, h - 1.5 - 2.2 * t * (1 - t), h - 1.1 - 2.2 * t * (1 - t), pz - 0.17, pz + 0.17, [0xc9383a, 0xf3ead8, 0xd9554a][k % 3])
  }
  const mesh = kit.mesh()
  // As bandeirinhas são miúdas mas a sombra delas dança na parede: ficam inteiras e somem de longe (src/places/scene.ts).
  const line = flags.mesh()
  line.userData.whole = true
  line.userData.far = 170
  line.geometry.computeBoundingSphere()
  mesh.add(canopy(end, court, h), interior(L, W, h), line)
  return mesh
}

/**
 * Cobertura do vão central: guarda-chuvas invertidos sobre quatro colunas azul-escuras no meio. Os panos ripados sobem
 * da viga central para as paredes, sem encostar nelas. Não faz sombra: a lona deixa passar a luz.
 */
function canopy(end: number, court: number, h: number): THREE.Mesh {
  const kit = new Kit(), low = h - 0.1, high = h + 1.5, half = (POSTS[1] - POSTS[0]) / 2, edge = court - 0.5
  // Ripas ao longo do vão, em cada água.
  const from = Math.max(-end + 0.6, POSTS[0] - half), to = Math.min(end - 0.6, POSTS[3] + half), slats = 15
  for (const s of [-1, 1]) for (let k = 0; k < slats; k++) {
    const [t0, t1] = [k / slats, (k + 0.8) / slats], z = (t: number) => s * (0.25 + (edge - 0.25) * t), y = (t: number) => low + (high - low) * t
    const g = new THREE.BoxGeometry(to - from, 0.07, Math.hypot(z(t1) - z(t0), y(t1) - y(t0)))
    kit.add(g.rotateX(-s * Math.atan2(high - low, edge)).translate((from + to) / 2, (y(t0) + y(t1)) / 2, (z(t0) + z(t1)) / 2), k % 2 ? 0xf4f1ea : 0xdedad0)
  }
  kit.box(from, to, low - 0.45, low - 0.05, -0.22, 0.22, 0xa9adb0)
  const beam = (a: THREE.Vector3, b: THREE.Vector3, w: number, color: number) => {
    const d = b.clone().sub(a), g = new THREE.BoxGeometry(w, w * 1.5, d.length())
    kit.add(g, color, new THREE.Matrix4().lookAt(b, a, new THREE.Vector3(0, 1, 0)).setPosition(a.clone().add(b).multiplyScalar(0.5)))
  }
  for (const s of [-1, 1]) beam(new THREE.Vector3(from, high - 0.1, s * edge), new THREE.Vector3(to, high - 0.1, s * edge), 0.16, 0xc9ccca)
  for (const x of POSTS) {
    // Nervuras do pé da cobertura para os cantos e o meio de cada módulo.
    for (const s of [-1, 1]) for (const dx of [-half, 0, half])
      beam(new THREE.Vector3(x, low - 0.3, 0), new THREE.Vector3(Math.max(from, Math.min(to, x + dx)), high - 0.12, s * edge), 0.15, 0xb9bdbc)
  }
  const mesh = kit.mesh()
  mesh.castShadow = mesh.receiveShadow = false
  // Visto de baixo, o tecido continua claro.
  const fabric = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x8f8a80 })
  fabric.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= max(L_GLOOM, 0.0) * (1.0 - L_LAMPS * 0.6);\n totalEmissiveRadiance += diffuseColor.rgb * L_LAMP * L_LAMPS * 0.16;')
  }
  mesh.material = fabric
  return mesh
}

/** Alfândega: dois armazéns com portas e óculos de moldura de pedra, e o sobrado central de sete janelas e frontão. */
function customs(L: number, W: number, H: number): THREE.Mesh {
  const kit = new Kit(), c = PAINT.customs, x = L / 2, z = W / 2, mid = L * 0.17
  const low = 6.4
  const urn = (px: number, y: number, pz: number) => {
    kit.box(px - 0.28, px + 0.28, y, y + 0.5, pz - 0.28, pz + 0.28, PAINT.trim)
    kit.add(new THREE.CylinderGeometry(0.42, 0.14, 0.5, 9).translate(px, y + 0.8, pz), PAINT.trim)
    kit.add(new THREE.SphereGeometry(0.26, 8, 6).translate(px, y + 1.15, pz), PAINT.trim)
  }
  const pilaster = (px: number, pz: number, y: number) => {
    kit.box(px - 0.45, px + 0.45, 0, y, pz - 0.45, pz + 0.45, PAINT.trim)
    kit.box(px - 0.58, px + 0.58, 0, 1.1, pz - 0.58, pz + 0.58, PAINT.trim)
  }
  block(kit, -x, -mid, -z, z, low, c, 1.6)
  block(kit, mid, x, -z, z, low, c, 1.6)
  for (const [a, b] of [[-x, -mid], [mid, x]]) for (const s of [-1, 1]) kit.box(a, b, low, low + 0.75, s * z - 0.18, s * z + 0.18, PAINT.trim)
  for (const e of [-1, 1]) kit.box(e * x - 0.18, e * x + 0.18, low, low + 0.75, -z, z, PAINT.trim)
  block(kit, -mid, mid, -z - 0.35, z + 0.35, H, c, 2.6)
  for (const s of [-1, 1]) {
    const f = s * (z + 0.35), turn = new THREE.Matrix4().makeRotationY(s > 0 ? 0 : Math.PI)
    const at = (px: number, pz: number) => turn.clone().setPosition(px, 0, pz)
    kit.add(slab(gable(mid + 0.5, 2.9), 0.4), PAINT.trim, turn.clone().setPosition(0, H + 0.1, f - s * 0.1))
    kit.add(slab(gable(mid - 1.1, 2.1), 0.47).translate(0, 0.35, 0), c, turn.clone().setPosition(0, H + 0.1, f - s * 0.1))
    kit.add(new THREE.CylinderGeometry(0.5, 0.5, 0.1, 18).rotateX(Math.PI / 2).translate(0, H + 1.4, 0.45), PAINT.trim, at(0, f))
    door(kit, at(0, f), 1.9, 3.9)
    for (const e of [-1, 1]) {
      oculus(kit, at(e * 4.4, f), 0.55, 2.9)
      pilaster(e * (mid - 0.1), f - s * 0.2, H - 1.2)
      urn(e * (mid - 0.1), H + 0.1, f - s * 0.1)
      pilaster(e * (x - 0.3), s * (z - 0.3), low - 1.2)
      urn(e * (x - 0.3), low + 0.6, s * (z - 0.3))
      // Armazéns: óculo, porta, óculo, óculo, porta, óculo.
      const wide = x - mid
      for (const [t, gate] of [[0.08, 0], [0.24, 1], [0.41, 0], [0.59, 0], [0.76, 1], [0.92, 0]]) {
        const spot = at(e * (mid + wide * t), s * z)
        if (gate) door(kit, spot, 2.2, 4.2)
        else oculus(kit, spot, 0.55, 3.2)
      }
    }
    // Sete janelas em arco com sacada corrida de ferro.
    for (let i = -3; i <= 3; i++) opening(kit, at(i * 2.1, f), 1.15, 2.7, H / 2 + 0.7, PAINT.teal, PAINT.stone)
    kit.box(-7.4, 7.4, H / 2 + 0.45, H / 2 + 0.6, s > 0 ? f : f - 0.7, s > 0 ? f + 0.7 : f, PAINT.stone)
    for (let i = 0; i <= 37; i++) kit.box(-7.4 + i * 0.4 - 0.02, -7.4 + i * 0.4 + 0.02, H / 2 + 0.6, H / 2 + 1.4, f + s * 0.62 - 0.02, f + s * 0.62 + 0.02, PAINT.dark)
    kit.box(-7.4, 7.4, H / 2 + 1.38, H / 2 + 1.45, f + s * 0.62 - 0.03, f + s * 0.62 + 0.03, PAINT.dark)
  }
  for (const e of [-1, 1]) for (const [t, gate] of [[-7.4, 0], [-4.4, 1], [-1.6, 0], [1.6, 0], [4.4, 1], [7.4, 0]]) {
    const spot = new THREE.Matrix4().makeRotationY((e * Math.PI) / 2).setPosition(e * x, 0, t)
    if (gate) door(kit, spot, 1.8, 3.9)
    else oculus(kit, spot, 0.5, 3.2)
  }
  return kit.mesh()
}

/** Peças comuns às fachadas com frente em z = 0 e corpo para trás (-z). */
const front = (w: number, inset: number, z = 0): [number, number, number, number] => [-w / 2 + inset, z, w / 2 - inset, z]

/** Catedral: nave e transepto em cruz, anexos dos fundos, alpendre com colunas e frontão, e as duas torres de 1922. */
function cathedral(W: number, D: number, H: number): THREE.Mesh {
  const kit = new Kit(), c = PAINT.church, x = W / 2, t = 6, face = -2.4
  body(kit, D, H, c)
  kit.box(-x + 0.6, x - 0.6, H - 0.2, H + 0.3, -D, face, PAINT.trim)
  // Telhado de duas águas ao longo da nave.
  const roof = new THREE.Shape()
  roof.moveTo(-x + 0.4, 0); roof.lineTo(x - 0.4, 0); roof.lineTo(0, 5); roof.lineTo(-x + 0.4, 0)
  kit.add(slab(roof, D - 6).translate(0, H + 0.3, -D), PAINT.tile)
  // Transepto: os braços saem da nave e o telhado cruza na mesma altura.
  const [arm, near, far] = [16.9, 14.1, 27.3], half = (far - near) / 2
  kit.box(-arm - 0.3, arm + 0.3, H - 0.2, H + 0.3, -far - 0.3, -near + 0.3, PAINT.trim)
  const cross = new THREE.Shape()
  cross.moveTo(-half - 0.3, 0); cross.lineTo(half + 0.3, 0); cross.lineTo(0, 5); cross.lineTo(-half - 0.3, 0)
  const across = (from: number, depth: number, color: number) =>
    kit.add(slab(cross, depth).rotateY(Math.PI / 2).translate(from, H + 0.3, -(near + far) / 2), color)
  across(-arm + 0.2, arm * 2 - 0.4, PAINT.tile)
  for (const s of [-1, 1]) {
    across(s > 0 ? arm - 0.2 : -arm - 0.1, 0.3, PAINT.trim)
  }
  // Anexos dos fundos e do lado leste, pelo contorno do mapa.
  block(kit, -4.5, 13.9, -53.5, -D, 8.5, c, 3)
  block(kit, 10.5, 21.2, -36.6, -27.4, 7, c, 2.4)
  kit.box(10.5, 13.9, 0, 6.5, -D - 0.1, -36.5, c)
  row(kit, [13.9, -41.5, 13.9, -52.8], 3.6, 1.4, 3, 2.5, PAINT.dark)
  row(kit, [-4.5, -52.8, -4.5, -D - 0.8], 3.6, 1.4, 3, 2.5, PAINT.dark)
  row(kit, [21.2, -28, 21.2, -36], 3.6, 1.4, 3, 1.5, PAINT.dark)
  // Embasamento: a igreja fica no alto da escadaria.
  for (const [x0, x1, z0, z1] of [[-x, x, -D, 0.2], [-arm, arm, -far, -near], [-4.5, 13.9, -53.5, -D], [10.5, 21.2, -36.6, -27.4]]) {
    kit.box(x0 - 0.2, x1 + 0.2, -RISE - 0.1, -0.12, z0 - 0.2, z1 + 0.2, 0xe0a562)
    kit.box(x0 - 0.35, x1 + 0.35, -0.2, 0, z0 - 0.35, z1 + 0.35, PAINT.trim)
  }
  // Degraus em leque, com as mesmas medidas do piso em stairs.ts.
  const n = Math.round(RISE / STEP)
  for (let i = 0; i < n; i++) {
    const r = TOP + (BOTTOM - TOP) * (n - i) / n, fan = new THREE.Shape()
    fan.moveTo(-REACH - r, 0)
    fan.absarc(-REACH, 0, r, Math.PI, Math.PI * 1.5, false)
    fan.absarc(REACH, 0, r, Math.PI * 1.5, Math.PI * 2, false)
    fan.lineTo(-REACH - r, 0)
    kit.add(new THREE.ExtrudeGeometry(fan, { depth: STEP, bevelEnabled: false, curveSegments: 14 }).rotateX(-Math.PI / 2).translate(0, -RISE + i * STEP, 0), i % 2 ? 0xa39887 : 0x958a7a)
  }
  for (const e of [-1, 1]) balustrade(kit, [e * (TOP + REACH + 0.4), 0], [e * (x - 0.3), 0], 0, false)
  // Corpo baixo da frente, com frontão e óculo; atrás dele, a parede do arco une as torres.
  const inner = x - t
  kit.add(slab(gable(inner + 0.5, 3.6), 1.7).translate(0, 8.4, face - 1.65), PAINT.trim)
  kit.add(slab(gable(inner - 0.7, 2.7), 1.8).translate(0, 8.7, face - 1.65), c)
  oculus(kit, new THREE.Matrix4().setPosition(0, 0, face), 0.95, 7.7, PAINT.trim)
  kit.box(-inner, inner, 8, 19.4, face - 3.6, face - 2, c)
  kit.add(slab(arch(4.6, 5.6), 0.2).translate(0, 11.4, face - 2.05), PAINT.trim)
  kit.add(slab(arch(3.9, 5.2), 0.3).translate(0, 11.4, face - 2.05), PAINT.niche)
  kit.add(new THREE.CylinderGeometry(0.85, 0.85, 0.3, 20).rotateX(Math.PI / 2).translate(0, 18.1, face - 1.95), PAINT.trim)
  kit.add(new THREE.CylinderGeometry(0.62, 0.62, 0.36, 20).rotateX(Math.PI / 2).translate(0, 18.1, face - 1.95), 0x3a4148)
  balustrade(kit, [-inner, face - 2.6], [inner, face - 2.6], 19.4, false)
  // Alpendre branco de colunas quadradas, com telhado baixo.
  const pw = x - t + 0.4
  kit.box(-pw, pw, -0.1, 0.02, face, 0.1, PAINT.stone)
  kit.box(-pw - 0.2, pw + 0.2, 4.7, 5.6, face, 0.1, PAINT.trim)
  kit.box(-pw - 0.4, pw + 0.4, 5.6, 5.8, face, 0.3, PAINT.trim)
  kit.add(slab(gable(pw, 0.9), 2.4).translate(0, 5.8, face), PAINT.trim)
  for (let i = 0; i < 4; i++) {
    const px = -pw + 0.6 + ((pw * 2 - 1.2) * i) / 3
    kit.box(px - 0.42, px + 0.42, 0.18, 4.7, -0.95, -0.11, PAINT.trim)
    kit.box(px - 0.52, px + 0.52, 0.18, 0.8, -1.05, -0.01, PAINT.trim)
  }
  for (const s of [-1, 1]) {
    const tx = s * (x - t / 2), z0 = face - t, r = t / 2, top = 20, mid = face - r
    kit.box(tx - r, tx + r, 0, top, z0, face, c)
    quoins(kit, [tx - r + 0.12, tx + r - 0.12], [z0 + 0.12, face - 0.12], 0, top - 0.6, 0.5)
    for (const y of [8, 12.6, top - 0.3]) kit.box(tx - r - 0.3, tx + r + 0.3, y, y + 0.5, z0 - 0.3, face + 0.3, PAINT.trim)
    for (const [turn, dx, dz] of [[0, 0, r], [Math.PI, 0, -r], [Math.PI / 2, r, 0], [-Math.PI / 2, -r, 0]]) {
      const at = new THREE.Matrix4().makeRotationY(turn).setPosition(tx + dx, 0, mid + dz)
      opening(kit, at, 1.4, 3, 14.4, PAINT.slate)
      if (dz > 0 || dx * s > 0) opening(kit, at, 1.2, 2.6, 9.2, PAINT.dark)
    }
    opening(kit, new THREE.Matrix4().setPosition(tx, 0, face), 1.4, 3.2, 1.4, PAINT.dark)
    // Campanário branco em dois estágios de oito lados, cúpula e cruz.
    for (const [r0, y0, y1] of [[2.35, top + 0.2, top + 3.6], [1.45, top + 4, top + 6]]) {
      kit.add(new THREE.CylinderGeometry(r0, r0, y1 - y0, 8).rotateY(Math.PI / 8).translate(tx, (y0 + y1) / 2, mid), PAINT.trim)
      kit.add(new THREE.CylinderGeometry(r0 + 0.35, r0 + 0.2, 0.4, 8).rotateY(Math.PI / 8).translate(tx, y1 + 0.2, mid), PAINT.trim)
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4, d = r0 * Math.cos(Math.PI / 8), at = new THREE.Matrix4().makeRotationY(a).setPosition(tx + Math.sin(a) * d, 0, mid + Math.cos(a) * d)
        kit.add(slab(arch(r0 * 0.42, (y1 - y0) * 0.7), 0.06).translate(0, y0 + 0.4, 0), k % 2 && r0 > 2 ? PAINT.church : 0x4a4038, at)
      }
    }
    kit.add(new THREE.SphereGeometry(1.5, 12, 7, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.95, 1).translate(tx, top + 6.4, mid), 0xcfc8ba)
    kit.add(new THREE.CylinderGeometry(0.3, 0.42, 0.8, 8).translate(tx, top + 8.1, mid), PAINT.trim)
    kit.box(tx - 0.07, tx + 0.07, top + 8.4, top + 10.2, mid - 0.07, mid + 0.07, PAINT.slate)
    kit.box(tx - 0.5, tx + 0.5, top + 9.5, top + 9.64, mid - 0.07, mid + 0.07, PAINT.slate)
  }
  const mesh = kit.mesh()
  mesh.add(nave())
  return mesh
}

/** Palácio: rosa com ornamentos brancos, esquadrias de madeira e platibanda de balaústres com estátuas e vasos. */
function palace(W: number, D: number, H: number): THREE.Mesh {
  const kit = new Kit(), c = PAINT.palace, x = W / 2, half = H * 0.5, low = H - 0.6
  // Alas pelo contorno do mapa: x0, x1, frente e fundos.
  const wings = [[-x - 8.5, -x + 1, -17.6, -30], [x - 2, x + 8.6, -17.5, -28.9]]
  const body = (x0: number, x1: number, z0: number, z1: number, h: number, roof: number) => {
    block(kit, x0, x1, z0, z1, h, c, roof)
    kit.box(x0 - 0.45, x1 + 0.45, h - 0.95, h - 0.7, z0 - 0.45, z1 + 0.45, PAINT.trim)
    kit.box(x0 - 0.14, x1 + 0.14, half - 0.2, half + 0.2, z0 - 0.14, z1 + 0.14, PAINT.trim)
    quoins(kit, [x0 + 0.1, x1 - 0.1], [z0 + 0.1, z1 - 0.1], 0.6, h - 1.3, 0.42)
    const corners: [number, number][] = [[x0, z1], [x1, z1], [x1, z0], [x0, z0]]
    corners.forEach((p, i) => balustrade(kit, p, corners[(i + 1) % 4], h + 0.12, i % 2 === 0))
    // Mísulas sob a cornija.
    for (let a = x0 + 0.4; a < x1; a += 0.8) for (const z of [z0 - 0.3, z1 + 0.3]) kit.box(a - 0.1, a + 0.1, h - 1.65, h - 1.2, z - 0.12, z + 0.12, PAINT.trim)
  }
  body(-x, x, -D, 0, H, 2.6)
  const walls: [number, number, number, number][] = [front(W, 0.8), [x, -0.8, x, -17], [-x, -17, -x, -0.8], [x - 2.8, -D, -x + 1.8, -D]]
  for (const [x0, x1, z1, z0] of wings) {
    body(x0, x1, z0, z1, low, 1.8)
    walls.push([x1 - 0.8, z0, x0 + 0.8, z0], x0 < 0 ? [x0, z0 + 0.8, x0, z1 - 0.8] : [x1, z1 - 0.8, x1, z0 + 0.8])
    walls.push(x0 < 0 ? [x0 + 0.8, z1, -x - 0.6, z1] : [x + 0.6, z1, x1 - 0.8, z1])
  }
  for (const wall of walls) {
    const length = Math.hypot(wall[2] - wall[0], wall[3] - wall[1]), n = Math.max(1, Math.floor(length / 3.1))
    for (let i = 0; i < n; i++) {
      const at = facing(...wall, (length * (i + 0.5)) / n)
      for (const [y, h, w] of [[0.7, 2.9, 1.35], [half + 0.9, 2.6, 1.25]]) {
        // Moldura larga, frontãozinho e guarda-corpo branco em cada janela.
        kit.add(new THREE.BoxGeometry(w + 0.8, h + 0.3, 0.12).translate(0, y + h / 2 + 0.1, 0.05), PAINT.trim, at)
        opening(kit, at, w, h, y, PAINT.brown)
        kit.add(slab(gable(w / 2 + 0.55, 0.42), 0.32).translate(0, y + h + 0.28, 0), PAINT.trim, at)
        kit.add(new THREE.BoxGeometry(w + 0.7, 0.65, 0.14).translate(0, y + 0.1, 0.24), PAINT.trim, at)
      }
      if (i) kit.add(new THREE.BoxGeometry(0.32, H - 2.2, 0.14).translate(-length / n / 2, (H - 1.1) / 2 + 0.3, 0.05), PAINT.trim, at)
    }
  }
  // Claraboia oval no encontro das águas.
  kit.add(new THREE.CylinderGeometry(1.5, 1.5, 1.2, 20).scale(1.5, 1, 1).translate(0, H + 2.6, -D / 2), PAINT.trim)
  kit.add(new THREE.SphereGeometry(1.45, 18, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.5, 0.6, 1).translate(0, H + 3.2, -D / 2), 0x4a4c50)
  // Porta e sacada central.
  opening(kit, new THREE.Matrix4().setPosition(0, 0, 0.2), 2, 4, 0, PAINT.brown)
  kit.box(-3.4, 3.4, half + 0.1, half + 0.4, 0, 1.1, PAINT.trim)
  balustrade(kit, [-3.3, 0.95], [3.3, 0.95], half + 0.4, false)
  return kit.mesh()
}

type Shape = (L: number, W: number, H: number) => THREE.Mesh

/** Contorno irregular: o modelo segue a frente que está na ficha. */
/** Altura do piso de um lugar: sobre o terreno ou, com escadaria, no alto dela. */
export const level = ({ at, building, stairs, floor = 0 }: Place) =>
  floor + (stairs ? height(...toe(stairs)) : building ? footing(building.p[0]).base : height(...at))

/** Embasamento de pedra do piso até abaixo do terreno, no lado baixo da ladeira. Só existe onde o terreno em volta desce. */
export function skirt(place: Place): THREE.Mesh | null {
  const { building: b, model, stairs } = place, top = level(place)
  if (!b || !model || stairs || footing(b.p[0]).low > top - 0.05) return null
  const s = new Solid(), low = footing(b.p[0]).low - 1
  for (const [ring] of b.c ?? [b.p]) ring.forEach((a, i) => {
    const c = ring[(i + 1) % ring.length], n = outward(a, c), out = (p: Point, z: number): P3 => [p[0] + n[0] * 0.06, p[1] + n[1] * 0.06, z]
    s.face([out(a, low), out(c, low), out(c, top + 0.12), out(a, top + 0.12)], PAINT.stone)
  })
  return s.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, name: 'reboco' }))
}

function fronted(place: Place, build: Shape): THREE.Mesh {
  const { front, building } = place
  const { a, b: end, depth } = front!
  const mesh = build(Math.hypot(end[0] - a[0], end[1] - a[1]), depth, building!.h)
  mesh.position.set((a[0] + end[0]) / 2, 0.09 + level(place), -(a[1] + end[1]) / 2)
  mesh.rotation.y = Math.atan2(end[1] - a[1], end[0] - a[0])
  return mesh
}

/** Contorno de quatro cantos: o modelo ocupa o prédio, com o comprimento no lado maior. */
function fitted(place: Place, build: Shape): THREE.Mesh {
  const { building } = place, ring = building!.p[0], side = (p: Point, q: Point) => Math.hypot(q[0] - p[0], q[1] - p[1])
  const first = side(ring[0], ring[1]) > side(ring[1], ring[2]) ? 0 : 1
  const [p, q, r] = [ring[first], ring[first + 1], ring[(first + 2) % 4]]
  const mesh = build(side(p, q), side(q, r), building!.h)
  mesh.position.set((p[0] + r[0]) / 2, 0.09 + level(place), -(p[1] + r[1]) / 2)
  mesh.rotation.y = Math.atan2(q[1] - p[1], q[0] - p[0])
  return mesh
}

/** A Velha Figueira: tronco grosso, galhos quase horizontais escorados e copa larga. */
export function figTree(at: Point, street: Patch): THREE.Group {
  // Refletores no chão, em volta do tronco.
  for (const [x, y] of [[6, 0], [-6, 0], [0, 6], [0, -6]]) street.light(at[0] + x, at[1] + y, 3.2, 14, 0.45, true)
  const kit = new Kit(), leaf = new Kit(), bark = 0x776453, reach = 12.5
  const limb = (from: THREE.Vector3, to: THREE.Vector3, r0: number, r1: number, color: number) => {
    const d = new THREE.Vector3().subVectors(to, from), g = new THREE.CylinderGeometry(r1, r0, d.length(), 7)
    const m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()))
    kit.add(g, color, m.setPosition(from.clone().add(to).multiplyScalar(0.5)))
  }
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05
    limb(new THREE.Vector3(Math.cos(a) * 1.25, -0.2, Math.sin(a) * 1.25), new THREE.Vector3(Math.cos(a) * 0.45, 3.4, Math.sin(a) * 0.45), 0.55, 0.6, bark)
  }
  for (let i = 0; i < 9; i++) {
    const a = i * 0.698 + 0.2, far = reach * (0.78 + 0.2 * Math.sin(i * 2.3)), x = Math.cos(a), z = Math.sin(a)
    street.post(at[0] + x * far * 0.72, at[1] - z * far * 0.72, 0.13)
    const knee = new THREE.Vector3(x * far * 0.45, 4.6, z * far * 0.45), tip = new THREE.Vector3(x * far, 5.2, z * far)
    limb(new THREE.Vector3(x * 0.4, 3, z * 0.4), knee, 0.48, 0.32, bark)
    limb(knee, tip, 0.32, 0.12, bark)
    limb(new THREE.Vector3(x * far * 0.72, -1.2, z * far * 0.72), new THREE.Vector3(x * far * 0.72, 4.8, z * far * 0.72), 0.11, 0.11, 0x9a7a55)
    for (const [k, r, y] of [[1, 3, 6.1], [0.62, 3.4, 7.2]]) {
      const g = new THREE.IcosahedronGeometry(r, 1).scale(1.15, 0.62, 1.15).translate(x * far * k, y + (i % 3) * 0.25, z * far * k)
      leaf.add(g, [0x5c8a45, 0x6b9a4c, 0x527d40][(i + (k < 1 ? 1 : 0)) % 3])
    }
  }
  leaf.add(new THREE.IcosahedronGeometry(4.6, 1).scale(1.2, 0.6, 1.2).translate(0, 8.4, 0), 0x6b9a4c)
  // Banco circular em volta do tronco.
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6
    street.block(at[0] + Math.cos(a) * 3, at[1] + Math.sin(a) * 3, [-Math.sin(a), Math.cos(a)], 1.68, 0.56, 0.6)
  }
  kit.add(new THREE.TorusGeometry(3, 0.28, 5, 24).rotateX(Math.PI / 2).scale(1, 0.5, 1).translate(0, 0.5, 0), 0x8a5a3c)
  for (let i = 0; i < 8; i++) kit.add(new THREE.BoxGeometry(0.25, 0.45, 0.25).translate(Math.cos(i * 0.785) * 3, 0.22, Math.sin(i * 0.785) * 3), PAINT.stone)
  const group = new THREE.Group()
  group.add(kit.mesh(), leaf.mesh('folhas'))
  group.position.set(at[0], 0.05 + height(...at), -at[1])
  return group
}

/**
 * Teatro Álvaro de Carvalho, pela foto da Rua dos Ilhéus: a frente é a ponta sul (+x), creme, com pórtico, escada e
 * três portas em arco na sacada; as laterais são brancas, com sacadinhas de ferro. Medidas aproximadas.
 */
const PORCH = { half: 4.6, out: 2.6, floor: 1.2, steps: 4 }
function theatre(L: number, W: number, H: number): THREE.Mesh {
  const kit = new Kit(), cream = PAINT.theatre, x = L / 2, z = W / 2, half = H * 0.5, white = 0xf3f1ea, green = 0x2c8179, iron = 0x2f3436
  const { half: p, out, floor, steps } = PORCH
  kit.box(-x, x - 0.3, 0, H, -z, z, white)
  kit.box(x - 0.3, x, 0, H, -z, z, cream)
  // Embasamento, cornija dupla e cunhais creme.
  kit.box(-x - 0.08, x + 0.08, 0, 0.7, -z - 0.08, z + 0.08, 0xd9c48f)
  kit.box(-x - 0.18, x + 0.18, H - 1.75, H - 1.55, -z - 0.18, z + 0.18, cream)
  kit.box(-x - 0.3, x + 0.3, H - 0.3, H, -z - 0.3, z + 0.3, cream)
  for (const cx of [-x, x]) for (const cz of [-z, z]) kit.box(cx - 0.45, cx + 0.06 + (cx > 0 ? 0.04 : 0.4), 0.7, H - 0.3, cz - (cz > 0 ? 0.45 : 0.1), cz + (cz > 0 ? 0.1 : 0.45), cream)
  kit.hip(-x + 1.2, x - 1.2, -z + 1.2, z - 1.2, H, 2.2)
  const corners: [number, number][] = [[-x, z], [x, z], [x, -z], [-x, -z]]
  corners.forEach((a, i) => rail(kit, a, corners[(i + 1) % 4], H, cream))
  // Brasão no meio da platibanda.
  const crest = new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(x - 0.2, H, 0)
  kit.box(x - 0.3, x + 0.25, H, H + 1.1, -3.1, 3.1, cream)
  const scroll = new THREE.Shape()
  scroll.moveTo(-2.4, 0); scroll.lineTo(2.4, 0); scroll.quadraticCurveTo(1.7, 0.3, 1.5, 0.9); scroll.quadraticCurveTo(0, 1.9, -1.5, 0.9); scroll.quadraticCurveTo(-1.7, 0.3, -2.4, 0)
  kit.add(slab(scroll, 0.4).translate(0, 1.1, 0), white, crest)
  kit.add(new THREE.CylinderGeometry(0.42, 0.42, 0.5, 14).rotateX(Math.PI / 2).translate(0, 1.75, 0.25), 0x4c7a52, crest)

  const wall: [number, number, number, number] = [x, z, x, -z], at = (s: number) => facing(...wall, z - s)
  for (const s of [-3, 0, 3]) {
    opening(kit, at(s), 1.5, 3.3, half + 0.75, green, cream)
    door(kit, at(s).multiply(new THREE.Matrix4().makeTranslation(0, floor, 0)), 1.5, 3)
    for (const e of [-1.45, 1.45]) if (Math.abs(s + e) < 4.4) kit.add(new THREE.BoxGeometry(0.22, 0.5, 0.3).translate(e, half + 2.6, 0.2), iron, at(s))
  }
  for (const s of [-z + 1.9, z - 1.9]) for (const [y, h] of [[1.9, 1.7], [half + 1.2, 1.9]]) {
    kit.add(new THREE.BoxGeometry(1.5, h + 0.3, 0.12).translate(0, y + h / 2, 0.05), cream, at(s))
    kit.add(new THREE.BoxGeometry(1.15, h, 0.16).translate(0, y + h / 2, 0.06), PAINT.dark, at(s))
  }
  // Pórtico: piso alto, pilares, laje com sacada de ferro, escada no meio e muretas.
  kit.box(x, x + out, 0, floor, -p, p, cream)
  for (const s of [-p + 0.35, -1.5, 1.5, p - 0.35]) kit.box(x + out - 0.7, x + out - 0.1, floor, half + 0.1, s - 0.3, s + 0.3, white)
  kit.box(x, x + out + 0.15, half + 0.05, half + 0.55, -p - 0.15, p + 0.15, cream)
  for (const y of [0.62, 1.45]) {
    kit.box(x + out - 0.06, x + out, half + y, half + y + 0.06, -p, p, iron)
    for (const s of [-p, p - 0.06]) kit.box(x, x + out, half + y, half + y + 0.06, s, s + 0.06, iron)
  }
  for (let s = -p; s <= p + 0.01; s += 0.3) kit.box(x + out - 0.045, x + out - 0.015, half + 0.55, half + 1.45, s - 0.015, s + 0.015, iron)
  for (let i = 0; i < steps; i++) kit.box(x + out + i * 0.34, x + out + (i + 1) * 0.34, 0, floor - ((i + 1) * floor) / (steps + 1), -p + 0.9, p - 0.9, PAINT.stone)
  for (const s of [-p, p - 0.6]) kit.box(x + out - 0.1, x + out + steps * 0.34 + 0.2, 0, floor + 0.15, s, s + 0.6, cream)

  // Laterais: vãos em arco com sacadinha de ferro e óculos embaixo da cornija.
  for (const side of [[-x + 3, z, x - 3, z], [x - 3, -z, -x + 3, -z]] as [number, number, number, number][]) {
    const length = L - 6, n = Math.floor(length / 3.7)
    for (let i = 0; i < n; i++) {
      const m = facing(...side, (length * (i + 0.5)) / n)
      opening(kit, m, 1.25, 3, half - 1.7, green, cream)
      kit.add(new THREE.BoxGeometry(1.9, 0.2, 0.62).translate(0, half - 1.75, 0.3), cream, m)
      for (const y of [0.45, 0.95]) kit.add(new THREE.BoxGeometry(1.8, 0.06, 0.06).translate(0, half - 1.7 + y, 0.56), iron, m)
      for (let k = 0; k < 9; k++) kit.add(new THREE.BoxGeometry(0.03, 0.95, 0.03).translate(-0.88 + k * 0.22, half - 1.2, 0.56), iron, m)
      oculus(kit, m, 0.24, H - 2.5, cream)
    }
  }
  // Fundos: só janelas.
  row(kit, [-x, -z + 1.5, -x, z - 1.5], 3.6, 1.2, 2.4, half + 0.6, green)
  return kit.mesh()
}

/** Platibanda de balaústres simples, sem vasos. */
function rail(kit: Kit, a: [number, number], b: [number, number], y: number, color: number) {
  const box = (x0: number, z0: number, x1: number, z1: number, w: number, y0: number, y1: number) =>
    kit.box(Math.min(x0, x1) - w, Math.max(x0, x1) + w, y + y0, y + y1, Math.min(z0, z1) - w, Math.max(z0, z1) + w, color)
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]), on = (t: number): [number, number] => [a[0] + ((b[0] - a[0]) * t) / length, a[1] + ((b[1] - a[1]) * t) / length]
  for (const [y0, y1] of [[0, 0.2], [0.9, 1.08]]) box(...a, ...b, 0.17, y0, y1)
  const n = Math.max(2, Math.round(length / 3.6))
  for (let i = 0; i <= n; i++) box(...on((length * i) / n), ...on((length * i) / n), 0.32, 0.2, 0.9)
  for (let t = 0.4; t < length; t += 0.4) box(...on(t), ...on(t), 0.09, 0.2, 0.9)
}

/** Corpo do pórtico do teatro, que fica fora do contorno do mapa. */
function porch(mesh: THREE.Mesh, place: Place, street: Patch) {
  const ring = place.building!.p[0], length = Math.max(Math.hypot(ring[1][0] - ring[0][0], ring[1][1] - ring[0][1]), Math.hypot(ring[2][0] - ring[1][0], ring[2][1] - ring[1][1]))
  const a = mesh.rotation.y, deep = PORCH.out + PORCH.steps * 0.34 + 0.2, x = length / 2 + deep / 2
  street.block(mesh.position.x + x * Math.cos(a), -mesh.position.z + x * Math.sin(a), [Math.cos(a), Math.sin(a)], deep, PORCH.half * 2)
  return mesh
}

/** Corpos das mesas do vão: a mesa e uma fileira de cadeiras de cada lado. */
function tables(mesh: THREE.Mesh, street: Patch, place: Place) {
  clutter(place.building!, street)
  const a = mesh.rotation.y
  // Varal de lâmpadas no eixo do vão.
  for (let i = -3; i <= 3; i++) street.light(mesh.position.x + i * 7.8 * Math.cos(a), -mesh.position.z + i * 7.8 * Math.sin(a), 4.6, 11, 0.9)
  for (const [x, z] of TABLES) for (const [side, deep, top] of [[0, 0.9, 0.89], [-0.86, 0.44, 0.55], [0.86, 0.44, 0.55]]) {
    const n = z + side
    street.block(mesh.position.x + x * Math.cos(a) + n * Math.sin(a), -mesh.position.z + x * Math.sin(a) - n * Math.cos(a), [Math.cos(a), Math.sin(a)], side ? 2.4 : 3, deep, top)
  }
  for (const [x, z, r] of [...POSTS.map((x) => [x, 0, 0.42]), ...HEATERS.map(([x, z]) => [x, z, 0.28])])
    street.post(mesh.position.x + x * Math.cos(a) + z * Math.sin(a), -mesh.position.z + x * Math.sin(a) - z * Math.cos(a), r)
  return mesh
}

/** Modelos que uma ficha pode pedir em model. */
const MODELS: Record<string, (place: Place, street: Patch) => THREE.Object3D> = {
  mercado: (place, street) => tables(fitted(place, market), street, place),
  alfandega: (place) => fitted(place, customs),
  teatro: (place, street) => porch(fitted(place, theatre), place, street),
  catedral(place, street) {
    furniture(place.front!, street)
    return fronted(place, cathedral)
  },
  palacio: (place) => fronted(place, palace),
  figueira: (place, street) => figTree(place.at, street),
  rodoviaria: (place) => fitted(place, busStation),
  centrosul: (place) => fitted(place, conventions),
  assembleia: (place) => fitted(place, assembly),
  shopping: (place) => fitted(place, mall),
  villa: (place) => fitted(place, villa),
  cic: (place) => culture(place.at, level(place)),
  'igreja-lagoa': (place) => fitted(place, lagoonChurch),
  mirante: lookout(-1.95, 0.55),
  'mirante-mole': lookout(-1.45, 0.95),
  reitoria: (place) => fronted(place, rectory),
  trindade: (place, street) => belfry(fronted(place, trinity), street),
  eventos: (place) => fronted(place, events),
  biblioteca: (place) => fronted(place, library),
}

/** Desenho próprio do lugar, ou null se a ficha não pedir nenhum. */
export function landmark(place: Place, street: Patch): THREE.Object3D | null {
  if (!place.model) return null
  if (!MODELS[place.model]) throw new Error(`Lugar ${place.id}: não existe o modelo "${place.model}"`)
  const model = MODELS[place.model](place, street)
  // À noite, refletores no pé dos prédios históricos.
  if (place.building) model.traverse((o) => { if (o instanceof THREE.Mesh && o.material.name === 'reboco') floodlit(o.material, level(place), Math.max(14, place.building!.h * 1.2)) })
  return model
}
