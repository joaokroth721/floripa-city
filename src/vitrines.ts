import type { Sheet } from './facades.ts'

/**
 * Vitrines por ramo de comércio, na mesma grade de 100 x 100 de facades.ts. Vitrine nova: um desenho aqui, o nome no
 * fim de BAYS (src/facades.ts) e de BAYS (tools/correcoes.py) e a palavra no fim de lojas (textos/80-letreiros.toml).
 * Cada uma custa uma camada da textura: 1,3 MB no PC e 0,33 MB no celular.
 */

export const rect = (x: number, y: number, w: number, h: number) => { const p = new Path2D(); p.rect(x, y, w, h); return p }
/** Retângulo com o topo em arco de altura rise. */
export function arch(x: number, y: number, w: number, h: number, rise: number) {
  const p = new Path2D()
  p.moveTo(x, y + h); p.lineTo(x, y + rise)
  if (rise) p.ellipse(x + w / 2, y + rise, w / 2, rise, 0, Math.PI, 2 * Math.PI)
  else p.lineTo(x + w, y)
  p.lineTo(x + w, y + h); p.closePath()
  return p
}
const oval = (x: number, y: number, rx: number, ry = rx) => { const p = new Path2D(); p.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI); return p }
const shape = (...points: number[]) => {
  const p = new Path2D()
  for (let i = 0; i < points.length; i += 2) p[i ? 'lineTo' : 'moveTo'](points[i], points[i + 1])
  p.closePath()
  return p
}
const goods = (s: Sheet, color: string, path: Path2D) => s.fill('solto', color, path)

/** Prateleira com a sombra dela. */
function shelf(s: Sheet, y: number, color = '#7a5233') {
  goods(s, color, rect(11, y, 78, 1.8))
  s.shade(rect(11, y + 1.8, 78, 2), '#0004')
}

/** Vitrine: moldura, fundo, o que está à venda, vidro com uma faixa de céu e mureta (sill < 100). */
function shop(s: Sheet, look: { frame: string; top: string; bottom: string; sill?: number; base?: string; split?: number }, draw: () => void) {
  const { frame, sill = 86, base = '#7b6a5a', split = 2 } = look
  const hole = s.opening({ x: 10, y: 30, w: 80, h: sill - 30, trim: 3, color: frame })
  s.within(hole, () => {
    goods(s, look.top, rect(10, 30, 80, 70))
    s.fill('solto', s.fade(30, sill, look.top, look.bottom), rect(11, 31, 78, sill - 31))
    draw()
    s.shade(hole, '#14202a30')
    s.glass(rect(11, 31, 78, 9), 31, 40)
    s.bars(frame, 10, 30, 80, sill - 30, split, 1, 2)
    goods(s, frame, rect(10, 39.4, 80, 1.6))
  })
  if (sill < 100) { goods(s, base, rect(7, sill, 86, 100 - sill)); s.shade(rect(7, sill, 86, 1.5), '#fff4') }
  s.recess(hole, 30)
}

