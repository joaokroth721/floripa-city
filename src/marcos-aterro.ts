import * as THREE from 'three'
import { Kit } from './landmarks.ts'

// Marcos do Aterro e da Bocaiúva, conferidos com as fotos de docs/referencias-street-view (38, 43, 59 e 63); medidas aproximadas.
const CONCRETE = 0x7d7468, SHADE = 0x4c4740, GLASS = 0x2c3a42, SAND = 0xb9b0a0, PALE = 0xd3cab8, GREEN = 0x4f6a66, FRAME = 0xd8d6cf, BRICK = 0xa47e5e, CREAM = 0xe3d6b8, BLUE = 0x5a86a8

/** Fileira de vidros com montantes claros, nos dois lados compridos. */
function windows(kit: Kit, x0: number, x1: number, y0: number, y1: number, z: number, step: number, color = GLASS, frame = FRAME) {
  for (const s of [-1, 1]) {
    const at = (a: number, b: number, y: number, h: number, out: number, tint: number) => kit.box(a, b, y, h, Math.min(s * z, s * (z + out)), Math.max(s * z, s * (z + out)), tint)
    at(x0, x1, y0, y1, 0.06, color)
    const n = Math.max(1, Math.round((x1 - x0) / step))
    for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n; at(x - 0.08, x + 0.08, y0, y1, 0.14, frame) }
    for (const y of [y0, (y0 + y1) / 2, y1]) at(x0, x1, y - 0.07, y + 0.07, 0.14, frame)
  }
}

/** Prisma ao longo de z com a seção dada em (x, y), em sentido anti-horário. */
function prism(kit: Kit, section: [number, number][], z0: number, z1: number, color: number) {
  const s = new THREE.Shape(section.map(([x, y]) => new THREE.Vector2(x, y)))
  kit.add(new THREE.ExtrudeGeometry(s, { depth: z1 - z0, bevelEnabled: false }).translate(0, 0, z0), color)
}

/** Terminal Rodoviário Rita Maria: dois andares recuados e a cobertura pesada de concreto dobrado, em dentes, que avança dos dois lados. */
export function busStation(L: number, W: number, H: number): THREE.Mesh {
  const kit = new Kit(), x = L / 2, z = W / 2, out = 6.5, tooth = 7
  kit.box(-x, x, 0, H - 3.4, -z, z, SHADE)
  windows(kit, -x + 1, x - 1, 0.4, 3, z, 3.5, GLASS, CONCRETE)
  // Passarela do andar de cima, com guarda-corpo, e a faixa de vidro atrás dela.
  for (const s of [-1, 1]) {
    kit.box(-x, x, 3.5, 3.9, Math.min(s * z, s * (z + 2.6)), Math.max(s * z, s * (z + 2.6)), CONCRETE)
    for (const y of [4.5, 4.95]) kit.box(-x, x, y, y + 0.07, s * (z + 2.5) - 0.04, s * (z + 2.5) + 0.04, SAND)
  }
  windows(kit, -x + 1, x - 1, 4.1, H - 3.6, z, 2.4, GLASS, CONCRETE)
  const n = Math.round((L + 6) / tooth), w = (L + 6) / n
  for (let i = 0; i < n; i++) {
    const a = -x - 3 + i * w, b = a + w
    // Telha em V deitado: sobe devagar e cai de uma vez.
    prism(kit, [[a, H - 3.2], [b, H - 3.2], [b, H - 0.9], [a + w * 0.62, H], [a, H - 1.7]], -z - out, z + out, i % 2 ? CONCRETE : 0x736a5f)
    if (i % 2) continue
    for (const s of [-1, 1]) {
      const at = s * (z + out - 1.6)
      prism(kit, [[a + 0.2, 0], [a + 1, 0], [a + 1.6, H - 3.2], [a - 0.4, H - 3.2]], at - 0.35, at + 0.35, CONCRETE)
    }
  }
  return kit.mesh()
}

/** CentroSul: galpão claro de cobertura abaulada, faixas de janelas e torres verdes de duas águas. */
export function conventions(L: number, W: number, H: number): THREE.Mesh {
  const kit = new Kit(), x = L / 2, z = W / 2
  kit.box(-x, x, 0, H - 2.4, -z, z, SAND)
  windows(kit, -x + 4, x - 4, H - 5.2, H - 3, z, 2.6, GLASS)
  windows(kit, -x + 4, x - 4, 1.8, 2.8, z, 2.6, GLASS)
  // A borda redonda da cobertura.
  const steps = 6, r = 2.4
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI / 2, b = ((i + 1) / steps) * Math.PI / 2, y0 = H - r + Math.sin(a) * r, y1 = H - r + Math.sin(b) * r, o = 1.4 - (1 - Math.cos(a)) * r
    kit.box(-x - o, x + o, y0, y1, -z - o, z + o, 0xb5aa97)
  }
  for (const tx of [-x * 0.36, x * 0.36]) for (const s of [-1, 1]) {
    const w = 4.2, d = 3.4, at = s * (z + 0.6), top = H + 7
    kit.box(tx - w, tx + w, 0, top, at - d, at + d, GREEN)
    prism(kit, [[tx - w - 0.3, top], [tx + w + 0.3, top], [tx, top + 3.2]], at - d - 0.3, at + d + 0.3, 0x46605d)
    for (const k of [-1, 1]) kit.box(tx - 1, tx + 1, 2, top - 2.4, at + k * d - 0.08, at + k * d + 0.08, 0xc9d2cf)
    for (let y = 3.4; y < top - 3; y += 1.6) for (const k of [-1, 1]) kit.box(tx - 1.05, tx + 1.05, y, y + 0.14, at + k * d - 0.12, at + k * d + 0.12, GREEN)
  }
  return kit.mesh()
}

