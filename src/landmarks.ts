import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Building, Point } from './types.ts'

// Versões aproximadas, a conferir com fotos: proporções, cores e número de vãos.
const PAINT = { market: 0xeeb23e, customs: 0xe9cf98, trim: 0xf7f1e4, tile: 0xb5613f, wood: 0x2f5a4a, dark: 0x2b2a2c, stone: 0xa79c8d, floor: 0xb9a892, church: 0xf1e7d0, palace: 0xe7a3a0, slate: 0x8d8780, marketTile: 0x94553f, cloth: 0xefe9dc, theatre: 0xe6b98a }

/** Junta peças coloridas em uma malha só. */
class Kit {
  private parts: THREE.BufferGeometry[] = []

  add(geometry: THREE.BufferGeometry, color: number, matrix?: THREE.Matrix4) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry
    g.deleteAttribute('uv')
    if (matrix) g.applyMatrix4(matrix)
    const c = new THREE.Color(color), n = g.getAttribute('position').count
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3))
    this.parts.push(g)
  }

  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: number) {
    this.add(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), color)
  }

  /** Telhado de quatro águas. */
  hip(x0: number, x1: number, z0: number, z1: number, y: number, rise: number, color = PAINT.tile) {
    const long = x1 - x0 >= z1 - z0, half = Math.min(x1 - x0, z1 - z0) / 2, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2
    const a: P3 = long ? [x0 + half, y + rise, cz] : [cx, y + rise, z0 + half]
    const b: P3 = long ? [x1 - half, y + rise, cz] : [cx, y + rise, z1 - half]
    const [p, q, r, s]: P3[] = [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]]
    const faces: P3[][] = long
      ? [[p, q, b], [p, b, a], [q, r, b], [r, s, a], [r, a, b], [s, p, a]]
      : [[p, q, b], [q, r, a], [q, a, b], [r, s, a], [s, p, b], [s, b, a]]
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(faces.flat(2), 3))
    g.computeVertexNormals()
    this.add(g, color)
  }

  mesh(): THREE.Mesh {
    const mesh = new THREE.Mesh(mergeGeometries(this.parts), new THREE.MeshLambertMaterial({ vertexColors: true }))
    mesh.castShadow = mesh.receiveShadow = true
    return mesh
  }
}
type P3 = [number, number, number]

const arch = (w: number, h: number) => {
  const r = w / 2, s = new THREE.Shape()
  s.moveTo(-r, 0); s.lineTo(r, 0); s.lineTo(r, h - r); s.absarc(0, h - r, r, 0, Math.PI, false); s.lineTo(-r, 0)
  return s
}
const slab = (shape: THREE.Shape, depth: number) => new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 5 })

/** Vão em arco aplicado à parede: moldura, folha e bandeira. */
function opening(kit: Kit, at: THREE.Matrix4, w: number, h: number, base: number, color: number) {
  const up = at.clone().multiply(new THREE.Matrix4().makeTranslation(0, base, 0))
  kit.add(slab(arch(w + 0.5, h + 0.25), 0.16), PAINT.trim, up)
  kit.add(slab(arch(w, h), 0.2), color, up)
  const leaf = up.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.2))
  const rise = h - w / 2
  kit.add(new THREE.BoxGeometry(w, 0.12, 0.08).translate(0, rise, 0.02), PAINT.trim, leaf)
  kit.add(new THREE.BoxGeometry(0.08, h - 0.1, 0.06).translate(0, h / 2, 0.02), PAINT.trim, leaf)
}

/** Matriz que põe +z para fora da parede que vai de a até b (planta em x, z). */
function facing(ax: number, az: number, bx: number, bz: number, along: number): THREE.Matrix4 {
  const length = Math.hypot(bx - ax, bz - az), t = along / length
  return new THREE.Matrix4().makeRotationY(-Math.atan2(bz - az, bx - ax))
    .setPosition(ax + (bx - ax) * t, 0, az + (bz - az) * t)
}

