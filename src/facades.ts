import * as THREE from 'three'
import { LIGHT } from './daylight.ts'
import { LAND, shared } from './surfaces.ts'
import { arch, rect, WINDOWS } from './vitrines.ts'

/** Vãos de fachada desenhados: cada um é uma camada da textura, de 3,2 m de lado. */
export const BAYS = [
  'liso', 'portaArco', 'portaReta', 'enrolar', 'vitrine', 'lojaModerna',
  'guilhotina', 'veneziana', 'arco', 'sacada', 'deco', 'aluminio', 'persiana', 'faixa',
  'aco', 'portaria', 'garagem', 'moldura', 'esquadria', 'janelinha', 'varanda', 'varandaVidro', 'cortina', 'brise',
  'padaria', 'cafe', 'tecidos', 'armarinho', 'livros', 'sapatos', 'flores', 'otica',
] as const
export type Bay = (typeof BAYS)[number]
export const layer = (bay: Bay) => BAYS.indexOf(bay)

/** muro recebe a cor do prédio; solto mantém a própria; vidro reflete o céu. */
type Kind = 'muro' | 'solto' | 'vidro'
const MASK: Record<Kind, string> = { muro: '#fff', solto: '#808080', vidro: '#000' }

interface Opening { x: number; y: number; w: number; h: number; rise?: number; trim?: number; color?: string }

/** Desenha em uma grade de 100 x 100, com a base do andar em y = 100. */
export class Sheet {
  readonly paint: CanvasRenderingContext2D
  readonly mask: CanvasRenderingContext2D
  readonly size: number
  constructor(size: number) {
    this.size = size
    ;[this.paint, this.mask] = [0, 1].map(() => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      const c = canvas.getContext('2d', { willReadFrequently: true })!
      c.scale(size / 100, size / 100)
      return c
    })
  }
  fill(kind: Kind, color: string | CanvasGradient, path: Path2D) {
    this.paint.fillStyle = color; this.paint.fill(path)
    this.mask.fillStyle = MASK[kind]; this.mask.fill(path)
  }
  shade(path: Path2D, color: string | CanvasGradient = '#1c142033') { this.paint.fillStyle = color; this.paint.fill(path) }
  fade(y0: number, y1: number, from: string, to: string) {
    const g = this.paint.createLinearGradient(0, y0, 0, y1)
    g.addColorStop(0, from); g.addColorStop(1, to)
    return g
  }
  wall() {
    this.fill('muro', '#fff', rect(0, 0, 100, 100))
    // Reboco levemente manchado, com sequência fixa.
    let seed = 11
    const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < 90; i++) this.shade(rect(next() * 100, next() * 100, 3 + next() * 14, 0.6 + next() * 2.5), next() > 0.5 ? '#ffffff14' : '#3a2a200c')
  }
  plinth() { this.fill('solto', '#8f867c', rect(0, 91, 100, 9)); this.shade(rect(0, 91, 100, 1), '#fff5') }
  /** Moldura e fundo escuro de um vão; devolve o contorno do vazio. */
  opening({ x, y, w, h, rise = 0, trim = 4, color = '#f7f0e2' }: Opening) {
    this.shade(arch(x - trim - 1, y - trim + 1.5, w + trim * 2 + 3, h + trim, rise + trim))
    this.fill('solto', color, arch(x - trim, y - trim, w + trim * 2, h + trim, rise ? rise + trim : 0))
    const hole = arch(x, y, w, h, rise)
    this.fill('solto', '#2b211f', hole)
    return hole
  }
  glass(path: Path2D, y0: number, y1: number) { this.fill('vidro', this.fade(y0, y1, '#1b262d', '#46565c'), path) }
  within(path: Path2D, draw: () => void) {
    for (const c of [this.paint, this.mask]) { c.save(); c.clip(path) }
    draw()
    for (const c of [this.paint, this.mask]) c.restore()
  }
  bars(color: string, x: number, y: number, w: number, h: number, cols: number, rows: number, t = 1.3) {
    for (let i = 1; i < cols; i++) this.fill('solto', color, rect(x + (w * i) / cols - t / 2, y, t, h))
    for (let i = 1; i < rows; i++) this.fill('solto', color, rect(x, y + (h * i) / rows - t / 2, w, t))
  }
  /** Folha de madeira com ripas ou almofadas. */
  leaf(color: string, x: number, y: number, w: number, h: number, slats: boolean) {
    this.fill('solto', color, rect(x, y, w, h))
    if (slats) for (let k = y + 2.5; k < y + h - 2; k += 2.6) { this.shade(rect(x + 1.6, k, w - 3.2, 1.2), '#0005'); this.shade(rect(x + 1.6, k + 1.2, w - 3.2, 0.5), '#fff3') }
    else for (let k = 0; k < 3; k++) {
      const top = y + 2.5 + (k * (h - 3)) / 3, tall = (h - 3) / 3 - 2.5
      this.shade(rect(x + 2, top, w - 4, tall), '#0004'); this.shade(rect(x + 3, top + 1, w - 5, tall - 1), '#ffffff2e')
    }
    this.shade(rect(x + w - 0.6, y, 0.6, h), '#0006')
  }
  sill(x: number, y: number, w: number) {
    this.fill('solto', '#efe6d6', rect(x, y, w, 3)); this.shade(rect(x + 1, y + 3, w, 2.4))
  }
  /** Escurece o alto do vão, como sombra da própria parede. */
  recess(path: Path2D, y: number) { this.within(path, () => this.shade(rect(0, y, 100, 9), this.fade(y, y + 9, '#0009', '#0000'))) }
}

