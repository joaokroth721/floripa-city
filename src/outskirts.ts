import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import opening from './map/abertura.json'
import groundUrl from './map/solo.webp'
import { carga } from './baixados.ts'
import { chunks } from './chunks.ts'
import { LIGHT } from './daylight.ts'
import { type Bay, bayTexture, layer } from './facades.ts'
import { outside, upward } from './drape.ts'
import { FOLD, height } from './relief.ts'
import { once } from './shared.ts'
import { roofTile } from './textures.ts'
import { type Point, within } from './types.ts'

/** Lado dos blocos de prédios e de árvores distantes, em metros. */
const BLOCK = 700
const [X0, Y0, X1, Y1] = opening.region
/** Sorteio de sequência fixa: a cidade é sempre igual. */
const dice = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647

/** Contorno anti-horário de uma boca de túnel: eixo e meia largura. */
function mouth([x, y, x1, y1, r]: number[]): Point[] {
  const l = Math.hypot(x1 - x, y1 - y), [u, v] = [((x1 - x) / l), ((y1 - y) / l)]
  return [[x + v * r, y - u * r], [x1 + v * r, y1 - u * r], [x1 - v * r, y1 + u * r], [x - v * r, y + u * r]]
}

/** O que sobra de um polígono convexo fora de outro, em pedaços convexos; os dois em sentido anti-horário. */
export function without(shape: Point[], hole: Point[]): Point[][] {
  const out: Point[][] = []
  let rest = shape
  for (let i = 0; i < hole.length && rest.length; i++) {
    const [a, b] = [hole[i], hole[(i + 1) % hole.length]], side = (p: Point) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
    const inner: Point[] = [], outer: Point[] = []
    rest.forEach((p, k) => {
      const q = rest[(k + 1) % rest.length], [d, e] = [side(p), side(q)]
      if (d >= 0) inner.push(p)
      if (d <= 0) outer.push(p)
      if (d * e < 0) {
        const t = d / (d - e), cross: Point = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
        inner.push(cross)
        outer.push(cross)
      }
    })
    if (outer.length > 2) out.push(outer)
    rest = inner.length > 2 ? inner : []
  }
  return rest.length ? out : [shape]
}

