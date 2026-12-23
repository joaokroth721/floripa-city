import * as THREE from 'three'

function paint(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d')!)
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

/** Um vão de fachada com janela; a cor da parede vem do prédio. */
export const windowTile = () => paint(128, 128, (c) => {
  c.fillStyle = '#fff'; c.fillRect(0, 0, 128, 128)
  c.fillStyle = '#d9d3cc'; c.fillRect(0, 0, 128, 5)
  c.fillStyle = '#f4f0ea'; c.fillRect(34, 22, 60, 82)
  c.fillStyle = '#3d4f5c'; c.fillRect(40, 28, 48, 70)
  c.fillStyle = '#7f97a3'; c.fillRect(40, 28, 48, 20)
  c.fillStyle = '#f4f0ea'; c.fillRect(62, 28, 4, 70); c.fillRect(40, 58, 48, 4)
  c.fillStyle = '#b9b0a6'; c.fillRect(30, 104, 68, 6)
})

/** Números pseudoaleatórios de sequência fixa, para ficar sempre igual. */
const sequence = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647

/** Petit-pavé: pedrinhas claras assentadas à mão, com uma onda escura, como na Praça XV e na Felipe Schmidt. 6,4 m de lado. */
export const pavingTile = (size: number, wavy = true) => paint(size, size, (c) => {
  const n = 72, cell = size / n, next = sequence(7)
  c.fillStyle = '#8b8177'; c.fillRect(0, 0, size, size)
  // Cantos deslocados e repetidos na borda, para emendar sem costura.
  const shift = Array.from({ length: n * n }, () => [(next() - 0.5) * 0.36, (next() - 0.5) * 0.36])
  const corner = (i: number, j: number) => {
    const s = shift[(j % n) * n + (i % n)]
    return [(i + s[0]) * cell, (j + s[1]) * cell]
  }
  const light = ['#ded6c8', '#d5ccbd', '#e6dfd2', '#cdc3b4', '#d9cfc4'], dark = ['#4d4a4d', '#5a5557', '#434145', '#625a58']
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n, v = (j + 0.5) / n
    const wave = 0.5 + 0.17 * Math.sin(u * Math.PI * 2) + 0.03 * Math.sin(u * Math.PI * 4)
    const black = wavy && Math.abs(v - wave) < 0.05 + 0.025 * Math.cos(u * Math.PI * 2)
    const from = black ? dark : light
    c.fillStyle = from[Math.floor(next() * from.length)]
    const q = [corner(i, j), corner(i + 1, j), corner(i + 1, j + 1), corner(i, j + 1)]
    // Emenda: as pedras da última fileira usam os cantos da primeira.
    const mx = (q[0][0] + q[2][0]) / 2, my = (q[0][1] + q[2][1]) / 2
    c.beginPath()
    q.forEach(([x, y], k) => c[k ? 'lineTo' : 'moveTo'](mx + (x - mx) * 0.86, my + (y - my) * 0.86))
    c.fill()
  }
})

/** Paralelepípedos gastos, com musgo nas juntas, 3 m de lado. */
export const cobbleTile = (size: number) => paint(size, size, (c) => {
  const rows = 20, h = size / rows, next = sequence(31)
  c.fillStyle = '#6f6a4e'; c.fillRect(0, 0, size, size)
  for (let j = 0; j < rows; j++) {
    const n = 13, w = size / n, slide = (j % 2) * w * 0.5
    for (let i = 0; i < n; i++) {
      const x = i * w + slide, y = j * h, dx = next() * w * 0.12, dy = next() * h * 0.14
      c.fillStyle = ['#a59b8a', '#b1a693', '#988f80', '#a8a094', '#bbae98', '#8f877b'][Math.floor(next() * 6)]
      // A pedra que passa da borda continua do outro lado.
      for (const at of [x, x - size]) {
        c.beginPath(); c.roundRect(at + 1.5 + dx / 2, y + 1.5 + dy / 2, w - 3.5 - dx, h - 3.5 - dy, h * 0.2); c.fill()
      }
    }
  }
})

/** Blocos de concreto em amarração, como no calçadão da orla, 2 m de lado. */
export const blockTile = () => paint(256, 256, (c) => {
  const next = sequence(17), rows = 16, h = 256 / rows, w = 32
  c.fillStyle = '#8d8069'; c.fillRect(0, 0, 256, 256)
  for (let j = 0; j < rows; j++) for (let i = 0; i <= 8; i++) {
    c.fillStyle = ['#c0ae90', '#b8a688', '#c8b799', '#b3a081'][(i * 3 + j * 5 + Math.floor(next() * 2)) % 4]
    c.fillRect(i * w - (j % 2) * w / 2 + 1, j * h + 1, w - 2, h - 2)
  }
})

