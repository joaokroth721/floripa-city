import * as THREE from 'three'
import { SEA } from './atmosphere.ts'
import { paintMaterial } from './glow.ts'
import { Kit } from './landmarks.ts'
import { height } from './relief.ts'
import { once } from './shared.ts'
import { type P3, Solid } from './solid.ts'
import type { Patch } from './street.ts'
import { type MapData, type Point, within } from './types.ts'

// Praias de mar aberto: areia que desce até a água, arrebentação que se mexe, guarda-sóis, pranchas, postos de guarda-vidas e as
// pedras dos cantos. Tudo sai da linha da costa do mapa; o que há em cada lugar é estimativa pelas fotos 23 e 24 de docs/referencias-street-view.
const BEACHES: { zone: Point[]; posts: number[]; busy: number }[] = [
  { zone: [[9540, -3660], [9540, -3380], [9900, -3160], [10140, -3160], [10140, -3215], [10040, -3260], [9800, -3560]], posts: [0.25, 0.72], busy: 1 },
  { zone: [[11240, -890], [11400, -890], [11920, 60], [11860, 125], [11560, -60], [11240, -600]], posts: [0.35, 0.7], busy: 0.8 },
]
const ROCKS: Point[][] = [
  [[10135, -3185], [10300, -3180], [10480, -3150], [10480, -3400], [10080, -3400], [10100, -3240]],
  [[11240, -960], [11400, -960], [11320, -835], [11240, -835]], [[11800, 130], [11840, 60], [12000, 60], [12000, 200], [11800, 200]],
]
const CLOTH = [0xe2483d, 0xf2c230, 0x2f79b8, 0x3da05f, 0xf4f1e8, 0xe87a34, 0x57b7c4], ROCK = [0x8a7663, 0x7b6a5b, 0x9a8069, 0x6f6257]
/** Metros da linha do mapa até onde a areia encontra a água, e até onde vai a arrebentação. */
const WET = 11, OUT = 95, GAP = 6
const luck = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v) }

/** Ponto da costa com a direção do mar e quantos metros já se andou por ela. */
interface Shore { at: Point; sea: Point; s: number }

/** Os trechos da costa dentro da zona, com um ponto a cada GAP metros. */
function shores(map: MapData, zone: Point[], gap = GAP): Shore[][] {
  const runs: Point[][] = []
  for (const line of map.coast) {
    let run: Point[] = [], left = 0
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]], long = Math.hypot(b[0] - a[0], b[1] - a[1])
      for (; left < long; left += gap) {
        const p: Point = [a[0] + ((b[0] - a[0]) * left) / long, a[1] + ((b[1] - a[1]) * left) / long]
        if (within(zone, ...p)) run.push(p)
        else if (run.length) { runs.push(run); run = [] }
      }
      left -= long
    }
    if (run.length) runs.push(run)
  }
  return runs.filter((run) => run.length > 3).map((run) => {
    // A direção é alisada: em cada dente do contorno as ondas se cruzariam.
    const ways = run.map((_, i): Point => {
      const a = run[Math.max(0, i - 4)], b = run[Math.min(run.length - 1, i + 4)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]
    })
    const mid = run.length >> 1, side = within(map.area[0], run[mid][0] + ways[mid][0] * 5, run[mid][1] + ways[mid][1] * 5) ? -1 : 1
    return run.map((at, i): Shore => ({ at, sea: [ways[i][0] * side, ways[i][1] * side], s: i * gap }))
  })
}
const off = ({ at, sea }: Shore, d: number): Point => [at[0] + sea[0] * d, at[1] + sea[1] * d]