/** Assembleia Legislativa: a viga alta de concreto claro sobre o vão de vidro azul, com o painel de ripas ao lado. */
export function assembly(L: number, W: number, H: number): THREE.Mesh {
  const kit = new Kit(), x = L / 2, z = W / 2
  kit.box(-x, x, 0, 3.2, -z, z, PALE)
  kit.box(-x + 3, x - 3, 3.2, H - 2.8, -z + 4, z - 4, BLUE)
  kit.box(-x, x, H - 2.8, H, -z, z, PALE)
  kit.box(-x - 0.2, x + 0.2, H - 0.25, H + 0.1, -z - 0.2, z + 0.2, 0xe2dac9)
  for (const s of [-1, 1]) {
    const face = s * (z - 4)
    for (let a = -x + 3; a <= x - 3; a += 2.4) kit.box(a - 0.05, a + 0.05, 3.2, H - 2.8, face - 0.1, face + 0.1, 0x35505f)
    for (const y of [5.6, 8]) if (y < H - 3) kit.box(-x + 3, x - 3, y, y + 0.1, face - 0.1, face + 0.1, 0x35505f)
    // Painel cego de ripas, em uma ponta de cada fachada, e os pilares.
    const from = s > 0 ? -x : x - 14
    kit.box(from, from + 14, 3.2, H - 2.8, Math.min(face, s * z), Math.max(face, s * z), PALE)
    for (let a = from + 1; a < from + 13; a += 0.55) kit.box(a, a + 0.22, 4, H - 3.4, s * z - 0.14, s * z + 0.14, 0xa39a87)
    for (let a = -x + 1; a <= x; a += (L - 2) / 4) kit.box(a - 0.6, a + 0.6, 3.2, H - 2.8, s * z - 0.7, s * z + 0.7, PALE)
    kit.box(-x * 0.5, x * 0.7, 0.4, 2.8, s * z - 0.08, s * z + 0.08, GLASS)
  }
  return kit.mesh()
}

/** Beiramar Shopping: volumes cegos de pastilha creme, a faixa de tijolo com a janela corrida e as caixas de vidro escuro. */
export function mall(L: number, W: number, H: number): THREE.Mesh {
  const kit = new Kit(), x = L / 2, z = W / 2
  kit.box(-x, x, 0, H - 5, -z, z, CREAM)
  kit.box(-x * 0.7, x * 0.55, H - 5, H, -z * 0.7, z * 0.7, CREAM)
  for (const s of [-1, 1]) {
    const flat = (a: number, b: number, y0: number, y1: number, o: number, color: number) => kit.box(a, b, y0, y1, Math.min(s * z, s * (z + o)), Math.max(s * z, s * (z + o)), color)
    // Térreo recuado e escuro, com entrada.
    flat(-x * 0.55, x * 0.35, 0.2, 4.4, 0.1, 0x2b2a2c)
    flat(-x * 0.6, x * 0.4, 5, 7.2, 1.3, BRICK)
    flat(-x * 0.6, x * 0.4, 7.2, 9.4, 1.1, GLASS)
    flat(-x * 0.6, x * 0.4, 9.4, H - 4, 1.5, BRICK)
    // Caixa de vidro que sobe acima do resto, com a moldura creme.
    flat(x * 0.5, x * 0.86, 4.6, H - 0.8, 2.2, 0xd9ccae)
    flat(x * 0.53, x * 0.83, 6, H - 2, 2.35, GLASS)
    for (let i = 1; i < 6; i++) { const a = x * (0.53 + 0.05 * i); flat(a - 0.06, a + 0.06, 6, H - 2, 2.45, 0x55636b) }
    for (let y = 8; y < H - 2; y += 2) flat(x * 0.53, x * 0.83, y, y + 0.12, 2.45, 0x55636b)
    for (const a of [-x, -x * 0.8]) flat(a, a + 3, 0, H - 4.4, 1.2, 0xd9ccae)
  }
  for (const s of [-1, 1]) {
    kit.box(Math.min(s * x, s * (x + 0.9)), Math.max(s * x, s * (x + 0.9)), 5, H - 4.2, -z * 0.5, z * 0.5, BRICK)
    kit.box(Math.min(s * x, s * (x + 1)), Math.max(s * x, s * (x + 1)), 7.2, 9.2, -z * 0.45, z * 0.45, GLASS)
  }
  return kit.mesh()
}

