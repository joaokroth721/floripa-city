import * as THREE from 'three'
import { chunks } from './chunks.ts'
import { drape } from './drape.ts'
import { paintMaterial } from './glow.ts'
import { facing, Kit, opening, PAINT, slab } from './landmarks.ts'
import { height } from './relief.ts'
import { once } from './shared.ts'
import { type P3, Solid } from './solid.ts'
import type { Patch } from './street.ts'
import type { Place } from './places/index.ts'
import type { Point } from './types.ts'

// Marcos da Lagoa da Conceição, conferidos com as fotos 20 a 22 de docs/referencias-street-view; medidas aproximadas.
const WHITE = 0xf4f1e8, STONE = 0xd9b98a, TILE = 0xa85a3c, DARK = 0x2f3436, DOOR = 0x3c5f86

/** Igreja de N. Sra. da Conceição: nave branca de cantos em pedra, frontão curvo com cruz, torre sineira e capela-mor mais baixa. A frente é a ponta -x. */
export function lagoonChurch(L: number, W: number, H: number): THREE.Mesh {
  const kit = new Kit(), x = L / 2, z = W / 2, front = -x, nave = x - 9, tower = 3.6, wide = z - tower
  const roof = (x0: number, x1: number, z0: number, z1: number, y: number, rise: number) => {
    const s = new THREE.Shape(), m = (z0 + z1) / 2, half = (z1 - z0) / 2 + 0.45
    s.moveTo(-half, 0); s.lineTo(half, 0); s.lineTo(0, rise); s.lineTo(-half, 0)
    kit.add(slab(s, x1 - x0).rotateY(Math.PI / 2).translate(x0, y, m), TILE)
  }
  // Nave, ao lado da torre, e capela-mor nos fundos, mais estreita.
  kit.box(front, nave, 0, H, -z, wide, WHITE)
  roof(front + 0.6, nave + 0.4, -z, wide, H, 2.6)
  const cz = (wide - z) / 2
  kit.box(nave, x, 0, H - 1.8, cz - 2.9, cz + 2.9, WHITE)
  roof(nave, x + 0.4, cz - 2.9, cz + 2.9, H - 1.8, 1.9)
  kit.box(nave - 7, nave + 5, 0, 3.6, wide, z, WHITE)
  kit.box(nave - 7.2, nave + 5.2, 3.6, 3.85, wide, z + 0.25, TILE)
  // Torre: cunhais, cimalhas, sineiras e o remate em pirâmide com coruchéus.
  const top = H + 3.4, tz = wide + tower / 2
  kit.box(front, front + tower, 0, top, wide, z, WHITE)
  const s0 = front + tower / 2
  for (const [y, o] of [[H - 0.2, 0.22], [top - 0.1, 0.3]]) kit.box(front - o, front + tower + o, y, y + 0.35, wide - o, z + o, STONE)
  for (const a of [front, front + tower]) for (const b of [wide, z]) {
    kit.box(a - 0.28, a + 0.28, 0, top, b - 0.28, b + 0.28, STONE)
    kit.add(new THREE.ConeGeometry(0.24, 1.1, 4).rotateY(Math.PI / 4).translate(a, top + 0.8, b), STONE)
  }
  kit.add(new THREE.ConeGeometry(2.1, 2.6, 4).rotateY(Math.PI / 4).translate(s0, top + 1.5, tz), WHITE)
  kit.add(new THREE.ConeGeometry(0.16, 1, 6).translate(s0, top + 3.2, tz), STONE)
  // A torre é vista de quatro lados: sineira em arco em cada um.
  for (let i = 0; i < 4; i++) {
    const at = new THREE.Matrix4().makeRotationY((i * Math.PI) / 2).setPosition(s0 + Math.sin((i * Math.PI) / 2) * tower / 2, 0, tz + Math.cos((i * Math.PI) / 2) * tower / 2)
    if (i !== 2) opening(kit, at, 1, 2, H + 0.7, PAINT.dark, STONE)
  }
  // Fachada: frontão curvo, cruz, cunhais, porta de verga em arco e duas janelas do coro.
  const face = facing(front, -z, front, wide, (z + wide) / 2), half = (z + wide) / 2
  const crest = new THREE.Shape()
  crest.moveTo(-half, 0); crest.lineTo(half, 0); crest.quadraticCurveTo(half - 0.2, 1.1, half * 0.62, 1.5)
  crest.quadraticCurveTo(half * 0.45, 3.3, 0, 3.4); crest.quadraticCurveTo(-half * 0.45, 3.3, -half * 0.62, 1.5); crest.quadraticCurveTo(-half + 0.2, 1.1, -half, 0)
  kit.add(slab(crest, 0.75).scale(1.03, 1.04, 1).translate(0, H, -0.8), STONE, face)
  kit.add(slab(crest, 0.8).translate(0, H, -0.72), WHITE, face)
  kit.add(new THREE.BoxGeometry(half * 2 + 0.5, 0.35, 0.5).translate(0, H, 0.05), STONE, face)
  for (const s of [-1, 1]) kit.add(new THREE.BoxGeometry(0.6, H, 0.35).translate(s * (half - 0.2), H / 2, 0.02), STONE, face)
  kit.add(new THREE.BoxGeometry(0.12, 1.5, 0.12).translate(0, H + 4.2, -0.3), DARK, face)
  kit.add(new THREE.BoxGeometry(0.8, 0.12, 0.12).translate(0, H + 4.45, -0.3), DARK, face)
  opening(kit, face, 1.9, 3.7, 0, DOOR, STONE)
  for (const s of [-1, 1]) opening(kit, face.clone().multiply(new THREE.Matrix4().makeTranslation(s * 2, 0, 0)), 1, 1.9, H - 2.7, DOOR, STONE)
  kit.add(new THREE.CylinderGeometry(0.55, 0.55, 0.3, 16).rotateX(Math.PI / 2).translate(0, H + 1.6, 0.05), DARK, face)
  // Janelas altas da nave.
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) {
    const a = front + tower + 2.4 + i * ((nave - front - tower - 4) / 4)
    if (s > 0 && a > nave - 7.5) continue
    const at = new THREE.Matrix4().makeRotationY(s > 0 ? 0 : Math.PI).setPosition(a, 0, s > 0 ? wide : -z)
    opening(kit, at, 0.95, 2, H - 3.1, DOOR, STONE)
  }
  return kit.mesh()
}

