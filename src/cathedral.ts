import * as THREE from 'three'
import { bulbs, daylit, follows } from './glow.ts'
import { arch, facing, Kit, opening, PAINT, slab } from './landmarks.ts'
import { pierced } from './market.ts'
import type { Edge } from './network.ts'
import type { Ficha } from './places/ficha.ts'
import type { Patch } from './street.ts'
import type { Point } from './types.ts'

/**
 * A Catedral por dentro, pelas fotos 04 e 41 a 47 de docs/referencias-street-view/04-catedral. Espaço do modelo: x ao
 * longo da fachada, z para fora (a igreja fica em z negativo) e y a partir do piso. As paredes de colisão, com as mesmas
 * medidas, vêm de cathedral_walls (tools/build_map.py); as alturas do piso, de hall, na ficha.
 */
const FACE = -2.4, INNER = 5.73
/** Porta, entrada embaixo do coro, nave, transepto, arco e capela-mor: meias larguras e começo e fim em z. */
const DOOR = { half: 1.3, high: 4.4, depth: 1.6 }
const ENTRY = { x: 5.3, z0: -4, z1: -8.85 }, NAVE = { x: 10, z0: -8.85, z1: -28.5 }, ARMS = { x: 16.3, z0: -14.7, z1: -26.7 }
const CHOIR = { x: 4, z0: -29.4, z1: -37.6, arch: 3.6, up: 0.3 }
/** Fora: paredes da nave e dos braços. */
const OUT = { x: 10.73, front: -2.9, arm: 16.9, near: -14.1, far: -27.3 }
/** Onde a abóbada nasce e quanto sobe. */
const SPRING = 7.2, RISE = 4.4
const CREAM = 0xf3ecdd, WHITE = 0xf8f5ee, STONE = 0x9b8c7c, PEW = 0x43342c, GOLD = 0xd0a03c, IRON = 0x3a2c24, SKY = 0x7fb4ea

const MID = (ARMS.z0 + ARMS.z1) / 2, HALF = (ARMS.z0 - ARMS.z1) / 2
/** Bancos: fileiras dos dois lados do corredor central. */
const PEWS = Array.from({ length: 15 }, (_, i) => -11.8 - i), PEW_IN = 1.4, PEW_OUT = 8.4
const LOFT = { y: 4.5, z: -12, belly: 1.3 }
/** Altar, púlpito e colunas do coro: x, z, meia largura e meia profundidade. */
const SOLIDS: [number, number, number, number, number][] = [
  [0, -32, 1.35, 0.5, 1], [-2.6, -30.1, 0.35, 0.3, 1.2], [0, -36.9, 4, 0.8, Infinity],
  [-7, -28.1, 2.5, 0.55, Infinity], [7, -28.1, 2.5, 0.55, Infinity], [-13.2, -26.35, 2.5, 0.5, Infinity], [13.2, -26.35, 2.5, 0.5, Infinity],
  [-13.2, -15.05, 2.5, 0.5, Infinity], [13.2, -15.05, 2.5, 0.5, Infinity],
]
const COLUMNS = [-3.6, 3.6]

/** Vidraças da ponta do transepto: deslocamento na parede, largura, altura, base e desenho. */
const PANES: [number, number, number, number, number][] = [
  [-1.25, 1.7, 4.4, 1.9, 0], [1.25, 1.7, 4.4, 1.9, 1], [0, 1.8, 2.5, 7.9, 2], [-3.7, 0.8, 1.4, 7.6, 3], [3.7, 0.8, 1.4, 7.6, 3], [-4.4, 0.95, 2, 2, 3], [4.4, 0.95, 2, 2, 3],
]
/** Janela da nave, entre as torres e o transepto. */
const SIDE_Z = -11.65

/** Face plana com a frente virada para a direção dada. */
function quad(kit: Kit, points: [number, number, number][], toward: [number, number, number], color: number) {
  const [a, b, c] = points.map((p) => new THREE.Vector3(...p)), turned = b.clone().sub(a).cross(c.clone().sub(a)).dot(new THREE.Vector3(...toward)) < 0 ? [...points].reverse() : points
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 2, 0, 2, 3].flatMap((k) => turned[k]), 3))
  g.computeVertexNormals()
  kit.add(g, color)
}
const wall = (kit: Kit, ax: number, az: number, bx: number, bz: number, y0: number, y1: number, toward: [number, number], color: number) =>
  quad(kit, [[ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az]], [toward[0], 0, toward[1]], color)

/** Paredes de fora sem o que taparia o miolo: a frente com a porta aberta, a nave e os braços do transepto. */
export function body(kit: Kit, D: number, H: number, color: number) {
  for (const s of [-1, 1]) {
    const { x, front, arm, near, far } = OUT
    wall(kit, s * x, front, s * x, near, 0, H, [s, 0], color)
    wall(kit, s * x, near, s * arm, near, 0, H, [0, 1], color)
    wall(kit, s * arm, near, s * arm, far, 0, H, [s, 0], color)
    wall(kit, s * arm, far, s * x, far, 0, H, [0, -1], color)
    wall(kit, s * x, far, s * x, -D, 0, H, [s, 0], color)
    // Por fora, os vitrais são escuros.
    const end = facing(...(s > 0 ? [arm, near, arm, far] : [-arm, far, -arm, near]) as [number, number, number, number], (near - far) / 2)
    for (const [at, w, h, base] of PANES) opening(kit, end.clone().multiply(new THREE.Matrix4().makeTranslation(at, 0, 0)), w * 0.86, h, base, 0x33404c)
    const flank = (z: number, w: number, h: number, base: number) => opening(kit, new THREE.Matrix4().makeRotationY(s * Math.PI / 2).setPosition(s * x, 0, z), w, h, base, 0x33404c)
    flank(SIDE_Z, 1.4, 4, 2.2)
    for (const z of [-31, -35.5]) if (s < 0 || z > -30) flank(z, 1.5, 3.6, 5)
  }
  wall(kit, -OUT.x, -D, OUT.x, -D, 0, H, [0, -1], color)
  // Corpo baixo da frente, com a porta aberta e as folhas encostadas.
  const at = new THREE.Matrix4().setPosition(0, 0, FACE)
  pierced(kit, at, INNER * 2, 8.4, [0], color, DOOR.depth, 0, DOOR.half, DOOR.high)
  const frame = arch((DOOR.half + 0.32) * 2, DOOR.high + 0.32)
  frame.holes.push(new THREE.Path(arch(DOOR.half * 2 - 0.02, DOOR.high - 0.01).getPoints(6).map((p) => new THREE.Vector2(p.x, p.y + 0.004))))
  kit.add(slab(frame, 0.18), PAINT.trim, at)
  for (const e of [-1, 1]) kit.box(e * (DOOR.half - 0.05) - 0.05, e * (DOOR.half - 0.05) + 0.05, 0, DOOR.high - DOOR.half, FACE - 1.5, FACE - 0.15, PAINT.wood)
}

