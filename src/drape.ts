import * as THREE from 'three'
import { far, FOLD, height, near } from './relief.ts'

/** Quantas células inclinadas há até cada canto da grade: diz de uma vez se uma área toda é plana. */
const sums = (() => {
  const { cols, rows, h } = near, out = new Int32Array(cols * rows)
  for (let j = 1; j < rows; j++) for (let i = 1; i < cols; i++) {
    const n = j * cols + i, bent = h[n] !== h[n - 1] || h[n] !== h[n - cols] || h[n] !== h[n - cols - 1]
    out[n] = out[n - 1] + out[n - cols] - out[n - cols - 1] + (bent ? 1 : 0)
  }
  return out
})()

function level(x0: number, y0: number, x1: number, y1: number): boolean {
  const { x, y, cols, rows } = near
  const i0 = Math.floor((x0 - x) / FOLD), j0 = Math.floor((y0 - y) / FOLD), i1 = Math.ceil((x1 - x) / FOLD), j1 = Math.ceil((y1 - y) / FOLD)
  if (i0 < 0 || j0 < 0 || i1 >= cols || j1 >= rows) return false
  return sums[j1 * cols + i1] - sums[j0 * cols + i1] - sums[j1 * cols + i0] + sums[j0 * cols + i0] === 0
}

/** Os dois valores caem entre as mesmas dobras? */
const same = (low: number, high: number) => Math.floor(low / FOLD) === Math.floor(high / FOLD)

/** Direção para cima do terreno, suavizada: a luz não mostra as dobras da grade. */
export function upward(x: number, y: number): [number, number, number] {
  const gx = (height(x + FOLD, y) - height(x - FOLD, y)) / FOLD / 2, gy = (height(x, y + FOLD) - height(x, y - FOLD)) / FOLD / 2
  const l = Math.hypot(gx, 1, gy)
  return [-gx / l, 1 / l, gy / l]
}

/**
 * Assenta no terreno uma malha desenhada sobre o plano: corta os triângulos nas dobras da grade e soma a altura do chão.
 * Assim todas as camadas (piso, asfalto, faixa, sombra) dobram juntas e guardam entre si a mesma distância do plano.
 * lit: inclina também as normais, para os pisos. Devolve a própria geometria onde nada precisa mudar.
 */
export function drape(geometry: THREE.BufferGeometry, lit = false): THREE.BufferGeometry {
  const at = geometry.getAttribute('position')
  if (!at?.count) return geometry
  geometry.computeBoundingBox()
  const { min, max } = geometry.boundingBox!
  if (level(min.x, -max.z, max.x, -min.z)) {
    const up = height(min.x, -max.z)
    return up ? geometry.translate(0, up, 0) : geometry
  }
  const names = Object.keys(geometry.attributes), sizes = names.map((n) => geometry.getAttribute(n).itemSize)
  const data = names.map((n) => Array.from(geometry.getAttribute(n).array as Float32Array)), p = data[names.indexOf('position')]
  const from = geometry.index?.array, corners = from?.length ?? at.count, order: number[] = []
  const cuts = new Map<number, number>()
  let count = at.count
  // Coordenada de cada família de dobras: norte-sul, leste-oeste e a diagonal.
  const along = (v: number, k: number) => (k === 0 ? p[v * 3] : k === 1 ? -p[v * 3 + 2] : p[v * 3] - p[v * 3 + 2]) / FOLD
  /** Ponto em que a aresta cruza a dobra; o mesmo para os dois triângulos que a dividem. */
  const cross = (a: number, b: number, k: number, line: number) => {
    if (a > b) [a, b] = [b, a]
    const key = a * 67108864 + b, made = cuts.get(key)
    if (made !== undefined) return made
    const from = along(a, k), t = (line - from) / (along(b, k) - from)
    names.forEach((_, i) => {
      const list = data[i], size = sizes[i]
      for (let c = 0; c < size; c++) list.push(list[a * size + c] + (list[b * size + c] - list[a * size + c]) * t)
    })
    if (k === 0) p[count * 3] = line * FOLD
    else if (k === 1) p[count * 3 + 2] = -line * FOLD
    cuts.set(key, count)
    return count++
  }
  const TINY = 1e-6
  const fold = (shape: number[], k: number) => {
    if (k === 3) {
      for (let i = 2; i < shape.length; i++) order.push(shape[0], shape[i - 1], shape[i])
      return
    }
    let low = Infinity, high = -Infinity
    for (const v of shape) { const s = along(v, k); if (s < low) low = s; if (s > high) high = s }
    let rest = shape
    for (let line = Math.floor(low + TINY) + 1; line < high - TINY; line++) {
      const below: number[] = [], above: number[] = []
      for (let i = 0; i < rest.length; i++) {
        const v = rest[i], w = rest[(i + 1) % rest.length], s = along(v, k) - line, t = along(w, k) - line
        if (s <= TINY) below.push(v)
        if (s >= -TINY) above.push(v)
        if (s < -TINY && t > TINY || s > TINY && t < -TINY) {
          const c = cross(v, w, k, line)
          below.push(c)
          above.push(c)
        }
      }
      if (below.length > 2) fold(below, k + 1)
      rest = above
    }
    if (rest.length > 2) fold(rest, k + 1)
  }
  for (let i = 0; i < corners; i += 3) {
    const t = from ? [from[i], from[i + 1], from[i + 2]] : [i, i + 1, i + 2], [a, b, c] = t
    const x0 = Math.min(p[a * 3], p[b * 3], p[c * 3]), x1 = Math.max(p[a * 3], p[b * 3], p[c * 3])
    const y0 = -Math.max(p[a * 3 + 2], p[b * 3 + 2], p[c * 3 + 2]), y1 = -Math.min(p[a * 3 + 2], p[b * 3 + 2], p[c * 3 + 2])
    // Pequeno demais para cruzar uma dobra: é o caso da maioria (meio-fio, faixas, sombras).
    const s0 = p[a * 3] - p[a * 3 + 2], s1 = p[b * 3] - p[b * 3 + 2], s2 = p[c * 3] - p[c * 3 + 2]
    const single = same(x0, x1) && same(y0, y1) && same(Math.min(s0, s1, s2), Math.max(s0, s1, s2))
    if (single || level(x0, y0, x1, y1)) order.push(a, b, c)
    else fold(t, 0)
  }
  const n = lit ? data[names.indexOf('normal')] : null
  for (let i = 0; i < count; i++) {
    const x = p[i * 3], y = -p[i * 3 + 2]
    p[i * 3 + 1] += height(x, y)
    if (n) [n[i * 3], n[i * 3 + 1], n[i * 3 + 2]] = upward(x, y)
  }
  const out = new THREE.BufferGeometry()
  names.forEach((name, i) => out.setAttribute(name, new THREE.Float32BufferAttribute(data[i], sizes[i])))
  out.setIndex(order)
  geometry.dispose()
  return out
}

