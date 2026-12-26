import * as THREE from 'three'
import opening from './map/abertura.json'
import { SEA } from './atmosphere.ts'
import { type Edge, legs, rise as level } from './network.ts'
import net from './map/malha.json'
import { curve, Deck, rise } from './deck.ts'
import { shadowy } from './glow.ts'
import { type P3, Solid } from './solid.ts'
import type { Point } from './types.ts'

/** Casco com proa a leste. rows: do convés à linha d'água. */
function hull(s: Solid, length: number, beam: number, high: number, color: number, stripe: number) {
  const plan = (k: number, z: number): P3[] => {
    const l = length / 2 * k, b = beam / 2 * k
    return [[l, 0, z + (k === 1 ? high * 0.3 : 0)], [l * 0.55, b * 0.8, z], [-l * 0.2, b, z], [-l * 0.95, b * 0.65, z],
      [-l * 0.95, -b * 0.65, z], [-l * 0.2, -b, z], [l * 0.55, -b * 0.8, z]]
  }
  const rings = [plan(0.82, -0.4), plan(0.97, high * 0.72), plan(1, high)]
  for (const r of [0, 1]) rings[r].forEach((a, i) => {
    const j = (i + 1) % 7
    s.face([a, rings[r][j], rings[r + 1][j], rings[r + 1][i]], r ? stripe : color)
  })
  s.face(rings[2], 0xb08a5c)
}

function sailboat(): Solid {
  const s = new Solid()
  hull(s, 9, 2.8, 1.1, 0xf4f1ea, 0x23577c)
  s.box(-0.4, 0, [1, 0], 3, 1.6, 1.05, 1.65, 0xf4f1ea)
  s.box(0.7, 0, [1, 0], 0.12, 0.12, 1, 12, 0xd8d8d4)
  s.box(-1.4, 0, [1, 0], 4, 0.1, 1.95, 2.08, 0xd8d8d4)
  // Velas com um pouco de barriga, dos dois lados.
  const main: P3[] = [[0.6, 0, 2.2], [-3.2, 0.5, 2.2], [0.6, 0, 11.6]], jib: P3[] = [[4.2, 0, 1.6], [0.9, 0.6, 1.9], [0.75, 0, 10.4]]
  for (const sail of [main, jib]) { s.face(sail, 0xfff6e6); s.face([...sail].reverse(), 0xf0dcc2) }
  return s
}

/** Baleeira, o barco de pesca tradicional da Ilha. */
function fishing(): Solid {
  const s = new Solid()
  hull(s, 8, 2.6, 1.2, 0x2f7f8f, 0xf2b63c)
  s.box(-1.2, 0, [1, 0], 2, 1.5, 1.15, 2.9, 0xf5efe0)
  s.box(-1.2, 0, [1, 0], 2.5, 1.9, 2.9, 3.02, 0xb8402f)
  s.box(-0.17, 0, [1, 0], 0.05, 1.1, 2, 2.6, 0x2b3a44)
  s.box(1.4, 0, [1, 0], 0.09, 0.09, 1.1, 4.4, 0x6b5138)
  return s
}

/** x, y, rumo da proa em graus e tipo. Longe da câmera e das pilastras. */
const BOATS: [number, number, number, 0 | 1][] = [
  [-1492, 1092, 30, 1], [-1570, 1010, 200, 0], [-1650, 1055, 160, 0], [-1700, 930, 40, 1], [-1478, 905, 250, 0], [-1385, 960, 20, 1],
  [-1330, 440, 80, 0], [-1210, 390, 30, 1], [-1290, 60, 340, 0], [-1130, -40, 100, 0], [-1410, -120, 60, 1], [-1000, 30, 10, 1], [-1190, 150, 200, 0], [-900, -140, 30, 0],
]

function car(): THREE.BufferGeometry {
  const s = new Solid()
  s.box(0, 0, [1, 0], 4.2, 1.75, 0.3, 0.95, 0xffffff)
  s.box(-0.2, 0, [1, 0], 2.3, 1.5, 0.95, 1.5, 0x39434a)
  s.box(-0.2, 0, [1, 0], 1.8, 1.45, 1.5, 1.54, 0xffffff)
  return s.geometry()
}

interface Lane { line: Point[]; length: number; z(d: number): number; way: 1 | -1; side: number }