/** Villa Romana: dois andares claros de garagem, o corpo ocre com janelas miúdas em fila e, na ponta da avenida, a quina de vidro azul. */
export function villa(L: number, W: number, H: number): THREE.Mesh {
  const kit = new Kit(), x = L / 2, z = W / 2, OCHRE = 0xc98f5a, LIGHT = 0xe6dfd0
  kit.box(-x, x, 0, 7.4, -z, z, LIGHT)
  kit.box(-x + 0.6, x - 26, 7.4, H, -z + 0.4, z - 0.4, OCHRE)
  kit.box(-x + 0.3, x - 25.7, H - 0.5, H + 0.3, -z + 0.1, z - 0.1, LIGHT)
  for (const s of [-1, 1]) {
    const flat = (a: number, b: number, y0: number, y1: number, o: number, color: number, base = z) => kit.box(a, b, y0, y1, Math.min(s * base, s * (base + o)), Math.max(s * base, s * (base + o)), color)
    // Térreo: vãos escuros de garagem e vitrines, um a cada 9 m.
    for (let a = -x + 5; a < x - 8; a += 9) { flat(a, a + 6, 0.3, 3, 0.05, 0x33363a); flat(a, a + 6, 4.4, 5.8, 0.05, GLASS) }
    flat(-x, x, 3.4, 3.8, 0.25, PALE)
    // Fileiras de janelas do corpo ocre, e a faixa inclinada clara que corta a fachada.
    for (const y of [9.4, 13, 16.4]) if (y < H - 2.5) for (let a = -x + 6; a < x - 32; a += 6.5) flat(a, a + 3, y, y + 1.1, 0.06, GLASS, z - 0.4)
    prism(kit, [[-x * 0.2, 7.4], [-x * 0.2 + 2.4, 7.4], [x * 0.12 + 2.4, H], [x * 0.12, H]], Math.min(s * (z - 0.4), s * (z - 0.1)), Math.max(s * (z - 0.4), s * (z - 0.1)), LIGHT)
  }
  // Quina de vidro, arredondada em oito faces.
  const r = Math.min(z - 1, 24)
  kit.add(new THREE.CylinderGeometry(r, r, H + 1.5, 24).translate(x - r - 1, (H + 1.5) / 2, 0), 0x41668a)
  for (const y of [4, 7.6, 11.2, 14.8, 18.4]) if (y < H) kit.add(new THREE.CylinderGeometry(r + 0.08, r + 0.08, 0.22, 24, 1, true).translate(x - r - 1, y, 0), 0x9fb4c4)
  kit.add(new THREE.CylinderGeometry(r + 0.5, r + 0.5, 0.7, 24).translate(x - r - 1, H + 1.7, 0), LIGHT)
  return kit.mesh()
}

/** CIC: a torre-d'água cor de ouro na beira da rua e, em cima do prédio, a caixa de concreto da caixa cênica do teatro. */
export function culture(at: [number, number], ground: number): THREE.Mesh {
  const kit = new Kit(), GOLD = 0xd0a45c, high = 27
  kit.add(new THREE.CylinderGeometry(1.9, 1.9, high, 20).translate(0, high / 2, 0), GOLD)
  for (let y = 1.4; y < high; y += 1.4) kit.add(new THREE.CylinderGeometry(1.93, 1.93, 0.07, 20, 1, true).translate(0, y, 0), 0xa77f42)
  kit.add(new THREE.SphereGeometry(1.9, 20, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.4, 1).translate(0, high, 0), GOLD)
  // Escada de marinheiro.
  for (const s of [-0.25, 0.25]) kit.box(-2.15, -2.05, 1, high, s - 0.04, s + 0.04, 0xb3542f)
  for (let y = 1.4; y < high; y += 0.7) kit.box(-2.14, -2.06, y, y + 0.05, -0.25, 0.25, 0xb3542f)
  const turn = new THREE.Matrix4().makeRotationY(0.248).setPosition(2385 - at[0], 0, -(2455 - at[1]))
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: number) => kit.add(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), color, turn)
  box(28, 17, 21, 0, 0, 0, 0x9a9992)
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) box(0.5, 9, 0.3, -12 + i * 4.8, 5, s * 10.6, 0x86857e)
  // Friso vazado no alto.
  for (const s of [-1, 1]) for (let i = 0; i < 18; i++) for (const y of [14.4, 15.7]) box(0.9, 0.7, 0.12, -13 + i * 1.53, y, s * 10.56, 0x6f6e68)
  const mesh = kit.mesh()
  mesh.position.set(at[0], 0.09 + ground, -at[1])
  return mesh
}
