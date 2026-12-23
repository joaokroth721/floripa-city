export type Point = [number, number]
/** Contorno externo seguido dos furos. x = leste, y = norte, em metros. */
export type Rings = Point[][]
/** p = contorno, h = altura, k = altura conhecida, n = nome, c = paredes reais quando há passagem. */
export interface Building { p: Rings; h: number; k: number; n?: string; c?: Rings[] }
export interface MapData {
  center: Point; radius: number; walkRadius: number; route: Point[]; fig: Point
  buildings: Building[]; roads: Rings[]; paved: Rings[]; green: Rings[]; water: Rings[]
  trees: Point[]; streets: { n: string; l: Point[][] }[]
}
