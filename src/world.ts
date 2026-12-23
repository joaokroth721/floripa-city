import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { landmark } from './landmarks.ts'
import { createScenery, HAZE, SUNSET } from './scenery.ts'
import { label, pavingTile, shopTile, windowTile } from './textures.ts'
import type { Building, MapData, Point, Rings } from './types.ts'

const BAY = 3.2
const LOW = [0xf2d9a0, 0xe9b98a, 0xd98f7a, 0xf0e6d2, 0xa9c4b8, 0xb7cbd9, 0xe8c4bd, 0xf4ecd8, 0xc9b28f]
const TALL = [0xe8e2d8, 0xd6d0c6, 0xcdbfa9, 0xdcd9d6, 0xbfc7cb, 0xe5d5bd]
const NAMED: Record<string, { color: number; short: string }> = {
  'Mercado Público Aldírio Simões': { color: 0xf0b23c, short: 'Mercado Público' },
  'Casa da Alfândega': { color: 0xf0d9a8, short: 'Casa da Alfândega' },
}

const hash = (p: Point) => Math.abs(Math.round(p[0] * 73.13 + p[1] * 191.7))

function flat(areas: Rings[], y: number, material: THREE.Material): THREE.Mesh {
  const shapes = areas.map((rings) => {
    const [outer, ...holes] = rings.map((r) => r.map(([a, b]) => new THREE.Vector2(a, b)))
    const shape = new THREE.Shape(outer)
    shape.holes.push(...holes.map((h) => new THREE.Path(h)))
    return shape
  })
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shapes).rotateX(-Math.PI / 2), material)
  mesh.position.y = y
  mesh.receiveShadow = true
  return mesh
}

class Quads {
  position: number[] = []; normal: number[] = []; uv: number[] = []; color: number[] = []; index: number[] = []

  wall(a: Point, b: Point, y0: number, y1: number, u: number, v: number, tint: THREE.Color) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1])
    const nx = (b[1] - a[1]) / length, nz = (b[0] - a[0]) / length
    const first = this.position.length / 3
    this.position.push(a[0], y0, -a[1], b[0], y0, -b[1], b[0], y1, -b[1], a[0], y1, -a[1])
    // Muros curtos usam só a borda lisa da textura.
    const s = u || 0.02
    this.uv.push(0, 0, s, 0, s, v, 0, v)
    for (let i = 0; i < 4; i++) {
      this.normal.push(nx, 0, nz)
      this.color.push(tint.r, tint.g, tint.b)
    }
    this.index.push(first, first + 1, first + 2, first, first + 2, first + 3)
  }

  mesh(material: THREE.Material): THREE.Mesh {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3))
    g.setIndex(this.index)
    const mesh = new THREE.Mesh(g, material)
    mesh.castShadow = mesh.receiveShadow = true
    return mesh
  }
}

function buildings(list: Building[], scene: THREE.Scene) {
  const ground = new Quads(), upper = new Quads()
  const roofs: THREE.BufferGeometry[] = []
  const tint = new THREE.Color()
  for (const b of list) {
    const id = hash(b.p[0][0])
    const floors = Math.max(1, Math.round((b.h - 0.5) / 3.2))
    const palette = floors <= 4 ? LOW : TALL
    tint.set(b.n ? NAMED[b.n].color : palette[id % palette.length])
    const floorHeight = b.h / floors
    const model = landmark(b)
    if (model) scene.add(model)
    else {
    for (const ring of b.p) ring.forEach((a, i) => {
      const c = ring[(i + 1) % ring.length]
      const length = Math.hypot(c[0] - a[0], c[1] - a[1])
      if (length < 0.05) return
      const bays = length < 1.8 ? 0 : Math.max(1, Math.round(length / BAY))
      ground.wall(a, c, 0, floorHeight, bays / 2, 1, tint)
      if (floors > 1) upper.wall(a, c, floorHeight, b.h, bays, floors - 1, tint)
    })
    const roof = flat([b.p], 0, new THREE.MeshBasicMaterial()).geometry.translate(0, b.h, 0)
    tint.set(floors <= 4 ? [0xb5613f, 0xa8573a, 0xbf7350][id % 3] : 0x9c958c)
    const count = roof.getAttribute('position').count
    roof.setAttribute('color', new THREE.Float32BufferAttribute(
      Array.from({ length: count }, () => [tint.r, tint.g, tint.b]).flat(), 3))
    roofs.push(roof)
    }
    if (b.n) {
      const sprite = label(NAMED[b.n].short)
      const box = new THREE.Box2().setFromPoints(b.p[0].map((p) => new THREE.Vector2(...p)))
      const mid = box.getCenter(new THREE.Vector2())
      sprite.position.set(mid.x, b.h + 9, -mid.y)
      scene.add(sprite)
    }
  }
  scene.add(ground.mesh(new THREE.MeshLambertMaterial({ map: shopTile(), vertexColors: true })))
  scene.add(upper.mesh(new THREE.MeshLambertMaterial({ map: windowTile(), vertexColors: true })))
  const roof = new THREE.Mesh(mergeGeometries(roofs), new THREE.MeshLambertMaterial({ vertexColors: true }))
  roof.castShadow = true
  scene.add(roof)
}