type Region = [number, number, number, number]
/** Partes da textura desenhada: quatro vitrais, a pintura do retábulo, a do arco e o piso do corredor. */
const REGIONS: Region[] = [[0, 0, 256, 600], [256, 0, 256, 600], [512, 0, 256, 360], [512, 360, 128, 240], [768, 0, 256, 400], [0, 620, 1024, 180], [768, 420, 192, 192]]

function artwork(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  const c = canvas.getContext('2d')!
  let seed = 41
  const luck = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = (list: string[]) => list[Math.floor(luck() * list.length)]
  const oval = (x: number, y: number, rx: number, ry: number, color: string) => { c.fillStyle = color; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 7); c.fill() }
  /** Figura de manto: serve aos vitrais e às pinturas. */
  const figure = (x: number, y: number, h: number, robe: string, cloak: string, halo: boolean) => {
    if (halo) oval(x, y - h * 0.86, h * 0.15, h * 0.15, '#f2c84b')
    c.fillStyle = robe
    c.beginPath(); c.moveTo(x - h * 0.1, y - h * 0.74); c.quadraticCurveTo(x - h * 0.3, y - h * 0.3, x - h * 0.24, y); c.lineTo(x + h * 0.24, y); c.quadraticCurveTo(x + h * 0.3, y - h * 0.3, x + h * 0.1, y - h * 0.74); c.fill()
    c.fillStyle = cloak
    c.beginPath(); c.moveTo(x - h * 0.13, y - h * 0.76); c.quadraticCurveTo(x - h * 0.34, y - h * 0.3, x - h * 0.27, y); c.lineTo(x - h * 0.05, y); c.quadraticCurveTo(x - h * 0.1, y - h * 0.4, x + h * 0.02, y - h * 0.72); c.fill()
    oval(x, y - h * 0.84, h * 0.075, h * 0.095, '#e8bd94')
  }
  REGIONS.slice(0, 4).forEach(([x, y, w, h], kind) => {
    c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip()
    const cell = kind === 3 ? 21 : 26, blues = ['#1f4fae', '#2f7bd6', '#1d8fa8', '#5fb7e6', '#2b3f9a'], warm = ['#d9402f', '#f0b83a', '#3f9a56', '#b04fb0', '#f6e3a8']
    for (let j = 0; j < h; j += cell) for (let i = 0; i < w; i += cell) {
      const rim = Math.min(i, w - cell - i, j, h - cell - j) < cell
      c.fillStyle = rim ? pick(luck() > 0.45 ? warm : blues) : pick(luck() > 0.8 ? warm : blues)
      c.fillRect(x + i, y + j, cell, cell)
    }
    if (kind < 2) {
      figure(x + 82, y + 330, 190, kind ? '#e8e2cf' : '#2f55c0', kind ? '#8a4fa0' : '#c93a34', true)
      figure(x + 176, y + 380, 210, kind ? '#3f8f58' : '#e9d9a8', kind ? '#c9772f' : '#2f8f8a', true)
      figure(x + 118, y + 545, 170, kind ? '#d9503a' : '#4f6fd0', kind ? '#efd48a' : '#8f3a86', false)
      oval(x + 196, y + 500, 34, 34, '#f4d36a')
    } else if (kind === 2) {
      for (let k = 0; k < 12; k++) { c.fillStyle = '#f7e08a'; c.beginPath(); const a = k * 0.5236; c.moveTo(x + 128, y + 170); c.lineTo(x + 128 + Math.cos(a) * 130, y + 170 + Math.sin(a) * 130); c.lineTo(x + 128 + Math.cos(a + 0.16) * 130, y + 170 + Math.sin(a + 0.16) * 130); c.fill() }
      figure(x + 128, y + 300, 220, '#f4f0ff', '#2f63d0', true)
    } else { oval(x + 64, y + 110, 40, 52, '#f2d06a'); oval(x + 64, y + 110, 26, 36, '#c9392f'); oval(x + 64, y + 110, 10, 24, '#fff3c0') }
    // Chumbo entre os vidros.
    c.strokeStyle = '#14161c'; c.lineWidth = 2.4
    for (let j = 0; j <= h; j += cell) { c.beginPath(); c.moveTo(x, y + j); c.lineTo(x + w, y + j + (j / cell % 2 ? 5 : -5)); c.stroke() }
    for (let i = 0; i <= w; i += cell) { c.beginPath(); c.moveTo(x + i, y); c.lineTo(x + i + (i / cell % 2 ? 6 : -6), y + h); c.stroke() }
    c.lineWidth = 7; c.strokeRect(x + cell, y + cell, w - cell * 2, h - cell * 2); c.strokeRect(x, y, w, h)
    c.restore()
  })
  { // Santa e árvore sobre um fim de tarde, no alto do retábulo.
    const [x, y, w, h] = REGIONS[4], g = c.createLinearGradient(0, y, 0, y + h)
    g.addColorStop(0, '#3f6fa8'); g.addColorStop(0.45, '#f0c25a'); g.addColorStop(0.62, '#8fa24a'); g.addColorStop(1, '#4f6f35')
    c.fillStyle = g; c.fillRect(x, y, w, h)
    for (let k = 0; k < 26; k++) oval(x + 8 + luck() * 250, y + 230 + luck() * 150, 10 + luck() * 20, 8 + luck() * 12, pick(['#5f8a3f', '#3f6a30', '#7fa04a']))
    c.fillStyle = '#4a3222'; c.beginPath(); c.moveTo(x + 40, y + h); c.quadraticCurveTo(x + 62, y + 190, x + 44, y); c.lineTo(x + 78, y); c.quadraticCurveTo(x + 84, y + 200, x + 80, y + h); c.fill()
    for (let k = 0; k < 14; k++) oval(x + 20 + luck() * 120, y + 10 + luck() * 60, 26, 13, '#33502c')
    figure(x + 150, y + 375, 250, '#8a5a32', '#e2b04a', true)
  }
  { // Faixa pintada em volta do arco: gente em procissão.
    const [x, y, w, h] = REGIONS[5]
    c.fillStyle = '#b9b58a'; c.fillRect(x, y, w, h)
    c.fillStyle = '#7f94a8'; c.fillRect(x, y, w, h * 0.45)
    for (let k = 0; k < 30; k++) oval(x + luck() * w, y + h * 0.46, 34, 12, pick(['#7f9a5a', '#94a868']))
    for (let k = 0; k < 24; k++) figure(x + 40 + k * 41 + luck() * 12, y + h - 8 - luck() * 14, 118 + luck() * 24, pick(['#c9583a', '#e8dcc0', '#5f7fae', '#c99a3a', '#8a4a5f']), pick(['#efe6d0', '#a33f34', '#46648f', '#d9b45a']), k % 6 === 2)
    c.strokeStyle = '#b5654a'; c.lineWidth = 14; c.strokeRect(x + 7, y + 7, w - 14, h - 14)
  }
  { // Corredor: faixas rosa e brancas em V.
    const [x, y, w, h] = REGIONS[6]
    c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip()
    c.fillStyle = '#efe9e0'; c.fillRect(x, y, w, h)
    c.fillStyle = '#d3a199'
    for (let k = -2; k < 4; k++) { const t = y + k * 96; c.beginPath(); c.moveTo(x, t); c.lineTo(x + w / 2, t + 66); c.lineTo(x + w, t); c.lineTo(x + w, t + 48); c.lineTo(x + w / 2, t + 114); c.lineTo(x, t + 48); c.fill() }
    c.restore()
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

/** Junta os quadros que usam a textura desenhada. */
class Art {
  private position: number[] = []; private uv: number[] = []
  /** Forma no plano (x, y) do quadro; a parte da textura cobre a caixa dada. */
  shape(at: THREE.Matrix4, shape: THREE.Shape, [x0, y0, x1, y1]: number[], region: number) {
    const g = new THREE.ShapeGeometry(shape, 8).toNonIndexed(), p = g.getAttribute('position'), v = new THREE.Vector3(), [u, t, w, h] = REGIONS[region]
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i)
      this.uv.push((u + 1 + (w - 2) * (v.x - x0) / (x1 - x0)) / 1024, 1 - (t + 1 + (h - 2) * (1 - (v.y - y0) / (y1 - y0))) / 1024)
      this.position.push(...v.applyMatrix4(at).toArray())
    }
  }
  /** Tira curva em volta do arco, entre dois raios. */
  band(at: THREE.Matrix4, r0: number, r1: number, a0: number, a1: number, region: number) {
    const n = 20, v = new THREE.Vector3(), [u, t, w, h] = REGIONS[region]
    const put = (k: number, r: number) => {
      const a = a0 + ((a1 - a0) * k) / n
      this.uv.push((u + 1 + (w - 2) * (k / n)) / 1024, 1 - (t + 1 + (h - 2) * (r === r1 ? 0 : 1)) / 1024)
      this.position.push(...v.set(-Math.cos(a) * r, Math.sin(a) * r, 0).applyMatrix4(at).toArray())
    }
    for (let k = 0; k < n; k++) for (const [i, r] of [[k, r0], [k + 1, r0], [k + 1, r1], [k, r0], [k + 1, r1], [k, r1]]) put(i, r)
  }
  mesh(material: THREE.Material) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    return new THREE.Mesh(g, material)
  }
}