/** O terreno todo, também embaixo da área jogável: é o chão dos quadrados que estão longe ou ainda não chegaram. */
function land(map: THREE.Texture, cuts: number[][]): THREE.Object3D {
  // Onde há rua em corte fica um buraco, do tamanho de uma célula da grade: o chão taparia o caminho.
  const half = FOLD / 2, wide = cuts.filter((c) => c.length === 4), mouths = cuts.filter((c) => c.length === 5).map(mouth)
  const buried = (x: number, y: number) => wide.some(([w, s, e, n]) => x + half > w && x - half < e && y + half > s && y - half < n)
  // Na boca de um túnel o buraco é exato: a célula sai inteira e volta recortada.
  const split = (x: number, y: number) => mouths.filter((ring) => ring.some(([a]) => a > x - half) && ring.some(([a]) => a < x + half) && ring.some(([, b]) => b > y - half) && ring.some(([, b]) => b < y + half))
  const pieces: Point[][] = []
  const { position, normal, index } = outside((x, y) => {
    if (buried(x, y)) return true
    return split(x, y).length > 0
  }), uv: number[] = []
  const seen = new Set<string>()
  for (const ring of mouths) {
    const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]), low = (v: number[]) => Math.floor(Math.min(...v) / FOLD), high = (v: number[]) => Math.floor(Math.max(...v) / FOLD)
    for (let i = low(xs); i <= high(xs); i++) for (let j = low(ys); j <= high(ys); j++) {
      const [x, y] = [i * FOLD, j * FOLD], around = split(x + half, y + half)
      if (seen.has(`${i} ${j}`) || !around.length || buried(x + half, y + half)) continue
      seen.add(`${i} ${j}`)
      const [a, b, c, d]: Point[] = [[x, y], [x + FOLD, y], [x, y + FOLD], [x + FOLD, y + FOLD]]
      for (const face of [[a, b, c], [c, b, d]]) pieces.push(...around.reduce<Point[][]>((left, hole) => left.flatMap((p) => without(p, hole)), [face]))
    }
  }
  for (const piece of pieces) {
    const first = position.length / 3
    for (const [x, y] of piece) {
      position.push(x, height(x, y), -y)
      normal.push(...upward(x, y))
    }
    for (let k = 1; k < piece.length - 1; k++) index.push(first, first + k, first + k + 1)
  }
  for (let i = 0; i < position.length; i += 3) uv.push((position[i] - X0) / (X1 - X0), (-position[i + 2] - Y0) / (Y1 - Y0))
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  const material = new THREE.MeshLambertMaterial({ map, alphaTest: 0.5 })
  // A imagem do solo tem 2 m por ponto. Aqui ela só diz o que há em cada lugar; borda e textura são refeitas de perto.
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `varying vec3 vAt;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;')
    shader.fragmentShader = `varying vec3 vAt;
      ${LIGHT}
      float speck(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
      float grain(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(speck(i), speck(i + vec2(1, 0)), f.x), mix(speck(i + vec2(0, 1)), speck(i + vec2(1, 1)), f.x), f.y);
      }
      ${shader.fragmentShader}`.replace('#include <map_fragment>', `
      vec4 raw = texture2D(map, vMapUv);
      diffuseColor.a = raw.a;
      vec3 seen = sqrt(raw.rgb);
      vec2 g = vAt.xz;
      float wide = grain(g / 23.0), mid = grain(g / 5.5), small = grain(g / 1.7);
      float green = seen.g - seen.r, tone = dot(seen, vec3(0.333));
      float blur = max(fwidth(tone), 0.02);
      float road = smoothstep(0.545 + blur, 0.545 - blur, tone) * smoothstep(0.05, 0.03, green);
      float leaf = smoothstep(0.035, 0.055, green);
      float wood = leaf * smoothstep(0.45, 0.39, tone + (mid - 0.5) * 0.03);
      float sand = smoothstep(0.75, 0.79, tone);
      // Quintais: o terreno sem dado alterna piso, terra e mato; no alto dos morros o mato domina.
      float wild = smoothstep(12.0, 55.0, vAt.y) * 0.45;
      float yard = smoothstep(0.62 - wild, 0.74 - wild, wide * 0.6 + mid * 0.4);
      vec3 lot = mix(vec3(0.40, 0.36, 0.31), vec3(0.52, 0.47, 0.40), small);
      lot = mix(lot, mix(vec3(0.10, 0.15, 0.055), vec3(0.19, 0.24, 0.09), small), yard);
      vec3 lawn = mix(vec3(0.17, 0.25, 0.075), vec3(0.27, 0.34, 0.12), wide * 0.6 + small * 0.4);
      vec3 forest = mix(vec3(0.035, 0.075, 0.028), vec3(0.12, 0.19, 0.06), mid * 0.75 + wide * 0.25);
      vec3 c = mix(lot, lawn, leaf);
      c = mix(c, forest, wood);
      c = mix(c, vec3(0.78, 0.66, 0.45), sand);
      c = mix(c, vec3(0.135, 0.13, 0.135) * (0.92 + 0.16 * wide), road);
      diffuseColor.rgb = c;`).replace('#include <emissivemap_fragment>', `
      // Ruas ao longe: a claridade dos postes, em manchas.
      totalEmissiveRadiance += L_LAMP * road * L_LAMPS * (0.05 + 0.28 * smoothstep(0.45, 0.8, grain(vAt.xz / 13.0)));`)
  }
  const mesh = new THREE.Mesh(g, material)
  mesh.renderOrder = 5
  mesh.receiveShadow = true
  mesh.position.y = -0.3 // logo abaixo do chão detalhado da área jogável
  return chunks(mesh, 1100)
}

/** Prédio: x, y, largura, fundo, rumo e altura. */
type Box = [number, number, number, number, number, number]

/** Cantos de um prédio em forma de caixa. */
export const plan = (x: number, y: number, angle: number, w: number, d: number): Point[] => {
  const c = Math.cos(angle) / 2, s = Math.sin(angle) / 2
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x + c * w * i - s * d * j, y + s * w * i + c * d * j])
}

const HOMES: [Bay, Bay][] = [['guilhotina', 'liso'], ['veneziana', 'liso'], ['aluminio', 'liso']]
const TOWERS: [Bay, Bay, number][] = [['aluminio', 'persiana', 2], ['faixa', 'faixa', 1], ['persiana', 'aluminio', 3], ['aluminio', 'liso', 3], ['faixa', 'persiana', 3]]
/** Tons das aéreas do Centro: muito branco, creme e cinza, com um ou outro prédio de cor. */
const TOWER = [0xece8e0, 0xe2ddd2, 0xd3cfc8, 0xf1eee8, 0xc9c6c1, 0xdccdb4, 0xe9dcc4, 0xb9bdbf, 0xf0ede6, 0xc98f78, 0x8fb0a8, 0xd9b36c, 0xa9adb0]
const HOME = [0xf0e4cd, 0xe9d3ad, 0xdfa98a, 0xf3efe6, 0xb9cfc4, 0xc3d2dc, 0xe6c3b8, 0xd9c79f, 0xcfcac2]

/** Vãos das faces ao longo da largura e do fundo, em dois números por caixa: cada um leva um vão de cada par. */
export const faces = (x: [Bay, Bay], z: [Bay, Bay] = x) => [layer(x[0]) + 64 * layer(z[0]), layer(x[1]) + 64 * layer(z[1])]

export const wallMaterial = (light: boolean) => once('parede ao longe', () => makeWall(light))
export function makeWall(light: boolean): THREE.Material {
  const material = new THREE.MeshLambertMaterial()
  const bays = { value: bayTexture(light) }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uBays = bays
    shader.vertexShader = `attribute vec4 aLook;
      flat varying vec4 vLook; flat varying vec2 vSize; varying vec2 vBay; varying float vRoof, vHigh; varying vec3 vAt, vOut;
      ${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 size = vec3(length(instanceMatrix[0]), length(instanceMatrix[1]), length(instanceMatrix[2]));
      vRoof = step(0.5, normal.y); vLook = aLook;
      vLook.xy = abs(normal.x) > 0.5 ? floor(aLook.xy / 64.0) : mod(aLook.xy, 64.0);
      vSize = vRoof > 0.5 ? size.xz : vec2(abs(normal.x) > 0.5 ? size.z : size.x, size.y);
      vBay = vRoof > 0.5 ? uv * vSize : uv * max(vec2(1.0), floor(vSize / 3.2 + 0.5));
      vHigh = position.y * size.y;
      vAt = (instanceMatrix * vec4(position, 1.0)).xyz; vOut = normalize(mat3(instanceMatrix) * (normal / (size * size)));`)
    shader.fragmentShader = `uniform mediump sampler2DArray uBays;
      flat varying vec4 vLook; flat varying vec2 vSize; varying vec2 vBay; varying float vRoof, vHigh; varying vec3 vAt, vOut;
      ${LIGHT}
      float luck(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
      ${shader.fragmentShader}`
      .replace('#include <color_fragment>', `
        float other = step(mod(floor(vBay.x) + floor(vLook.z * 7.0), vLook.w), 0.5);
        vec4 bay = texture(uBays, vec3(vBay.x, -vBay.y, mix(vLook.x, vLook.y, other)));
        vec3 wall = bay.rgb * mix(vec3(1.0), vColor.rgb, clamp(bay.a * 2.0 - 1.0, 0.0, 1.0));
        // Sujeira embaixo, onde a rua é mais escura, e uma linha de laje em cada andar.
        wall *= mix(0.6, 1.0, smoothstep(3.0, 3.0 + min(11.0, vSize.y * 0.35), vHigh));
        // Laje: platibanda clara na borda e a sombra dela logo atrás.
        vec2 rim = min(vBay, vSize - vBay);
        float edge = min(rim.x, rim.y), stain = luck(floor(vBay / 2.5) + vLook.z * 90.0);
        vec3 slab = mix(vec3(0.40, 0.38, 0.36), vec3(0.54, 0.51, 0.48), stain * 0.5 + vLook.z * 0.5);
        slab = edge < 0.45 ? vColor.rgb * 0.95 : slab * mix(0.62, 1.0, smoothstep(0.45, 1.6, edge));
        diffuseColor.rgb = mix(wall, slab, vRoof);`)
      .replace('#include <emissivemap_fragment>', `
        float glass = clamp(1.0 - bay.a * 2.0, 0.0, 1.0) * (1.0 - vRoof);
        vec3 ray = normalize(vAt - cameraPosition), bounce = reflect(ray, vOut);
        vec3 sky = mix(L_GLASS_LOW * tom(1.12, 1.09, 1.0), L_GLASS_HIGH * tom(1.2, 1.05, 1.0), smoothstep(0.05, 0.6, abs(bounce.y)));
        sky += L_GLITTER * pow(max(dot(bounce, L_SHINE), 0.0), 24.0);
        totalEmissiveRadiance += glass * sky * (0.12 + 0.6 * pow(1.0 - abs(dot(ray, vOut)), 3.0));
        // Uma ou outra janela já acesa; de longe vira a média, para não piscar.
        float crisp = 1.0 - smoothstep(0.35, 1.1, max(fwidth(vBay.x), fwidth(vBay.y)));
        float lit = mix(L_FAR, step(1.0 - L_FAR, luck(floor(vBay) + floor(vLook.z * 800.0))), crisp);
        totalEmissiveRadiance += glass * lit * L_WINDOW * 0.85 * (1.0 + 0.5 * L_LAMPS);`)
  }
  return material
}

/** Telhado de quatro águas com lado 1, cumeeira no eixo x. */
export function hip(): THREE.BufferGeometry {
  const a = [-0.5, 0, 0.5], b = [0.5, 0, 0.5], c = [0.5, 0, -0.5], d = [-0.5, 0, -0.5], r = [0.24, 1, 0], l = [-0.24, 1, 0]
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([a, b, r, a, r, l, c, d, l, c, l, r, b, c, r, d, a, l].flat(2), 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(36).fill(0), 2))
  g.computeVertexNormals()
  return g
}

export function roofMaterial(vivid = 0): THREE.Material {
  const map = once('telha ao longe', roofTile)
  const material = new THREE.MeshLambertMaterial({ map })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      vec3 size = vec3(length(instanceMatrix[0]), length(instanceMatrix[1]), length(instanceMatrix[2]));
      vMapUv = vec2(abs(normal.x) > abs(normal.z) ? position.z * size.z : position.x * size.x, position.y * size.z * 0.55) / 2.0;`)
    // Telha velha: menos viva que a das ruas de perto, para o conjunto não gritar.
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.4, 0.45, 0.15))), ${vivid ? '0.0' : '0.3'}) * ${vivid ? '1.0' : '1.2'};`)
  }
  material.customProgramCacheKey = () => `telha longe ${vivid}`
  return material
}

export interface Spot { at: THREE.Matrix4; tint: number; look?: number[] }

/** Agrupa por quadrados no chão, para só desenhar os que estão à vista. */
function plant(spots: Spot[], shape: THREE.BufferGeometry, material: THREE.Material): THREE.Group {
  const cells = new Map<string, Spot[]>(), group = new THREE.Group(), color = new THREE.Color()
  for (const spot of spots) {
    const e = spot.at.elements, key = `${Math.floor(e[12] / BLOCK)},${Math.floor(e[14] / BLOCK)}`, cell = cells.get(key)
    if (cell) cell.push(spot)
    else cells.set(key, [spot])
  }
  for (const list of cells.values()) {
    const g = list[0].look ? shape.clone() : shape
    if (list[0].look) g.setAttribute('aLook', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((s) => s.look!)), 4))
    const mesh = new THREE.InstancedMesh(g, material, list.length)
    list.forEach((s, i) => { mesh.setMatrixAt(i, s.at); mesh.setColorAt(i, color.set(s.tint)) })
    mesh.computeBoundingSphere()
    mesh.receiveShadow = true
    group.add(mesh)
  }
  return group
}

const UP = THREE.Object3D.DEFAULT_UP
export function matrix(x: number, y: number, z: number, angle: number, w: number, h: number, d: number): THREE.Matrix4 {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, z, -y), new THREE.Quaternion().setFromAxisAngle(UP, angle), new THREE.Vector3(w, h, d))
}

/** Cubo com a base no chão, sem a face de baixo (a quarta das seis), que nunca aparece. */
export function unitBox(): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), sides = box.index!.array
  return box.setIndex([...sides.slice(0, 18), ...sides.slice(24)])
}

class Skyline {
  private walls: THREE.Material
  private tiles = roofMaterial()
  private box = unitBox()
  private hip = hip()

  constructor(light: boolean) {
    this.walls = wallMaterial(light)
  }

  build(boxes: Box[], seed: number): THREE.Group[] {
    const next = dice(seed), blocks: Spot[] = [], roofs: Spot[] = []
    const pick = <T>(list: T[]) => list[Math.floor(next() * list.length)]
    for (const [x, y, w, d, degrees, h] of boxes) {
      const angle = (degrees * Math.PI) / 180, low = h < 11, tint = low ? pick(HOME) : pick(TOWER), chance = next()
      const [main, alt, period] = low ? [...pick(HOMES), 2] : pick(TOWERS)
      const z = height(x, y), foot = Math.min(z - 3, ...plan(x, y, angle, w, d).map((p) => height(...p) - 1))
      blocks.push({ at: matrix(x, y, foot, angle, w, z + h - foot, d), tint, look: [...faces([main, alt]), chance, period] })
      if (low && w * d < 900 && next() < 0.72) {
        const long = w >= d, [a, b] = long ? [w, d] : [d, w]
        roofs.push({ at: matrix(x, y, z + h - 0.05, long ? angle : angle + Math.PI / 2, a + 0.9, Math.min(4, b * 0.27), b + 0.9), tint: pick([0xe6dcd6, 0xcdbfb8, 0xb9aaa4, 0xe0cfc0]) })
      } else if (!low && Math.min(w, d) > 7) {
        // Casa de máquinas e caixa d'água, sempre presentes nas aéreas.
        const plain = [layer('liso'), layer('liso'), chance, 1], side = (next() - 0.5) * 0.3 * w
        const at = (u: number, wide: number, tall: number, deep: number) => blocks.push({
          at: matrix(x + Math.cos(angle) * u, y + Math.sin(angle) * u, z + h - 0.05, angle, wide, tall, deep), tint, look: plain,
        })
        at(side, w * 0.34, 2.8, d * 0.42)
        if (w > 14) at(side > 0 ? side - w * 0.36 : side + w * 0.36, w * 0.14, 1.9, d * 0.24)
      }
    }
    return [plant(blocks, this.box, this.walls), plant(roofs, this.hip, this.tiles)]
  }
}

/** Copa de uma ou três bolas de folhas, clara em cima e escura embaixo. far: só oito faces, para quem está a centenas de metros. */
export function crownShape(lumps: 1 | 3, far = false): THREE.BufferGeometry {
  const color: number[] = [], v = new THREE.Vector3()
  const parts = [[0, 0.1, 0, lumps === 1 ? 1 : 0.78], [0.55, -0.12, 0.25, 0.58], [-0.45, -0.05, -0.42, 0.62]].slice(0, lumps).map(([x, y, z, r]) => {
    const g = far ? new THREE.OctahedronGeometry(1.08, 0) : new THREE.IcosahedronGeometry(1, 0), p = g.getAttribute('position')
    // Normais de esfera: a copa parece redonda mesmo com poucas faces.
    g.setAttribute('normal', p.clone())
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i)
      const lit = 0.5 + 0.6 * THREE.MathUtils.smoothstep(v.y * r + y, -0.7, 0.8)
      color.push(lit * 1.04, lit, lit * 0.82)
      v.multiplyScalar(r * (1 + 0.16 * Math.sin(v.x * 5.1 + x * 9) * Math.sin(v.z * 4.3 + 1)))
      p.setXYZ(i, v.x + x, (v.y + y) * 0.85 + 0.55, v.z + z)
    }
    g.deleteAttribute('uv')
    return g
  })
  const g = mergeGeometries(parts)
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  return g
}

/** Lê a imagem do solo para plantar mata, árvores de rua e o casario dos morros onde o mapa indica. */
function settle(image: CanvasImageSource, area: Point[], known: Box[], light: boolean): { trees: Spot[]; homes: Box[] } {
  const scale = 4, w = Math.round((X1 - X0) / scale), h = Math.round((Y1 - Y0) / scale)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const c = canvas.getContext('2d', { willReadFrequently: true })!
  c.drawImage(image, 0, 0, w, h)
  // Prédios e área jogável ficam marcados em vermelho puro: ali não nasce nada.
  c.setTransform(1 / scale, 0, 0, -1 / scale, -X0 / scale, Y1 / scale)
  c.fillStyle = '#f00'
  c.beginPath()
  area.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
  c.fill()
  for (const [x, y, wide, deep, angle] of known) {
    c.save()
    c.translate(x, y)
    c.rotate((angle * Math.PI) / 180)
    c.fillRect(-wide / 2 - 2, -deep / 2 - 2, wide + 4, deep + 4)
    c.restore()
  }
  const { data } = c.getImageData(0, 0, w, h)
  // Mata, só no entorno da área jogável e no que o voo da abertura mostra: o mapa tem 14 km, e o resto a neblina cobre.
  c.setTransform(1 / scale, 0, 0, -1 / scale, -X0 / scale, Y1 / scale)
  c.clearRect(X0, Y0, X1 - X0, Y1 - Y0)
  c.fillRect(-3200, -1300, 5400, 3400)
  c.lineWidth = light ? 500 : 900
  c.lineJoin = 'round'
  c.strokeStyle = '#f00'
  c.stroke()
  const seen = c.getImageData(0, 0, w, h).data
  const next = dice(97), trees: Spot[] = [], homes: Box[] = [], step = light ? 19 : 12
  for (let y = Y0 + step; y < Y1 - step; y += step) for (let x = X0 + step; x < X1 - step; x += step) {
    const px = x + (next() - 0.5) * step, py = y + (next() - 0.5) * step, luck = next(), size = next()
    const k = (Math.floor((Y1 - py) / scale) * w + Math.floor((px - X0) / scale)) * 4
    if (!seen[k + 3]) continue
    const [r, g, a] = [data[k], data[k + 1], data[k + 3]]
    if (a < 250 || r > 245 || (r < 140 && g - r < 8)) continue // água, prédio ou rua
    const up = height(px, py), leaf = g - r > 10, wood = leaf && r < 125
    if (!leaf && up > 14 && px > 250 && luck < 0.3) {
      const angle = next() * 180, wide = 6 + size * 5
      homes.push([px, py, wide, 5 + next() * 4, angle, 3.2 * (1 + Math.floor(next() * 2.4))])
    } else if (luck < (wood ? 0.85 : leaf ? 0.2 : 0.09 + Math.min(0.4, up / 180))) {
      const s = wood ? 5 + size * 4 : 2.6 + size * 2.2
      trees.push({ at: matrix(px, py, up - 0.5, luck * 40, s, s * (0.85 + size * 0.3), s), tint: [0x5f8a3f, 0x4f7a3a, 0x769646, 0x47703a][Math.floor(next() * 4)] })
    }
  }
  return { trees, homes }
}

/** Terra, prédios e mata em volta da área jogável. ready avisa quando as partes lidas da imagem entram em cena. */
export function createOutskirts(area: Point[], light: boolean, ready: () => void): THREE.Group {
  const group = new THREE.Group(), skyline = new Skyline(light)
  const boxes = Array.from({ length: opening.boxes.length / 6 }, (_, i) => opening.boxes.slice(i * 6, i * 6 + 6) as Box)
  const map = new THREE.TextureLoader().load(groundUrl, (texture) => {
    const { trees, homes } = settle(texture.image as HTMLImageElement, area, boxes, light)
    const leaves = new THREE.MeshLambertMaterial({ vertexColors: true })
    // Só as árvores perto do trajeto têm a copa detalhada; a mata dos morros é vista de longe.
    const close = trees.filter(({ at: { elements: e } }) => e[12] > -1250 && e[12] < 0 && -e[14] > 0 && -e[14] < 900)
    const rest = new Set(close), wood = plant(trees.filter((t) => !rest.has(t)), crownShape(1), leaves)
    wood.traverse((o) => { o.userData.flat = true })
    const crowns = plant(close, crownShape(3), leaves), single = crownShape(1), least = crownShape(1, true)
    // Para quem está na rua, src/scenery.ts troca as copas de três bolas pela de uma e encurta o alcance das duas.
    for (const o of [...crowns.children, ...wood.children] as THREE.InstancedMesh[]) o.userData.crown = { full: o.geometry, single, least }
    group.add(crowns, wood, ...skyline.build(homes, 31))
    ready()
  })
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  group.add(land(map, carga().index.cuts), ...skyline.build(boxes.filter((b) => !within(area, b[0], b[1])), 17))
  return group
}
