import * as THREE from 'three'
import { ABUTMENT, curve, DECK, HALF, rise } from './deck.ts'
import { bulbs, floodlit, type Lamp } from './glow.ts'
import { height } from './relief.ts'
import type { Point } from './types.ts'

// Medidas da Ponte Hercílio Luz: vão central de 340 m, torres de 74 m. O resto é aproximado.
const SPAN = 340, TOWER = 74
const SILVER = 0xaab0b5, CONCRETE = 0xb7aea2

type P3 = [number, number, number] // ao longo da ponte, altura, lado

/** Barras retas entre dois pontos, todas em uma única malha instanciada. */
class Bars {
  private list: { a: THREE.Vector3; b: THREE.Vector3; w: number; h: number }[] = []

  /** Meio de cada barra, na cena. */
  get middles() { return this.list.map(({ a, b }) => a.clone().add(b).multiplyScalar(0.5)) }

  /** Desvio lateral do tabuleiro a cada distância; além de until, a ponte é reta. */
  constructor(private bend: (s: number) => number = () => 0, private until = -Infinity) {}

  add(a: P3, b: P3, w: number, h = w): void {
    const reach = Math.abs(b[0] - a[0])
    if (Math.min(a[0], b[0]) < this.until) {
      if (reach > 9) {
        // Barra comprida na curva: em pedaços que a acompanham.
        const n = Math.ceil(reach / 8), at = (k: number): P3 => [0, 1, 2].map((i) => a[i] + ((b[i] - a[i]) * k) / n) as P3
        for (let k = 0; k < n; k++) this.add(at(k), at(k + 1), w, h)
        return
      }
      a = [a[0], a[1], a[2] - this.bend(a[0])]
      b = [b[0], b[1], b[2] - this.bend(b[0])]
    }
    this.list.push({ a: new THREE.Vector3(...a), b: new THREE.Vector3(...b), w, h })
  }

  mesh(color: number, glow = false, flood = 0): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1),
      glow ? bulbs(color) : flood ? floodlit(new THREE.MeshLambertMaterial({ color }), 0, 100, flood) : new THREE.MeshLambertMaterial({ color }), this.list.length)
    mesh.receiveShadow = !glow
    const basis = new THREE.Matrix4(), x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3()
    this.list.forEach(({ a, b, w, h }, i) => {
      x.subVectors(b, a)
      const length = x.length()
      x.divideScalar(length)
      z.crossVectors(x, Math.abs(x.y) > 0.99 ? new THREE.Vector3(1, 0, 0) : THREE.Object3D.DEFAULT_UP).normalize()
      y.crossVectors(z, x)
      basis.makeBasis(x.clone().multiplyScalar(length), y.clone().multiplyScalar(h), z.clone().multiplyScalar(w))
      basis.setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
      mesh.setMatrixAt(i, basis)
    })
    mesh.computeBoundingSphere()
    return mesh
  }
}

/** Guarda no grupo onde estão as luminárias, para quem acende a cidade (src/glow.ts). */
function shine(group: THREE.Group, lamps: Bars, reach: number) {
  group.updateMatrixWorld()
  group.userData.lamps = lamps.middles.map((p): Lamp => { p.applyMatrix4(group.matrixWorld); return { x: p.x, y: -p.z, z: p.y, reach } })
}

function place(group: THREE.Group, from: Point, to: Point) {
  group.position.set(from[0], 0, -from[1])
  group.rotation.y = Math.atan2(to[1] - from[1], to[0] - from[0])
}