/** Luz de igreja caiada: clara por igual, mais forte na abóbada, que a sanca ilumina. */
function limewash(): THREE.Material {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, name: 'interior' })
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = `varying vec3 vRoom;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoom = position;')
    shader.fragmentShader = `varying vec3 vRoom;\n${shader.fragmentShader}`.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      reflectedLight.directDiffuse = vec3(0.0);
      reflectedLight.indirectDiffuse *= 0.5;
      totalEmissiveRadiance += diffuseColor.rgb * L_ROOM * mix(tom(0.34, 0.31, 0.26), tom(0.42, 0.42, 0.43), smoothstep(4.0, 10.0, vRoom.y));`)
  }
  return m
}

/** Altura do teto: abóbada da nave cruzada com a do transepto. */
const vault = (x: number, z: number) => {
  const nave = Math.abs(x) < NAVE.x ? Math.sqrt(1 - (x / NAVE.x) ** 2) : 0, arms = Math.abs(z - MID) < HALF ? Math.sqrt(1 - ((z - MID) / HALF) ** 2) : 0
  return SPRING + RISE * Math.max(nave, arms)
}

export function interior(): THREE.Group {
  const kit = new Kit(), glow = new Kit(), art = new Art(), panes = new Art(), panel = new Kit(), group = new THREE.Group()
  group.userData.room = true
  // Quem está aqui dentro vê tudo; de fora, pela porta, só o que é grande.
  group.userData.inside = [new THREE.Box3(new THREE.Vector3(-20, -3, -60), new THREE.Vector3(20, 25, -0.5))]
  const place = (x: number, z: number, turn = 0) => new THREE.Matrix4().makeRotationY(turn).setPosition(x, 0, z)

  // Paredes de dentro, da porta ao arco.
  const front = new THREE.Matrix4().makeRotationY(Math.PI).setPosition(0, 0, ENTRY.z0)
  pierced(kit, front, ENTRY.x * 2, LOFT.y, [0], CREAM, 0.03, -0.03, DOOR.half, DOOR.high)
  const { x: nx } = NAVE, { x: ax } = ARMS
  for (const s of [-1, 1]) {
    const room = (x0: number, z0: number, x1: number, z1: number, top: number, toward: [number, number], base = true) => {
      wall(kit, x0, z0, x1, z1, 0, top, toward, CREAM)
      if (!base) return
      // Rodapé bege, cimalha e a sanca acesa por cima dela.
      const strip = (y0: number, y1: number, out: number, color: number, to = kit) => to.box(Math.min(x0, x1) - (toward[0] ? out : 0), Math.max(x0, x1) + (toward[0] ? out : 0), y0, y1, Math.min(z0, z1) - (toward[1] ? out : 0), Math.max(z0, z1) + (toward[1] ? out : 0), color)
      strip(0, 0.9, 0.05, 0xdcc49a)
      strip(SPRING - 0.5, SPRING - 0.3, 0.2, WHITE)
      strip(SPRING - 0.3, SPRING - 0.12, 0.34, WHITE)
      strip(SPRING - 0.12, SPRING - 0.06, 0.26, 0xf2f6ff, glow)
    }
    wall(kit, s * ENTRY.x, ENTRY.z0, s * ENTRY.x, ENTRY.z1, 0, LOFT.y + 3.4, [-s, 0], CREAM)
    wall(kit, s * ENTRY.x, ENTRY.z1, s * nx, ENTRY.z1, 0, 12, [0, -1], CREAM)
    room(s * nx, NAVE.z0, s * nx, ARMS.z0, SPRING, [-s, 0])
    room(s * nx, ARMS.z0, s * ax, ARMS.z0, SPRING, [0, -1])
    room(s * ax, ARMS.z0, s * ax, ARMS.z1, 11.7, [-s, 0])
    room(s * ax, ARMS.z1, s * nx, ARMS.z1, SPRING, [0, 1])
    room(s * nx, ARMS.z1, s * nx, NAVE.z1, SPRING, [-s, 0])
    // Pilastras nos cantos do cruzeiro e na nave.
    for (const [px, pz] of [[nx, ARMS.z0], [nx, ARMS.z1], [nx, NAVE.z0 - 0.3], [ax - 0.12, ARMS.z0 - 0.12], [ax - 0.12, ARMS.z1 + 0.12]]) {
      kit.box(s * px - 0.45, s * px + 0.45, 0, SPRING - 0.5, pz - 0.45, pz + 0.45, WHITE)
      kit.box(s * px - 0.55, s * px + 0.55, 0, 0.9, pz - 0.55, pz + 0.55, 0xdcc49a)
      kit.box(s * px - 0.62, s * px + 0.62, SPRING - 0.95, SPRING - 0.12, pz - 0.62, pz + 0.62, WHITE)
    }
  }
  wall(kit, -ENTRY.x, ENTRY.z0, ENTRY.x, ENTRY.z0, LOFT.y, LOFT.y + 3.4, [0, -1], CREAM)
  quad(kit, [[-ENTRY.x, 7.9, ENTRY.z0], [ENTRY.x, 7.9, ENTRY.z0], [ENTRY.x, 7.9, ENTRY.z1], [-ENTRY.x, 7.9, ENTRY.z1]], [0, -1, 0], WHITE)
  wall(kit, -ENTRY.x, ENTRY.z1, ENTRY.x, ENTRY.z1, 7.9, 12, [0, -1], CREAM)

  // Abóbadas: a nave inteira e um braço de cada lado.
  const ceiling = (x0: number, x1: number, z0: number, z1: number, n: number, m: number) => {
    const at = (i: number, j: number): [number, number, number] => { const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * j) / m; return [x, vault(x, z), z] }
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) quad(kit, [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], [0, -1, 0], WHITE)
  }
  ceiling(-nx, nx, NAVE.z0, NAVE.z1, 28, 24)
  for (const s of [-1, 1]) ceiling(s * nx, s * ax, ARMS.z0, ARMS.z1, 3, 18)
  // Arcos de reforço, em gomos.
  const rib = (point: (a: number) => [number, number, number], along: 'x' | 'z') => {
    for (let k = 0; k < 20; k++) {
      const p = new THREE.Vector3(...point(Math.PI * k / 20)), q = new THREE.Vector3(...point(Math.PI * (k + 1) / 20)), d = q.clone().sub(p)
      kit.add(new THREE.BoxGeometry(0.7, 0.24, d.length() + 0.06), 0xfdfbf6, new THREE.Matrix4().lookAt(q, p, new THREE.Vector3(along === 'x' ? 0.001 : 0, 1, 0.001)).setPosition(p.add(q).multiplyScalar(0.5)))
    }
  }
  for (const z of [ARMS.z0 + 0.1, ARMS.z1 - 0.1]) rib((a) => [-Math.cos(a) * nx, SPRING - 0.05 + Math.sin(a) * RISE, z], 'x')
  for (const s of [-1, 1]) rib((a) => [s * (nx + 0.1), SPRING - 0.05 + Math.sin(a) * RISE, MID - Math.cos(a) * HALF], 'z')

  // Piso claro, corredor de faixas em V e a capela-mor dois degraus acima.
  const pave = (x0: number, x1: number, z0: number, z1: number, y = 0.02) => {
    const n = Math.max(1, Math.round((x1 - x0) / 1.4)), m = Math.max(1, Math.round((z0 - z1) / 1.4)), w = (x1 - x0) / n, d = (z0 - z1) / m
    kit.add(new THREE.PlaneGeometry(x1 - x0, z0 - z1).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, y - 0.012, (z0 + z1) / 2), 0xa89a86)
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) kit.add(new THREE.PlaneGeometry(w - 0.03, d - 0.03).rotateX(-Math.PI / 2).translate(x0 + w * (i + 0.5), y, z1 + d * (j + 0.5)), [0xddd2bf, 0xd5c9b5, 0xe2d8c6][(i * 5 + j * 3) % 3])
  }
  pave(-DOOR.half, DOOR.half, FACE, ENTRY.z0)
  pave(-ENTRY.x, ENTRY.x, ENTRY.z0, ENTRY.z1)
  pave(-nx, nx, NAVE.z0, NAVE.z1)
  for (const s of [-1, 1]) pave(Math.min(s * nx, s * ax), Math.max(s * nx, s * ax), ARMS.z0, ARMS.z1)
  const floor = new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(0, 0.035, 0), side = 2.4
  for (let z = NAVE.z0; z > NAVE.z1 + 2; z -= side) {
    const s = new THREE.Shape([new THREE.Vector2(-1.2, -z), new THREE.Vector2(1.2, -z), new THREE.Vector2(1.2, -z + side), new THREE.Vector2(-1.2, -z + side)])
    art.shape(floor, s, [-1.2, -z, 1.2, -z + side], 6)
  }
  kit.box(-CHOIR.arch - 0.3, CHOIR.arch + 0.3, 0, CHOIR.up / 2, NAVE.z1, NAVE.z1 + 0.5, 0xc9bca6)
  kit.box(-CHOIR.x, CHOIR.x, 0, CHOIR.up, CHOIR.z1, NAVE.z1, 0xcfc3ae)
  kit.box(-1, 1, CHOIR.up, CHOIR.up + 0.02, CHOIR.z0 - 2, NAVE.z1, 0x9c2f2c)

  // Parede do arco: ocre desbotado, moldura de pedra e a faixa pintada em cima.
  const chancel = place(0, NAVE.z1), spring = 4.6
  pierced(kit, chancel, nx * 2, 12, [0], 0xe9cf9e, 0.9, 0, CHOIR.arch, spring + CHOIR.arch)
  for (const [r0, r1, z, color] of [[CHOIR.arch - 0.02, CHOIR.arch + 0.4, 0.12, STONE], [CHOIR.arch + 0.4, CHOIR.arch + 0.72, 0.06, 0xc9785a]]) {
    const ring = new THREE.Shape()
    ring.absarc(0, spring, r1, 0, Math.PI, false); ring.lineTo(-r1, 0); ring.lineTo(-r0, 0); ring.lineTo(-r0, spring); ring.absarc(0, spring, r0, Math.PI, 0, true); ring.lineTo(r0, 0); ring.lineTo(r1, 0); ring.lineTo(r1, spring)
    kit.add(new THREE.ExtrudeGeometry(ring, { depth: z, bevelEnabled: false, curveSegments: 12 }), color, chancel)
  }
  art.band(new THREE.Matrix4().setPosition(0, spring, NAVE.z1 + 0.08), CHOIR.arch + 0.75, 6.55, 0.62, Math.PI - 0.62, 5)
  // Capela-mor: paredes, abóbada própria e janelas claras.
  for (const s of [-1, 1]) {
    wall(kit, s * CHOIR.x, CHOIR.z0, s * CHOIR.x, CHOIR.z1, 0, 5.6, [-s, 0], CREAM)
    kit.box(s * CHOIR.x - 0.22, s * CHOIR.x + 0.22, 5.3, 5.6, CHOIR.z1, CHOIR.z0, WHITE)
    for (const z of [-31.2, -34]) { kit.box(s * CHOIR.x - 0.08, s * CHOIR.x + 0.08, 2.7, 5.1, z - 0.62, z + 0.62, WHITE); panel.box(s * CHOIR.x - 0.1, s * CHOIR.x + 0.1, 2.8, 5, z - 0.5, z + 0.5, 0xdfeaf2) }
    // Cadeiral escuro ao longo da parede.
    kit.box(s * 3.35 - 0.3, s * 3.35 + 0.3, CHOIR.up, 0.78, -35, -30.6, PEW)
    kit.box(s * 3.85 - 0.08, s * 3.85 + 0.08, CHOIR.up, 1.75, -35, -30.6, PEW)
  }
  for (let k = 0; k < 14; k++) {
    const p = (i: number): [number, number] => [-Math.cos(Math.PI * i / 14) * CHOIR.x, 5.6 + Math.sin(Math.PI * i / 14) * 3.7], [a, b] = [p(k), p(k + 1)]
    quad(kit, [[a[0], a[1], CHOIR.z0], [b[0], b[1], CHOIR.z0], [b[0], b[1], CHOIR.z1], [a[0], a[1], CHOIR.z1]], [0, -1, 0], WHITE)
  }
  wall(kit, -CHOIR.x, CHOIR.z1, CHOIR.x, CHOIR.z1, 0, 9.6, [0, 1], 0xe6e2d8)

  /** Imagem de manto, com resplendor. */
  const saint = (at: THREE.Matrix4, x: number, y: number, z: number, h: number, robe: number, cloak: number) => {
    const k = h / 1.7
    kit.add(new THREE.CylinderGeometry(0.17 * k, 0.33 * k, 1.35 * k, 10).scale(1, 1, 0.75).translate(x, y + 0.675 * k, z), robe, at)
    kit.add(new THREE.CylinderGeometry(0.2 * k, 0.37 * k, 1.2 * k, 9, 1, true, Math.PI * 0.35, Math.PI * 1.3).scale(1, 1, 0.8).translate(x, y + 0.74 * k, z), cloak, at)
    kit.add(new THREE.SphereGeometry(0.115 * k, 9, 7).translate(x, y + 1.5 * k, z), 0xe2b58e, at)
    kit.add(new THREE.SphereGeometry(0.135 * k, 9, 6, 0, 7, 0, 1.7).translate(x, y + 1.52 * k, z - 0.03 * k), cloak, at)
    kit.add(new THREE.TorusGeometry(0.2 * k, 0.018 * k, 5, 16).translate(x, y + 1.56 * k, z - 0.05 * k), GOLD, at)
    kit.add(new THREE.CapsuleGeometry(0.05 * k, 0.24 * k, 2, 5).rotateZ(1.1).translate(x, y + 1.08 * k, z + 0.2 * k), robe, at)
  }
  const box = (at: THREE.Matrix4, x: number, y: number, z: number, w: number, h: number, d: number, color: number, to = kit) => to.add(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), color, at)
  const niche = (at: THREE.Matrix4, x: number, y: number, z: number, w: number, h: number) => {
    kit.add(slab(arch(w + 0.34, h + 0.18), 0.1).translate(x, y - 0.02, z), WHITE, at)
    glow.add(new THREE.ShapeGeometry(arch(w, h), 8).translate(x, y, z + 0.115), SKY, at)
    for (let k = 1; k < 6; k++) { const a = Math.PI * k / 6; kit.add(new THREE.BoxGeometry(0.035, w * 0.42, 0.02).translate(0, w * 0.24, 0).rotateZ(a - Math.PI / 2).translate(x, y + h - w / 2, z + 0.13), WHITE, at) }
  }
  const candle = (at: THREE.Matrix4, x: number, y: number, z: number, h = 0.5) => {
    kit.add(new THREE.CylinderGeometry(0.03, 0.085, h, 7).translate(x, y + h / 2, z), GOLD, at)
    kit.add(new THREE.CylinderGeometry(0.028, 0.028, 0.3, 6).translate(x, y + h + 0.15, z), 0xf4ead0, at)
    glow.add(new THREE.SphereGeometry(0.035, 5, 4).scale(1, 1.8, 1).translate(x, y + h + 0.35, z), 0xffd27a, at)
  }
  const flowers = (at: THREE.Matrix4, x: number, z: number, y = 0) => {
    kit.add(new THREE.CylinderGeometry(0.2, 0.13, 0.4, 9).translate(x, y + 0.2, z), WHITE, at)
    for (let k = 0; k < 9; k++) kit.add(new THREE.ConeGeometry(0.05, 0.75, 4).translate(0, 0.37, 0).rotateZ(((k % 3) - 1) * 0.45).rotateX((Math.floor(k / 3) - 1) * 0.4).translate(x, y + 0.38, z), 0x3f6b36, at)
    for (let k = 0; k < 14; k++) kit.add(new THREE.IcosahedronGeometry(0.075, 0).translate(x + Math.cos(k * 2.4) * 0.27 * Math.sqrt(k / 14), y + 0.62 + (k % 4) * 0.08, z + Math.sin(k * 2.4) * 0.27 * Math.sqrt(k / 14)), 0xfdfcf6, at)
  }

  /** Altar lateral de talha branca: mesa, colunas, nicho azul com a imagem, escudo e o lambrequim recortado em cima. */
  const altar = (at: THREE.Matrix4, robe: number, cloak: number) => {
    box(at, 0, 0, 0.35, 4.6, 0.12, 1.1, 0xe6dfd0)
    box(at, 0, 0.12, 0.35, 3, 0.95, 0.75, 0xf1ede3); box(at, 0, 1.07, 0.38, 3.3, 0.1, 0.9, WHITE)
    box(at, 0, 0.12, 0.08, 4.4, 5.1, 0.16, 0xe9e5da)
    for (const e of [-1, 1]) {
      for (const [x, w] of [[1.95, 0.42], [1.28, 0.28]]) {
        box(at, e * x, 1.17, 0.22, w, 2.75, 0.2, WHITE); box(at, e * x, 3.92, 0.26, w + 0.16, 0.2, 0.3, WHITE); box(at, e * x, 1.17, 0.26, w + 0.12, 0.16, 0.28, WHITE)
      }
      kit.add(new THREE.TorusGeometry(0.3, 0.06, 5, 12, 4).rotateZ(e > 0 ? 0 : 2.3).translate(e * 1.75, 4.65, 0.24), WHITE, at)
      kit.add(new THREE.BoxGeometry(0.34, 0.34, 0.05).rotateZ(0.6 * e).translate(e * 0.95, 4.45, 0.2), 0xa8712f, at)
      candle(at, e * 1.15, 1.17, 0.5, 0.4)
      flowers(at, e * 1.75, 0.55, 0.12)
    }
    const bow = new THREE.Shape()
    bow.absarc(0, 3.75, 2.05, 0, Math.PI, false); bow.lineTo(-1.75, 3.75); bow.absarc(0, 3.75, 1.75, Math.PI, 0, true); bow.lineTo(2.05, 3.75)
    kit.add(slab(bow, 0.24).scale(1, 0.72, 1).translate(0, 1.1, 0.12), WHITE, at)
    kit.add(new THREE.SphereGeometry(0.4, 10, 7).scale(1, 1.15, 0.35).translate(0, 4.75, 0.28), WHITE, at)
    kit.add(new THREE.SphereGeometry(0.2, 8, 6).scale(1, 1.2, 0.4).translate(0, 4.75, 0.4), GOLD, at)
    niche(at, 0, 1.5, 0.16, 1.45, 2.6)
    box(at, 0, 1.3, 0.45, 0.8, 0.22, 0.45, WHITE)
    saint(at, 0, 1.52, 0.45, 1.75, robe, cloak)
    box(at, 0, 5.2, 0.35, 4.8, 0.16, 0.95, WHITE)
    for (let k = 0; k < 15; k++) kit.add(new THREE.ConeGeometry(0.15, 0.34, 4).rotateX(Math.PI).rotateY(Math.PI / 4).scale(1, 1, 0.3).translate(-2.24 + k * 0.32, 5.05, 0.78), WHITE, at)
  }
  altar(place(-7, NAVE.z1 + 0.02), 0xf2ede0, 0x3f6fb5)
  altar(place(7, NAVE.z1 + 0.02), 0xf0e6d2, 0xa8322f)
  for (const s of [-1, 1]) {
    altar(place(s * 13.2, ARMS.z1 + 0.02), s > 0 ? 0x6b4a32 : 0xe9dcc4, s > 0 ? 0xc99a4a : 0x5a3b6b)
    altar(place(s * 13.2, ARMS.z0 - 0.02, Math.PI), s > 0 ? 0xe8e2d0 : 0x7a5638, s > 0 ? 0x4f8a6a : 0x3a2a22)
  }

  { // Altar-mor: retábulo em andares, pintura, nichos, calvário, castiçais, mesa e cadeira dourada.
    const at = place(0, CHOIR.z1), y = CHOIR.up, grey = 0xdedad0
    box(at, 0, y, 0.55, 7.6, 1.3, 1.1, grey); box(at, 0, y + 1.3, 0.55, 7.8, 0.12, 1.25, WHITE)
    box(at, 0, y + 1.42, 0.25, 7.4, 4, 0.4, grey)
    for (const x of [-3.4, -2.35, -1.25, 1.25, 2.35, 3.4]) { box(at, x, y + 1.42, 0.5, 0.36, 3.6, 0.2, WHITE); box(at, x, y + 5.02, 0.52, 0.5, 0.18, 0.32, WHITE); box(at, x, y + 1.42, 0.52, 0.46, 0.2, 0.28, WHITE) }
    for (const e of [-1, 1]) {
      box(at, e * 2.35, y + 5.2, 0.45, 2.7, 0.22, 0.5, WHITE)
      niche(at, e * 1.8, y + 2.4, 0.46, 0.7, 1.7)
      saint(at, e * 1.8, y + 2.4, 0.68, 1, e > 0 ? 0x4a3a30 : 0x6b4a32, e > 0 ? 0x2b2b33 : 0x3f2f26)
      for (const x of [1.1, 1.65, 2.2, 2.75]) candle(at, e * x, y + 1.42, 0.95, 0.5)
      kit.add(new THREE.TorusGeometry(0.75, 0.1, 5, 16, 3.4).rotateZ(e > 0 ? -0.6 : 0.35).translate(e * 2.2, y + 6.1, 0.35), WHITE, at)
    }
    const crown = new THREE.Shape()
    crown.moveTo(-3.6, 0); crown.lineTo(3.6, 0); crown.quadraticCurveTo(3.3, 2, 1.9, 2.8); crown.quadraticCurveTo(0, 4, -1.9, 2.8); crown.quadraticCurveTo(-3.3, 2, -3.6, 0)
    kit.add(slab(crown, 0.2).translate(0, y + 5.1, 0.1), grey, at)
    kit.add(new THREE.SphereGeometry(0.55, 10, 7).scale(1, 1.1, 0.3).translate(0, y + 8, 0.35), WHITE, at)
    // Pintura da padroeira com a imagem na frente.
    kit.add(slab(arch(2.1, 3.3), 0.14).translate(0, y + 3.75, 0.42), WHITE, at)
    art.shape(at.clone().multiply(new THREE.Matrix4().setPosition(0, y + 3.85, 0.58)), arch(1.8, 3.1), [-0.9, 0, 0.9, 3.1], 4)
    // Calvário sobre fundo azul.
    box(at, 0, y + 1.42, 0.62, 2, 0.5, 0.6, WHITE); box(at, 0, y + 1.92, 0.5, 2, 1.7, 0.24, WHITE)
    glow.add(new THREE.PlaneGeometry(1.6, 1.4).translate(0, y + 2.72, 0.63), SKY, at)
    box(at, 0, y + 1.92, 0.85, 0.11, 1.75, 0.07, IRON); box(at, 0, y + 3.02, 0.85, 0.95, 0.11, 0.07, IRON)
    kit.add(new THREE.CapsuleGeometry(0.075, 0.6, 2, 6).translate(0, y + 2.68, 0.91), 0xe2b58e, at)
    kit.add(new THREE.CapsuleGeometry(0.035, 0.66, 2, 5).rotateZ(Math.PI / 2).translate(0, y + 3.03, 0.91), 0xe2b58e, at)
    kit.add(new THREE.SphereGeometry(0.08, 7, 5).translate(0, y + 3.2, 0.92), 0x5a3b26, at)
    for (const e of [-1, 1]) saint(at, e * 0.55, y + 1.92, 0.8, 0.95, e > 0 ? 0xc9583a : 0xe9dcc4, e > 0 ? 0xd9a441 : 0x3f6fb5)
    kit.add(new THREE.CylinderGeometry(0.2, 0.24, 0.55, 8).translate(0, y + 1.7, 1.02), GOLD, at)
    // Mesa do altar e cadeira.
    const table = place(0, -32)
    box(table, 0, y, 0, 2.2, 0.9, 0.7, 0xeae6dc); box(table, 0, y + 0.9, 0, 2.6, 0.09, 0.95, WHITE); box(table, 0, y + 0.6, 0.36, 1.1, 0.4, 0.03, GOLD)
    for (const e of [-1, 1]) candle(table, e * 1.1, y + 0.99, 0, 0.22)
    box(table, 0, y, -1.7, 0.75, 0.5, 0.7, 0x8a1f24); box(table, 0, y, -2.02, 0.85, 1.75, 0.1, GOLD); box(table, 0, y + 0.55, -1.96, 0.6, 0.95, 0.06, 0x8a1f24)
    kit.add(new THREE.SphereGeometry(0.2, 8, 6).scale(1.4, 1, 0.4).translate(0, y + 1.85, -2.02), GOLD, table)
    const stand = place(-2.6, -30.1)
    box(stand, 0, y, 0, 0.5, 1.1, 0.4, WHITE); kit.add(new THREE.BoxGeometry(0.7, 0.05, 0.5).rotateX(0.4).translate(0, y + 1.18, 0.02), 0x7a4b2c, stand)
    flowers(place(2.5, -29.9), 0, 0, y)
  }

  // Vitrais: a ponta de cada braço e as janelas da nave. O mesmo desenho, bem fraco, pinta o chão embaixo deles.
  const spill = new Art()
  const pane = (at: THREE.Matrix4, w: number, h: number, base: number, region: number) => {
    const here = at.clone().multiply(new THREE.Matrix4().makeTranslation(0, base, 0))
    kit.add(slab(arch(w + 0.4, h + 0.2), 0.12).translate(0, -0.1, 0), WHITE, here)
    kit.add(new THREE.BoxGeometry(w + 0.6, 0.14, 0.24).translate(0, -0.14, 0.1), WHITE, here)
    panes.shape(here.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.13)), arch(w, h), [-w / 2, 0, w / 2, h], region)
  }
  for (const s of [-1, 1]) {
    const end = place(s * ax, MID, -s * Math.PI / 2), shift = (x: number) => end.clone().multiply(new THREE.Matrix4().makeTranslation(x, 0, 0))
    for (const [x, w, h, base, region] of PANES) pane(shift(x), w, h, base, region)
    for (const [cx, r0, r1, y, color, d] of [[0, 2.75, 3.05, 3.4, WHITE, 0.12], [-4.4, 0.95, 1.1, 4.7, WHITE, 0.1], [4.4, 0.95, 1.1, 4.7, WHITE, 0.1]]) {
      const ring = new THREE.Shape()
      ring.absarc(0, 0, r1, 0, Math.PI, false); ring.lineTo(-r0, 0); ring.absarc(0, 0, r0, Math.PI, 0, true); ring.lineTo(r1, 0)
      kit.add(new THREE.ExtrudeGeometry(ring, { depth: d, bevelEnabled: false, curveSegments: 9 }).translate(cx, y, 0), color, end)
      kit.add(new THREE.CylinderGeometry(cx ? 0.24 : 0.2, cx ? 0.24 : 0.2, 0.1, 14).rotateX(Math.PI / 2).translate(cx, y + (cx ? 0.45 : 2.45), 0.05), GOLD, end)
    }
    for (const x of [-2.9, 2.9]) station(shift(x))
    const flank = place(s * nx, SIDE_Z, -s * Math.PI / 2)
    pane(flank, 1.5, 4, 2.2, s > 0 ? 0 : 1)
    // Lustre de três globos nas pilastras.
    for (const [x, z, turn] of [[nx - 0.45, ARMS.z0 + 0.02, -s * Math.PI / 2], [nx - 0.45, ARMS.z1, -s * Math.PI / 2]]) {
      const at = place(s * x, z, turn)
      station(at)
      for (const e of [-1, 0, 1]) { kit.add(new THREE.BoxGeometry(0.025, 0.025, 0.32).translate(e * 0.2, 2.12, 0.16), IRON, at); glow.add(new THREE.SphereGeometry(0.1, 9, 7).translate(e * 0.24, 2.24, 0.32), 0xfff0cc, at) }
    }
    const sun = new THREE.Matrix4().makeRotationX(-Math.PI / 2).premultiply(new THREE.Matrix4().makeRotationY(s * Math.PI / 2)).setPosition(s * (ax - 1), 0.05, MID)
    for (const e of [-1, 1]) {
      const shape = new THREE.Shape([new THREE.Vector2(e * 1.25 - 0.85, 0.2), new THREE.Vector2(e * 1.25 + 0.85, 0.2), new THREE.Vector2(e * 1.25 + 1.6, 4.4), new THREE.Vector2(e * 1.25 - 0.1, 4.4)])
      spill.shape(sun, shape, [e * 1.25 - 0.85, 0.2, e * 1.25 + 1.6, 4.4], e > 0 ? 0 : 1)
    }
  }
  /** Quadro da via-sacra: moldura escura com cruz em cima. */
  function station(at: THREE.Matrix4) {
    kit.add(new THREE.BoxGeometry(0.8, 1.15, 0.08).rotateX(0.12).translate(0, 3.15, 0.14), IRON, at)
    kit.add(new THREE.BoxGeometry(0.6, 0.9, 0.03).rotateX(0.12).translate(0, 3.15, 0.19), 0x7a6248, at)
    kit.add(new THREE.CapsuleGeometry(0.09, 0.32, 2, 5).scale(1, 1, 0.2).translate(-0.08, 3.05, 0.22), 0xb9a27e, at)
    kit.add(new THREE.BoxGeometry(0.05, 0.34, 0.05).translate(0, 3.92, 0.18), IRON, at); kit.add(new THREE.BoxGeometry(0.2, 0.05, 0.05).translate(0, 3.96, 0.18), IRON, at)
  }

  // Coro sobre colunas de ferro: laje branca, parapeito escuro com a barriga no meio e o órgão.
  const lip = (x: number) => LOFT.z - (Math.abs(x) < 3 ? Math.cos((x / 3) * Math.PI / 2) * LOFT.belly : 0), steps = 24
  for (let k = 0; k < steps; k++) {
    const [a, b] = [k, k + 1].map((i) => -nx + (nx * 2 * i) / steps), [za, zb] = [lip(a), lip(b)], y = LOFT.y
    quad(kit, [[a, y, NAVE.z0], [b, y, NAVE.z0], [b, y, zb], [a, y, za]], [0, -1, 0], WHITE)
    quad(kit, [[a, y + 0.3, NAVE.z0], [b, y + 0.3, NAVE.z0], [b, y + 0.3, zb], [a, y + 0.3, za]], [0, 1, 0], 0x7a5638)
    wall(kit, a, za, b, zb, y - 0.02, y + 0.35, [0, -1], WHITE)
    wall(kit, a, za, b, zb, y + 0.35, y + 1.35, [0, -1], IRON)
    wall(kit, a, za + 0.08, b, zb + 0.08, y + 0.3, y + 1.35, [0, 1], IRON)
    quad(kit, [[a, y + 1.35, za + 0.1], [b, y + 1.35, zb + 0.1], [b, y + 1.35, zb - 0.06], [a, y + 1.35, za - 0.06]], [0, 1, 0], 0x4a382c)
    kit.box(a - 0.03, a + 0.03, y + 0.4, y + 1.3, za - 0.05, za, 0x1f1814)
  }
  quad(kit, [[-ENTRY.x, LOFT.y, ENTRY.z0], [ENTRY.x, LOFT.y, ENTRY.z0], [ENTRY.x, LOFT.y, ENTRY.z1], [-ENTRY.x, LOFT.y, ENTRY.z1]], [0, -1, 0], WHITE)
  for (const x of [-7, 0, 7]) glow.box(x - 0.6, x + 0.6, LOFT.y - 0.04, LOFT.y - 0.01, -10.5, -10.2, 0xfff2d8)
  for (const x of COLUMNS) {
    kit.add(new THREE.CylinderGeometry(0.1, 0.14, LOFT.y - 0.6, 10).translate(x, 0.6 + (LOFT.y - 0.6) / 2, LOFT.z + 0.35), 0x5a3f30)
    kit.add(new THREE.CylinderGeometry(0.17, 0.26, 0.6, 8).translate(x, 0.3, LOFT.z + 0.35), IRON)
    kit.add(new THREE.CylinderGeometry(0.28, 0.12, 0.35, 8).translate(x, LOFT.y - 0.18, LOFT.z + 0.35), 0x5a3f30)
  }
  kit.box(-2.7, 2.7, LOFT.y + 0.3, LOFT.y + 1.5, -10.4, -9.4, 0x5a3b26)
  for (let k = 0; k < 19; k++) {
    const t = Math.abs(k - 9) / 9, h = 1.5 + (1 - t) * 0.9 + (t > 0.6 ? (t - 0.6) * 2.4 : 0)
    kit.add(new THREE.CylinderGeometry(0.1, 0.1, h, 8).translate(-2.34 + k * 0.26, LOFT.y + 1.5 + h / 2, -9.9), 0xb9b4a8)
  }

  // Bancos pretos de pontas curvas, com genuflexório, e alguns fiéis sentados.
  for (const [i, z] of PEWS.entries()) for (const s of [-1, 1]) {
    const w = PEW_OUT - PEW_IN, x = s * (PEW_IN + PEW_OUT) / 2
    kit.box(x - w / 2, x + w / 2, 0.43, 0.48, z - 0.22, z + 0.2, PEW)
    kit.add(new THREE.BoxGeometry(w, 0.5, 0.05).rotateX(0.14).translate(x, 0.74, z + 0.25), PEW)
    kit.box(x - w / 2, x + w / 2, 0.98, 1.03, z + 0.2, z + 0.36, 0x55443a)
    kit.box(x - w / 2, x + w / 2, 0.14, 0.18, z + 0.42, z + 0.56, PEW)
    for (const e of [-1, 0, 1]) {
      kit.box(x + e * (w / 2 - 0.03) - 0.035, x + e * (w / 2 - 0.03) + 0.035, 0, e ? 0.92 : 0.45, z - 0.24, z + 0.3, PEW)
      if (e) kit.add(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 10).rotateZ(Math.PI / 2).translate(x + e * (w / 2 - 0.03), 0.92, z + 0.17), PEW)
    }
    const luck = (i * 7 + (s > 0 ? 3 : 0)) % 9
    if (luck > 3) continue
    const px = s * (2 + luck * 1.45), shirt = [0x4f6f9a, 0x55504c, 0xb9573f, 0xd9cfb8][(i + luck) % 4], skin = [0xe0ad86, 0x8a5a3c, 0xc98f66][(i + luck) % 3]
    kit.add(new THREE.CapsuleGeometry(0.17, 0.34, 3, 8).scale(1.1, 1, 0.75).translate(px, 0.8, z), shirt)
    kit.add(new THREE.SphereGeometry(0.12, 9, 7).translate(px, 1.26, z - 0.02), skin)
    kit.add(new THREE.SphereGeometry(0.132, 9, 6, 0, 7, 0, 1.75).rotateX(0.45).translate(px, 1.28, z), [0x2c1d18, 0x6b6460, 0x4a3022][(i + s + 1) % 3])
    kit.box(px - 0.17, px + 0.17, 0.48, 0.62, z - 0.5, z, 0x33363f)
    for (const e of [-0.1, 0.1]) kit.box(px + e - 0.06, px + e + 0.06, 0.02, 0.5, z - 0.52, z - 0.4, 0x33363f)
  }

  const solid = kit.mesh(), lamps = glow.mesh(), map = typeof document === 'undefined' ? null : artwork()
  solid.material = limewash()
  lamps.material = bulbs(0xffffff, true)
  // Pinturas e tapete seguem as lâmpadas; os vitrais, a luz de fora.
  const painted = (a: Art, how: string) => a.mesh(follows(new THREE.MeshBasicMaterial({ map, color: 0xe6e6e6 }), how))
  const light = spill.mesh(follows(new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), 'L_PANES * (1.0 - L_RAIN) * (1.0 - L_LAMPS)'))
  const windows = panel.mesh()
  windows.material = daylit()
  group.add(solid, lamps, windows, painted(art, 'L_ROOM'), painted(panes, 'max(L_PANES, 0.12)'), light)
  group.traverse((o) => {
    o.userData.indoor = true
    o.castShadow = o.receiveShadow = false
  })
  return group
}