const GREEN = '#3f6b54', BLUE = '#3d6488', BROWN = '#7a4a2e'
const DRAW: Record<Bay, (s: Sheet) => void> = {
  ...WINDOWS,
  liso: () => {},
  portaArco(s) {
    const hole = s.opening({ x: 27, y: 25, w: 46, h: 75, rise: 20, trim: 5 })
    s.within(hole, () => {
      s.glass(rect(27, 20, 46, 28), 20, 48)
      for (const x of [34, 42, 50, 58, 66]) s.fill('solto', GREEN, rect(x - 0.7, 20, 1.4, 28))
      s.fill('solto', GREEN, rect(27, 46, 46, 3))
      s.leaf(GREEN, 27, 49, 23, 51, false); s.leaf(GREEN, 50, 49, 23, 51, false)
    })
    s.recess(hole, 25)
  },
  portaReta(s) {
    const hole = s.opening({ x: 29, y: 27, w: 42, h: 73, trim: 6, color: '#cfc3b0' })
    s.leaf(BROWN, 29, 40, 21, 60, false); s.leaf(BROWN, 50, 40, 21, 60, false)
    s.glass(rect(30, 28, 40, 11), 28, 39); s.bars(BROWN, 30, 28, 40, 11, 5, 1)
    s.recess(hole, 27)
  },
  enrolar(s) {
    const hole = s.opening({ x: 12, y: 30, w: 76, h: 70, trim: 3, color: '#d8cfc0' })
    // Interior iluminado com prateleiras, sob a porta de aço meio aberta.
    s.fill('solto', s.fade(48, 100, '#a97b45', '#4d3524'), rect(14, 46, 72, 54))
    const goods = ['#d9573f', '#e9b84a', '#4f8f8b', '#efe3cf', '#7a5a8a', '#6f9a4e']
    for (let r = 0; r < 3; r++) {
      for (let i = 0; i < 12; i++) s.fill('solto', goods[(i * 5 + r * 3) % 6], rect(16 + i * 5.8, 53 + r * 12 + ((i * 7) % 4), 4.6, 9 - ((i * 7) % 4)))
      s.fill('solto', '#5c3d27', rect(14, 62 + r * 12, 72, 1.6))
    }
    s.shade(rect(14, 46, 72, 54), '#1a0f0aa6')
    s.fill('solto', '#9a9a98', rect(12, 30, 76, 17))
    for (let y = 31; y < 46; y += 2.4) { s.shade(rect(12, y, 76, 1), '#0004'); s.shade(rect(12, y + 1, 76, 0.6), '#fff4') }
    s.recess(hole, 30)
  },
  vitrine(s) {
    const hole = s.opening({ x: 10, y: 30, w: 80, h: 56, trim: 3, color: '#5b4636' })
    // Interior claro ao fundo, com lâmpadas, e poucas peças na frente.
    s.fill('solto', s.fade(30, 86, '#b9a684', '#6d5b47'), rect(11, 31, 78, 54))
    for (const x of [18, 42, 66]) s.fill('solto', '#fff3d0', rect(x, 45, 15, 1.6))
    const goods = ['#8f4a3e', '#d9ccb2', '#4d6f6c', '#b98f4e', '#6f5564', '#e4ddcd']
    for (let i = 0, x = 14; x < 80; i++) {
      const w = 7 + ((i * 5) % 4) * 2, h = 11 + ((i * 7) % 5) * 3
      s.fill('solto', goods[(i * 3) % 6], i % 3 === 1 ? arch(x, 82 - h, w, h, w / 2.4) : rect(x, 82 - h, w, h))
      s.shade(rect(x + w - 1.4, 83.5 - h, 1.4, h - 1.5), '#0003')
      x += w + 4
    }
    s.fill('solto', '#6b5a48', rect(11, 82, 78, 4))
    s.shade(hole, '#18242c80')
    // Uma faixa de vidro em cima reflete o céu.
    s.glass(rect(11, 31, 78, 10), 31, 41)
    s.bars('#5b4636', 10, 30, 80, 56, 2, 1, 2)
    s.fill('solto', '#7b6a5a', rect(7, 86, 86, 14)); s.shade(rect(7, 86, 86, 1.5), '#fff4')
    s.recess(hole, 30)
  },
  lojaModerna(s) {
    const hole = s.opening({ x: 5, y: 27, w: 90, h: 73, trim: 2, color: '#55585c' })
    s.fill('solto', s.fade(27, 100, '#e6c892', '#8a7356'), rect(6, 28, 88, 72))
    for (const x of [12, 38, 64]) s.fill('solto', '#fff6dc', rect(x, 49, 20, 1.5))
    s.fill('solto', '#7d6c58', rect(6, 80, 44, 16)); s.fill('solto', '#a8987f', rect(6, 78.5, 44, 2))
    for (const [x, w, c] of [[60, 5, '#8f5a4c'], [68, 5, '#e0d9ca'], [78, 4, '#55706f']] as const) s.fill('solto', c, arch(x, 66, w, 30, 2.4))
    s.shade(hole, '#1a2a3466')
    s.glass(rect(6, 28, 88, 17), 28, 45)
    s.bars('#3c4044', 5, 27, 90, 73, 4, 1, 1.6); s.fill('solto', '#3c4044', rect(5, 44, 90, 1.8))
    s.recess(hole, 27)
  },
  guilhotina(s) {
    const hole = s.opening({ x: 34, y: 22, w: 32, h: 54, rise: 5, trim: 4 })
    s.within(hole, () => { s.glass(rect(34, 20, 32, 56), 22, 76); s.bars('#f7f0e2', 34, 22, 32, 54, 3, 6, 1.1); s.fill('solto', '#f7f0e2', rect(34, 48, 32, 2.4)) })
    s.recess(hole, 22)
    s.shade(rect(15, 24, 15, 54)); s.shade(rect(71, 24, 16, 54))
    s.leaf(GREEN, 14, 22, 15.5, 54, true); s.leaf(GREEN, 70.5, 22, 15.5, 54, true)
    s.sill(29, 76, 42)
  },
  veneziana(s) {
    const hole = s.opening({ x: 30, y: 22, w: 40, h: 54, trim: 5 })
    s.glass(rect(31, 23, 38, 12), 23, 35); s.bars(BLUE, 31, 23, 38, 12, 4, 1)
    s.leaf(BLUE, 30, 36, 20, 40, true); s.leaf(BLUE, 50, 36, 20, 40, true)
    s.recess(hole, 22)
    s.sill(23, 76, 54)
  },
  arco(s) {
    const hole = s.opening({ x: 32, y: 20, w: 36, h: 58, rise: 17, trim: 5 })
    s.within(hole, () => { s.glass(rect(32, 18, 36, 60), 18, 78); s.bars('#e9dfcb', 32, 38, 36, 40, 2, 2, 2); s.fill('solto', '#e9dfcb', rect(32, 36, 36, 2.6)) })
    s.fill('solto', '#fffaf0', rect(46.5, 12, 7, 10)); s.shade(rect(53.5, 14, 1.4, 8))
    s.recess(hole, 20)
    s.sill(25, 78, 50)
    s.fill('solto', '#e6dcc8', rect(32, 84, 36, 9)); s.shade(rect(34, 86, 32, 5), '#0002')
  },
  sacada(s) {
    const hole = s.opening({ x: 31, y: 18, w: 38, h: 82, rise: 6, trim: 5 })
    s.within(hole, () => {
      s.glass(rect(31, 16, 38, 84), 16, 100)
      s.bars('#efe6d6', 31, 18, 38, 82, 4, 5, 1.6); s.fill('solto', '#efe6d6', rect(48.5, 30, 3, 70)); s.fill('solto', '#efe6d6', rect(31, 78, 38, 22)); s.fill('solto', '#efe6d6', rect(31, 29, 38, 3))
    })
    s.fill('solto', '#fffaf0', rect(23, 8, 54, 4)); s.shade(rect(24, 12, 54, 2))
    s.recess(hole, 18)
  },
  deco(s) {
    for (const y of [12, 16, 20]) { s.shade(rect(0, y, 100, 1.4), '#0002'); s.shade(rect(0, y + 1.4, 100, 0.8), '#fff6') }
    const hole = s.opening({ x: 16, y: 30, w: 68, h: 44, trim: 3 })
    s.glass(rect(16, 30, 68, 44), 30, 74); s.bars('#8a5a3a', 16, 30, 68, 44, 4, 3, 1.7)
    s.recess(hole, 30); s.sill(11, 74, 78)
  },
  aluminio(s) {
    const hole = s.opening({ x: 18, y: 28, w: 64, h: 42, trim: 1.5, color: '#b9bcbd' })
    s.glass(rect(18, 28, 64, 42), 28, 70)
    s.fill('solto', '#d8cdbd', rect(20, 29, 13, 40)); s.shade(rect(26, 29, 1, 40), '#0002')
    s.bars('#c9cccd', 18, 28, 64, 42, 4, 1, 1.5); s.recess(hole, 28); s.sill(16, 70, 68)
    s.fill('solto', '#dcdcd8', rect(62, 78, 20, 13)); for (let y = 80; y < 90; y += 2) s.shade(rect(64, y, 12, 1), '#0004')
    s.shade(rect(63, 91, 20, 3))
    s.shade(rect(0, 0, 100, 3), '#0002')
  },
  persiana(s) {
    const hole = s.opening({ x: 18, y: 28, w: 64, h: 42, trim: 1.5, color: '#b9bcbd' })
    s.glass(rect(18, 28, 64, 42), 28, 70)
    s.fill('solto', '#e4dccd', rect(18, 28, 32, 25)); for (let y = 30; y < 52; y += 2.2) s.shade(rect(18, y, 32, 0.8), '#0003')
    s.bars('#c9cccd', 18, 28, 64, 42, 2, 1, 1.8); s.recess(hole, 28); s.sill(16, 70, 68)
    s.shade(rect(0, 0, 100, 3), '#0002')
  },
  faixa(s) {
    const hole = s.opening({ x: 0, y: 26, w: 100, h: 46, trim: 0.1, color: '#777' })
    s.glass(rect(0, 26, 100, 46), 26, 72); s.bars('#a9adaf', 0, 26, 100, 46, 3, 1, 1.4); s.fill('solto', '#a9adaf', rect(0, 26, 1, 46))
    s.recess(hole, 26); s.sill(0, 72, 100)
  },
  // Daqui para baixo, vãos tirados das fotos de rua do Centro (docs/referencias-street-view).
  aco(s) {
    // Loja fechada: porta de aço inteira, com a caixa do rolo em cima.
    s.opening({ x: 8, y: 26, w: 84, h: 74, trim: 2, color: '#a59f95' })
    s.fill('solto', '#9da1a2', rect(8, 34, 84, 66))
    for (let y = 35; y < 99; y += 3) { s.shade(rect(8, y, 84, 1.1), '#0004'); s.shade(rect(8, y + 1.1, 84, 0.7), '#fff4') }
    s.fill('solto', '#6f7375', rect(8, 26, 84, 8)); s.shade(rect(8, 33, 84, 2.6), '#0006')
    s.fill('solto', '#54585a', rect(8, 96, 84, 4)); s.fill('solto', '#3c3f41', rect(47, 90, 6, 2.4))
  },
  portaria(s) {
    // Entrada de edifício: vidro recuado entre colunas, porta no meio e floreira.
    const hole = s.opening({ x: 9, y: 20, w: 82, h: 80, trim: 0.1, color: '#6b645c' })
    s.within(hole, () => {
      s.glass(rect(9, 20, 82, 80), 20, 100)
      s.fill('solto', '#d8c49a55', rect(14, 26, 72, 5))
      s.bars('#b9bcbc', 9, 30, 82, 70, 5, 1, 1.2); s.fill('solto', '#b9bcbc', rect(9, 44, 82, 1.6))
      s.fill('solto', '#8d9294', rect(41.5, 45, 1.6, 55)); s.fill('solto', '#8d9294', rect(57.6, 45, 1.6, 55))
      s.fill('solto', '#e4e2dc', rect(48, 68, 1, 12)); s.fill('solto', '#e4e2dc', rect(51.4, 68, 1, 12))
    })
    s.recess(hole, 20)
    for (const x of [11, 71]) {
      for (let i = 0; i < 6; i++) s.fill('solto', ['#4f7040', '#648a4a', '#3d5c36'][i % 3], arch(x + i * 3, 78 + (i % 3) * 2, 4.4, 13, 2.2))
      s.fill('solto', '#9c9184', rect(x - 1, 89, 20, 11))
    }
  },
  garagem(s) {
    const hole = s.opening({ x: 7, y: 24, w: 86, h: 76, trim: 2, color: '#b7b1a6' })
    s.fill('solto', s.fade(24, 100, '#17181a', '#3a3a39'), hole)
    for (let x = 8.5; x < 92; x += 3.4) { s.fill('solto', '#c3c6c5', rect(x, 24, 1.5, 76)); s.shade(rect(x + 1, 24, 0.5, 76), '#0004') }
    for (const y of [26, 60, 95]) s.fill('solto', '#d3d5d3', rect(7, y, 86, 2.6))
    s.fill('solto', '#8d9190', rect(49, 24, 2, 76))
    s.recess(hole, 24)
  },
  moldura(s) {
    // Casarão eclético: janela alta com moldura, cornija e faixas brancas sobre o reboco pintado.
    s.fill('solto', '#f4efe4', rect(0, 0, 100, 4)); s.shade(rect(0, 4, 100, 1.6))
    s.fill('solto', '#f4efe4', rect(0, 94, 100, 6)); s.shade(rect(0, 94, 100, 0.8), '#0002')
    const hole = s.opening({ x: 33, y: 24, w: 34, h: 56, trim: 6, color: '#f7f2e7' })
    s.glass(rect(33, 24, 34, 56), 24, 80)
    s.bars('#f3eee2', 33, 24, 34, 56, 4, 5, 1.1); s.fill('solto', '#f3eee2', rect(48.4, 24, 3.2, 56)); s.fill('solto', '#f3eee2', rect(33, 36, 34, 2.4))
    s.recess(hole, 24)
    const cap = new Path2D('M22 17 L50 8 L78 17 Z')
    s.shade(new Path2D('M24 19 L50 10.5 L81 19.5 Z')); s.fill('solto', '#f7f2e7', cap); s.fill('muro', '#e9e4da', new Path2D('M33 15.4 L50 10 L67 15.4 Z'))
    s.fill('solto', '#f7f2e7', rect(23, 80, 54, 4)); s.shade(rect(24, 84, 54, 1.8))
    for (const x of [28, 66]) s.fill('solto', '#f7f2e7', rect(x, 84, 6, 6))
  },
  esquadria(s) {
    // Comercial dos anos 50 a 70: painel largo de caixilhos entre pilares.
    const hole = s.opening({ x: 5, y: 16, w: 90, h: 58, trim: 1.5, color: '#cfcabf' })
    s.glass(rect(5, 16, 90, 58), 16, 74)
    for (const [i, j] of [[0, 1], [3, 0], [4, 2], [1, 2]]) s.fill('solto', '#a5a79f', rect(5 + i * 18, 16 + j * 14.5, 18, 14.5))
    s.bars('#ddd9cf', 5, 16, 90, 58, 5, 4, 1.7)
    s.recess(hole, 16); s.sill(3, 74, 94)
    s.shade(rect(0, 92, 100, 1.2), '#0002'); s.shade(rect(0, 0, 100, 2.4), '#0003')
  },
  janelinha(s) {
    // Lateral de edifício: janela pequena e o aparelho de ar-condicionado.
    const hole = s.opening({ x: 34, y: 30, w: 30, h: 28, trim: 1.4, color: '#c9ccca' })
    s.glass(rect(34, 30, 30, 28), 30, 58); s.bars('#d6d9d8', 34, 30, 30, 28, 2, 1, 1.8)
    s.recess(hole, 30); s.sill(32, 58, 34)
    s.shade(rect(41, 79, 20, 2.6)); s.fill('solto', '#e2e2dd', rect(40, 67, 20, 12))
    s.fill('solto', '#8c908f', arch(43, 68.5, 9, 9, 4.5)); for (let y = 69; y < 78; y += 1.8) s.shade(rect(54, y, 4.4, 0.8), '#0004')
    s.shade(rect(0, 0, 100, 1.6), '#0002')
  },
  varanda(s) {
    // Sacada de apartamento: fundo recuado na sombra e peitoril de alvenaria.
    const hole = s.opening({ x: 6, y: 6, w: 88, h: 60, trim: 0.1, color: '#777' })
    s.fill('solto', s.fade(6, 66, '#4a443e', '#8d8478'), hole)
    s.glass(rect(18, 14, 60, 52), 14, 66); s.bars('#d2d4d2', 18, 14, 60, 52, 3, 1, 1.8)
    s.fill('solto', '#cbbfa9', rect(19, 14, 12, 52)); s.shade(rect(6, 6, 88, 16), s.fade(6, 22, '#000a', '#0000'))
    s.fill('muro', '#fff', rect(3, 62, 94, 32)); s.fill('solto', '#e3ddd0', rect(2, 60, 96, 3)); s.shade(rect(3, 63, 94, 1.4), '#0003')
    s.shade(rect(3, 94, 94, 6), s.fade(94, 100, '#0008', '#0002'))
  },
  varandaVidro(s) {
    const hole = s.opening({ x: 4, y: 5, w: 92, h: 87, trim: 0.1, color: '#777' })
    s.fill('solto', s.fade(5, 92, '#4a443e', '#9a9184'), hole)
    s.glass(rect(14, 12, 68, 80), 12, 92); s.bars('#dcdedc', 14, 12, 68, 80, 4, 1, 1.8)
    s.shade(rect(4, 5, 92, 16), s.fade(5, 21, '#000a', '#0000'))
    s.paint.globalAlpha = s.mask.globalAlpha = 0.72; s.fill('vidro', '#6f8f8c', rect(3, 60, 94, 32)); s.paint.globalAlpha = s.mask.globalAlpha = 1
    s.fill('solto', '#d8dbda', rect(2, 58, 96, 2.4)); for (const x of [2.5, 34, 65, 96]) s.fill('solto', '#d8dbda', rect(x, 58, 1.3, 35))
    s.fill('solto', '#e6e2d8', rect(1, 92, 98, 6)); s.shade(rect(1, 98, 98, 2), '#0006')
  },
  cortina(s) {
    // Pele de vidro: só caixilhos finos e a faixa da laje, na cor do prédio.
    s.fill('vidro', s.fade(0, 80, '#2b4652', '#3d5f6b'), rect(0, 0, 100, 80))
    s.fill('muro', '#b9c2c6', rect(0, 80, 100, 20)); s.shade(rect(0, 80, 100, 20), '#1c303a59')
    s.bars('#59666c', 0, 0, 100, 100, 4, 1, 1.4); s.fill('solto', '#59666c', rect(0, 0, 1, 100))
    for (const y of [0, 40, 79, 98.6]) s.fill('solto', '#59666c', rect(0, y, 100, 1.4))
  },
  brise(s) {
    // Aletas verticais de concreto na frente do vidro.
    s.fill('solto', '#4d4a46', rect(0, 8, 100, 80)); s.glass(rect(0, 10, 100, 56), 10, 66); s.bars('#8b8d8c', 0, 10, 100, 56, 5, 2, 1)
    s.shade(rect(0, 8, 100, 12), s.fade(8, 20, '#000a', '#0000'))
    for (let x = 1; x < 100; x += 20) { s.shade(rect(x + 6, 8, 5, 80), '#0006'); s.fill('muro', '#fff', rect(x, 0, 6, 100)); s.shade(rect(x + 4.4, 0, 1.6, 100), '#0003') }
    s.fill('muro', '#fff', rect(0, 88, 100, 12)); s.shade(rect(0, 88, 100, 1.2), '#fff5'); s.fill('muro', '#fff', rect(0, 0, 100, 8)); s.shade(rect(0, 7, 100, 1.2), '#0004')
  },
}
const STREET: Bay[] = ['portaArco', 'portaReta', 'enrolar', 'vitrine', 'lojaModerna', 'aco', 'portaria', 'garagem', ...BAYS.slice(BAYS.indexOf('padaria'))]