/** Fileira de vãos igualmente espaçados; skip deixa livre uma faixa no meio. */
function row(kit: Kit, wall: [number, number, number, number], step: number, w: number, h: number, base: number, color: number, skip = 0) {
  const length = Math.hypot(wall[2] - wall[0], wall[3] - wall[1]), n = Math.max(1, Math.floor(length / step))
  for (let i = 0; i < n; i++) {
    const along = (length * (i + 0.5)) / n
    if (Math.abs(along - length / 2) < skip) continue
    opening(kit, facing(...wall, along), w, h, base, color)
  }
}

/** Corpo retangular com embasamento, cornija, platibanda e telhado recuado. */
function block(kit: Kit, x0: number, x1: number, z0: number, z1: number, h: number, color: number, roof = 2, tile = PAINT.tile) {
  kit.box(x0, x1, 0, h, z0, z1, color)
  kit.box(x0 - 0.1, x1 + 0.1, 0, 0.6, z0 - 0.1, z1 + 0.1, PAINT.stone)
  kit.box(x0 - 0.3, x1 + 0.3, h - 1.25, h - 0.95, z0 - 0.3, z1 + 0.3, PAINT.trim)
  kit.box(x0 - 0.15, x1 + 0.15, h - 0.15, h + 0.12, z0 - 0.15, z1 + 0.15, PAINT.trim)
  if (roof) kit.hip(x0 + 0.5, x1 - 0.5, z0 + 0.5, z1 - 0.5, h + 0.1, roof, tile)
}

/** L = lado maior, W = lado menor; centro na origem. */
function market(L: number, W: number, H: number): THREE.Mesh {
  const kit = new Kit(), c = PAINT.market, tile = PAINT.marketTile, x = L / 2, z = W / 2
  const court = 8.4, gate = 4.2, end = x - 9.5
  const h = H - 0.6
  for (const s of [-1, 1]) {
    const [z0, z1] = s < 0 ? [-z, -court] : [court, z]
    block(kit, -x, x, z0, z1, h, c, 3, tile)
    // Lanternim: um segundo telhado, mais alto e estreito, ao longo de cada ala.
    const mid = (z0 + z1) / 2, ridge = (z1 - z0) * 0.2
    kit.box(-x + 5.5, x - 5.5, h + 1.2, h + 2.9, mid - ridge, mid + ridge, PAINT.trim)
    kit.hip(-x + 4.9, x - 4.9, mid - ridge - 0.6, mid + ridge + 0.6, h + 2.9, 1.5, tile)
    // Fachada da rua e fachada voltada para o vão central.
    const out: [number, number, number, number] = s > 0 ? [-x + 1, z, x - 1, z] : [x - 1, -z, -x + 1, -z]
    const inn: [number, number, number, number] = s > 0 ? [end, court, -end, court] : [-end, -court, end, -court]
    row(kit, out, 4.4, 2.2, 4.4, 0, PAINT.wood)
    row(kit, inn, 4.4, 2.2, 4.2, 0, PAINT.dark)
    for (const e of [-1, 1]) {
      // Fechamento das pontas, deixando o portão aberto.
      const [x0, x1] = e < 0 ? [-x, -end] : [end, x]
      const [g0, g1] = s < 0 ? [-court - 0.2, -gate] : [gate, court + 0.2]
      kit.box(x0, x1, 0, h, g0, g1, c)
      const side: [number, number, number, number] = (e > 0) === (s > 0) ? [e * x, s * (z - 1), e * x, s * 11.4] : [e * x, s * 11.4, e * x, s * (z - 1)]
      row(kit, side, 4.2, 2.2, 4.4, 0, PAINT.wood)
      // Torreões ao lado dos portões.
      const tx = e * (x - 2.2), tz = s * 8.5, top = h + 3.2
      kit.box(tx - 2.5, tx + 2.5, h - 1, top, tz - 2.5, tz + 2.5, c)
      kit.box(e > 0 ? x : -x - 0.3, e > 0 ? x + 0.3 : -x, 0, h, tz - 2.5, tz + 2.5, c)
      for (const y of [h - 1.1, top - 0.1]) kit.box(tx - 2.8, tx + 2.8, y, y + 0.35, tz - 2.8, tz + 2.8, PAINT.trim)
      kit.hip(tx - 2.7, tx + 2.7, tz - 2.7, tz + 2.7, top + 0.25, 2.2, tile)
      const faceX = new THREE.Matrix4().makeRotationY((e * Math.PI) / 2)
      opening(kit, faceX.clone().setPosition(e * (x + 0.3), 0, tz), 2.2, 4.4, 0, PAINT.wood)
      opening(kit, faceX.clone().setPosition(tx + e * 2.5, 0, tz), 1.2, 1.9, h + 0.7, PAINT.dark)
    }
  }
  for (const e of [-1, 1]) {
    const [x0, x1] = e < 0 ? [-x, -end] : [end, x]
    // Portão em arco: a passagem é real, por isso a verga é recortada.
    const lintel = new THREE.Shape()
    lintel.moveTo(-gate, 0); lintel.lineTo(-gate, h); lintel.lineTo(gate, h); lintel.lineTo(gate, 0)
    lintel.lineTo(gate - 0.3, 0); lintel.lineTo(gate - 0.3, 3.2)
    lintel.absellipse(0, 3.2, gate - 0.3, 2.3, 0, Math.PI, false, 0)
    lintel.lineTo(-gate + 0.3, 0)
    kit.add(slab(lintel, x1 - x0).rotateY(Math.PI / 2).translate(x0, 0, 0), c)
    kit.box(x0 - 0.3, x1 + 0.3, h - 1.25, h - 0.95, -court, court, PAINT.trim)
    kit.hip(x0 - 0.2, x1 + 0.2, -court, court, h, 2.8, tile)
  }
  kit.box(-end, end, 0, 0.12, -court, court, PAINT.floor)
  // Mesas do vão central.
  for (let i = -4; i <= 4; i++) for (const s of [-1, 1]) {
    const px = i * 5.6, pz = s * 5
    kit.add(new THREE.CylinderGeometry(0.6, 0.6, 0.06, 10).translate(px, 0.86, pz), PAINT.trim)
    kit.add(new THREE.CylinderGeometry(0.05, 0.05, 0.8, 5).translate(px, 0.45, pz), PAINT.dark)
  }
  const mesh = kit.mesh()
  mesh.add(canopy(end, court, h))
  return mesh
}

