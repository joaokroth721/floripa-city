import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Building, Point } from './types.ts'

// Versões aproximadas, a conferir com fotos: proporções, cores e número de vãos.
const PAINT = { market: 0xeeb23e, customs: 0xe9cf98, trim: 0xf7f1e4, tile: 0xb5613f, wood: 0x2f5a4a, dark: 0x2b2a2c, stone: 0xa79c8d, floor: 0xb9a892 }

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
  hip(x0: number, x1: number, z0: number, z1: number, y: number, rise: number) {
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
    this.add(g, PAINT.tile)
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
function block(kit: Kit, x0: number, x1: number, z0: number, z1: number, h: number, color: number, roof = 2) {
  kit.box(x0, x1, 0, h, z0, z1, color)
  kit.box(x0 - 0.1, x1 + 0.1, 0, 0.6, z0 - 0.1, z1 + 0.1, PAINT.stone)
  kit.box(x0 - 0.3, x1 + 0.3, h - 1.25, h - 0.95, z0 - 0.3, z1 + 0.3, PAINT.trim)
  kit.box(x0 - 0.15, x1 + 0.15, h - 0.15, h + 0.12, z0 - 0.15, z1 + 0.15, PAINT.trim)
  if (roof) kit.hip(x0 + 0.5, x1 - 0.5, z0 + 0.5, z1 - 0.5, h + 0.1, roof)
}

/** L = lado maior, W = lado menor; centro na origem. */
function market(L: number, W: number, H: number): THREE.Mesh {
  const kit = new Kit(), c = PAINT.market, x = L / 2, z = W / 2
  const court = 8.4, gate = 4.2, end = x - 9.5
  const h = H - 0.6
  for (const s of [-1, 1]) {
    const [z0, z1] = s < 0 ? [-z, -court] : [court, z]
    block(kit, -x, x, z0, z1, h, c, 3)
    // Fachada da rua e fachada voltada para o vão central.
    const out: [number, number, number, number] = s > 0 ? [-x + 5, z, x - 5, z] : [x - 5, -z, -x + 5, -z]
    const inn: [number, number, number, number] = s > 0 ? [end, court, -end, court] : [-end, -court, end, -court]
    row(kit, out, 4.4, 2.2, 4.4, 0, PAINT.wood)
    row(kit, inn, 4.4, 2.2, 4.2, 0, PAINT.dark)
    for (const e of [-1, 1]) {
      // Fechamento das pontas, deixando o portão aberto.
      const [x0, x1] = e < 0 ? [-x, -end] : [end, x]
      const [g0, g1] = s < 0 ? [-court - 0.2, -gate] : [gate, court + 0.2]
      kit.box(x0, x1, 0, h, g0, g1, c)
      const side: [number, number, number, number] = e > 0 ? [x, s > 0 ? z - 5 : -court, x, s > 0 ? court : -z + 5] : [-x, s > 0 ? court : -z + 5, -x, s > 0 ? z - 5 : -court]
      row(kit, side, 4.2, 2.2, 4.4, 0, PAINT.wood)
      // Torreões dos quatro cantos.
      const tx = e * (x - 2.4), tz = s * (z - 2.4), top = h + 3.2
      kit.box(tx - 2.6, tx + 2.6, 0, top, tz - 2.6, tz + 2.6, c)
      for (const y of [h - 1.1, top - 0.1]) kit.box(tx - 2.9, tx + 2.9, y, y + 0.35, tz - 2.9, tz + 2.9, PAINT.trim)
      kit.hip(tx - 2.7, tx + 2.7, tz - 2.7, tz + 2.7, top + 0.25, 2.6)
      const faceX = new THREE.Matrix4().makeRotationY((e * Math.PI) / 2).setPosition(tx + e * 2.6, 0, tz)
      const faceZ = new THREE.Matrix4().makeRotationY(s > 0 ? 0 : Math.PI).setPosition(tx, 0, tz + s * 2.6)
      for (const face of [faceX, faceZ]) {
        opening(kit, face, 2.2, 4.4, 0, PAINT.wood)
        opening(kit, face, 1.2, 1.9, h - 0.1, PAINT.dark)
      }
    }
  }
  for (const e of [-1, 1]) {
    const [x0, x1] = e < 0 ? [-x, -end] : [end, x]
    // Portão em arco: a passagem é real, por isso a verga é recortada.
    const lintel = new THREE.Shape()
    lintel.moveTo(-gate, 0); lintel.lineTo(-gate, h + 1.6); lintel.lineTo(0, h + 3.2); lintel.lineTo(gate, h + 1.6); lintel.lineTo(gate, 0)
    lintel.lineTo(gate - 0.3, 0); lintel.lineTo(gate - 0.3, 3.2)
    lintel.absellipse(0, 3.2, gate - 0.3, 2.3, 0, Math.PI, false, 0)
    lintel.lineTo(-gate + 0.3, 0)
    kit.add(slab(lintel, x1 - x0).rotateY(Math.PI / 2).translate(x0, 0, 0), c)
    kit.box(x0 - 0.3, x1 + 0.3, h - 1.25, h - 0.95, -court, court, PAINT.trim)
  }
  kit.box(-end, end, 0, 0.12, -court, court, PAINT.floor)
  // Mesas do vão central.
  for (let i = -4; i <= 4; i++) for (const s of [-1, 1]) {
    const px = i * 5.6, pz = s * 5
    kit.add(new THREE.CylinderGeometry(0.6, 0.6, 0.06, 10).translate(px, 0.86, pz), PAINT.trim)
    kit.add(new THREE.CylinderGeometry(0.05, 0.05, 0.8, 5).translate(px, 0.45, pz), PAINT.dark)
    kit.add(new THREE.CylinderGeometry(0.05, 0.05, 2.5, 5).translate(px, 1.3, pz), PAINT.stone)
    kit.add(new THREE.ConeGeometry(1.7, 0.7, 8).translate(px, 2.8, pz), i % 2 ? PAINT.trim : 0x0b5d7a)
  }
  return kit.mesh()
}

function customs(L: number, W: number, H: number): THREE.Mesh {
  const kit = new Kit(), c = PAINT.customs, x = L / 2, z = W / 2, mid = L * 0.17
  const low = 6.4
  block(kit, -x, -mid, -z, z, low, c, 2.6)
  block(kit, mid, x, -z, z, low, c, 2.6)
  // Sobrado central, um pouco à frente dos armazéns.
  block(kit, -mid, mid, -z - 0.35, z + 0.35, H, c, 0)
  kit.box(-mid - 0.15, mid + 0.15, H / 2 - 0.15, H / 2 + 0.15, -z - 0.5, z + 0.5, PAINT.trim)
  // Telhado de duas águas terminado em frontão nas duas frentes.
  const gable = (w: number, rise: number) => {
    const s = new THREE.Shape()
    s.moveTo(-w, 0); s.lineTo(w, 0); s.lineTo(0, rise); s.lineTo(-w, 0)
    return s
  }
  const deep = z + 0.55
  kit.add(slab(gable(mid + 0.45, 3.3), deep * 2).translate(0, H + 0.1, -deep), PAINT.tile)
  for (const s of [-1, 1]) {
    const turn = new THREE.Matrix4().makeRotationY(s > 0 ? 0 : Math.PI).setPosition(0, H + 0.1, s * deep)
    kit.add(slab(gable(mid + 0.6, 3.45), 0.25), PAINT.trim, turn)
    kit.add(slab(gable(mid - 0.5, 2.6), 0.32).translate(0, 0.3, 0), c, turn)
    kit.add(new THREE.CylinderGeometry(0.6, 0.6, 0.1, 18).rotateX(Math.PI / 2).translate(0, 1.4, 0.34), PAINT.trim, turn)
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

const MODELS: Record<string, (L: number, W: number, H: number) => THREE.Mesh> = {
  'Mercado Público Aldírio Simões': market,
  'Casa da Alfândega': customs,
}

/** Modelo próprio do prédio, encaixado no contorno do mapa, ou null se não houver. */
export function landmark(b: Building): THREE.Mesh | null {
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