/** Inclina com o terreno uma peça baixa e larga que está em (x, y), sem tirar do prumo o que é vertical nela. */
export function lean(m: THREE.Matrix4, gx: number, gy: number): THREE.Matrix4 {
  const e = m.elements
  for (const k of [0, 8]) e[k + 1] += gx * e[k] - gy * e[k + 2]
  return m
}

/** Altura do terreno em uma textura, para os materiais saberem onde fica o pé de cada parede. */
export function landTexture(): { map: THREE.DataTexture; frame: THREE.Vector4 } {
  const { x, y, cell, cols, rows, h } = near
  const map = new THREE.DataTexture(Uint16Array.from(h, (v) => THREE.DataUtils.toHalfFloat(v)), cols, rows, THREE.RedFormat, THREE.HalfFloatType)
  map.magFilter = map.minFilter = THREE.LinearFilter
  map.needsUpdate = true
  // Origem do primeiro texel e quanto um metro vale na textura.
  return { map, frame: new THREE.Vector4(x - cell / 2, y - cell / 2, 1 / (cols * cell), 1 / (rows * cell)) }
}

/** O terreno fora da área jogável: a grade fina em volta dela e a aberta até o horizonte, sem as células que skip esconde. */
export function outside(skip: (x: number, y: number) => boolean): { position: number[]; normal: number[]; index: number[] } {
  const position: number[] = [], normal: number[] = [], index: number[] = []
  const [x0, y0, x1, y1] = [near.x, near.y, near.x + (near.cols - 1) * near.cell, near.y + (near.rows - 1) * near.cell]
  for (const grid of [near, far]) {
    const { x, y, cell, cols, rows, h } = grid, first = position.length / 3
    // Mar e aterro são planos: blocos inteiros no nível zero viram um quadrado só.
    const flat = 8, plain = new Set<number>()
    for (let j = 0; j + flat < rows; j += flat) for (let i = 0; i + flat < cols; i += flat) {
      let even = true
      for (let b = 0; b <= flat && even; b++) for (let a = 0; a <= flat && even; a++) {
        const px = x + (i + a) * cell, py = y + (j + b) * cell
        even = h[(j + b) * cols + i + a] === 0 && !(grid === far ? px >= x0 && px <= x1 && py >= y0 && py <= y1 : skip(px + cell / 2, py + cell / 2))
      }
      if (!even) continue
      plain.add((j / flat) * cols + i / flat)
      const n = first + j * cols + i, up = flat * cols
      index.push(n, n + flat, n + up, n + up, n + flat, n + up + flat)
    }
    const joined = new Set<number>()
    if (grid === near) for (let j = 0; j + 2 < rows; j += 2) for (let i = 0; i + 2 < cols; i += 2) {
      const n = j * cols + i, [a, b, c, d] = [h[n], h[n + 2], h[n + 2 * cols], h[n + 2 * cols + 2]], even = (k: number, v: number) => Math.abs(h[n + k] - v) < 1e-4
      if (even(1, (a + b) / 2) && even(cols, (a + c) / 2) && even(cols + 1, (b + c) / 2) && even(cols + 2, (b + d) / 2) && even(2 * cols + 1, (c + d) / 2)
        && ![0, 1, cols, cols + 1].some((k) => skip(x + (i + (k % cols) + 0.5) * cell, y + (j + (k >= cols ? 1 : 0) + 0.5) * cell))) joined.add((j >> 1) * cols + (i >> 1))
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const px = x + i * cell, py = y + j * cell
      position.push(px, h[j * cols + i], -py)
      normal.push(...upward(px, py))
      if (i === cols - 1 || j === rows - 1) continue
      if (grid === far ? px >= x0 && px < x1 && py >= y0 && py < y1 : skip(px + cell / 2, py + cell / 2)) continue
      if (plain.has(Math.floor(j / flat) * cols + Math.floor(i / flat))) continue
      const n = first + j * cols + i
      // Longe das ruas a grade fina repete o plano da aberta (tools/build_relief.py): quatro células viram uma.
      if (grid === near && joined.has((j >> 1) * cols + (i >> 1))) {
        if (!(i & 1) && !(j & 1)) index.push(n, n + 2, n + 2 * cols, n + 2 * cols, n + 2, n + 2 * cols + 2)
        continue
      }
      index.push(n, n + 1, n + cols, n + cols, n + 1, n + cols + 1)
    }
  }
  return { position, normal, index }
}
