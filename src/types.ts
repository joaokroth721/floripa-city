export type Point = [number, number]
/** Contorno externo seguido dos furos. x = leste, y = norte, em metros. */
export type Rings = Point[][]
/** p = contorno, h = altura, k = altura conhecida, n = nome, c = paredes reais quando há passagem. */
export interface Building { p: Rings; h: number; k: number; n?: string; c?: Rings[] }
export interface MapData {
  /** Retângulo que contém o mapa: oeste, sul, leste, norte. */
  bounds: [number, number, number, number]; area: Rings
  /** Até onde se anda. */
  limit: Point[]; cycle: Rings[]; sand: Rings[]; pier: Rings[]; coast: Point[][]
  /** Mobiliário da orla: x, y e direção do mar. */
  orla: { lamps: number[][]; benches: number[][]; palms: number[][] }
  route: Point[]; fig: Point
  buildings: Building[]; roads: Rings[]; paved: Rings[]; green: Rings[]; water: Rings[]
  /** Árvores altas da Praça XV; o piso do largo da Catedral e o desenho dele. */
  shade: Point[]; largo: Rings[]; mosaic: Rings[]
  trees: Point[]; streets: { n: string; l: Point[][] }[]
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