/** Mirante: piso de pedra em leque na beira da curva e o guarda-corpo curvo de barras claras com montantes azuis. */
export const lookout = (from: number, to: number) => ({ at }: Place, street: Patch): THREE.Object3D => {
  const r = 9, n = 14, floor = new Solid(), rail = new Solid(), group = new THREE.Group()
  const on = (i: number, k = r): Point => [at[0] + Math.cos(from + ((to - from) * i) / n) * k, at[1] + Math.sin(from + ((to - from) * i) / n) * k]
  for (let i = 0; i < n; i++) {
    const a = on(i), b = on(i + 1)
    for (let k = 0; k < 4; k++) {
      const p = on(i, 1 + k * 2.05), q = on(i + 1, 1 + k * 2.05), u = on(i + 1, 3.05 + k * 2.05), v = on(i, 3.05 + k * 2.05)
      floor.face([[...p, 0.12], [...v, 0.12], [...u, 0.12], [...q, 0.12]], (i + k) % 2 ? 0xa39787 : 0x978b7c)
    }
    const z0 = height(...a), z1 = height(...b), dir: Point = [(b[0] - a[0]) / Math.hypot(b[0] - a[0], b[1] - a[1]), (b[1] - a[1]) / Math.hypot(b[0] - a[0], b[1] - a[1])]
    // Mureta de pedra por baixo, barras e corrimão escuro.
    const bar = (low: number, high: number, w: number, color: number) => {
      const out = (p: Point, z: number, s: number): P3 => [p[0] - dir[1] * -s * w, p[1] + dir[0] * -s * w, z]
      for (const s of [1, -1]) {
        const ring: P3[] = [out(a, z0 + low, s), out(b, z1 + low, s), out(b, z1 + high, s), out(a, z0 + high, s)]
        rail.face(s > 0 ? ring : ring.reverse(), color)
      }
      rail.face([out(a, z0 + high, 1), out(b, z1 + high, 1), out(b, z1 + high, -1), out(a, z0 + high, -1)], color)
    }
    bar(-1.6, 0.25, 0.16, 0x9a8f80)
    for (let k = 0; k < 5; k++) bar(0.38 + k * 0.15, 0.42 + k * 0.15, 0.02, 0xdfe4e6)
    bar(1.1, 1.18, 0.04, 0x3a4147)
    street.block((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, dir, Math.hypot(b[0] - a[0], b[1] - a[1]), 0.3, 1.2)
    if (i % 2 === 0) rail.box(...a, dir, 0.09, 0.09, z0, z0 + 1.25, 0x5f9fd0)
  }
  const deck = new THREE.Mesh(drape(floor.geometry()), once('pintura', paintMaterial))
  deck.receiveShadow = true
  group.add(deck, rail.mesh(once('pintura', paintMaterial)))
  // Peças que não são de Kit: ficam inteiras, sem versão do meio nem de longe (src/places/scene.ts).
  for (const part of group.children) part.userData.whole = true
  return group
}

/** Trapiches do dado aberto na margem da lagoa: x, y do meio, rumo para a água, comprimento e largura. */
const PIERS = [
  [10631.5, -823.7, -3.07, 11.7, 3], [8531.4, 204.1, -0.52, 8.6, 2.2], [8625.3, -404.8, 0.26, 26.8, 2.6], [10649.5, -606.9, -2.6, 16.7, 3],
  [10524.3, -995.3, 1.68, 16.9, 2.1], [8521.7, -525.2, -1.29, 9.3, 2.5], [8492.9, 13.8, 0.17, 17.3, 3], [8580.6, -712.4, -2.49, 8.2, 2.9],
  [8528.3, -523.1, -1.27, 9.0, 2.0], [8543.0, -519.2, -1.34, 10.1, 2.2], [8564.2, -274.5, 0.48, 16.7, 2.4], [8592.7, -327.6, 0.36, 24.8, 3.0],
  [8486.4, -82.0, 0.15, 10.5, 2.4], [8508.9, -136.2, 0.29, 16.2, 3], [10622.7, -965.8, 2.02, 15.9, 3], [8458.2, -539.2, -1.49, 18.5, 3],
  [10670.8, -683.0, 2.99, 11.5, 3], [8551.9, -239.2, 0.35, 16.3, 2.6], [10642.2, -765.0, -1.68, 8.1, 3], [8509.7, -997.3, 2.47, 15.1, 3],
  [8603.2, -380.9, 0.15, 10.7, 2.2], [8577.7, 314.5, -0.89, 7.0, 1.7], [8535.8, -521.2, -1.3, 9.9, 1.8], [10680.1, -534.8, 2.15, 20.9, 3],
  [8602.6, -359.2, 0.29, 21.3, 2.7], [8550.6, -516.9, -1.44, 9.7, 2.3], [10667.6, -714.3, 2.78, 8.6, 2.6], [8544.9, -212.9, 0.29, 20.6, 3],
  [8535.2, -202.1, 0.29, 14.1, 1.8], [10451.1, -1001.7, 1.58, 19.5, 3], [8549.6, -226.3, 0.4, 21.1, 3], [8625.8, -794.9, 2.81, 12.6, 2.0],
  [8514.2, -527.7, -1.29, 9.7, 3.0], [10644.9, -928.5, 2.75, 11.0, 3], [8601.9, 330.3, -0.73, 27.0, 3], [8614.0, -760.0, 2.36, 20.3, 3],
  [8620.2, -394.8, 0.25, 31.6, 2.3], [10581.4, -984.1, 1.99, 15.5, 2.2], [8567.4, -285.9, 0.66, 15.8, 2.9],
]
/** Casco, faixa e cabine das baleeiras. */
const HULLS = [[0xd8433a, 0xf2efe6], [0x2f6fae, 0xf0c23c], [0xf2efe6, 0x2f8f6f], [0xf0c23c, 0x2f5f9e], [0x3f9a5a, 0xf2efe6], [0xe88a3a, 0x2d4f7c]]

/** Baleeira: casco de duas proas, borda alta nas pontas, faixa de cor e, em algumas, uma cabininha. */
function whaler(s: Solid, x: number, y: number, a: number, k: number) {
  const [hull, band] = HULLS[k % HULLS.length], long = 3.4 + (k % 3) * 0.5, n = 6
  const put = (u: number, v: number, z: number): P3 => [x + Math.cos(a) * u - Math.sin(a) * v, y + Math.sin(a) * u + Math.cos(a) * v, z]
  const wide = (t: number) => 1.1 * Math.sqrt(Math.max(0, 1 - Math.abs(t) ** 2.6)), rim = (t: number) => 0.55 + 0.65 * t * t
  for (let i = 0; i < n; i++) {
    const t = -1 + (2 * i) / n, u = -1 + (2 * (i + 1)) / n
    for (const e of [1, -1]) {
      const strip = (z: (t: number) => number, w: (t: number) => number, z2: (t: number) => number, w2: (t: number) => number, color: number) => {
        const p = [put(t * long, -e * w(t), z(t)), put(u * long, -e * w(u), z(u)), put(u * long, -e * w2(u), z2(u)), put(t * long, -e * w2(t), z2(t))]
        s.face(e > 0 ? p : p.reverse(), color)
      }
      strip(() => -0.35, (t) => wide(t) * 0.55, (t) => rim(t) - 0.22, wide, hull)
      strip((t) => rim(t) - 0.22, wide, rim, (t) => wide(t) * 1.03, band)
    }
    s.face([put(t * long, -wide(t), rim(t) - 0.2), put(u * long, -wide(u), rim(u) - 0.2), put(u * long, wide(u), rim(u) - 0.2), put(t * long, wide(t), rim(t) - 0.2)], 0xb58a5a)
  }
  const dir: Point = [Math.cos(a), Math.sin(a)]
  if (k % 3 === 0) {
    s.box(...(put(-0.5, 0, 0).slice(0, 2) as Point), dir, 1.7, 1.25, 0.4, 1.55, WHITE)
    s.box(...(put(-0.5, 0, 0).slice(0, 2) as Point), dir, 2, 1.5, 1.55, 1.65, band)
  } else for (const u of [-1.3, 0, 1.3]) s.box(...(put(u, 0, 0).slice(0, 2) as Point), dir, 0.25, 1.7, 0.5, 0.58, 0x8f6a42)
}

/** Trapichinhos e baleeiras na margem. Anda-se por cima deles: o tabuado fica no nível 0 e jetties, em tools/build_map.py, estica o limite até a ponta. */
export function lagoonShore(): THREE.Object3D {
  const s = new Solid()
  PIERS.forEach(([x, y, a, long, wide], i) => {
    const dir: Point = [Math.cos(a), Math.sin(a)]
    s.box(x, y, dir, long, wide, -0.08, 0.05, i % 2 ? 0x9a7a58 : 0x87694a)
    for (let t = -long / 2 + 1; t < long / 2; t += 3) for (const e of [-1, 1]) {
      const u = e * (wide / 2 - 0.1)
      s.cone(x + dir[0] * t - dir[1] * u, y + dir[1] * t + dir[0] * u, -2.2, 0.7, 0.09, 0.08, 5, 0x6f5a44)
    }
    // Uma encostada no trapiche e, em alguns, outra fundeada mais adiante.
    const e = i % 2 ? 1 : -1, u = e * (wide / 2 + 1.5), t = long / 2 - 2.5
    whaler(s, x + dir[0] * t - dir[1] * u, y + dir[1] * t + dir[0] * u, a, i)
    if (i % 3 !== 1) whaler(s, x + dir[0] * (long / 2 + 14 + (i % 4) * 5) - dir[1] * e * 6, y + dir[1] * (long / 2 + 14 + (i % 4) * 5) + dir[0] * e * 6, a + 0.7 + i, i + 2)
  })
  return chunks(s.mesh(once('pintura', paintMaterial)), 200)
}
