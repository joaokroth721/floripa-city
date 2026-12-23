import * as THREE from 'three'
import { createBuildings } from './buildings.ts'
import { chunks, fade, SHADOW } from './chunks.ts'
import { landmark } from './landmarks.ts'
import { createStreetLife } from './streetlife.ts'
import { createProps } from './props.ts'
import { createSeafront } from './seafront.ts'
import { matchFogToSky } from './atmosphere.ts'
import { createScenery } from './scenery.ts'
import { Contact, contactMaterial } from './solid.ts'
import { createLanes } from './lanes.ts'
import { createYards } from './yards.ts'
import { asphaltTile, blockTile, cobbleTile, grassTile, label, pavingTile, slabTile } from './textures.ts'
import { createGrove, createTrees } from './trees.ts'
import { Street } from './street.ts'
import type { Building, MapData, Rings } from './types.ts'

const LABELS: Record<string, string> = {
  'Mercado Público Aldírio Simões': 'Mercado Público',
  'Casa da Alfândega': 'Casa da Alfândega',
  'Catedral Metropolitana': 'Catedral',
  'Palácio Cruz e Sousa': 'Palácio Cruz e Sousa',
  'Teatro Álvaro de Carvalho': 'Teatro (TAC)',
}

/** Quanto mais alto o piso, mais cedo é desenhado: o que ele cobre não custa nada. */
function flat(areas: Rings[], y: number, material: THREE.Material): THREE.Mesh {
  const shapes = areas.map((rings) => {
    const [outer, ...holes] = rings.map((r) => r.map(([a, b]) => new THREE.Vector2(a, b)))
    const shape = new THREE.Shape(outer)
    shape.holes.push(...holes.map((h) => new THREE.Path(h)))
    return shape
  })
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shapes).rotateX(-Math.PI / 2), material)
  mesh.position.y = y
  mesh.renderOrder = 2 - y * 10
  mesh.receiveShadow = true
  return mesh
}

function labels(list: Building[], scene: THREE.Scene) {
  for (const b of list) if (b.n) {
    const sprite = label(LABELS[b.n])
    const mid = new THREE.Box2().setFromPoints(b.p[0].map((p) => new THREE.Vector2(...p))).getCenter(new THREE.Vector2())
    sprite.position.set(mid.x, b.n.startsWith('Catedral') ? 37 : b.n.startsWith('Mercado') ? 20 : b.h + 9, -mid.y)
    scene.add(sprite)
  }
}