/** Cobertura clara do vão central, em oito panos. Não faz sombra: o tecido deixa passar a luz. */
function canopy(end: number, court: number, h: number): THREE.Mesh {
  const kit = new Kit(), bays = 8, step = (end * 2) / bays, low = h + 0.5, high = h + 2.3
  const cloth = new THREE.Shape()
  cloth.moveTo(-court, low); cloth.lineTo(0, high); cloth.lineTo(court, low)
  cloth.lineTo(court, low + 0.12); cloth.lineTo(0, high + 0.12); cloth.lineTo(-court, low + 0.12)
  const bow = new THREE.Shape()
  bow.moveTo(-court, low - 0.2); bow.lineTo(0, high - 0.2); bow.lineTo(court, low - 0.2)
  bow.lineTo(court, low + 0.2); bow.lineTo(0, high + 0.2); bow.lineTo(-court, low + 0.2)
  for (let i = 0; i <= bays; i++) {
    const at = -end + i * step
    if (i < bays) kit.add(slab(cloth, step - 0.3).rotateY(Math.PI / 2).translate(at + 0.15, 0, 0), PAINT.cloth)
    kit.add(slab(bow, 0.2).rotateY(Math.PI / 2).translate(at - 0.1, 0, 0), PAINT.slate)
    for (const s of [-1, 1]) kit.box(at - 0.08, at + 0.08, h - 0.3, low, s * court - 0.08, s * court + 0.08, PAINT.slate)
  }
  const mesh = kit.mesh()
  mesh.castShadow = mesh.receiveShadow = false
  // Visto de baixo, o tecido continua claro.
  mesh.material = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x8f8a80 })
  return mesh
}

