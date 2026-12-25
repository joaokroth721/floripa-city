import type * as THREE from 'three'
import type { Solid } from '../solid.ts'
import type { Point } from '../types.ts'

/** Desenha em volta da origem, com a frente (ou o comprimento) virada para o leste. look: variação, de 0 a looks - 1. */
export type Draw = (s: Solid, look: number) => void
/** Acabamento de cada parte: pintura (cor por vértice), casca e folhas de árvore, letreiro (nomes escritos). */
export type Finish = 'pintura' | 'casca' | 'folhas' | 'letreiro'
export type Model = Draw | Partial<Record<Finish, (look: number) => THREE.BufferGeometry>>

/** Corpo que barra a passagem, em volta da origem: redondo (r) ou caixa (w por d). top: altura; sem ela, não se passa por cima. */
export interface Shape { at?: Point; r?: number; w?: number; d?: number; top?: number; /** Barra também a visão da câmera, como uma parede. */ opaque?: boolean }

/** Quanto uma peça foge do modelo, pelo sorteio do lugar: escala na largura e na altura, giro e cor das folhas. */
export interface Twist { wide?: number; tall?: number; turn?: number; tint?: number }

/** Tudo o que o jogo sabe de um objeto de rua. */
export interface Objeto {
  /** Como se chama, em avisos e ferramentas. */
  name: string
  model: Model
  /** Quantos desenhos diferentes há; o lugar sorteia. */
  looks?: number
  /** Qual deles, quando nem todos têm a mesma chance. */
  pick?: (luck: number) => number
  vary?: (luck: number) => Twist
  /** Versão simples e a distância, em metros, em que ela entra. */
  simple?: Model
  swap?: number
  /** Distância em que some; sem isto, nunca. */
  far?: number
  /** Comprimento (na direção da peça), profundidade e altura. */
  size: [number, number, number]
  /** Altura em que barra quem anda: a do assento, em um banco. Dá para subir no que tem até cerca de 80 cm. */
  tall: number
  /** Corpos, quando uma caixa ou um círculo do tamanho da peça não serve. */
  bodies?: Shape[]
  /** Tomba: velocidade (m/s) de que o carro precisa e quanto dela sobra. Sem isto, a peça não sai do lugar. */
  speed?: number
  slow?: number
  /** Correndo, também se derruba a pé. */
  run?: boolean
  /** Som ao bater. */
  sound?: Sound
  /** Raio da sombra no chão. */
  shade?: number
  /** Dá para sentar: altura do assento e para que lado da peça ele olha. Só vale no que tomba, que é o que Street.present lista. */
  seat?: { high: number; front: 1 | -1 }
  /** Luminária, acesa à noite por src/glow.ts enquanto a peça está de pé: altura, quanto avança na direção da peça e alcance no chão, em
   * metros. O vidro da lâmpada se pinta com BULB: é a cor que brilha. */
  light?: { z: number; out: number; reach: number; /** Força; sem isto, 1, a de um poste de avenida. */ power?: number }
  /** Peça de linha (mureta, grade, fio), posta de um ponto a outro: comprimento de cada módulo; 0 estica um só. */
  step?: number
}
export type Sound = 'metal' | 'madeira' | 'pedra' | 'plastico'