/** Do espaço do modelo para o mapa, a partir da frente que está na ficha. */
const onMap = ({ a, b }: NonNullable<Ficha['front']>) => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), c = (b[0] - a[0]) / l, s = (b[1] - a[1]) / l
  return { dir: [c, s] as Point, at: (x: number, z: number): Point => [(a[0] + b[0]) / 2 + x * c + z * s, (a[1] + b[1]) / 2 + x * s - z * c] }
}

/** Corpos de bancos, altares e colunas. */
export function furniture(front: NonNullable<Ficha['front']>, street: Patch) {
  const { dir, at } = onMap(front)
  for (const z of PEWS) for (const s of [-1, 1]) street.block(...at(s * (PEW_IN + PEW_OUT) / 2, z + 0.05), dir, PEW_OUT - PEW_IN, 0.6, 1)
  for (const [x, z, w, d, top] of SOLIDS) street.block(...at(x, z), dir, w * 2, d * 2, top)
  for (const s of [-1, 1]) street.block(...at(s * 3.5, -32.8), dir, 0.9, 4.4, 0.9)
  // Quem entra também é iluminado pelas lâmpadas.
  for (const [x, z] of [[0, -13], [0, -24], [-9, -20], [9, -20], [0, -34]]) street.light(...at(x, z), 5.5, 15, 0.42, true)
  // O que sobra dos refletores clareia o largo.
  for (const [x, z] of [[0, 9], [-17, 10], [17, 10], [0, 27]]) street.light(...at(x, z), 6, 24, 0.4, true)
  for (const x of COLUMNS) street.post(...at(x, LOFT.z + 0.35), 0.27)
  // Colunas do alpendre.
  for (let i = 0; i < 4; i++) street.post(...at(-5.53 + (11.06 * i) / 3, -0.53), 0.5)
}

/** Visitantes: do largo, pela escadaria e pelo corredor, até a frente dos altares e de volta pelos lados. */
export function cathedralPaths(front: NonNullable<Ficha['front']>): Edge[] {
  const { at } = onMap(front), spots: Record<string, Point> = {
    largo: [0, 13], porta: [0, -3], fundo: [0, -10.9], frente: [0, -27.1], a: [-9.2, -10.9], b: [9.2, -10.9], c: [-9.2, -27.1], d: [9.2, -27.1] }
  const names = Object.keys(spots)
  return [['largo', 'porta'], ['porta', 'fundo'], ['fundo', 'frente'], ['fundo', 'a'], ['fundo', 'b'], ['a', 'c'], ['b', 'd'], ['c', 'frente'], ['frente', 'd']].map(([m, n]) => {
    const [p, q] = [spots[m], spots[n]]
    return { a: 2e6 + names.indexOf(m), b: 2e6 + names.indexOf(n), p: [at(...p), at((p[0] + q[0]) / 2, (p[1] + q[1]) / 2), at(...q)], w: 0.3 }
  })
}
