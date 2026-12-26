import { FLOORS, height, type Floor } from './relief.ts'
import type { Point } from './types.ts'

/**
 * Tudo o que passa por cima ou por baixo do chão: viaduto, passarela, escada, rua em corte e túnel. Sem Three.js.
 * Os números vêm prontos de tools/passagens.py, repartidos pelos quadrados da cidade; aqui eles viram piso e parede.
 *
 * Ninguém guarda em que andar está: basta a altura dos pés. ground, em src/relief.ts, escolhe o piso que se alcança
 * a partir dela, e as paredes de uma passagem só valem na altura delas. Quem está embaixo e quem está em cima não se vê.
 */

/** Seção transversal: borda esquerda, borda direita e altura do piso. */
export type Section = [lx: number, ly: number, rx: number, ry: number, z: number]
/** Muro ou guarda-corpo reto: x, y, pé e topo de cada ponta, e o tipo. */
export type Barrier = [x: number, y: number, low: number, high: number, x1: number, y1: number, low1: number, high1: number, kind: number]
/** Tipos de barreira. */
export const PARAPET = 0, RAILING = 1, RETAINING = 2
/** Marcas de cada trecho, as mesmas de tools/passagens.py. */
export const OPEN = 1, CUT = 2, TUNNEL = 4, STAIRS = 8

export interface Passage {
  id: string
  /** Nome para quem está em cima. */
  n: string
  /** Quem passa: em pe, carro não entra; em carro, quem está a pé também sobe. */
  k: 'carro' | 'pe'
  /** Largura; espessura do tabuleiro; calçada de cada lado. */
  w: number; t: number; c?: number
  s: Section[]
  /** Marcas de cada trecho, entre uma seção e a seguinte. */
  f: number[]
  walls: Barrier[]
  /** Pilares: x, y, rumo, tamanho ao longo e de través, pé e topo. */
  piers: number[][]
  /** Até onde se vai: ponto e direção proibida. */
  end?: [number, number, number, number][]
  /** 1 = altura estimada. */
  e?: number
}

interface Span { passage: Passage; a: Section; b: Section; flag: number }
const CELL = 24
const key = (i: number, j: number) => (i + 32768) * 65536 + j + 32768

/** Altura de um ponto dentro do trecho, ou null fora dele. */
export function within({ a, b }: Pick<Span, 'a' | 'b'>, x: number, y: number): number | null {
  // Os quatro lados, sempre com o trecho à direita.
  if ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) > 1e-6) return null
  if ((a[2] - b[2]) * (y - b[3]) - (a[3] - b[3]) * (x - b[2]) > 1e-6) return null
  const back = (a[0] - a[2]) * (y - a[3]) - (a[1] - a[3]) * (x - a[2]), front = (b[2] - b[0]) * (y - b[1]) - (b[3] - b[1]) * (x - b[0])
  if (back > 1e-6 || front > 1e-6) return null
  const d = -back / Math.hypot(a[0] - a[2], a[1] - a[3]), e = -front / Math.hypot(b[0] - b[2], b[1] - b[3])
  return a[4] + ((b[4] - a[4]) * d) / (d + e || 1)
}

export class Passages {
  private grid = new Map<number, Span[]>()

  /** Passa a valer; devolve como desfazer. */
  add(passages: Passage[]): () => void {
    const spans: { span: Span; cells: number[] }[] = []
    for (const passage of passages) for (let i = 0; i < passage.f.length; i++) {
      const a = passage.s[i], b = passage.s[i + 1], span = { passage, a, b, flag: passage.f[i] }, cells: number[] = []
      const xs = [a[0], a[2], b[0], b[2]].map((v) => Math.floor(v / CELL)), ys = [a[1], a[3], b[1], b[3]].map((v) => Math.floor(v / CELL))
      for (let c = Math.min(...xs); c <= Math.max(...xs); c++) for (let r = Math.min(...ys); r <= Math.max(...ys); r++) {
        const k = key(c, r), cell = this.grid.get(k)
        cells.push(k)
        if (cell) cell.push(span)
        else this.grid.set(k, [span])
      }
      spans.push({ span, cells })
    }
    return () => {
      for (const { span, cells } of spans) for (const k of cells) {
        const rest = this.grid.get(k)!.filter((s) => s !== span)
        if (rest.length) this.grid.set(k, rest)
        else this.grid.delete(k)
      }
    }
  }

