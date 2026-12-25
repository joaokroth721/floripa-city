import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { SLATS } from './oranges.ts'

// Desenhos das coisas com que uma missão pede que se mexa (src/missoes/personagens.ts). A frente olha para -z, e a base fica no chão.

const paint = (g: THREE.BufferGeometry, color: number) => {
  const { r, g: green, b } = new THREE.Color(color)
  return g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.getAttribute('position').count }, () => [r, green, b]).flat(), 3))
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: number) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color)
/** Peixe deitado no gelo: corpo escuro nas costas e o rabo. */
const fish = (x: number, z: number, turn: number) => [
  paint(new THREE.SphereGeometry(1, 8, 6).scale(0.05, 0.032, 0.17), 0xb9c6cb), paint(new THREE.SphereGeometry(1, 8, 6).scale(0.03, 0.034, 0.165).translate(0.022, 0.001, 0), 0x5f7480),
  paint(new THREE.ConeGeometry(0.06, 0.08, 4).rotateX(-Math.PI / 2).scale(1, 0.16, 1).translate(0, 0, 0.18), 0x5f7480),
].map((g) => g.rotateY(turn).translate(x, 0.27, z))

/** size: largura, fundura e altura do corpo que barra quem anda. */
const MODELOS = {
  /** O mesmo caixote das laranjas, com peixe no gelo. */
  caixote: {
    size: [0.74, 0.5, 0.36],
    parts: () => [...SLATS.map((s) => box(...s)), box(0.68, 0.22, 0.46, 0, 0.15, 0, 0xdfeaf0), ...[-0.24, -0.12, 0, 0.12, 0.24].flatMap((x, i) => fish(x, i % 2 ? 0.02 : -0.02, 0.12 - (i % 3) * 0.14 + (i % 2) * Math.PI))],
  },
} satisfies Record<string, { size: [number, number, number]; parts: () => THREE.BufferGeometry[] }>
export type ModeloCoisa = keyof typeof MODELOS

export const tamanho = (modelo: ModeloCoisa) => MODELOS[modelo].size
export const desenho = (modelo: ModeloCoisa) => mergeGeometries(MODELOS[modelo].parts())
