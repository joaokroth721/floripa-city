import type { Point, Rings } from '../types.ts'

/** Ponto de encontro de um lugar: onde se fica, para onde se olha (0 = norte, em radianos) e como se fala dele em uma frase. */
export interface Spot { at: Point; facing: number; text: string
  /** Altura do piso, quando não é o da rua. */
  floor?: number }

/** Escadaria em leque: meio da fachada, direção para fora, degrau e raios do patamar e da base, em metros. Sobe até floor. */
export interface Flight { at: Point; out: Point; step: number; top: number; bottom: number; reach: number
  /** Piso de dentro, atrás da fachada: meia largura, de quantos a quantos metros para dentro e, se houver, quanto sobe a mais. */
  hall?: [number, number, number, number?][] }

/** Tudo o que o jogo sabe de um lugar. Só name e short são obrigatórios. */
export interface Ficha {
  /** Nome no mapa aberto; é por ele que a ficha encontra o prédio em base.json. */
  name: string
  /** Nome curto, no letreiro e no mapa grande. */
  short: string
  /** Meio do lugar. Sem isto, vale o meio do contorno do prédio. */
  at?: Point
  /** Prédio que não vem marcado em base.json: contorno e altura. O prédio comum que estiver ali dá lugar a ele. Pede model. */
  plot?: { p: Rings; h: number }
  /** Frente de um contorno irregular: de a para b no mapa, e a profundidade do corpo principal. */
  front?: { a: Point; b: Point; depth: number }
  /** Quem desenha: um nome de MODELS, em src/landmarks.ts. Sem modelo, o lugar não tem desenho próprio. */
  model?: string
  /** Altura do piso sobre o chão, em metros. */
  floor?: number
  stairs?: Flight
  /** Raio do corpo redondo que barra a passagem, para o que não é prédio. */
  trunk?: number
  /** Altura do letreiro. Sem isto, 9 m acima do prédio; false tira o letreiro. */
  sign?: number | false
  /** Em destaque no mapa grande. */
  map?: boolean
  /** Protege da chuva: true para o contorno inteiro, ou só a parte coberta. */
  cover?: true | Point[]
  /** Som ambiente em volta. */
  sound?: 'feira'
  /** Pontos de encontro, para missões e objetos. */
  spots?: Record<string, Spot>
}