/** Piso com manchas largas e suaves, que escondem a repetição da textura. */
function pavement(map: THREE.Texture, name: string): THREE.Material {
  const material = new THREE.MeshLambertMaterial({ map, name })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `varying vec2 vGround;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position.xz;')
    shader.fragmentShader = `varying vec2 vGround;\n${shader.fragmentShader}`.replace('#include <map_fragment>', `#include <map_fragment>
      vec2 g = vGround + 1.7 * sin(vGround.yx * 0.37);
      diffuseColor.rgb *= 0.95 + 0.07 * sin(g.x * 0.61) * sin(g.y * 0.53) + 0.05 * sin(g.x * 1.9 + g.y) * sin(g.y * 2.3);`)
  }
  return material
}

export interface World {
  scene: THREE.Scene
  /** Mobiliário: falta entregar as formas às paredes, com build. */
  street: Street
  beacon: THREE.Object3D
  /** Mantém sombras, céu e mar em volta de quem joga. mood: 1 = abertura, 0 = jogo; rain: 0 a 1. */
  update(x: number, y: number, camera: THREE.Vector3, time: number, mood: number, rain: number): void
  /** Além daqui a neblina já cobriu tudo: a câmera não precisa ver. */
  far: number
  /** Qualidade: a sombra é refeita a cada every quadros; reach encurta a distância dos enfeites. */
  every: number
  reach: number
  /** Chamado uma vez por quadro, antes de desenhar. */
  prepare(camera: THREE.Vector3): void
}

export function createWorld(map: MapData, light: boolean): World {
  matchFogToSky()
  const scene = new THREE.Scene()
  const fog = new THREE.Fog(0x000000)
  scene.fog = fog
  const scenery = createScenery(scene, map.area[0], light, () => drawn.set(NaN, 0, 0))

  const plain = (color: number) => new THREE.MeshLambertMaterial({ color })
  const detail = light ? 512 : 1024
  const grass = grassTile()
  grass.repeat.setScalar(1 / 7)
  const asphalt = asphaltTile()
  asphalt.repeat.setScalar(1 / 9)
  const slabs = slabTile(512), paving = pavingTile(detail)
  slabs.repeat.setScalar(1 / 4)
  // O desenho do calçadão acompanha a direção da rua.
  const [from, to] = [map.route[0], map.route[map.route.length - 1]]
  paving.repeat.setScalar(1 / 6.4)
  const stones = pavingTile(512, false)
  stones.repeat.setScalar(1 / 6.4)
  const cobble = cobbleTile(detail), blocks = blockTile()
  cobble.repeat.setScalar(1 / 3)
  cobble.rotation = 0.55
  blocks.repeat.setScalar(1 / 2)
  paving.rotation = -Math.atan2(to[1] - from[1], to[0] - from[0])
  const base = flat([map.area], 0, pavement(slabs, 'lajota'))
  base.renderOrder = 2
  scene.add(base,
    flat(map.water, 0.03, plain(0x4d8fa3)),
    flat(map.green, 0.05, pavement(grass, 'grama')),
    flat(map.parking, 0.065, pavement(asphalt, 'asfalto')),
    flat(map.sand, 0.06, plain(0xe6d0a0)),
    flat(map.roads, 0.07, pavement(asphalt, 'asfalto')),
    flat(map.paved, 0.09, pavement(paving, 'calcada')),
    flat(map.cobble, 0.09, pavement(cobble, 'pedra')),
    flat(map.blocks, 0.09, pavement(blocks, 'pedra')),
    flat(map.largo, 0.1, pavement(stones, 'calcada')),
    flat(map.mosaic, 0.115, plain(0x6b625a)),
    flat(map.cycle, 0.11, plain(0xb8443a)),
    flat(map.pier, 0.13, plain(0xc4a08c)))
  createLanes(scene)
  const contact = new Contact(), street = new Street()
  const common = map.buildings.filter((b) => {
    const model = landmark(b, street)
    if (!model) return true
    scene.add(model)
    for (const [ring] of b.c ?? [b.p]) contact.outline(ring)
    return false
  })
  const small = createBuildings(common, map.route, scene, light, contact)
  labels(map.buildings, scene)
  createTrees(map.trees, map.route, scene, contact, street)
  createGrove(map.shade, scene, contact, street)
  small.push(createProps(map, scene, contact, street), createStreetLife(map, scene, contact, street), createSeafront(map, scene, contact, street), ...createYards(map, scene, street))
  const shade = contact.mesh(contactMaterial(), false)
  shade.renderOrder = 1
  scene.add(chunks(shade, 200), street.group)

  const drawn = new THREE.Vector3(NaN, 0, 0)
  const ambient = new THREE.HemisphereLight(0xcfe3f2, 0xb58f70, 1.9)
  scene.add(ambient)
  const sun = new THREE.DirectionalLight(0xffdcab, 2.6)
  sun.castShadow = true
  sun.shadow.mapSize.set(light ? 1024 : 2048, light ? 1024 : 2048)
  sun.shadow.camera.left = sun.shadow.camera.bottom = -70
  sun.shadow.camera.right = sun.shadow.camera.top = 70
  sun.shadow.camera.far = 400
  sun.shadow.normalBias = 0.25
  sun.shadow.autoUpdate = false
  sun.shadow.camera.layers.enable(SHADOW)
  scene.add(sun, sun.target)

  const beacon = new THREE.Group()
  const glow = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 14, 24, 1, true).translate(0, 7, 0),
    new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false, fog: false }))
  const disc = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.7, 32).rotateX(-Math.PI / 2).translate(0, 0.14, 0),
    new THREE.MeshBasicMaterial({ color: 0xffd23f }))
  beacon.add(glow, disc)
  scene.add(beacon)

  // No voo a luz vem mais do alto e de lado que o sol que se vê: assim as sombras aparecem e não cobrem a cidade toda.
  const low = new THREE.Vector3(-0.3, 0.42, 0.86).normalize(), flown = { eye: new THREE.Vector3(-560, 0, -430), reach: light ? 70 : 560 }
  const noon = new THREE.Vector3(-95, 105, 60).normalize(), golden = new THREE.Color(0xffba80), soft = new THREE.Color(0xffdcab)
  const gray = new THREE.Color(0x9fb0c4), cool = new THREE.Color(0xa9bbcf), clear = new THREE.Color(0xcfe3f2)
  const mix = THREE.MathUtils.lerp
  let frame = 0, used = false, wide = 0
  return {
    scene, beacon, street, far: 9000, every: 1, reach: 1,
    update(x, y, camera, time, mood, rain) {
      // Passos fixos evitam que as sombras tremam enquanto se anda.
      const sx = Math.round(x / 4) * 4, sz = -Math.round(y / 4) * 4
      sun.target.position.set(sx, 0, sz)
      // De longe a sombra cobre o Centro inteiro; na descida ela se fecha em volta de quem joga.
      if (!light) sun.target.position.lerp(flown.eye, mood)
      const reach = mix(70, flown.reach, mood)
      if (reach !== wide) {
        const box = sun.shadow.camera
        wide = reach
        box.left = box.bottom = -reach
        box.right = box.top = reach
        box.far = 400 + (reach - 70) * 3
        box.updateProjectionMatrix()
        sun.shadow.normalBias = 0.25 * Math.sqrt(reach / 70)
      }
      scenery.cast(!light && mood > 0)
      sun.position.copy(noon).lerp(low, mood).normalize().multiplyScalar(155 + (reach - 70) * 1.5).add(sun.target.position)
      sun.color.copy(soft).lerp(golden, mood).lerp(gray, rain)
      sun.intensity = mix(2.6, 0.6, rain)
      ambient.color.copy(clear).lerp(cool, rain)
      ambient.intensity = mix(mix(1.9, 1.15, mood), 1.25, rain)
      // Na orla o ar abre: dá para ver o mar, a ponte e o continente.
      const shore = Math.max(THREE.MathUtils.smoothstep(y, 1150, 1400), THREE.MathUtils.smoothstep(-x, 820, 1080))
      fog.near = mix(mix(light ? 110 : 140, 420, shore), 500, mood)
      fog.far = mix(mix(light ? 400 : 850, light ? 2600 : 3600, shore), 7500, mood * mood)
      // No celular, a cidade distante sai de cena quando a neblina já a esconde.
      const distant = !light || mood > 0 || shore > 0
      // Só depois do voo: devolver a memória a cada ida à orla daria um tranco na volta.
      if (mood > 0) used = true
      else if (used && !distant) {
        scenery.release()
        used = false
      }
      scenery.distant.visible = distant
      this.far = mood > 0 ? 9000 : fog.far * (light ? 1.02 : 1.4)
      scenery.update(camera, time, fog.near, fog.far, mood > 0, rain)
      // A cor vem do céu (matchFogToSky); aqui vai só a força da chuva.
      fog.color.setRGB(rain, rain, rain)
    },
    prepare(camera) {
      // De longe, no voo, basta refazer a sombra quando o sol anda.
      const close = camera.distanceTo(sun.target.position) < 250
      if ((close && ++frame % this.every === 0) || !drawn.equals(sun.position)) {
        sun.shadow.needsUpdate = true
        drawn.copy(sun.position)
      }
      fade(small, camera, this.reach)
      street.view(camera, this.reach)
    },
  }
}