/** bend: traçado do viaduto do continente, que faz uma curva antes do vão. */
export function hercilioLuz([from, to]: Point[], bend: Point[]): THREE.Group {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1])
  const west = 222, east = west + SPAN, mid = (west + east) / 2
  const { start, until, off } = curve([from, to], bend), bars = () => new Bars(off, until)
  const steel = bars(), stone = bars(), road = bars(), paint = bars(), lamps = bars()

  // Corrente de barras de olhal: no miolo do vão ela é a própria corda superior da treliça.
  const chain = (s: number) => DECK + 9 + (TOWER - DECK - 9) * ((s - mid) / (SPAN / 2)) ** 2
  const quarter = SPAN / 4
  const top = (s: number) => {
    const d = Math.abs(s - mid)
    if (d <= quarter) return chain(s)
    return chain(mid + quarter) + (DECK + 6 - chain(mid + quarter)) * ((d - quarter) / quarter)
  }

  // Do lado da ilha o tabuleiro desce em rampa suave até o alto do morro; a treliça afina onde o barranco sobe.
  const deck = (s: number) => rise(length - s), land = (s: number) => height(from[0] + ((to[0] - from[0]) * s) / length, from[1] + ((to[1] - from[1]) * s) / length)
  const under = (s: number) => Math.max(0.8, Math.min(5, (deck(s) - land(s)) * 0.6))
  const slope = length - 240
  for (const [a, b] of [[start, slope], [slope, length]]) road.add([a, deck(a) - 0.16, 0], [b, deck(b) - 0.16, 0], HALF * 2 - 0.6, 0.5)
  // Faixa tracejada, transversinas sob o piso e postes acesos no fim da tarde.
  for (let s = start + 6; s < length - 6; s += 9) paint.add([s, deck(s) + 0.1, 0], [s + 4, deck(s + 4) + 0.1, 0], 0.18, 0.04)
  for (let s = start + 5; s < slope; s += SPAN / 32) steel.add([s, DECK - 0.76, -HALF], [s, DECK - 0.76, HALF], 0.3, 0.5)
  for (let s = start + 14; s < length - 24; s += 28) for (const side of [-1, 1]) {
    const n = side * (HALF - 0.35), z = deck(s)
    steel.add([s, z, n], [s, z + 5.2, n], 0.13)
    steel.add([s, z + 5.2, n], [s, z + 5.4, n - side * 1.1], 0.1)
    lamps.add([s - 0.3, z + 5.3, n - side * 1.1], [s + 0.3, z + 5.3, n - side * 1.1], 0.34, 0.2)
  }
  for (const side of [-HALF, HALF]) {
    for (const [a, b] of [[start, slope], [slope, length]]) {
      for (const h of [0.7, 1.3]) steel.add([a, deck(a) + h, side], [b, deck(b) + h, side], 0.12)
      steel.add([a, deck(a) - 0.4, side], [b, deck(b) - 0.4, side], 0.5, 0.8)
    }
    for (let s = length; s > east; s -= 3) steel.add([s, deck(s), side], [s, deck(s) + 1.3, side], 0.1)
    const panels = 32, step = SPAN / panels
    for (let i = 0; i < panels; i++) {
      const a = west + i * step, b = a + step
      steel.add([a, top(a), side], [b, top(b), side], 0.6, 0.8)
      steel.add([a, DECK, side], [a, top(a), side], 0.35)
      steel.add(i % 2 ? [a, top(a), side] : [a, DECK, side], i % 2 ? [b, DECK, side] : [b, top(b), side], 0.35)
      if (Math.abs((a + b) / 2 - mid) > quarter) {
        steel.add([a, chain(a), side], [b, chain(b), side], 0.6, 1)
        steel.add([a, top(a), side], [a, chain(a), side], 0.14)
      }
    }
    // Treliça sob o tabuleiro nos viadutos de acesso.
    for (const [a0, a1] of [[start, west], [east, length - 26]]) {
      const n = Math.round((a1 - a0) / 9), w = (a1 - a0) / n
      for (let i = 0; i < n; i++) {
        const a = a0 + i * w
        const [h, k] = [deck(a), deck(a + w)], [g, m] = [h - under(a), k - under(a + w)]
        steel.add([a, g, side], [a + w, m, side], 0.4)
        steel.add([a, g, side], [a, h, side], 0.25)
        steel.add([a, i % 2 ? h : g, side], [a + w, i % 2 ? m : k, side], 0.25)
      }
    }
    steel.add([west, TOWER, side], [west - 128, DECK, side], 0.6, 1)
    steel.add([east, TOWER, side], [east + 128, deck(east + 128), side], 0.6, 1)
  }

  for (const s of [west, east]) {
    for (const side of [-1, 1]) {
      const n = side * (HALF + 1.2)
      steel.add([s, 4, n], [s, 40, n], 1.8, 2.6)
      steel.add([s, 40, n], [s, TOWER, n], 1.5, 2)
      steel.add([s, TOWER, n], [s, TOWER + 4, n], 0.5)
      stone.add([s, -3, n], [s, 4.5, n], 6, 8)
    }
    const levels = [5, 17, 28, 40, 51, 62, TOWER - 1]
    levels.forEach((h, i) => {
      steel.add([s, h, -HALF - 1.2], [s, h, HALF + 1.2], 0.7, 0.9)
      const up = levels[i + 1]
      // Entre 28 e 40 m fica a passagem dos carros.
      if (!up || h === 28) return
      steel.add([s, h, -HALF - 1.2], [s, up, HALF + 1.2], 0.35)
      steel.add([s, h, HALF + 1.2], [s, up, -HALF - 1.2], 0.35)
    })
  }

  // Na ilha, os apoios deixam livres as pistas da avenida, de 57 a 80 m da cabeceira.
  const piers = [...Array.from({ length: 7 }, (_, i) => start + ((west - start) * i) / 7), ...[225, 192, 158, 125, 94, 50, 30].map((d) => length - d)]
  for (const s of piers) {
    const top = deck(s) - under(s)
    for (const side of [-1, 1]) steel.add([s, -2, side * (HALF + 2)], [s, top, side * HALF], 0.8)
    for (let h = 0; h + 8 < top; h += 8) {
      steel.add([s, h, -HALF - 1.6], [s, h + 8, HALF + 1], 0.25)
      steel.add([s, h, HALF + 1.6], [s, h + 8, -HALF - 1], 0.25)
    }
  }
  stone.add([start - 6, DECK - 3.4, 0], [start + 2, DECK - 3.4, 0], 13, 7)
  // Encontro com o morro: muro de pedra que acompanha a subida. A Almirante Lamego passa entre ele e o apoio do outro lado.
  const foot = Math.min(land(length - 19), land(length - 21)) - 2, shelf = deck(length - 20) - 0.85
  stone.add([length - 21, (shelf + foot) / 2, 0], [length - 19, (shelf + foot) / 2, 0], HALF * 2, shelf - foot)
  for (let d = 0; d < ABUTMENT; d += 2) {
    const top = rise(d) - 0.35, low = Math.min(land(length - d), land(length - d - 2)) - 2
    stone.add([length - d - 2, (top + low) / 2, 0], [length - d, (top + low) / 2, 0], HALF * 2, top - low)
  }

  const group = new THREE.Group()
  group.add(steel.mesh(SILVER, false, 1), stone.mesh(CONCRETE), road.mesh(0x6c6a6d), paint.mesh(0xe9e6df), lamps.mesh(0xffe2a8, true))
  place(group, from, to)
  shine(group, lamps, 13)
  return group
}