function customs(L: number, W: number, H: number): THREE.Mesh {
  const kit = new Kit(), c = PAINT.customs, x = L / 2, z = W / 2, mid = L * 0.17
  const low = 6.4
  block(kit, -x, -mid, -z, z, low, c, 2.6)
  block(kit, mid, x, -z, z, low, c, 2.6)
  // Sobrado central, um pouco à frente dos armazéns.
  block(kit, -mid, mid, -z - 0.35, z + 0.35, H, c, 2.6)
  kit.box(-mid - 0.15, mid + 0.15, H / 2 - 0.15, H / 2 + 0.15, -z - 0.5, z + 0.5, PAINT.trim)
  // Frontões nas duas frentes; atrás deles o telhado é de quatro águas, como nos armazéns.
  const gable = (w: number, rise: number) => {
    const s = new THREE.Shape()
    s.moveTo(-w, 0); s.lineTo(w, 0); s.lineTo(0, rise); s.lineTo(-w, 0)
    return s
  }
  const deep = z + 0.55
  for (const s of [-1, 1]) {
    const turn = new THREE.Matrix4().makeRotationY(s > 0 ? 0 : Math.PI).setPosition(0, H + 0.1, s * (deep - 0.3))
    kit.add(slab(gable(mid + 0.3, 2.7), 0.3), PAINT.trim, turn)
    kit.add(slab(gable(mid - 1.1, 2), 0.37).translate(0, 0.3, 0), c, turn)
    kit.add(new THREE.CylinderGeometry(0.5, 0.5, 0.1, 18).rotateX(Math.PI / 2).translate(0, 1.1, 0.4), PAINT.trim, turn)
    const front: [number, number, number, number] = s > 0 ? [-mid + 1, z + 0.35, mid - 1, z + 0.35] : [mid - 1, -z - 0.35, -mid + 1, -z - 0.35]
    row(kit, front, 3, 1.7, 3.7, 0, PAINT.wood)
    row(kit, front, 3, 1.4, 2.6, H / 2 + 0.6, PAINT.dark)
    for (const px of [-mid + 0.4, mid - 0.4]) kit.box(px - 0.4, px + 0.4, 0, H - 1, s > 0 ? z : -z - 0.6, s > 0 ? z + 0.6 : -z, PAINT.trim)
    for (const e of [-1, 1]) {
      const [a, b] = e < 0 ? [-x + 0.8, -mid - 0.8] : [mid + 0.8, x - 0.8]
      row(kit, s > 0 ? [a, z, b, z] : [b, -z, a, -z], 3.8, 1.9, 3.7, 0, PAINT.wood)
    }
  }
  row(kit, [x, z - 1, x, -z + 1], 3.8, 1.9, 3.7, 0, PAINT.wood)
  row(kit, [-x, -z + 1, -x, z - 1], 3.8, 1.9, 3.7, 0, PAINT.wood)
  return kit.mesh()
}

/** Peças comuns às fachadas com frente em z = 0 e corpo para trás (-z). */
const front = (w: number, inset: number, z = 0): [number, number, number, number] => [-w / 2 + inset, z, w / 2 - inset, z]