let drawn: THREE.DataArrayTexture | undefined

function drawBays(size: number): Uint8Array {
  const data = new Uint8Array(size * size * 4 * BAYS.length)
  const sheet = new Sheet(size)
  BAYS.forEach((bay, i) => {
    sheet.wall()
    if (STREET.includes(bay)) sheet.plinth()
    DRAW[bay](sheet)
    const color = sheet.paint.getImageData(0, 0, size, size).data
    const mask = sheet.mask.getImageData(0, 0, size, size).data
    for (let k = 3; k < color.length; k += 4) color[k] = mask[k - 3]
    data.set(color, i * color.length)
  })
  return data
}

/** A mesma textura serve à cidade jogável e à distante. */
export function bayTexture(light: boolean): THREE.DataArrayTexture {
  if (drawn) return drawn
  const size = light ? 256 : 512, texture = new THREE.DataArrayTexture(null, size, size, BAYS.length)
  // Desenha só na hora de mandar para a placa de vídeo e não guarda a cópia: são 32 MB no PC. Se a placa reiniciar, desenha de novo.
  texture.image = { get data() { return drawBays(size) }, width: size, height: size, depth: BAYS.length }
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 8
  texture.needsUpdate = true
  return drawn = texture
}

/**
 * Um material para todas as paredes. aLook = vão principal, vão alternado, deslocamento e período;
 * aTop = altura do beiral, que escurece a parede logo abaixo (0 = sem beiral).
 */
