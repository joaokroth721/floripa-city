import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { facing, Kit, PAINT } from './landmarks.ts'
import type { Patch } from './street.ts'
import type { Point } from './types.ts'

// Marcos da Trindade e do campus da UFSC. Formas e cores pelas fotos de docs/referencias-street-view/19 e 36, só como
// referência; medidas, número de vãos e o que as fotos não mostram são aproximados. Sem letreiros nem logotipos.
// Em todos, a frente é z = 0, com x ao longo dela, e o prédio vai para -z.

const C = { white: 0xf1efe8, slab: 0xe4e0d6, concrete: 0xbab4a8, glass: 0x35505f, sky: 0x55788c, dark: 0x2b2f33, brick: 0xc88d79, salmon: 0xd7a184, tileLine: 0xd3cfc5,
  cream: 0xe9e0cd, fin: 0xb9ac97, blue: 0x2f4f9e, steel: 0x54392f, bell: 0xa58a4a, metal: 0x9aa0a3 }

/** Prisma de planta qualquer (x, z), de y0 a y1. */
function prism(kit: Kit, plan: Point[], y0: number, y1: number, color: number) {
  const shape = new THREE.Shape(plan.map(([x, z]) => new THREE.Vector2(x, -z)))
  kit.add(new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y0, 0), color)
}

/** Barra inclinada de seção quadrada. */
function bar(kit: Kit, from: THREE.Vector3, to: THREE.Vector3, w: number, color: number) {
  const d = to.clone().sub(from), turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())
  kit.add(new THREE.BoxGeometry(w, d.length(), w), color, new THREE.Matrix4().makeRotationFromQuaternion(turn).setPosition(from.clone().add(to).multiplyScalar(0.5)))
}

/** Faixa de janelas com montantes claros, numa parede dada por facing. */
function strip(kit: Kit, at: THREE.Matrix4, w: number, y0: number, y1: number, step: number, glass = C.glass, post = C.white) {
  kit.add(new THREE.BoxGeometry(w, y1 - y0, 0.1).translate(0, (y0 + y1) / 2, 0.02), glass, at)
  const n = Math.max(1, Math.round(w / step))
  for (let i = 0; i <= n; i++) kit.add(new THREE.BoxGeometry(0.12, y1 - y0, 0.14).translate(-w / 2 + (w * i) / n, (y0 + y1) / 2, 0.08), post, at)
}

/**
 * Painel de mosaico: desenho abstrato próprio, com ondas, morros e sóis em cacos de meio metro. Não reproduz o painel de verdade.
 * Uma peça só por cor, para o desenho não se desmanchar visto de longe.
 */
function mosaic(kit: Kit, at: THREE.Matrix4, w: number, y0: number, h: number, seed: number) {
  const colors = [0x1f4e79, 0x2f7f9e, 0x7fb7b2, 0xf0e2bd, 0xe3a63c, 0xc4562f, 0x5e7f46, 0x7a2f3b], tile = 0.42
  const parts: THREE.BufferGeometry[][] = colors.map(() => []), columns = Math.round(w / tile), rows = Math.round(h / tile)
  const suns: [number, number, number][] = [[0.18, 0.66, 1.3], [0.56, 0.5, 1.6], [0.84, 0.7, 1.1]]
  for (let i = 0; i < columns; i++) for (let j = 0; j < rows; j++) {
    const x = (i + 0.5) / columns * w, y = (j + 0.5) / rows * h, luck = Math.abs(Math.sin(i * 12.9898 + j * 78.233 + seed) * 43758.5453) % 1
    const sea = h * 0.34 + Math.sin(x * 0.7 + seed) * 0.35, hill = h * 0.55 + Math.sin(x * 0.33 + seed * 2) * 0.6 + Math.sin(x * 0.9) * 0.2
    const ring = suns.map(([a, b, r]) => Math.hypot(x - a * w, y - b * h) / r).find((d) => d < 1)
    let k = y < sea ? (Math.floor((y + Math.sin(x * 1.3 + seed) * 0.3) / 0.42) + 9) % 3 : ring !== undefined ? ring < 0.45 ? 5 : 4 : y < hill ? 6 : 3
    if (luck > 0.86) k = [3, 0, 1, 4, 5, 7, 2, 2][k]
    parts[k].push(new THREE.PlaneGeometry(w / columns - 0.05, h / rows - 0.05).translate(x - w / 2, y0 + y, 0.16))
  }
  kit.add(new THREE.BoxGeometry(w + 0.3, h + 0.3, 0.14).translate(0, y0 + h / 2, 0.07), 0xcfc6b2, at)
  parts.forEach((list, k) => { if (list.length) kit.add(mergeGeometries(list), colors[k], at) })
}