/** Altura do tabuleiro de concreto a d metros do começo. */
export const deckHeight = (d: number, total: number) => 1.5 + 13 * Math.min(1, d / 260, (total - d) / 260)

/** As duas pontes de concreto ao sul, só como pano de fundo. */
export function concreteBridge(line: Point[]): THREE.Object3D {
  const bars = new Bars(), road = new Bars(), lamps = new Bars()
  const total = line.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - line[i][0], p[1] - line[i][1]), 0)
  let gone = 0
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]]
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]), pieces = Math.ceil(length / 45)
    const at = (k: number): P3 => [a[0] + ((b[0] - a[0]) * k) / pieces, deckHeight(gone + (length * k) / pieces, total), -(a[1] + ((b[1] - a[1]) * k) / pieces)]
    for (let k = 0; k < pieces; k++) {
      const p = at(k), q = at(k + 1), n: Point = [-(b[1] - a[1]) / length, -(b[0] - a[0]) / length]
      const side = ([x, h, z]: P3, by: number, up: number): P3 => [x + n[0] * by, h + up, z + n[1] * by]
      road.add(side(p, 0, 1.2), side(q, 0, 1.2), 14, 0.12)
      for (const by of [-7.7, 7.7]) bars.add(side(p, by, 1.7), side(q, by, 1.7), 0.35, 1.1)
      bars.add(side(p, 7.4, 1.2), side(p, 7.4, 9.5), 0.2)
      lamps.add(side(p, 6.2, 9.5), side(p, 5.2, 9.5), 0.5, 0.25)
      bars.add(p, q, 16, 2.4)
      bars.add([p[0], -3, p[2]], p, 7, 3)
    }
    gone += length
  }
  const group = new THREE.Group()
  group.add(bars.mesh(CONCRETE), road.mesh(0x5d5a5d), lamps.mesh(0xffe2a8, true))
  shine(group, lamps, 16)
  return group
}