/** Um desenho por ramo, na ordem dos letreiros (SIGNS, em src/buildings.ts). */
export const WINDOWS = {
  padaria(s: Sheet) {
    shop(s, { frame: '#6b3f26', top: '#f3d9a4', bottom: '#c98f52', base: '#8a4b34' }, () => {
      const crust = ['#c8803a', '#d99a4e', '#b56a2c', '#e2ad63']
      // Pães de fôrma e filões nas prateleiras, roscas e bolos no balcão de vidro.
      for (let i = 0; i < 8; i++) { goods(s, crust[i % 4], arch(13 + i * 9.6, 46, 7.6, 7, 3)); s.shade(rect(15 + i * 9.6, 48, 1, 3), '#fff5') }
      shelf(s, 53, '#8a5a34')
      for (let i = 0; i < 5; i++) { goods(s, '#a87444', shape(13 + i * 15.6, 60, 26 + i * 15.6, 60, 24 + i * 15.6, 66, 15 + i * 15.6, 66)); for (let k = 0; k < 4; k++) goods(s, crust[(i + k) % 4], oval(15.5 + i * 15.6 + k * 2.8, 59, 1.6, 4)) }
      shelf(s, 66, '#8a5a34')
      goods(s, '#f7efe0', rect(11, 70, 78, 16)); s.shade(rect(11, 70, 78, 1.2), '#fff')
      for (let i = 0; i < 6; i++) { goods(s, ['#f2c6c0', '#8a4b2f', '#f6e6b8'][i % 3], arch(14 + i * 12.8, 73, 9, 8, 3)); goods(s, '#c33f3a', oval(18.5 + i * 12.8, 73, 1.4)) }
      s.shade(rect(11, 82, 78, 4), '#a06a4055')
    })
  },
  cafe(s: Sheet) {
    shop(s, { frame: '#264a3c', top: '#7a5238', bottom: '#4a3022', sill: 92, base: '#264a3c', split: 3 }, () => {
      goods(s, '#39241a', rect(48, 42, 40, 20))
      for (let r = 0; r < 2; r++) { for (let i = 0; i < 7; i++) goods(s, ['#f1e7d3', '#c98f4e', '#f1e7d3', '#7fa08a'][(i + r) % 4], rect(51 + i * 5, 46 + r * 9, 3.4, 5)); goods(s, '#b98a5a', rect(49, 51 + r * 9, 38, 1.2)) }
      goods(s, '#d7b98e', rect(46, 66, 43, 3)); goods(s, '#5d3b28', rect(48, 69, 40, 24))
      goods(s, '#c7ccce', rect(72, 58, 12, 8)); goods(s, '#33373a', rect(74, 62, 8, 4))
      for (const x of [20, 34, 60]) { goods(s, '#1f1713', rect(x - 0.3, 40, 0.6, 9)); goods(s, '#ffe9ac', oval(x, 51, 3.4)); s.shade(oval(x, 52, 9), '#ffd98022') }
      // Mesinha redonda com duas xícaras e cadeiras.
      goods(s, '#efe2c8', oval(28, 74, 11, 2.2)); goods(s, '#241a15', rect(27, 76, 2, 16))
      for (const x of [24, 31]) { goods(s, '#fff', rect(x, 69.6, 4, 3)); goods(s, '#fff', oval(x + 2, 73, 3, 0.7)) }
      for (const x of [13, 40]) { goods(s, '#a8683a', rect(x, 64, 2, 28)); goods(s, '#a8683a', rect(x > 20 ? x - 6 : x, 79, 8, 1.8)) }
    })
  },
  tecidos(s: Sheet) {
    shop(s, { frame: '#5b4636', top: '#efe3cd', bottom: '#cdb592' }, () => {
      const cloth = ['#b8372f', '#2f6d8a', '#e2a83a', '#4f8455', '#8d4c7c', '#e7ded0', '#d9714e', '#355089', '#7fb1a4']
      // Rolos em pé no fundo; na frente, panos dobrados e um tecido caindo em ondas.
      for (let i = 0; i < 13; i++) {
        const x = 12 + i * 6, y = 44 + (i * 5) % 4, c = cloth[(i * 4) % 9]
        goods(s, c, rect(x, y, 5.2, 30)); s.shade(rect(x + 3.6, y, 1.6, 30), '#0004'); s.shade(rect(x + 0.8, y, 1, 30), '#fff4'); goods(s, '#efe3cd', oval(x + 2.6, y, 2.6, 1))
        if (i % 3 === 1) for (let k = y + 4; k < 74; k += 5) s.shade(rect(x, k, 5.2, 1.4), '#fff6')
      }
      goods(s, '#8a6544', rect(11, 74, 78, 12))
      for (let i = 0; i < 5; i++) for (let k = 0; k < 3; k++) { goods(s, cloth[(i * 2 + k * 3) % 9], rect(48 + i * 8.2, 71 - k * 2.6, 7.4, 2.4)); s.shade(rect(48 + i * 8.2, 73 - k * 2.6, 7.4, 0.5), '#0005') }
      goods(s, '#c23f52', shape(14, 66, 42, 66, 45, 86, 11, 86)); for (let i = 0; i < 6; i++) s.shade(shape(16 + i * 5, 66, 18 + i * 5, 66, 17 + i * 5.6, 86, 14 + i * 5.6, 86), '#0003')
    })
  },
  armarinho(s: Sheet) {
    shop(s, { frame: '#3b5563', top: '#f4ead6', bottom: '#d8c4a0' }, () => {
      const hue = ['#c9373d', '#e98a2e', '#f0c93d', '#5fa04e', '#2f8c97', '#345ea8', '#7d4a99', '#d4619b']
      // Parede de linhas em ordem de cor, botões em cartelas e novelos de lã.
      for (let r = 0; r < 3; r++) { for (let i = 0; i < 16; i++) { goods(s, hue[(i >> 1) % 8], rect(12.4 + i * 4.8, 43 + r * 7.4, 3.6, 5)); goods(s, '#f7efdf', rect(12.4 + i * 4.8, 47.4 + r * 7.4, 3.6, 0.9)) } goods(s, '#a9825a', rect(11, 48.4 + r * 7.4, 78, 1)) }
      goods(s, '#fffaf0', rect(12, 66, 26, 18)); goods(s, '#fffaf0', rect(62, 66, 26, 18))
      for (const x0 of [15, 65]) for (let r = 0; r < 3; r++) for (let i = 0; i < 5; i++) { goods(s, hue[(i * 3 + r * 2 + x0) % 8], oval(x0 + i * 5, 70 + r * 5.2, 1.8)); s.shade(oval(x0 + i * 5, 70 + r * 5.2, 0.6), '#fff9') }
      for (let i = 0; i < 7; i++) { const x = 42 + (i % 4) * 5.4 + (i > 3 ? 2.6 : 0), y = i > 3 ? 74 : 81; goods(s, hue[(i * 5) % 8], oval(x, y, 3.8)); s.shade(oval(x - 1, y - 1, 2), '#fff3'); s.shade(rect(x - 3, y + 0.5, 6, 0.6), '#0003') }
    })
  },
  livros(s: Sheet) {
    shop(s, { frame: '#3d2b20', top: '#8d6a48', bottom: '#c9a578' }, () => {
      const spine = ['#a83f32', '#e8dcc2', '#2f5f6c', '#c9973c', '#6d4a63', '#566f3f', '#8a5a34', '#26394f']
      for (let r = 0; r < 2; r++) {
        for (let i = 0, x = 12; x < 87; i++) {
          const w = 1.8 + ((i * 5 + r * 3) % 4) * 0.7, h = 9 + ((i * 7 + r * 5) % 4)
          goods(s, spine[(i * 3 + r) % 8], rect(x, 54.5 + r * 14 - h, w, h)); s.shade(rect(x, 57 + r * 14 - h, w, 0.8), '#fff6'); s.shade(rect(x + w - 0.4, 54.5 + r * 14 - h, 0.4, h), '#0006')
          x += w + 0.25
        }
        shelf(s, 54.5 + r * 14, '#5c3d27')
      }
      // Capas de frente, em pé.
      for (let i = 0; i < 6; i++) { const x = 13 + i * 12.8; goods(s, spine[(i * 5 + 2) % 8], shape(x + 1, 72, x + 10, 72, x + 11, 85, x, 85)); s.shade(rect(x + 2.5, 75, 6, 1.4), '#fffa'); s.shade(oval(x + 5.5, 80, 2.2), '#fff5') }
    })
  },
  sapatos(s: Sheet) {
    shop(s, { frame: '#2f3336', top: '#f6f1e8', bottom: '#d9cbb6', base: '#4a4d50' }, () => {
      const skin = ['#8a4a2a', '#1f2226', '#b8332f', '#d9b48a', '#2f4f7a', '#f2efe8', '#5d3a5a']
      for (let r = 0; r < 4; r++) {
        const y = 50.5 + r * 11
        goods(s, '#fffdf8', rect(11, y, 78, 1.6)); s.shade(rect(11, y + 1.6, 78, 2.4), '#0003')
        for (let i = 0; i < 6; i++) for (const d of [0, 1.6]) {
          const x = 13 + i * 12.8 + d, high = (i + r) % 3 === 0, c = skin[(i * 3 + r * 2) % 7]
          goods(s, c, high ? shape(x, y - 7, x + 2, y - 6, x + 8.6, y - 1.6, x + 9, y, x + 5, y, x + 2, y - 3, x + 1, y, x, y) : shape(x, y - 5.6, x + 3.6, y - 5.2, x + 5, y - 3, x + 9, y - 1.8, x + 9.4, y, x, y))
          if (!high) s.shade(rect(x, y - 0.9, 9.4, 0.9), '#fff8')
        }
      }
    })
  },
  flores(s: Sheet) {
    shop(s, { frame: '#5a7a52', top: '#e4ecd6', bottom: '#93a878', sill: 100, split: 1 }, () => {
      const bloom = ['#d8384a', '#f2b233', '#f4f0ea', '#e476a8', '#8a5ab0', '#f07a3a']
      for (let i = 0; i < 9; i++) { goods(s, ['#4f8246', '#3d6e3c', '#6a9a50'][i % 3], oval(13 + i * 9.4, 47 + (i % 3) * 2, 6.5, 5.5)) }
      // Baldes em degraus, cheios de flores de uma cor só.
      for (let r = 0; r < 3; r++) {
        const y = 62 + r * 17
        for (let i = 0; i < 5; i++) {
          const x = 12 + i * 16 + (r % 2) * 3, c = bloom[(i * 2 + r * 3) % 6]
          goods(s, '#43753f', oval(x + 5.5, y - 5, 7, 6.5))
          for (let k = 0; k < 9; k++) { const a = k * 2.4, d = 1.6 + k * 0.6; goods(s, c, oval(x + 5.5 + Math.cos(a) * d, y - 7 + Math.sin(a) * d * 0.8, 1.9)); s.shade(oval(x + 5.5 + Math.cos(a) * d, y - 7 + Math.sin(a) * d * 0.8, 0.7), '#fff6') }
          goods(s, r % 2 ? '#b9c0c2' : '#8c9aa0', shape(x + 1, y, x + 10, y, x + 9, y + 8, x + 2, y + 8)); s.shade(rect(x + 2.4, y, 1.4, 8), '#fff5')
        }
        goods(s, '#7a5a3c', rect(10, y + 8, 80, 1.6)); s.shade(rect(10, y + 9.6, 80, 2), '#0004')
      }
    })
  },
  otica(s: Sheet) {
    shop(s, { frame: '#c9cdce', top: '#eef4f6', bottom: '#c3d3da', base: '#5f7682' }, () => {
      const rim = ['#23272b', '#8a4a2a', '#b8332f', '#2f4f7a', '#c9a04a']
      for (let r = 0; r < 4; r++) {
        const y = 47 + r * 10.4
        goods(s, '#ffffff', rect(11, y + 3.4, 50, 1.2)); s.shade(rect(11, y + 4.6, 50, 1.6), '#0002')
        for (let i = 0; i < 4; i++) {
          const x = 13.5 + i * 12, c = rim[(i + r * 2) % 5], dark = (i + r) % 2 === 0
          for (const d of [0, 5]) { goods(s, c, oval(x + 1.9 + d, y, 2.4, 2.1)); goods(s, dark ? '#39434a' : '#cfe2ea', oval(x + 1.9 + d, y, 1.6, 1.4)) }
          goods(s, c, rect(x + 3.4, y - 0.6, 2, 0.8))
        }
      }
      // Rosto recortado em papelão, de óculos.
      goods(s, '#2f6d8a', rect(64, 43, 23, 41)); goods(s, '#e6b48c', oval(75.5, 60, 7, 9.5)); goods(s, '#3a2418', arch(68, 48, 15, 9, 6)); goods(s, '#f1e7d3', shape(66, 84, 70, 72, 81, 72, 85, 84))
      for (const x of [72, 79]) { goods(s, '#1d2125', oval(x, 60, 3, 2.6)); s.shade(oval(x - 0.8, 59.2, 1), '#fff8') } goods(s, '#1d2125', rect(74, 59.4, 3, 1))
    })
  },
}