/** Catedral: nave e transepto em cruz, anexos dos fundos, alpendre com colunas e frontão, e as duas torres de 1922. */
function cathedral(W: number, D: number, H: number): THREE.Mesh {
  const kit = new Kit(), c = PAINT.church, x = W / 2, t = 6, face = -2.4
  kit.box(-x + 1, x - 1, 0, H, -D, face - 0.5, c)
  kit.box(-x + 0.6, x - 0.6, H - 0.2, H + 0.3, -D, face, PAINT.trim)
  // Telhado de duas águas ao longo da nave.
  const roof = new THREE.Shape()
  roof.moveTo(-x + 0.4, 0); roof.lineTo(x - 0.4, 0); roof.lineTo(0, 5); roof.lineTo(-x + 0.4, 0)
  kit.add(slab(roof, D - 6).translate(0, H + 0.3, -D), PAINT.tile)
  // Transepto: os braços saem da nave e o telhado cruza na mesma altura.
  const [arm, near, far] = [16.9, 14.1, 27.3], half = (far - near) / 2
  kit.box(-arm, arm, 0, H, -far, -near, c)
  kit.box(-arm - 0.3, arm + 0.3, H - 0.2, H + 0.3, -far - 0.3, -near + 0.3, PAINT.trim)
  const cross = new THREE.Shape()
  cross.moveTo(-half - 0.3, 0); cross.lineTo(half + 0.3, 0); cross.lineTo(0, 5); cross.lineTo(-half - 0.3, 0)
  const across = (from: number, depth: number, color: number) =>
    kit.add(slab(cross, depth).rotateY(Math.PI / 2).translate(from, H + 0.3, -(near + far) / 2), color)
  across(-arm + 0.2, arm * 2 - 0.4, PAINT.tile)
  for (const s of [-1, 1]) {
    across(s > 0 ? arm - 0.2 : -arm - 0.1, 0.3, PAINT.trim)
    row(kit, s > 0 ? [arm, -near - 1, arm, -far + 1] : [-arm, -far + 1, -arm, -near - 1], 4, 1.7, 4, 5, PAINT.dark)
  }
  // Anexos dos fundos e do lado leste, pelo contorno do mapa.
  block(kit, -4.5, 13.9, -53.5, -D, 8.5, c, 3)
  block(kit, 10.5, 21.2, -36.6, -27.4, 7, c, 2.4)
  kit.box(10.5, 13.9, 0, 6.5, -D - 0.1, -36.5, c)
  row(kit, [13.9, -41.5, 13.9, -52.8], 3.6, 1.4, 3, 2.5, PAINT.dark)
  row(kit, [-4.5, -52.8, -4.5, -D - 0.8], 3.6, 1.4, 3, 2.5, PAINT.dark)
  row(kit, [21.2, -28, 21.2, -36], 3.6, 1.4, 3, 1.5, PAINT.dark)
  // Corpo da fachada entre as torres, com frontão.
  kit.box(-x + t, x - t, 0, H + 1.2, face - 1, face, c)
  const gable = (w: number, rise: number) => {
    const s = new THREE.Shape()
    s.moveTo(-w, 0); s.lineTo(w, 0); s.lineTo(0, rise); s.lineTo(-w, 0)
    return s
  }
  kit.add(slab(gable(x - t + 0.3, 3.6), 1.3).translate(0, H + 1.2, face - 1.1), PAINT.trim)
  kit.add(slab(gable(x - t - 0.7, 2.7), 1.4).translate(0, H + 1.5, face - 1.1), c)
  kit.box(-0.14, 0.14, H + 4.6, H + 7, face - 0.6, face - 0.3, PAINT.slate)
  kit.box(-0.7, 0.7, H + 5.9, H + 6.2, face - 0.6, face - 0.3, PAINT.slate)
  row(kit, front(W - t * 2, 0.6, face), 3.4, 1.6, 3.4, H - 4.6, PAINT.dark)
  // Alpendre.
  const pw = x - t + 0.4
  kit.box(-pw, pw, 0, 0.18, face, 0, PAINT.stone)
  kit.box(-pw, pw, 5.3, 6.1, face, 0, PAINT.trim)
  kit.add(slab(gable(pw, 1.9), 2.4).translate(0, 6.1, face), PAINT.trim)
  for (let i = 0; i < 4; i++) {
    const px = -pw + 0.6 + ((pw * 2 - 1.2) * i) / 3
    kit.add(new THREE.CylinderGeometry(0.33, 0.4, 4.9, 12).translate(px, 2.75, -0.55), PAINT.trim)
    kit.box(px - 0.5, px + 0.5, 5.05, 5.35, -1.05, -0.05, PAINT.trim)
  }
  opening(kit, new THREE.Matrix4().setPosition(0, 0, face), 2.6, 4.4, 0.18, PAINT.wood)
  for (const s of [-1, 1]) {
    const tx = s * (x - t / 2), z0 = face - t, r = t / 2, top = 22
    kit.box(tx - r, tx + r, 0, top, z0, face, c)
    for (const y of [H - 0.4, 15.6, top - 0.3]) kit.box(tx - r - 0.3, tx + r + 0.3, y, y + 0.5, z0 - 0.3, face + 0.3, PAINT.trim)
    for (const e of [-1, 1]) kit.box(tx + e * (r - 0.35) - 0.35, tx + e * (r - 0.35) + 0.35, 0, top, face, face + 0.18, PAINT.trim)
    const mid = face - r
    for (const [turn, dx, dz] of [[0, 0, r], [Math.PI, 0, -r], [Math.PI / 2, r, 0], [-Math.PI / 2, -r, 0]]) {
      const at = new THREE.Matrix4().makeRotationY(turn).setPosition(tx + dx, 0, mid + dz)
      opening(kit, at, 1.9, 3.8, 16.9, PAINT.dark)
      kit.add(new THREE.CylinderGeometry(0.95, 0.95, 0.2, 20).rotateX(Math.PI / 2).translate(0, 13.6, 0.1), PAINT.trim, at)
      kit.add(new THREE.CylinderGeometry(0.78, 0.78, 0.26, 20).rotateX(Math.PI / 2).translate(0, 13.6, 0.1), 0x3a4148, at)
    }
    opening(kit, new THREE.Matrix4().setPosition(tx, 0, face), 1.5, 3.2, 1.2, PAINT.dark)
    opening(kit, new THREE.Matrix4().setPosition(tx, 0, face), 1.5, 3, 7, PAINT.dark)
    // Cúpula, lanterna e cruz.
    kit.add(new THREE.SphereGeometry(r * 0.92, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.05, 1).translate(tx, top + 0.2, mid), PAINT.slate)
    kit.add(new THREE.CylinderGeometry(0.5, 0.6, 1.3, 8).translate(tx, top + 3.4, mid), PAINT.trim)
    kit.add(new THREE.ConeGeometry(0.7, 1, 8).translate(tx, top + 4.5, mid), PAINT.slate)
    kit.box(tx - 0.07, tx + 0.07, top + 4.9, top + 6.6, mid - 0.07, mid + 0.07, PAINT.slate)
    kit.box(tx - 0.45, tx + 0.45, top + 5.9, top + 6.05, mid - 0.07, mid + 0.07, PAINT.slate)
  }
  for (const s of [-1, 1]) row(kit, s > 0 ? [x - 1, face - t - 1, x - 1, -D + 1] : [-x + 1, -D + 1, -x + 1, face - t - 1], 5.2, 1.7, 4, 5, PAINT.dark)
  return kit.mesh()
}

