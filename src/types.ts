export type Point = [number, number]
/** Contorno externo seguido dos furos. x = leste, y = norte, em metros. */
export type Rings = Point[][]
export interface Building { p: Rings; h: number; k: number; n?: string }
export interface MapData {
  center: Point; radius: number; walkRadius: number; route: Point[]
  buildings: Building[]; roads: Rings[]; paved: Rings[]; green: Rings[]; water: Rings[]
  trees: Point[]; streets: { n: string; l: Point[][] }[]
}
