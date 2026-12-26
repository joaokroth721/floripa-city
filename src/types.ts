import type { Bay } from './facades.ts'

export type Point = [number, number]
/** Contorno externo seguido dos furos. x = leste, y = norte, em metros. */
export type Rings = Point[][]
/** Peças com volume, vistas nas fotos: tools/correcoes.toml explica cada uma. */
export type Elemento = 'curva' | 'pilotis' | 'balanco' | 'arcos' | 'cunhais' | 'balaustrada' | 'aletas' | 'torre'
/** Aparência pedida em tools/correcoes.toml, no lugar da sorteada. janelas e terreo: os dois vãos que se alternam. */
export interface Fix { cor?: number; andares?: number; telhado?: 'telha' | 'platibanda' | 'laje'; janelas?: [Bay, Bay]; terreo?: [Bay, Bay]; marquise?: boolean; elementos?: Elemento[]; toldo?: number; laje?: number }
/** p = contorno, h = altura, k = altura conhecida, n = nome, c = paredes reais quando há passagem, s = 1 sem loja no térreo, x = correção à mão. */
export interface Building { p: Rings; h: number; k: number; n?: string; c?: Rings[]; s?: number; x?: Fix }
export interface MapData {
  /** Retângulo que contém o mapa: oeste, sul, leste, norte. */
  bounds: [number, number, number, number]; area: Rings
  /** Até onde se anda. */
  limit: Point[]
  /** Nome e contorno aproximado de cada bairro. */
  zones?: { n: string; r: Point[] }[]
  /** Terra firme em volta, em linhas grossas: o fundo do mapa da tela. */
  wild?: Rings[]
  cycle: Rings[]; sand: Rings[]; pier: Rings[]; coast: Point[][]
  parking: Rings[]
  /** Vagas: x, y, rumo e se está ocupada. */
  bays: number[][]
  /** Faixas de pedestres: x, y, rumo da rua e largura. */
  zebras: number[][]
  /** Pontos de ônibus e ônibus parados: x, y e rumo. */
  stops: number[][]; buses: number[][]; canopies: { p: Rings; h: number }[]
  /** Mobiliário da orla: x, y e direção do mar. */
  orla: { lamps: number[][]; benches: number[][]; palms: number[][] }
  route: Point[]; fig: Point
  buildings: Building[]; roads: Rings[]; paved: Rings[]; green: Rings[]; water: Rings[]
  /** Pisos: paralelepípedo, blocos de concreto e, em paved, pedra portuguesa. */
  cobble: Rings[]; blocks: Rings[]
  /** Tendas e táxis (x, y, rumo), palmeiras-imperiais, postes de globo e canteiros da Praça XV. */
  tents: number[][]; taxis: number[][]; royal: Point[]; globes: Point[]; beds: Rings[]
  /** Lugares com nome no mapa, além dos marcos. */
  places: { n: string; at: Point }[]
  /** Árvores altas da Praça XV; o piso do largo da Catedral e o desenho dele. */
  shade: Point[]; largo: Rings[]; mosaic: Rings[]
  trees: Point[]
  /** Outros objetos do catálogo (src/objetos), pelo nome: x, y, rumo e o que vai escrito; ou, nos de linha, os dois pontos. */
  objetos?: Record<string, (number | string)[][]>
  streets: { n: string; l: Point[][] }[]
}

/** O ponto está dentro do contorno? */
export function within(ring: Point[], x: number, y: number): boolean {
  let hit = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j]
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit
  }
  return hit
}