  /** Chama visit para cada piso que há neste ponto, em qualquer altura. */
  each(x: number, y: number, visit: (z: number, flag: number, passage: Passage) => void) {
    for (const span of this.grid.get(key(Math.floor(x / CELL), Math.floor(y / CELL))) ?? []) {
      const z = within(span, x, y)
      if (z !== null) visit(z, span.flag, span.passage)
    }
  }

  /** A passagem em que alguém com os pés em z está pisando. */
  on(x: number, y: number, z: number): Passage | null {
    let best = 0.6, found: Passage | null = null
    this.each(x, y, (up, _, passage) => {
      const d = Math.abs(up - z)
      if (d < best) [best, found] = [d, passage]
    })
    return found
  }

  /** Quem está em z pisa em uma escada? */
  steps(x: number, y: number, z: number): boolean {
    let found = false
    this.each(x, y, (up, flag) => { if (flag & STAIRS && Math.abs(up - z) < 0.6) found = true })
    return found
  }

  /** O lado de baixo do primeiro tabuleiro acima de quem está em z; Infinity a céu aberto. */
  ceiling(x: number, y: number, z: number): number {
    let low = Infinity
    this.each(x, y, (up, flag, { t }) => { if (up - t > z + 1 && flag & OPEN) low = Math.min(low, up - t) })
    this.each(x, y, (up, flag) => { if (flag & TUNNEL && Math.abs(up - z) < 1) low = Math.min(low, up + CLEAR) })
    return low
  }

  /** Nomes das passagens que estão por cima de quem está em z. */
  over(x: number, y: number, z: number): string[] {
    const names = new Set<string>()
    this.each(x, y, (up, _, { n }) => { if (up > z + 1.5) names.add(n) })
    return [...names]
  }

  /** Passou do ponto em que esta passagem se fecha? Só vale perto dele, para a rua que volta por outro lado não contar. */
  closed({ end }: Passage, x: number, y: number): boolean {
    return !!end?.some(([ex, ey, dx, dy]) => (x - ex) * dx + (y - ey) * dy > 0 && Math.hypot(x - ex, y - ey) < 60)
  }

  /** Para a conta do piso, em src/relief.ts. */
  readonly floor: Floor = (x, y, visit) => this.each(x, y, (z, flag) => visit(z, (flag & CUT) !== 0))
}

/** Altura livre dentro de um túnel, a mesma de tools/passagens.py. */
export const CLEAR = 5.2
/** Laje por cima de um túnel, à vista nas bocas. */
export const ROOF = 0.6

/** As passagens do jogo: as que nunca saem de cena e as dos quadrados montados. */
export const passages = new Passages()
FLOORS.push(passages.floor)

/** Contorno de um trecho contínuo, para o mapa da tela; inset estreita cada lado, em metros. */
export function outline({ s }: Pick<Passage, 's'>, inset = 0): Point[] {
  const side = (k: 0 | 2) => s.map((v): Point => {
    const t = inset / Math.hypot(v[2] - v[0], v[3] - v[1]), o = 2 - k
    return [v[k] + (v[o] - v[k]) * t, v[k + 1] + (v[o + 1] - v[k + 1]) * t]
  })
  return [...side(0), ...side(2).reverse()]
}

/** Lâmpadas de um túnel que clareiam o piso e as paredes à noite: x, y e altura, a cada 12 m. */
export function tubes({ s, f }: Pick<Passage, 's' | 'f'>): [number, number, number][] {
  const out: [number, number, number][] = []
  let since = Infinity
  f.forEach((flag, i) => {
    if (!(flag & TUNNEL)) return
    since += Math.hypot(s[i + 1][0] - s[i][0], s[i + 1][1] - s[i][1])
    if (since < 12) return
    since = 0
    out.push([(s[i][0] + s[i][2]) / 2, (s[i][1] + s[i][3]) / 2, s[i][4] + CLEAR - 0.3])
  })
  return out
}

/** Quem está acima do terreno por mais do que isto não encosta no que há no chão. */
export const LOFT = 2
export const aloft = (x: number, y: number, z: number) => z - height(x, y) > LOFT