/** Barcos, gaivotas e carros nas pontes: o movimento da abertura. */
export function createHarbor(light: boolean): { group: THREE.Group; update(time: number): void } {
  const group = new THREE.Group(), paint = new THREE.MeshLambertMaterial({ vertexColors: true })
  const fleet = [sailboat(), fishing()].map((s, kind) => {
    const spots = BOATS.filter((b) => b[3] === kind), mesh = new THREE.InstancedMesh(s.geometry(), paint, spots.length)
    mesh.frustumCulled = false
    group.add(mesh)
    return { spots, mesh }
  })

  const lanes: Lane[] = []
  const add = (line: Point[], z: (d: number, total: number) => number, way: 1 | -1, side: number) => {
    const length = line.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - line[i][0], p[1] - line[i][1]), 0)
    lanes.push({ line, length, z: (d) => z(d, length), way, side })
  }
  // Na Hercílio Luz os carros seguem a curva do continente e a rampa da ilha.
  const ends = opening.bridge as Point[], bend = opening.bend as Point[], old = new Deck(ends, bend), { start, until } = curve(ends, bend)
  const whole = Math.hypot(ends[1][0] - ends[0][0], ends[1][1] - ends[0][1]), steel: Point[] = []
  for (let s = start; s < until; s += 20) steel.push(old.at(whole - s, 0))
  steel.push(old.at(whole - until, 0), old.at(0, 0))
  add(steel, (d, total) => rise(total - d) + 0.1, 1, -2)
  add(steel, (d, total) => rise(total - d) + 0.1, -1, 2)
  // Pedro Ivo e Colombo Salles: o traçado, a mão e as alturas são os da malha de ruas.
  const seen = new Set<string>()
  for (const leg of legs((net.roads as Edge[]).filter((e) => e.h && e.p.length > 40))) {
    const ends = leg.points[0].join()
    if (leg.length < 1000 || seen.has(ends)) continue
    seen.add(ends)
    for (const side of [-6, -2, 2, 6]) add(leg.points, (d) => (level(leg, d) ?? 0) + 0.1, 1, side)
  }
  const each = light ? 5 : 11, cars = new THREE.InstancedMesh(car(), paint, lanes.length * each)
  cars.frustumCulled = false
  const color = new THREE.Color(), tones = [0xf2f2f0, 0xd5d8da, 0x34383c, 0x8d9296, 0xb03a2e, 0xf2f2f0, 0x2d4f7c]
  for (let i = 0; i < cars.count; i++) cars.setColorAt(i, color.set(tones[(i * 5) % tones.length]))
  group.add(cars)

  const flock = 13, wings = new Float32Array(flock * 12 * 3), shape = new THREE.BufferGeometry()
  shape.setAttribute('position', new THREE.BufferAttribute(wings, 3).setUsage(THREE.DynamicDrawUsage))
  const birds = new THREE.Mesh(shape, shadowy(0x6f6a70))
  birds.frustumCulled = false
  group.add(birds)

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), turn = new THREE.Euler(), at = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1)
  return {
    group,
    update(time) {
      for (const { spots, mesh } of fleet) {
        spots.forEach(([x, y, angle], i) => {
          const wave = time * 1.1 + i * 2.3
          q.setFromEuler(turn.set(Math.sin(wave) * 0.05, (angle * Math.PI) / 180 + Math.sin(time * 0.13 + i) * 0.08, Math.sin(wave * 0.8 + 1) * 0.03))
          mesh.setMatrixAt(i, m.compose(at.set(x, SEA + Math.sin(wave * 0.9) * 0.12, -y), q, one))
        })
        mesh.instanceMatrix.needsUpdate = true
      }

      lanes.forEach(({ line, length, z, way, side }, l) => {
        for (let k = 0; k < each; k++) {
          const speed = 13 + ((l * 7) % 5), gone = ((k + ((k * 37 + l * 13) % 10) / 14) * length / each + time * speed) % length
          const along = way > 0 ? gone : length - gone
          let i = 1, left = along
          for (; i < line.length - 1; i++) {
            const step = Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])
            if (left <= step) break
            left -= step
          }
          const [a, b] = [line[i - 1], line[i]], step = Math.hypot(b[0] - a[0], b[1] - a[1])
          const dx = (b[0] - a[0]) / step, dy = (b[1] - a[1]) / step
          q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, Math.atan2(dy * way, dx * way))
          cars.setMatrixAt(l * each + k, m.compose(at.set(a[0] + dx * left - dy * side, z(along), -(a[1] + dy * left + dx * side)), q, one))
        }
      })
      cars.instanceMatrix.needsUpdate = true

      for (let b = 0; b < flock; b++) {
        // Voam em arcos largos sobre a baía, cada uma no seu ritmo.
        const a = time * (0.085 + (b % 3) * 0.006) + b * 0.16 + (b > 7 ? 2.6 : 0), r = 95 + (b % 5) * 13
        const x = -1480 + Math.cos(a) * r, y = 960 + Math.sin(a) * r, z = 17 + (b % 4) * 4 + Math.sin(time * 0.4 + b) * 3
        const fx = -Math.sin(a), fy = Math.cos(a), sx = -fy, sy = fx, beat = Math.sin(time * 0.5 + b) > 0.45 ? 0.12 : Math.sin(time * 7 + b * 1.9)
        const put = (n: number, f: number, s: number, up: number) =>
          wings.set([x + fx * f + sx * s, z + up, -(y + fy * f + sy * s)], b * 36 + n * 3)
        for (const side of [0, 1]) {
          const s = side ? 1 : -1, n = side * 6, bend = beat * 0.28
          put(n, 0.24, 0, 0); put(n + 1, -0.16, 0, 0); put(n + 2, 0.12, s * 0.62, bend)
          put(n + 3, 0.2, s * 0.05, 0); put(n + 4, 0.05, s * 0.6, bend); put(n + 5, -0.2, s * 1.3, bend * 1.1)
        }
      }
      shape.getAttribute('position').needsUpdate = true
    },
  }
}
