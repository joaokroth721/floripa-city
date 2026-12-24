import * as THREE from 'three'
import type { Point } from './types.ts'

/** Ponto do mapa com altura: x = leste, y = norte, z = altura, em metros. */
export type P3 = [number, number, number]

/** Junta faces soltas com cor por vértice em uma malha só. */
export class Solid {
  /** Altura somada a tudo o que se desenha: o nível de cada prédio. */
  base = 0
  position: number[] = []; normal: number[] = []; color: number[] = []; uv: number[] = []
  private tint = new THREE.Color()

  /** Polígono convexo, em sentido anti-horário visto de fora. alpha: opacidade por vértice. */
  face(points: P3[], color: THREE.ColorRepresentation, uv?: Point[], alpha?: number[]) {
    const [a, b, c] = points
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const size = Math.hypot(n[0], n[1], n[2]) || 1
    this.tint.set(color)
    for (let i = 1; i < points.length - 1; i++) for (const k of [0, i, i + 1]) {
      const p = points[k]
      this.position.push(p[0], p[2] + this.base, -p[1])
      this.normal.push(n[0] / size, n[2] / size, -n[1] / size)
      this.color.push(this.tint.r, this.tint.g, this.tint.b)
      if (alpha) this.color.push(alpha[k])
      if (uv) this.uv.push(...uv[k])
    }
  }

  /** Caixa com o centro da base em (x, y); w segue a direção dir, d é a profundidade. */
  box(x: number, y: number, dir: Point, w: number, d: number, z0: number, z1: number, color: THREE.ColorRepresentation) {
    const at = (i: number, j: number, z: number): P3 =>
      [x + dir[0] * w * i - dir[1] * d * j, y + dir[1] * w * i + dir[0] * d * j, z]
    const ring = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]
    ring.forEach(([i, j], k) => {
      const [m, n] = ring[(k + 1) % 4]
      this.face([at(i, j, z0), at(m, n, z0), at(m, n, z1), at(i, j, z1)], color)
    })
    this.face(ring.map(([i, j]) => at(i, j, z1)), color)
    if (z0 > 0.2) this.face(ring.map(([i, j]) => at(i, j, z0)).reverse(), color)
  }

  /** Tronco de cone em pé, com tampa. */
  cone(x: number, y: number, z0: number, z1: number, r0: number, r1: number, sides: number, color: THREE.ColorRepresentation) {
    const at = (i: number, r: number, z: number): P3 =>
      [x + Math.cos((i / sides) * 2 * Math.PI) * r, y + Math.sin((i / sides) * 2 * Math.PI) * r, z]
    for (let i = 0; i < sides; i++) {
      this.face(r1 > 0.001
        ? [at(i, r0, z0), at(i + 1, r0, z0), at(i + 1, r1, z1), at(i, r1, z1)]
        : [at(i, r0, z0), at(i + 1, r0, z0), at(0, 0, z1)], color)
    }
    if (r1 > 0.001) this.face(Array.from({ length: sides }, (_, i) => at(i, r1, z1)), color)
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    const count = this.position.length / 3
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.color, this.color.length / count))
    if (this.uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    return g
  }

  mesh(material: THREE.Material, shadow = true): THREE.Mesh {
    const mesh = new THREE.Mesh(this.geometry(), material)
    mesh.castShadow = mesh.receiveShadow = shadow
    return mesh
  }
}

/** Escurece o chão junto às paredes e aos objetos: sombra de contato, sem custo de luz. */
export class Contact extends Solid {
  outline(ring: Point[]) {
    const z = 0.115
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length], n = outward(a, b), x = n[0] * 1.1, y = n[1] * 1.1
      this.face([[a[0], a[1], z], [a[0] + x, a[1] + y, z], [b[0] + x, b[1] + y, z], [b[0], b[1], z]], 0x1c1420, undefined, [0.5, 0, 0, 0.5])
    })
  }
  spot(x: number, y: number, r: number, dark: number) {
    const at = (i: number): P3 => [x + Math.cos(i * Math.PI / 5) * r, y + Math.sin(i * Math.PI / 5) * r, 0.12]
    for (let i = 0; i < 10; i++) this.face([[x, y, 0.12], at(i), at(i + 1)], 0x1c1420, undefined, [dark, 0, 0])
  }
}
export const contactMaterial = () => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })

export const span = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1])
/** Normal externa de uma aresta de contorno anti-horário. */
export const outward = (a: Point, b: Point): Point => {
  const l = span(a, b) || 1
  return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]
}

/** Contorno deslocado para fora, com uma distância por aresta e cantos em esquadria. */
export function offset(ring: Point[], by: number[]): Point[] {
  const n = ring.length
  return ring.map((p, i) => {
    const e = outward(ring[(i + n - 1) % n], p), f = outward(p, ring[(i + 1) % n])
    const d = by[(i + n - 1) % n], g = by[i]
    const det = e[0] * f[1] - e[1] * f[0]
    if (Math.abs(det) < 0.2) return [p[0] + f[0] * g, p[1] + f[1] * g]
    return [p[0] + (d * f[1] - g * e[1]) / det, p[1] + (g * e[0] - d * f[0]) / det]
  })
}

export function inside(p: Point, ring: Point[]): boolean {
  let odd = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = [ring[i], ring[j]]
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd
  }
  return odd
}