/** Palácio: corpo quase quadrado com um telhado só, claraboia no alto e duas alas nos cantos dos fundos. */
function palace(W: number, D: number, H: number): THREE.Mesh {
  const kit = new Kit(), c = PAINT.palace, x = W / 2, half = H * 0.5, low = H - 1.2
  // Alas pelo contorno do mapa: x0, x1, frente e fundos.
  const wings = [[-x - 8.5, -x + 1, -17.6, -30], [x - 2, x + 8.6, -17.5, -28.9]]
  block(kit, -x, x, -D, 0, H, c, 4.6)
  kit.box(-x - 0.12, x + 0.12, half - 0.15, half + 0.15, -D - 0.12, 0.12, PAINT.trim)
  const walls: [number, number, number, number][] = [front(W, 0.8), [x, -0.8, x, -17], [-x, -17, -x, -0.8], [x - 2.8, -D, -x + 1.8, -D]]
  for (const [x0, x1, z1, z0] of wings) {
    block(kit, x0, x1, z0, z1, low, c, 2.6)
    kit.box(x0 - 0.12, x1 + 0.12, half - 0.15, half + 0.15, z0 - 0.12, z1 + 0.12, PAINT.trim)
    walls.push([x1 - 0.8, z0, x0 + 0.8, z0], x0 < 0 ? [x0, z0 + 0.8, x0, z1 - 0.8] : [x1, z1 - 0.8, x1, z0 + 0.8])
    walls.push(x0 < 0 ? [x0 + 0.8, z1, -x - 0.6, z1] : [x + 0.6, z1, x1 - 0.8, z1])
  }
  for (const wall of walls) {
    row(kit, wall, 3, 1.5, 3.6, 0.6, PAINT.dark)
    row(kit, wall, 3, 1.4, 2.8, half + 0.5, PAINT.dark)
  }
  // Claraboia oval no encontro das águas.
  const oval = (r: number, y: number, tall: number, color: number) =>
    kit.add(new THREE.CylinderGeometry(r, r, tall, 20).scale(1.5, 1, 1).translate(0, y, -D / 2), color)
  oval(1.5, H + 4.4, 1.2, PAINT.trim)
  kit.add(new THREE.SphereGeometry(1.45, 18, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.5, 0.6, 1).translate(0, H + 5, -D / 2), 0x4a4c50)
  opening(kit, new THREE.Matrix4().setPosition(0, 0, 0.12), 2.4, 4.2, 0, PAINT.wood)
  // Sacada central e pilastras.
  kit.box(-3.4, 3.4, half + 0.1, half + 0.4, 0, 1.1, PAINT.trim)
  for (let i = 0; i <= 14; i++) kit.box(-3.35 + i * 0.47, -3.23 + i * 0.47, half + 0.4, half + 1.2, 0.92, 1.04, PAINT.trim)
  kit.box(-3.4, 3.4, half + 1.2, half + 1.35, 0.85, 1.1, PAINT.trim)
  for (const px of [-x + 0.4, -4.6, 4.6, x - 0.4]) kit.box(px - 0.35, px + 0.35, 0.6, H - 1.2, 0, 0.2, PAINT.trim)
  // Vasos sobre a platibanda.
  for (let i = 0; i <= 6; i++) {
    const px = -x + 0.5 + ((W - 1) * i) / 6
    kit.box(px - 0.3, px + 0.3, H + 0.1, H + 0.6, -0.6, 0, PAINT.trim)
    kit.add(new THREE.SphereGeometry(0.34, 8, 6).scale(1, 1.25, 1).translate(px, H + 1, -0.3), PAINT.trim)
  }
  return kit.mesh()
}