const straight = (x: number, z = 0) => new THREE.Matrix4().setPosition(x, 0, z)

/** Reitoria: corpo comprido e baixo de tijolo rosado e laje branca, com a entrada envidraçada, e atrás o bloco de três andares. */
export function rectory(L: number, D: number, H: number): THREE.Mesh {
  const kit = new Kit(), x = L / 2, low = 4.3, deep = 15, door = 8
  kit.box(-x, x, 0, low, -deep, -1.2, C.cream)
  kit.box(-x, x, 0, low, -D, -D + 6, C.cream)
  for (const s of [-1, 1]) kit.box(s > 0 ? x - 12 : -x, s > 0 ? x : -x + 12, 0, low, -D + 6, -deep, C.cream)
  // Lajes finas com beiral largo.
  kit.box(-x - 0.6, x + 0.6, low, low + 0.4, -deep - 0.6, 0.5, C.white)
  kit.box(-x - 0.6, x + 0.6, low, low + 0.35, -D - 0.6, -D + 6.6, C.white)
  for (const s of [-1, 1]) kit.box(s > 0 ? x - 12.6 : -x - 0.6, s > 0 ? x + 0.6 : -x + 12.6, low - 0.02, low + 0.33, -D + 6, -deep, C.white)
  // Frente: peitoril de tijolo, janelas em fita e, dos dois lados da entrada, o mosaico.
  for (const s of [-1, 1]) {
    const w = x - door - 23, mid = s * (door + 23 + w / 2)
    kit.box(mid - w / 2, mid + w / 2, 0, 1.7, -1.3, -1, C.brick)
    strip(kit, straight(mid, -1.15), w, 1.8, 3.6, 2.4)
    mosaic(kit, straight(s * (door + 11.5), -1.2), 21, 0.45, 3.35, s * 3.1)
  }
  kit.box(-door, door, 0.05, low, -1.25, -1.1, C.dark)
  strip(kit, straight(0, -1.05), door * 2, 0.1, low - 0.3, 2)
  // Marquise da entrada sobre colunas finas.
  kit.box(-door - 1, door + 1, 3.5, 3.85, -1, 5.2, C.white)
  for (const px of [-door, -door / 3, door / 3, door]) kit.box(px - 0.14, px + 0.14, 0, 3.5, 4.4, 4.68, C.white)
  for (const [a, b, c, d] of [[x, -1.2, x, -deep], [-x, -deep, -x, -1.2], [x, -D, -x, -D]]) {
    const w = Math.hypot(c - a, d - b)
    strip(kit, facing(a, b, c, d, w / 2), w - 2, 1.8, 3.6, 2.4)
  }
  // Bloco de trás: lajes brancas, vidro corrido e brises verticais.
  const x0 = -34, x1 = 24, z0 = -D + 5, z1 = -deep - 3, floors = 3, step = H / floors
  kit.box(x0, x1, 0, H, z0, z1, C.white)
  for (let f = 0; f < floors; f++) for (const wall of [[x0, z1, x1, z1], [x1, z0, x0, z0]] as [number, number, number, number][])
    strip(kit, facing(...wall, (x1 - x0) / 2), x1 - x0 - 1, f * step + 0.95, (f + 1) * step - 0.45, 1.9, C.sky)
  for (const wx of [x0 - 0.1, x1 - 0.5]) kit.box(wx, wx + 0.6, 0, H + 0.7, z0 - 0.5, z1 + 0.7, C.white)
  kit.box(x0 - 0.1, x1 + 0.1, H, H + 0.7, z0 - 0.5, z1 + 0.7, C.white)
  kit.box(-8, 2, H + 0.7, H + 3.1, z0 + 2, z1 - 3, C.cream)
  return kit.mesh()
}