/** Lajotas de concreto para o restante do chão, 4 m de lado. */
export const slabTile = (size: number) => paint(size, size, (c) => {
  const n = 5, cell = size / n, next = sequence(23)
  c.fillStyle = '#8f867b'; c.fillRect(0, 0, size, size)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    c.fillStyle = ['#bdb3a5', '#b6ac9f', '#c3b9ab', '#b0a79b'][Math.floor(next() * 4)]
    c.fillRect(i * cell + 1.5, j * cell + 1.5, cell - 3, cell - 3)
  }
  for (let i = 0; i < 3000; i++) {
    c.fillStyle = next() > 0.5 ? '#ffffff1c' : '#2a1a1018'
    c.fillRect(next() * size, next() * size, 1 + next() * 3, 1 + next() * 3)
  }
})

/** Telha capa e canal, 2 m de lado; v sobe a água do telhado. */
export const roofTile = () => paint(256, 256, (c) => {
  const next = sequence(5), cols = 8, rows = 5, w = 256 / cols, h = 256 / rows
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const tone = ['#cf7048', '#d87b50', '#c4633f', '#c06c4a', '#dc8a5e', '#b3603f'][Math.floor(next() * 6)]
    const x = i * w, y = j * h
    c.fillStyle = tone; c.fillRect(x, y, w, h)
    const g = c.createLinearGradient(x, 0, x + w, 0)
    g.addColorStop(0, '#2a0f0888'); g.addColorStop(0.22, '#2a0f0800'); g.addColorStop(0.45, '#ffd9a840'); g.addColorStop(0.75, '#2a0f0810'); g.addColorStop(1, '#2a0f0888')
    c.fillStyle = g; c.fillRect(x, y, w, h)
    c.fillStyle = '#2a0f0880'; c.fillRect(x, y + h - 5, w, 5)
    c.fillStyle = '#ffe0b830'; c.fillRect(x + 4, y + h - 9, w - 8, 4)
  }
})

/** Gramado com tufos e falhas, em sequência fixa. */
export const grassTile = () => paint(512, 512, (c) => {
  c.fillStyle = '#86a257'; c.fillRect(0, 0, 512, 512)
  let seed = 11
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 90; i++) {
    c.fillStyle = next() > 0.45 ? '#7a994f2e' : '#a3ae672e'
    c.beginPath(); c.arc(next() * 512, next() * 512, 16 + next() * 44, 0, 7); c.fill()
  }
  for (let i = 0; i < 5200; i++) {
    const x = next() * 512, y = next() * 512, h = 4 + next() * 9
    c.strokeStyle = ['#6d8c45', '#94ae62', '#5f7f3e', '#a8b873'][i % 4]; c.lineWidth = 1.5
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + next() * 6 - 3, y - h); c.stroke()
  }
})

/** Asfalto: grão fino, remendos e trincas discretas. */
export const asphaltTile = () => paint(512, 512, (c) => {
  c.fillStyle = '#737074'; c.fillRect(0, 0, 512, 512)
  let seed = 23
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 7; i++) {
    c.fillStyle = next() > 0.5 ? '#5f5c611f' : '#8683871f'
    c.fillRect(next() * 512, next() * 512, 50 + next() * 130, 30 + next() * 70)
  }
  for (let i = 0; i < 9000; i++) {
    c.fillStyle = next() > 0.5 ? '#ffffff14' : '#00000018'
    c.fillRect(next() * 512, next() * 512, 2.5, 2.5)
  }
  c.strokeStyle = '#4f4c5150'; c.lineWidth = 1.6
  for (let i = 0; i < 6; i++) {
    let x = next() * 512, y = next() * 512
    c.beginPath(); c.moveTo(x, y)
    for (let k = 0; k < 6; k++) c.lineTo(x += next() * 40 - 20, y += next() * 34 - 6)
    c.stroke()
  }
})

export function label(text: string): THREE.Sprite {
  const map = paint(1024, 160, (c) => {
    c.font = 'bold 84px "Trebuchet MS", "Segoe UI", sans-serif'
    c.textAlign = 'center'; c.textBaseline = 'middle'
    c.lineWidth = 16; c.lineJoin = 'round'; c.strokeStyle = '#0b5d7a'
    c.strokeText(text, 512, 80); c.fillStyle = '#fff'; c.fillText(text, 512, 80)
  })
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, fog: false }))
  sprite.scale.set(22, 22 * 160 / 1024, 1)
  return sprite
}