/** Areia: manchas largas e as rugas que o vento faz, que somem de longe. */
export const sandMaterial = () => once('areia', () => {
  const material = new THREE.MeshLambertMaterial({ color: 0xe6d0a0 })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `varying vec2 vSand;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSand = (modelMatrix * vec4(position, 1.0)).xz;')
    shader.fragmentShader = `varying vec2 vSand;
      float speck(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
      float grain(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(speck(i), speck(i + vec2(1, 0)), f.x), mix(speck(i + vec2(0, 1)), speck(i + vec2(1, 1)), f.x), f.y);
      }
      ${shader.fragmentShader}`.replace('#include <map_fragment>', `
      float near = smoothstep(0.35, 0.05, max(fwidth(vSand.x), fwidth(vSand.y)));
      float bend = grain(vSand / 4.0) * 5.0 + grain(vSand / 19.0) * 9.0;
      float ridge = sin(vSand.x * 5.2 + vSand.y * 9.0 + bend) * grain(vSand / 9.0);
      diffuseColor.rgb *= 0.9 + 0.13 * grain(vSand / 27.0) + 0.07 * grain(vSand / 6.0) + near * (0.055 * ridge + 0.05 * (grain(vSand * 7.0) - 0.5));`)
  }
  return material
})

/** A areia molhada, da linha do mapa até embaixo da água: tapa o muro de arrimo da orla. */
function slope(s: Solid, run: Shore[]) {
  const steps: [number, number, number][] = [[-1.5, 0.075, 0xe6d0a0], [3, -0.25, 0xdcc391], [7, -0.95, 0xb99f70], [WET + 3, SEA - 0.5, 0xa38b60]]
  for (let i = 1; i < run.length; i++) for (let k = 1; k < steps.length; k++) {
    const [d, z] = steps[k - 1], [e, w, color] = steps[k]
    const ring: P3[] = [[...off(run[i - 1], d), z], [...off(run[i - 1], e), w], [...off(run[i], e), w], [...off(run[i], d), z]]
    const up = (ring[1][0] - ring[0][0]) * (ring[3][1] - ring[0][1]) - (ring[1][1] - ring[0][1]) * (ring[3][0] - ring[0][0]) > 0
    s.face(up ? ring : ring.reverse(), color)
  }
}

/** A arrebentação: uma grade rente à água, com a crista e a espuma feitas na placa de vídeo. */
function surf(run: Shore[], uTime: THREE.IUniform): THREE.Mesh {
  const rows = [4, 7, 9, 11, 13, 16, 20, 25, 30, 35, 40, 46, 52, 58, 65, 73, 82, OUT], position: number[] = [], normal: number[] = [], sea: number[] = [], index: number[] = []
  run.forEach((shore, i) => rows.forEach((d, k) => {
    const [x, y] = off(shore, d), n = i * rows.length + k
    position.push(x, SEA, -y)
    normal.push(0, 1, 0)
    sea.push(d - WET, shore.s, Math.min(1, Math.min(i, run.length - 1 - i) / 8))
    if (i && k) index.push(n, n - 1, n - rows.length, n - 1, n - rows.length - 1, n - rows.length)
  }))
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  g.setAttribute('aSea', new THREE.Float32BufferAttribute(sea, 3))
  g.setIndex(index)
  const mesh = new THREE.Mesh(g, once('arrebentação', () => foam(uTime)))
  mesh.renderOrder = 4
  return mesh
}

function foam(uTime: THREE.IUniform): THREE.Material {
  const material = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })
  // Cada onda leva 8 s para andar os 30 m até a da frente. phase: 0 na crista, crescendo para trás dela.
  const phase = 'float phase(vec3 a) { return a.x / 30.0 + uTime / 8.0 + 0.22 * sin(a.y * 0.021) + 0.09 * sin(a.y * 0.067 + uTime * 0.13); }'
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime
    shader.vertexShader = `attribute vec3 aSea; varying vec3 vSea; uniform float uTime; ${phase}\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      vSea = aSea;
      float crest = pow(0.5 + 0.5 * cos(phase(aSea) * 6.2832), 4.0);
      // A onda cresce ao chegar no raso e morre na beira; na areia, a lâmina de água acompanha a descida.
      transformed.y += 0.05 + crest * 1.05 * smoothstep(74.0, 42.0, aSea.x) * smoothstep(1.0, 26.0, aSea.x) * aSea.z + max(0.0, -aSea.x) * 0.17;`)
    shader.fragmentShader = `varying vec3 vSea; uniform float uTime; ${phase}
      float speck(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
      float grain(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(speck(i), speck(i + vec2(1, 0)), f.x), mix(speck(i + vec2(0, 1)), speck(i + vec2(1, 1)), f.x), f.y);
      }
      ${shader.fragmentShader}`.replace('#include <map_fragment>', `
      float p = phase(vSea), f = fract(p), id = floor(p);
      // A espuma nasce na crista, fica para trás e se desmancha em rendas.
      vec2 at = vec2(vSea.y, vSea.x + uTime * 1.6);
      float lace = grain(at / 2.6) * 0.6 + grain(at / 0.9) * 0.4, broken = grain(vec2(vSea.y / 38.0, id * 7.3));
      float tail = 1.0 - smoothstep(0.0, 0.5, f), lip = smoothstep(0.93, 0.99, f);
      float near = smoothstep(72.0, 40.0, vSea.x + broken * 22.0);
      float white = near * max(lip, smoothstep(1.0 - tail, 1.12 - tail, lace + 0.12));
      // Na beira, a água sobe e desce na areia com uma linha de espuma na frente.
      float reach = -3.4 - 2.4 * sin(uTime * 0.7854 + vSea.y * 0.04) - grain(vec2(vSea.y / 5.0, 3.0)) * 1.5;
      float wash = smoothstep(reach - 0.3, reach + 0.2, vSea.x), edge = wash * (1.0 - smoothstep(reach + 0.3, reach + 1.6, vSea.x));
      white = max(white * smoothstep(reach, reach + 1.0, vSea.x), max(edge, wash * smoothstep(0.62, 0.8, lace) * smoothstep(12.0, 2.0, vSea.x)));
      float film = wash * (1.0 - smoothstep(-1.0, 8.0, vSea.x)) * 0.28;
      diffuseColor.rgb = mix(vec3(0.33, 0.52, 0.50), vec3(0.95, 0.97, 0.97), white);
      diffuseColor.a = max(white * 0.92, film) * vSea.z;`)
  }
  return material
}

/** Uma forma repetida: posição, rumo, tamanho e cor de cada uma. */
type Copy = { at: P3; turn?: [number, number, number]; size?: P3; color?: number }
function copies(geometry: THREE.BufferGeometry, material: THREE.Material, list: Copy[]): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, list.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), color = new THREE.Color()
  list.forEach(({ at: [x, y, z], turn = [0, 0, 0], size = [1, 1, 1], color: c }, i) => {
    mesh.setMatrixAt(i, m.compose(new THREE.Vector3(x, z, -y), q.setFromEuler(new THREE.Euler(...turn, 'YXZ')), new THREE.Vector3(...size)))
    if (c !== undefined) mesh.setColorAt(i, color.set(c))
  })
  mesh.computeBoundingSphere()
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

/** Guarda-sóis com cadeiras e toalhas, e pranchas fincadas na areia. */
function bathers(run: Shore[], busy: number, salt: number): THREE.Object3D[] {
  const tops: Copy[] = [], legs: Copy[] = [], boards: Copy[] = []
  run.forEach((shore, i) => {
    if (i < 6 || i > run.length - 7) return
    for (let k = 0; k < 3; k++) {
      const n = salt + i * 3 + k
      if (luck(n) > 0.3 * busy) continue
      const [x, y] = off(shore, -9 - k * 11 - luck(n + 0.3) * 6), z = height(x, y), turn = luck(n + 0.6) * 6.28, lean = (luck(n + 0.8) - 0.5) * 0.3
      tops.push({ at: [x, y, z], turn: [lean, turn, 0], color: CLOTH[Math.floor(luck(n + 0.1) * CLOTH.length)] })
      legs.push({ at: [x, y, z], turn: [lean * 0.15, turn, 0], color: CLOTH[Math.floor(luck(n + 0.2) * CLOTH.length)] })
    }
    if (luck(salt + i + 0.45) < 0.13 * busy) {
      const [x, y] = off(shore, -14 - luck(i + 0.7) * 18)
      boards.push({ at: [x, y, height(x, y) + 0.72], turn: [0.12, luck(i + 0.2) * 6.28, 0], color: CLOTH[Math.floor(luck(i + 0.9) * CLOTH.length)] })
    }
  })
  const canopy = new THREE.ConeGeometry(1.15, 0.42, 8, 1, true).translate(0, 2.12, 0)
  const kit = new Kit()
  kit.add(new THREE.CylinderGeometry(0.025, 0.025, 2.3, 5).translate(0, 1.1, 0), 0xffffff)
  kit.box(-1.5, -0.5, 0.09, 0.12, -0.4, 1.4, 0xffffff)
  for (const s of [0.55, 1.35]) {
    kit.box(s, s + 0.55, 0.22, 0.27, 0.1, 0.6, 0xffffff)
    kit.add(new THREE.BoxGeometry(0.55, 0.6, 0.04).rotateX(-0.5).translate(s + 0.27, 0.5, 0.03), 0xffffff)
    for (const e of [0.03, 0.5]) kit.box(s + e, s + e + 0.03, 0, 0.24, 0.12, 0.58, 0x9aa2a6)
  }
  const cloth = once('guarda-sol', () => new THREE.MeshLambertMaterial({ side: THREE.DoubleSide })), rest = once('cadeira de praia', () => new THREE.MeshLambertMaterial({ vertexColors: true }))
  const board = new THREE.SphereGeometry(1, 8, 6).scale(0.26, 1.02, 0.045)
  return [copies(canopy, cloth, tops), copies(kit.mesh().geometry, rest, legs), ...(boards.length ? [copies(board, cloth, boards)] : [])]
}

/** Posto de guarda-vidas: cabine sobre pernas, com varanda para o mar, rampa e mastro da bandeira. */
function tower(s: Solid, shore: Shore, street: Patch) {
  const at = off(shore, -20), dir: Point = [-shore.sea[1], shore.sea[0]], z = height(...at), out = (d: number, w = 0): Point => [at[0] + shore.sea[0] * d + dir[0] * w, at[1] + shore.sea[1] * d + dir[1] * w]
  for (const d of [-1.3, 1.9]) for (const w of [-1.3, 1.3]) s.box(...out(d, w), dir, 0.16, 0.16, z - 0.5, z + 1.7, 0x8a6a48)
  s.box(...out(0.3), dir, 3, 3.6, z + 1.7, z + 1.85, 0x9a7a55)
  s.box(...out(-0.4), dir, 2.4, 2, z + 1.85, z + 3.9, 0xf1ede2)
  s.box(...out(0.62), dir, 1.7, 0.06, z + 2.7, z + 3.6, 0x33434c)
  s.box(...out(-0.4), dir, 2.44, 2.04, z + 2.15, z + 2.45, 0xd23c33)
  s.box(...out(0), dir, 3.3, 3.6, z + 3.9, z + 4.02, 0xd23c33)
  for (const w of [-1.45, 1.45]) s.box(...out(1.3, w), dir, 0.06, 1.5, z + 2.6, z + 2.68, 0xf1ede2)
  s.box(...out(2.05), dir, 2.9, 0.06, z + 2.6, z + 2.68, 0xf1ede2)
  s.box(...out(-0.4, 1.7), dir, 0.07, 0.07, z, z + 6, 0xdedad0)
  s.box(...out(-0.4, 2.15), dir, 0.85, 0.03, z + 5.3, z + 5.9, 0xf2c230)
  street.block(...out(0.3), dir, 3, 3.6)
}

/** Matacão de granito: uma bola amassada, igual em cada vértice repetido. */
function boulder(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 2), p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)], k = 1 + 0.16 * Math.sin(x * 3.1 + 1) * Math.cos(z * 2.7) + 0.1 * Math.sin(y * 5.3 + x * 4.1) - 0.07 * Math.cos(z * 7 + y * 3)
    p.setXYZ(i, x * k * 1.1, y * k * 0.86, z * k)
  }
  g.computeVertexNormals()
  return g
}

export interface Beaches { group: THREE.Group; update(time: number, camera: THREE.Vector3): void }

export function createBeaches(map: MapData, street: Patch): Beaches {
  const group = new THREE.Group(), uTime = { value: 0 }, small: THREE.Object3D[] = []
  BEACHES.forEach(({ zone, posts, busy }, n) => {
    const solid = new Solid()
    for (const run of shores(map, zone)) {
      slope(solid, run)
      group.add(surf(run, uTime))
      if (run.length < 30) continue
      small.push(...bathers(run, busy, n * 1000 + 17))
      for (const t of posts) tower(solid, run[Math.round(t * (run.length - 1))], street)
    }
    if (solid.position.length) group.add(solid.mesh(once('pintura', paintMaterial)))
  })
  // Pedras: em volta da linha da água e, espalhadas, no costão.
  for (const [n, zone] of ROCKS.entries()) {
    const list: Copy[] = []
    const put = (x: number, y: number, r: number, z: number, k: number) => {
      list.push({ at: [x, y, z], turn: [luck(k) * 6, luck(k + 0.4) * 6, luck(k + 0.7) * 6], size: [r * (0.8 + luck(k + 0.2) * 0.6), r * 0.8, r], color: ROCK[Math.floor(luck(k + 0.5) * ROCK.length)] })
      if (within(map.area[0], x, y)) street.post(x, y, r * 0.85)
    }
    for (const [m, run] of shores(map, zone, 4.5).entries()) run.forEach((shore, i) => {
      const k = n * 5000 + m * 900 + i * 3.7
      for (let j = 0; j < 2; j++) {
        const d = -3 + j * 6 + luck(k + j) * 5
        put(...off(shore, d), 0.9 + luck(k + j + 0.3) ** 2 * 2.6, d > 1 ? SEA + 0.3 : height(...off(shore, d)) + 0.2, k + j * 1.9)
      }
    })
    const xs = zone.map((p) => p[0]), ys = zone.map((p) => p[1])
    for (let x = Math.min(...xs); x < Math.max(...xs); x += 13) for (let y = Math.min(...ys); y < Math.max(...ys); y += 13) {
      const k = x * 0.37 + y * 1.13, px = x + luck(k) * 11, py = y + luck(k + 0.5) * 11
      if (luck(k + 0.9) < 0.34 && within(zone, px, py) && within(map.area[0], px, py)) put(px, py, 0.8 + luck(k + 0.1) ** 2 * 2, height(px, py) + 0.2, k)
    }
    if (list.length) group.add(copies(boulder(), once('pedra do costão', () => new THREE.MeshLambertMaterial({ flatShading: true })), list))
  }
  if (small.length) group.add(...small)
  const spot = new THREE.Vector3()
  return {
    group,
    update(time, camera) {
      uTime.value = time % 5000
      for (const o of small) {
        const { center, radius } = (o as THREE.InstancedMesh).boundingSphere!
        o.visible = spot.copy(center).distanceTo(camera) - radius < 380
      }
    },
  }
}