/** Planta da igreja da Trindade: leque aberto para a frente. A mesma, em metros do mapa, está em plot, na ficha. */
export const NAVE: Point[] = [[-15.6, -6.6], [-10, -3], [-3.1, 0], [6.5, 0], [15.6, -2.6], [14, -18], [8, -30], [-9, -30], [-12, -17]]
/** Pé da torre dos sinos, no jardim da frente. */
export const BELFRY: Point = [12, 9.5]

/** Igreja da Santíssima Trindade: salão em leque, faixa de vitrais azuis entre costelas de concreto e a torre de sinos aberta. */
export function trinity(_L: number, _D: number, H: number): THREE.Mesh {
  const kit = new Kit(), front = NAVE.slice(0, 5), grow = (k: number): Point[] => NAVE.map(([x, z]) => [x * k, -13 + (z + 13) * k])
  prism(kit, NAVE, 0, H, C.cream)
  prism(kit, grow(1.045), H, H + 0.55, C.white)
  prism(kit, grow(0.8), H + 0.55, H + 1.25, C.fin)
  prism(kit, grow(0.45), H + 1.25, H + 2.1, C.white)
  const band0 = H * 0.55, band1 = H * 0.86
  front.slice(1).forEach((b, i) => {
    const a = front[i], w = Math.hypot(b[0] - a[0], b[1] - a[1]), at = facing(...a, ...b, w / 2)
    kit.add(new THREE.BoxGeometry(w, band1 - band0, 0.12).translate(0, (band0 + band1) / 2, 0.03), C.blue, at)
    // Vidros de azuis diferentes e costelas que passam da platibanda.
    const n = Math.max(2, Math.round(w / 1.3))
    for (let k = 0; k < n; k++) if ((k + i) % 3 !== 0) kit.add(new THREE.BoxGeometry(w / n - 0.12, (band1 - band0) * 0.55, 0.06).translate(-w / 2 + (w * (k + 0.5)) / n, band0 + (band1 - band0) * ((k * 7 + i) % 5 < 2 ? 0.3 : 0.7), 0.1), (k + i) % 2 ? 0x5f86cf : 0x1f3a86, at)
    for (let k = 0; k <= Math.round(w / 2.6); k++) kit.add(new THREE.BoxGeometry(0.28, H + 0.75, 0.5).translate(-w / 2 + (w * k) / Math.round(w / 2.6), (H + 0.75) / 2, 0.18), C.fin, at)
    // Térreo: portas de vidro sob a marquise.
    kit.add(new THREE.BoxGeometry(w - 0.4, 2.9, 0.1).translate(0, 1.5, 0.03), i % 3 ? C.dark : C.glass, at)
  })
  prism(kit, [[-11.5, -4], [-4, 0.2], [7, 0.2], [13, -1.6], [12.4, 2.4], [6.8, 4], [-5.4, 4], [-12.8, -0.4]], 3.45, 3.85, C.white)
  for (const [px, pz] of [[-11.4, -0.4], [-4.6, 3.3], [6.2, 3.3], [11.8, 1.8]]) kit.add(new THREE.CylinderGeometry(0.16, 0.16, 3.45, 8).translate(px, 1.72, pz), C.white)
  // Torre: dois pés que se afastam embaixo e se abrem em V em cima, com três lajes, sinos e a cruz.
  const [tx, tz] = BELFRY, v = (x: number, y: number, z = 0) => new THREE.Vector3(tx + x, y, tz + z), top = H * 2.15
  for (const s of [-1, 1]) for (const z of [-0.95, 0.95]) {
    bar(kit, v(s * (s > 0 ? 3.4 : 1.35), -0.4, z), v(s * 1.3, top * 0.55, z), 0.42, C.steel)
    bar(kit, v(s * 1.3, top * 0.55, z), v(s * 1.25, top * 0.86, z), 0.42, C.steel)
    bar(kit, v(s * 1.25, top * 0.86, z), v(s * 2.7, top, z), 0.42, C.steel)
  }
  for (const [i, t] of [0.55, 0.67, 0.78, 0.88].entries()) {
    kit.box(tx - 1.7, tx + 1.7, top * t - 0.18, top * t + 0.18, tz - 1.25, tz + 1.25, C.steel)
    if (i < 3) kit.add(new THREE.CylinderGeometry(0.22, 0.52, 0.85, 12).translate(tx + (i - 1) * 0.3, top * (t + 0.055), tz), C.bell)
  }
  kit.box(tx - 0.13, tx + 0.13, top * 0.88, top + 2.4, tz - 0.13, tz + 0.13, C.steel)
  kit.box(tx - 0.85, tx + 0.85, top + 1.25, top + 1.5, tz - 0.13, tz + 0.13, C.steel)
  return kit.mesh()
}