function trees(points: Point[], scene: THREE.Scene) {
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.26, 3, 6).translate(0, 1.5, 0),
    new THREE.MeshLambertMaterial({ color: 0x6b4d38 }), points.length)
  const crown = new THREE.InstancedMesh(mergeGeometries([
    new THREE.IcosahedronGeometry(1.9, 1).translate(0, 4.4, 0),
    new THREE.IcosahedronGeometry(1.4, 1).translate(1.2, 3.8, 0.5),
    new THREE.IcosahedronGeometry(1.3, 1).translate(-1, 3.9, -0.8),
  ]), new THREE.MeshLambertMaterial({ color: 0x5d8a45, flatShading: true }), points.length)
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0)
  points.forEach((p, i) => {
    const size = 0.8 + (hash(p) % 50) / 100
    m.compose(new THREE.Vector3(p[0], 0, -p[1]), q.setFromAxisAngle(up, hash(p)), new THREE.Vector3(size, size, size))
    trunk.setMatrixAt(i, m)
    crown.setMatrixAt(i, m)
  })
  trunk.castShadow = crown.castShadow = true
  scene.add(trunk, crown)
}

export interface World {
  scene: THREE.Scene
  beacon: THREE.Object3D
  /** Mantém sombras, céu e mar em volta de quem joga. mood: 1 = abertura, 0 = jogo. */
  update(x: number, y: number, camera: THREE.Vector3, time: number, mood: number): void
}

export function createWorld(map: MapData, light: boolean): World {
  const scene = new THREE.Scene()
  const fog = new THREE.Fog(HAZE)
  scene.fog = fog
  const scenery = createScenery(scene)

  const plain = (color: number) => new THREE.MeshLambertMaterial({ color })
  const base = new THREE.Mesh(new THREE.CircleGeometry(map.radius, 64).rotateX(-Math.PI / 2).translate(map.center[0], 0, -map.center[1]), plain(0xc2b8aa))
  base.receiveShadow = true
  const paving = pavingTile()
  paving.repeat.set(1 / 3, 1 / 3)
  scene.add(base,
    flat(map.water, 0.03, plain(0x4d8fa3)),
    flat(map.green, 0.05, plain(0x8aa65c)),
    flat(map.roads, 0.07, plain(0x6c6a6d)),
    flat(map.paved, 0.09, new THREE.MeshLambertMaterial({ map: paving })))
  buildings(map.buildings, scene)
  trees(map.trees, scene)

  const ambient = new THREE.HemisphereLight(0xcfe3f2, 0xb58f70, 1.9)
  scene.add(ambient)
  const sun = new THREE.DirectionalLight(0xffdcab, 2.6)
  sun.castShadow = true
  sun.shadow.mapSize.set(light ? 1024 : 2048, light ? 1024 : 2048)
  sun.shadow.camera.left = sun.shadow.camera.bottom = -70
  sun.shadow.camera.right = sun.shadow.camera.top = 70
  sun.shadow.camera.far = 400
  sun.shadow.normalBias = 0.25
  scene.add(sun, sun.target)

  const beacon = new THREE.Group()
  const glow = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 14, 24, 1, true).translate(0, 7, 0),
    new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false, fog: false }))
  const disc = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.7, 32).rotateX(-Math.PI / 2).translate(0, 0.14, 0),
    new THREE.MeshBasicMaterial({ color: 0xffd23f }))
  beacon.add(glow, disc)
  scene.add(beacon)

  const noon = new THREE.Vector3(-95, 105, 60).normalize(), golden = new THREE.Color(0xffa866), soft = new THREE.Color(0xffdcab)
  const mix = THREE.MathUtils.lerp
  return {
    scene, beacon,
    update(x, y, camera, time, mood) {
      // Passos fixos evitam que as sombras tremam enquanto se anda.
      const sx = Math.round(x / 4) * 4, sz = -Math.round(y / 4) * 4
      sun.target.position.set(sx, 0, sz)
      sun.position.copy(noon).lerp(SUNSET, mood).normalize().multiplyScalar(155).add(sun.target.position)
      sun.color.copy(soft).lerp(golden, mood)
      ambient.intensity = mix(1.9, 1.35, mood)
      fog.near = mix(light ? 110 : 140, 500, mood)
      fog.far = mix(light ? 400 : 850, 7500, mood * mood)
      // No celular, a cidade distante sai de cena quando a neblina já a esconde.
      scenery.distant.visible = !light || mood > 0
      scenery.update(camera, time, fog.near, fog.far)
    },
  }
}