/** Marcos de contorno irregular: a frente (a para b no mapa) e a profundidade do corpo principal. */
const FRONTED: Record<string, { a: Point; b: Point; depth: number; build: (W: number, D: number, H: number) => THREE.Mesh }> = {
  'Catedral Metropolitana': { a: [47.1, 377.3], b: [68.5, 367.7], depth: 40.7, build: cathedral },
  'Palácio Cruz e Sousa': { a: [-7.1, 321.7], b: [8, 344.9], depth: 24, build: palace },
}

function fronted(b: Building): THREE.Mesh {
  const { a, b: end, depth, build } = FRONTED[b.n!]
  const mesh = build(Math.hypot(end[0] - a[0], end[1] - a[1]), depth, b.h)
  mesh.position.set((a[0] + end[0]) / 2, 0.09, -(a[1] + end[1]) / 2)
  mesh.rotation.y = Math.atan2(end[1] - a[1], end[0] - a[0])
  return mesh
}

/** A Velha Figueira: tronco grosso, galhos quase horizontais escorados e copa larga. */
export function figTree(at: Point): THREE.Group {
  const kit = new Kit(), leaf = new Kit(), bark = 0x776453, reach = 12.5
  const limb = (from: THREE.Vector3, to: THREE.Vector3, r0: number, r1: number, color: number) => {
    const d = new THREE.Vector3().subVectors(to, from), g = new THREE.CylinderGeometry(r1, r0, d.length(), 7)
    const m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()))
    kit.add(g, color, m.setPosition(from.clone().add(to).multiplyScalar(0.5)))
  }
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05
    limb(new THREE.Vector3(Math.cos(a) * 1.25, 0, Math.sin(a) * 1.25), new THREE.Vector3(Math.cos(a) * 0.45, 3.4, Math.sin(a) * 0.45), 0.55, 0.6, bark)
  }
  for (let i = 0; i < 9; i++) {
    const a = i * 0.698 + 0.2, far = reach * (0.78 + 0.2 * Math.sin(i * 2.3)), x = Math.cos(a), z = Math.sin(a)
    const knee = new THREE.Vector3(x * far * 0.45, 4.6, z * far * 0.45), tip = new THREE.Vector3(x * far, 5.2, z * far)
    limb(new THREE.Vector3(x * 0.4, 3, z * 0.4), knee, 0.48, 0.32, bark)
    limb(knee, tip, 0.32, 0.12, bark)
    limb(new THREE.Vector3(x * far * 0.72, 0, z * far * 0.72), new THREE.Vector3(x * far * 0.72, 4.8, z * far * 0.72), 0.11, 0.11, 0x9a7a55)
    for (const [k, r, y] of [[1, 3, 6.1], [0.62, 3.4, 7.2]]) {
      const g = new THREE.IcosahedronGeometry(r, 1).scale(1.15, 0.62, 1.15).translate(x * far * k, y + (i % 3) * 0.25, z * far * k)
      leaf.add(g, [0x5c8a45, 0x6b9a4c, 0x527d40][(i + (k < 1 ? 1 : 0)) % 3])
    }
  }
  leaf.add(new THREE.IcosahedronGeometry(4.6, 1).scale(1.2, 0.6, 1.2).translate(0, 8.4, 0), 0x6b9a4c)
  // Banco circular em volta do tronco.
  kit.add(new THREE.TorusGeometry(3, 0.28, 5, 24).rotateX(Math.PI / 2).scale(1, 0.5, 1).translate(0, 0.5, 0), 0x8a5a3c)
  for (let i = 0; i < 8; i++) kit.add(new THREE.BoxGeometry(0.25, 0.45, 0.25).translate(Math.cos(i * 0.785) * 3, 0.22, Math.sin(i * 0.785) * 3), PAINT.stone)
  const group = new THREE.Group()
  group.add(kit.mesh(), leaf.mesh())
  group.position.set(at[0], 0.05, -at[1])
  return group
}