/** Corpos dos pés da torre, que fica fora da planta. */
export function belfry(mesh: THREE.Mesh, street: Patch) {
  const a = mesh.rotation.y
  for (const dx of [-1.35, 3.4]) {
    const x = BELFRY[0] + dx, z = BELFRY[1]
    street.block(mesh.position.x + x * Math.cos(a) + z * Math.sin(a), -mesh.position.z + x * Math.sin(a) - z * Math.cos(a), [Math.cos(a), Math.sin(a)], 0.7, 2.5)
  }
  return mesh
}

/** Centro de Cultura e Eventos: grande parede de azulejo claro, sacada salmão com vidro corrido e a entrada funda embaixo dela. */
export const HALL = { half: 14, deep: 5.5, shift: -3 }
export function events(L: number, D: number, H: number): THREE.Mesh {
  const kit = new Kit(), x = L / 2, { half, deep, shift } = HALL, a = shift - half, b = shift + half, open = 3.9
  kit.box(-x, a, 0, H, -D, 0, C.white)
  kit.box(b, x, 0, H, -D, 0, C.white)
  kit.box(a, b, 0, open, -D, -deep, C.cream)
  kit.box(a, b, open, H, -D, 0, C.white)
  // Juntas do azulejo.
  for (let y = 1; y < H; y += 1) for (const [p, q] of y < open + 3.6 ? [[-x, a], [b, x]] : [[-x, x]]) kit.box(p, q, y - 0.02, y + 0.02, 0, 0.03, C.tileLine)
  for (let p = -x + 1.5; p < x; p += 1.5) kit.box(p - 0.02, p + 0.02, p > a && p < b ? open + 3.6 : 0, H, 0, 0.03, C.tileLine)
  // Entrada: vidro no fundo, painel colorido e pilares.
  strip(kit, straight(shift + 4, -deep + 0.05), half * 2 - 9, 0.1, 3.1, 2.2, C.dark, C.metal)
  mosaic(kit, straight(a + 4, -deep), 6.6, 0.5, 2.5, 7.7)
  for (const px of [a + 0.6, shift - 4.5, shift + 4.5, b - 0.6]) kit.box(px - 0.45, px + 0.45, 0, open, -1.4, -0.5, C.concrete)
  // Sacada.
  kit.box(a - 1, b + 1, open - 0.1, open + 1.2, -0.2, 2.6, C.salmon)
  kit.box(a - 1.02, b + 1.02, open - 0.2, open - 0.08, -0.2, 2.65, C.white)
  strip(kit, straight(shift), half * 2 - 1, open + 1.2, open + 3.2, 2.3, C.glass, C.dark)
  for (const y of [open + 1.55, open + 2.05]) kit.box(a - 1, b + 1, y, y + 0.06, 2.5, 2.56, C.metal)
  for (let p = a - 1; p <= b + 1; p += 2.3) kit.box(p, p + 0.06, open + 1.2, open + 2.1, 2.5, 2.56, C.metal)
  // Auditório em cima e laterais com poucas janelas.
  kit.box(-x - 0.2, x + 0.2, H, H + 0.5, -D - 0.2, 0.2, C.slab)
  kit.box(-x + 5, x - 14, H + 0.5, H + 3.4, -D + 5, -9, C.concrete)
  for (const wall of [[x, 0, x, -D], [-x, -D, -x, 0]] as [number, number, number, number][]) for (const y of [1.4, open + 1.6])
    strip(kit, facing(...wall, D / 2), D - 9, y, y + 1.8, 3, C.glass)
  strip(kit, facing(x, -D, -x, -D, L / 2), L - 8, 1.4, 3.2, 3, C.glass)
  return kit.mesh()
}

