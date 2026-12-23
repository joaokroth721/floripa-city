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

/** Térreo: porta de loja de um lado, vitrine do outro. */
export const shopTile = () => paint(256, 128, (c) => {
  c.fillStyle = '#fff'; c.fillRect(0, 0, 256, 128)
  c.fillStyle = '#d9d3cc'; c.fillRect(0, 0, 256, 8)
  c.fillStyle = '#4a4440'; c.fillRect(22, 30, 84, 98)
  c.fillStyle = '#8d8780'
  for (let y = 32; y < 74; y += 7) c.fillRect(24, y, 80, 4)
  c.fillStyle = '#efe6d6'; c.fillRect(144, 30, 92, 78)
  c.fillStyle = '#51636b'; c.fillRect(150, 36, 80, 66)
  c.fillStyle = '#8ba0a6'; c.fillRect(150, 36, 80, 16)
  c.fillStyle = '#a39a90'; c.fillRect(0, 120, 22, 8); c.fillRect(106, 120, 150, 8)
})

/** Calçadão de pedra portuguesa: losangos claros e escuros. */
export const pavingTile = () => paint(256, 256, (c) => {
  c.fillStyle = '#cfc6b8'; c.fillRect(0, 0, 256, 256)
  c.fillStyle = '#7f7873'
  c.beginPath(); c.moveTo(128, 20); c.lineTo(236, 128); c.lineTo(128, 236); c.lineTo(20, 128); c.fill()
  c.fillStyle = '#cfc6b8'
  c.beginPath(); c.moveTo(128, 62); c.lineTo(194, 128); c.lineTo(128, 194); c.lineTo(62, 128); c.fill()
  // Falhas entre as pedras, com sequência fixa para ficar sempre igual.
  let seed = 7
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 2600; i++) {
    c.fillStyle = next() > 0.5 ? '#ffffff22' : '#00000022'
    c.fillRect(next() * 256, next() * 256, 5, 5)
  }
})

export const sky = () => paint(4, 256, (c) => {
  const g = c.createLinearGradient(0, 0, 0, 256)
  g.addColorStop(0, '#4f8fc0'); g.addColorStop(0.32, '#a9c6cf')
  g.addColorStop(0.47, '#f6d3a4'); g.addColorStop(1, '#f3c9a0')
  c.fillStyle = g; c.fillRect(0, 0, 4, 256)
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