/** Teatro Álvaro de Carvalho: dois pavimentos e frontão. Falta conferir qual é a frente: as duas pontas são iguais. */
function theatre(L: number, W: number, H: number): THREE.Mesh {
  const kit = new Kit(), c = PAINT.theatre, x = L / 2, z = W / 2, half = H * 0.5
  block(kit, -x, x, -z, z, H, c, 3)
  kit.box(-x - 0.12, x + 0.12, half - 0.15, half + 0.15, -z - 0.12, z + 0.12, PAINT.trim)
  const gable = (w: number, rise: number) => {
    const s = new THREE.Shape()
    s.moveTo(-w, 0); s.lineTo(w, 0); s.lineTo(0, rise); s.lineTo(-w, 0)
    return s
  }
  const walls: [number, number, number, number][] = [[x, z - 1, x, -z + 1], [-x, -z + 1, -x, z - 1]]
  walls.forEach((wall, i) => {
    const e = i ? -1 : 1
    row(kit, wall, 3, 1.7, 3.8, 0.2, PAINT.wood)
    row(kit, wall, 3, 1.5, 3, half + 0.6, PAINT.dark)
    const turn = new THREE.Matrix4().makeRotationY((e * Math.PI) / 2).setPosition(e * (x - 0.8), H + 0.1, 0)
    kit.add(slab(gable(z + 0.2, 3.2), 1), PAINT.trim, turn)
    kit.add(slab(gable(z - 1, 2.4), 1.1).translate(0, 0.3, 0), c, turn)
    for (const pz of [-z + 0.4, z - 0.4]) kit.box(e > 0 ? x : -x - 0.2, e > 0 ? x + 0.2 : -x, 0.6, H - 1.2, pz - 0.35, pz + 0.35, PAINT.trim)
  })
  for (const wall of [[-x + 1, z, x - 1, z], [x - 1, -z, -x + 1, -z]] as [number, number, number, number][]) {
    row(kit, wall, 4, 1.4, 3, 1, PAINT.dark)
    row(kit, wall, 4, 1.4, 2.8, half + 0.6, PAINT.dark)
  }
  return kit.mesh()
}

const MODELS: Record<string, (L: number, W: number, H: number) => THREE.Mesh> = {
  'Mercado Público Aldírio Simões': market,
  'Casa da Alfândega': customs,
  'Teatro Álvaro de Carvalho': theatre,
}

/** Modelo próprio do prédio, encaixado no contorno do mapa, ou null se não houver. */
export function landmark(b: Building): THREE.Object3D | null {
  if (b.n && FRONTED[b.n]) return fronted(b)
  const build = b.n && MODELS[b.n]
  if (!build) return null
  const ring = b.p[0], side = (p: Point, q: Point) => Math.hypot(q[0] - p[0], q[1] - p[1])
  const first = side(ring[0], ring[1]) > side(ring[1], ring[2]) ? 0 : 1
  const [p, q, r] = [ring[first], ring[first + 1], ring[(first + 2) % 4]]
  const mesh = build(side(p, q), side(q, r), b.h)
  mesh.position.set((p[0] + r[0]) / 2, 0.09, -(p[1] + r[1]) / 2)
  mesh.rotation.y = Math.atan2(q[1] - p[1], q[0] - p[0])
  return mesh
}