export function facadeMaterial(light: boolean): THREE.Material {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, name: 'fachada' })
  const bays = { value: bayTexture(light) }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uBays = bays
    shader.uniforms.uLand = shared.uLand
    shader.uniforms.uLandAt = shared.uLandAt
    shader.vertexShader = `attribute vec4 aLook; attribute float aTop; attribute vec2 aBay; varying float vRise;
      ${LAND}
      flat varying vec4 vLook; varying float vTop; varying vec2 vBay; varying vec3 vAt, vOut;
      ${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      vLook = aLook; vTop = aTop; vBay = aBay; vAt = position; vOut = normal; vRise = position.y - land(position.xz);`)
    shader.fragmentShader = `uniform mediump sampler2DArray uBays;
      flat varying vec4 vLook; varying float vTop, vRise; varying vec2 vBay; varying vec3 vAt, vOut;
      ${LIGHT}
      float fcHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      ${shader.fragmentShader}`
      .replace('#include <color_fragment>', `
        float column = floor(vBay.x), other = step(mod(column + vLook.z, vLook.w), 0.5);
        vec4 bay = texture(uBays, vec3(vBay.x, -vBay.y, mix(vLook.x, vLook.y, other)));
        diffuseColor.rgb = bay.rgb * mix(vec3(1.0), vColor.rgb, clamp(bay.a * 2.0 - 1.0, 0.0, 1.0));
        diffuseColor.rgb *= mix(0.62, 1.0, smoothstep(-0.2, 1.6, vRise));
        if (vTop > 0.0) diffuseColor.rgb *= mix(1.0, 0.6, smoothstep(vTop - 1.3, vTop, vAt.y));`)
      .replace('#include <emissivemap_fragment>', `
        float glass = clamp(1.0 - bay.a * 2.0, 0.0, 1.0);
        vec3 ray = normalize(vAt - cameraPosition), bounce = reflect(ray, vOut);
        // Reflexo barato: casario escuro embaixo, a cor do horizonte e a do alto do céu.
        vec3 sky = mix(L_GLASS_LOW, L_GLASS_HIGH, smoothstep(0.08, 0.7, bounce.y));
        sky = mix(L_GLASS_LOW * tom(0.12, 0.15, 0.22), sky, smoothstep(0.02, 0.2, bounce.y + 0.05 * sin(bounce.x * 23.0)));
        totalEmissiveRadiance += glass * sky * (0.13 + 0.7 * pow(1.0 - abs(dot(ray, vOut)), 3.0));
        // Cada janela tem a sua sorte: acende quando a parte acesa da cidade passa dela.
        vec2 pane = vec2(column, floor(vBay.y)) + floor(vOut.xz * 9.0) + vLook.z;
        float turn1 = fcHash(pane), turn2 = fcHash(pane + 17.0);
        // O saguão dos edifícios fica aceso a noite toda.
        float hall = step(abs(mix(vLook.x, vLook.y, other) - ${layer('portaria')}.0), 0.5) * L_LAMPS;
        float lit = max(step(1.0 - L_NEAR, turn1), hall);
        // Cortina, abajur e televisão: a claridade muda de uma para outra e é maior no alto do cômodo.
        totalEmissiveRadiance += glass * lit * L_WINDOW * mix(tom(1.0, 1.0, 1.0), tom(0.75, 1.1, 2.1), step(0.86, turn2) * L_LAMPS) * (0.35 + 0.8 * turn2) * mix(0.75, 1.2, fract(vBay.y));
        // Lojas: a vitrine desenhada ganha a própria luz enquanto estão abertas; as por ramo já são claras.
        float room = mix(vLook.x, vLook.y, other), high = fract(vBay.y);
        if (L_SHOPS > 0.0 && (room > 2.5 && room < 5.5 || room > ${layer('padaria')}.0 - 0.5))
          totalEmissiveRadiance += diffuseColor.rgb * step(bay.a, 0.7) * step(turn2, L_SHOPS * 0.72) * L_WINDOW * tom(1.0, 1.15, 1.5) * (room > 5.5 ? 1.2 : 1.9) * smoothstep(0.02, 0.1, high) * smoothstep(0.72, 0.5, high);`)
  }
  return material
}
