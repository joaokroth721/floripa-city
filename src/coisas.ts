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

/** Altura do assento do banco. */
export const SEATED = 0.47
/** Folha da porta do armário, com respiros e etiqueta, presa pela dobradiça: side = -1 é a da esquerda. angle: quanto está aberta. */
const door = (side: number, angle: number) => [box(0.45, 1.76, 0.02, 0, 0.98, 0, 0x6f929d), ...[1.5, 1.57, 1.64].map((y) => box(0.26, 0.022, 0.012, 0, y, -0.012, 0x2f3a3f)), ...side < 0 ? [box(0.13, 0.09, 0.004, 0, 1.3, -0.012, 0xe9e2cf)] : []]
  .map((g) => g.translate(-side * 0.225, 0, 0).rotateY(side * angle).translate(side * 0.46, 0, -0.25))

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
      ...door(-1, 0), ...door(1, 0),
      box(0.12, 0.045, 0.02, 0, 1.06, -0.268, 0xb9bec0), box(0.055, 0.06, 0.03, 0, 0.995, -0.28, 0xc79a35),
      paint(new THREE.TorusGeometry(0.02, 0.005, 5, 10, Math.PI).translate(0, 1.025, -0.28), 0xd7dadb),
    ],
  },
  /** O mesmo armário com as portas abertas: uma prateleira, um gancho e o avental que o Caio largou. */
  armarioAberto: {
    size: [0.95, 0.5, 1.9],
    parts: () => [
      box(0.95, 1.86, 0.03, 0, 0.97, 0.225, 0x3d5157), ...[-1, 1].map((s) => box(0.03, 1.86, 0.48, s * 0.46, 0.97, 0, STEEL)), box(0.95, 0.06, 0.48, 0, 0.07, 0, STEEL), box(0.95, 0.06, 0.44, 0, 0.03, 0, 0x2f3a3f),
      box(0.99, 0.04, 0.52, 0, 1.92, 0, 0x54707a), box(0.89, 0.025, 0.42, 0, 1.52, 0.01, STEEL), ...door(-1, 1.9), ...door(1, 1.75),
      box(0.36, 0.62, 0.05, 0.12, 0.98, 0.17, 0xe7e1d2), box(0.2, 0.2, 0.05, 0.12, 1.36, 0.17, 0xe7e1d2), box(0.24, 0.16, 0.02, 0.12, 0.92, 0.14, 0xd2cab8),
    ],
  },
  /** Banco de ripas. A frente, para onde se senta, é -z. */
  banco: {
    size: [1.7, 0.56, SEATED],
    parts: () => [
      ...[-0.17, 0, 0.17].map((z) => box(1.7, 0.04, 0.14, 0, SEATED - 0.02, z - 0.03, 0x8a5a34)), ...[0.62, 0.8].map((y) => box(1.7, 0.12, 0.035, 0, y, 0.25, 0x8a5a34)),
      ...[-0.7, 0.7].flatMap((x) => [box(0.06, 0.43, 0.4, x, 0.215, -0.03, 0x2f3a3f), box(0.06, 0.88, 0.05, x, 0.44, 0.22, 0x2f3a3f)]),
    ],
  },
  /** Bolo de festa no tabuleiro, com cobertura e morangos. */
  bolo: {
    size: [0.72, 0.42, 0.24],
    parts: () => [
      box(0.72, 0.03, 0.42, 0, 0.015, 0, 0xc9a26b), box(0.56, 0.07, 0.32, 0, 0.065, 0, 0xa9713f), box(0.565, 0.025, 0.325, 0, 0.11, 0, 0xf6e7ea), box(0.56, 0.06, 0.32, 0, 0.15, 0, 0xa9713f), box(0.58, 0.035, 0.34, 0, 0.19, 0, 0xfdf8f2),
      ...[-0.21, -0.07, 0.07, 0.21].flatMap((x) => [-0.1, 0.1].map((z) => paint(new THREE.ConeGeometry(0.032, 0.06, 7).translate(x, 0.235, z), 0xc8202f))),
    ],
  },
  /** Pedra de dominó, a dupla de seis, maior que uma de verdade para se ver do alto. */
  domino: {
    size: [0.24, 0.12, 0.045],
    parts: () => [
      box(0.24, 0.04, 0.12, 0, 0.022, 0, 0xfffbea), box(0.008, 0.005, 0.1, 0, 0.043, 0, 0x1c1c22),
      ...[-0.095, -0.06, -0.025, 0.025, 0.06, 0.095].flatMap((x) => [-0.03, 0.03].map((z) => paint(new THREE.CylinderGeometry(0.0105, 0.0105, 0.004, 8).translate(x, 0.0435, z), 0x1c1c22))),
    ],
  },
} satisfies Record<string, { size: [number, number, number]; parts: () => THREE.BufferGeometry[] }>
export type ModeloCoisa = keyof typeof MODELOS

export const tamanho = (modelo: ModeloCoisa) => MODELOS[modelo].size
export const desenho = (modelo: ModeloCoisa) => mergeGeometries(MODELOS[modelo].parts())