/** Biblioteca Universitária: dois andares largos de concreto, o de cima em balanço e protegido por brises. As fotos só mostram o interior. */
export function library(L: number, D: number, H: number): THREE.Mesh {
  const kit = new Kit(), x = L / 2, mid = H * 0.46
  kit.box(-x + 1.6, x - 1.6, 0, mid, -D + 1.6, -1.6, C.cream)
  kit.box(-x, x, mid - 0.25, H, -D, 0, C.concrete)
  kit.box(-x - 0.7, x + 0.7, H - 0.1, H + 0.55, -D - 0.7, 0.7, C.slab)
  kit.box(-x - 0.7, x + 0.7, mid - 0.45, mid, -D - 0.7, 0.7, C.slab)
  const walls: [number, number, number, number][] = [[-x, 0, x, 0], [x, 0, x, -D], [x, -D, -x, -D], [-x, -D, -x, 0]]
  walls.forEach((wall, i) => {
    const w = Math.hypot(wall[2] - wall[0], wall[3] - wall[1]), at = facing(...wall, w / 2), inner = at.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, -1.6))
    strip(kit, inner, w - (i ? 10 : 6), i ? 1.3 : 0.2, mid - 0.6, 3, C.glass, C.metal)
    kit.add(new THREE.BoxGeometry(w - 1, H - mid - 1, 0.1).translate(0, (H + mid) / 2, 0.02), C.glass, at)
    const n = Math.round(w / 2.1)
    for (let k = 0; k <= n; k++) kit.add(new THREE.BoxGeometry(0.2, H - mid, 0.6).translate(-w / 2 + (w * k) / n, (H + mid) / 2, 0.33), C.slab, at)
    for (let k = 0; k <= Math.round(w / 8.4); k++) kit.add(new THREE.BoxGeometry(0.5, mid, 0.5).translate(-w / 2 + 0.4 + ((w - 0.8) * k) / Math.round(w / 8.4), mid / 2, -0.35), C.concrete, at)
  })
  // Marquise da entrada e lanternins na cobertura.
  kit.box(-5, 5, 3, 3.3, -1.6, 6, C.white)
  for (const px of [-4.5, 4.5]) kit.box(px - 0.15, px + 0.15, 0, 3, 5.4, 5.7, C.white)
  for (let k = -3; k <= 3; k++) {
    kit.box(k * 10.5 - 2.4, k * 10.5 + 2.4, H + 0.5, H + 1.5, -D + 9, -9, C.white)
    kit.box(k * 10.5 - 2.45, k * 10.5 - 2.4, H + 0.7, H + 1.3, -D + 9.5, -9.5, PAINT.dark)
  }
  return kit.mesh()
}
