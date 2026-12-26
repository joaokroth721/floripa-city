import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { SLATS } from './oranges.ts'

// Desenhos das coisas com que uma missão pede que se mexa (src/missoes/personagens.ts). A frente olha para -z, e a base fica no chão.

const STEEL = 0x64858f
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
  /** Armário de aço de feirante, trancado: porta, respiros e cadeado. */
  armario: {
    size: [0.95, 0.5, 1.9],
    parts: () => [
      box(0.95, 1.86, 0.48, 0, 0.97, 0, STEEL), box(0.95, 0.06, 0.44, 0, 0.03, 0, 0x2f3a3f), box(0.99, 0.04, 0.52, 0, 1.92, 0, 0x54707a),
      ...[-0.235, 0.235].flatMap((x) => [box(0.45, 1.76, 0.02, x, 0.98, -0.25, 0x6f929d), ...[1.5, 1.57, 1.64].map((y) => box(0.26, 0.022, 0.012, x, y, -0.262, 0x2f3a3f))]),
      box(0.12, 0.045, 0.02, 0, 1.06, -0.268, 0xb9bec0), box(0.055, 0.06, 0.03, 0, 0.995, -0.28, 0xc79a35),
      paint(new THREE.TorusGeometry(0.02, 0.005, 5, 10, Math.PI).translate(0, 1.025, -0.28), 0xd7dadb),
      box(0.13, 0.09, 0.004, -0.235, 1.3, -0.262, 0xe9e2cf),
    ],
  },
} satisfies Record<string, { size: [number, number, number]; parts: () => THREE.BufferGeometry[] }>
export type ModeloCoisa = keyof typeof MODELOS

export const tamanho = (modelo: ModeloCoisa) => MODELOS[modelo].size
export const desenho = (modelo: ModeloCoisa) => mergeGeometries(MODELOS[modelo].parts())
