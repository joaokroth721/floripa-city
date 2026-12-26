import * as THREE from 'three'
import { City } from './city.ts'
import type { Walls } from './collision.ts'
import { chunks, fade, SHADOW } from './chunks.ts'
import { drape } from './drape.ts'
import { type Place, signOf } from './places/index.ts'
import { Landmarks } from './places/scene.ts'
import { height } from './relief.ts'
import { level, skirt } from './landmarks.ts'
import { createStreetLife } from './streetlife.ts'
import { createProps } from './props.ts'
import { lagoonShore } from './lagoa.ts'
import { createBeaches, sandMaterial } from './praias.ts'
import { createSeafront } from './seafront.ts'
import { matchFogToSky } from './atmosphere.ts'
import { level as lit, type Lights } from './daylight.ts'
import { CityLights, lightEverything } from './glow.ts'
import { createScenery } from './scenery.ts'
import { Contact, contactMaterial } from './solid.ts'
import { hasTile, readTile, solidDistance, tileKeys, wishTiles } from './quadras.ts'
import { once } from './shared.ts'
import { distance, type TileData } from './tiles.ts'
import { asphaltTile, blockTile, cobbleTile, grassTile, label, pavingTile, slabTile } from './textures.ts'
import { type Patch, Street } from './street.ts'
import type { MapData, Rings } from './types.ts'

/** Quanto mais alto o piso, mais cedo é desenhado: o que ele cobre não custa nada. */
function flat(areas: Rings[], y: number, material: THREE.Material): THREE.Mesh {
  const shapes = areas.map((rings) => {
    const [outer, ...holes] = rings.map((r) => r.map(([a, b]) => new THREE.Vector2(a, b)))
    const shape = new THREE.Shape(outer)
    shape.holes.push(...holes.map((h) => new THREE.Path(h)))
    return shape
  })
  const mesh = new THREE.Mesh(drape(new THREE.ShapeGeometry(shapes).rotateX(-Math.PI / 2), true), material)
  mesh.position.y = y
  mesh.renderOrder = 2 - y * 10
  mesh.receiveShadow = true
  return mesh
}

/** Letreiros dos lugares. */
function signs(places: Place[], scene: THREE.Scene) {
  for (const place of places) {
    const up = signOf(place)
    if (up === null) continue
    const sprite = label(place.short)
    sprite.position.set(place.at[0], level(place) - (place.floor ?? 0) + up, -place.at[1])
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
  city: City
  landmarks: Landmarks
  /** Chamado quando um quadrado entra (true) ou sai de cena. */
  changed(group: THREE.Group, entered: boolean): void
  /** Chamado com os dados e o mobiliário do quadrado que entrou, ou null quando ele sai. */
  lived(key: string, data: TileData | null, patch: Patch): void
  /** Mobiliário: falta entregar as formas às paredes, com settle. */
  street: Street
  beacon: THREE.Object3D
  /** Mantém sombras, céu e mar em volta de quem joga. mood: 1 = abertura, 0 = jogo; now: a luz da hora, de daylight(). */
  update(x: number, y: number, camera: THREE.Vector3, time: number, mood: number, now: Lights): void
  /** Postes e o que eles acendem. */
  lights: CityLights
  /** Além daqui a neblina já cobriu tudo: a câmera não precisa ver. */
  far: number
  /** Qualidade: a sombra é refeita a cada every quadros; reach encurta a distância dos enfeites. */
  every: number
  reach: number
  /** Chamado uma vez por quadro, antes de desenhar. */
  prepare(camera: THREE.Vector3, tall: number): void
}

/** Pisos de um quadrado, na ordem em que cobrem uns aos outros. As texturas e os materiais são um só para a cidade toda. */
function flooring(base: MapData, light: boolean): (data: TileData) => Iterable<THREE.Mesh> {
  const plain = (color: number) => new THREE.MeshLambertMaterial({ color })
  const detail = light ? 512 : 1024
  const grass = grassTile()
  grass.repeat.setScalar(1 / 7)
  const asphalt = asphaltTile()
  asphalt.repeat.setScalar(1 / 9)
  const slabs = slabTile(512), paving = pavingTile(detail)
  slabs.repeat.setScalar(1 / 4)
  // O desenho do calçadão acompanha a direção da rua.
  const [from, to] = [base.route[0], base.route[base.route.length - 1]]
  paving.repeat.setScalar(1 / 6.4)
  const stones = pavingTile(512, false)
  stones.repeat.setScalar(1 / 6.4)
  const cobble = cobbleTile(detail), blocks = blockTile()
  cobble.repeat.setScalar(1 / 3)
  cobble.rotation = 0.55
  blocks.repeat.setScalar(1 / 2)
  paving.rotation = -Math.atan2(to[1] - from[1], to[0] - from[0])
  // O piso dos viadutos usa os mesmos (src/overpass.ts).
  const slab = once('lajota', () => pavement(slabs, 'lajota')), lawn = pavement(grass, 'grama'), tar = once('asfalto', () => pavement(asphalt, 'asfalto'))
  const layers: [keyof TileData, number, THREE.Material][] = [
    ['area', 0, slab], ['water', 0.03, plain(0x4d8fa3)], ['green', 0.05, lawn], ['parking', 0.065, tar], ['sand', 0.06, sandMaterial()],
    ['roads', 0.07, tar], ['paved', 0.09, pavement(paving, 'calcada')], ['cobble', 0.09, pavement(cobble, 'pedra')], ['blocks', 0.09, pavement(blocks, 'pedra')],
    ['largo', 0.1, pavement(stones, 'calcada')], ['mosaic', 0.115, plain(0x6b625a)], ['cycle', 0.11, plain(0xb8443a)]]
  // Uma camada por vez: quem monta o quadrado para entre elas.
  return function* (data) {
    for (const [name, y, material] of layers) if ((data[name] as Rings[]).length) yield flat(data[name] as Rings[], y, material)
  }
}

/** map: só a base, o que vale para a cidade inteira; os quadrados entram sozinhos conforme focus. */
export function createWorld(map: MapData, places: Place[], light: boolean, walls: Walls): World {
  matchFogToSky()
  lightEverything()
  const scene = new THREE.Scene()
  const fog = new THREE.Fog(0x000000)
  scene.fog = fog
  const scenery = createScenery(scene, map.area[0], light, () => drawn.set(NaN, 0, 0))

  // O que nunca sai de cena: marcos, a costa, o trapiche e o mobiliário do começo do percurso.
  const contact = new Contact(), street = new Street(), none = { cycle: [] }
  const landmarks = new Landmarks(places, street)
  scene.add(landmarks.group, ...places.flatMap((place) => skirt(place) ?? []))
  for (const b of map.buildings) for (const [ring] of b.c ?? [b.p]) contact.outline(ring)
  signs(places, scene)
  scene.add(flat(map.pier, 0.13, new THREE.MeshLambertMaterial({ color: 0xc4a08c })))
  const around = tileKeys.filter((key) => map.route.some(([x, y]) => distance(key, x, y) < 12)).map(readTile)
  const start = { ...map, trees: around.flatMap((t) => t.trees), roads: around.flatMap((t) => t.roads), buildings: [...map.buildings, ...around.flatMap((t) => t.buildings)] }
  const small = [createStreetLife({ ...map, ...none }, scene)]
  createProps(start, street)
  createSeafront(map, scene, street)
  const beaches = createBeaches(map, street)
  scene.add(lagoonShore(), beaches.group)
  const shade = new THREE.Mesh(drape(contact.geometry()), once('contato', contactMaterial))
  shade.renderOrder = 1
  scene.add(chunks(shade, 200), street.group)

  const city = new City({ keys: tileKeys, has: hasTile, read: readTile, wish: (list) => wishTiles('cidade', list), reach: solidDistance }, {
    base: map, light, walls, street, floors: flooring(map, light),
    entered(group) { world.changed(group, true); drawn.set(NaN, 0, 0) },
    left(group) { world.changed(group, false) },
    lived(key, data, patch) { world.lived(key, data, patch) },
  })
  scene.add(city.group)

  const drawn = new THREE.Vector3(NaN, 0, 0)
  const ambient = new THREE.HemisphereLight()
  scene.add(ambient)
  const sun = new THREE.DirectionalLight()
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
  const golden = new THREE.Color(0xffba80), lights = new CityLights()
  scene.add(lights.mesh)
  const mix = THREE.MathUtils.lerp
  let frame = 0, used = false, wide = 0
  const world: World = {
    scene, beacon, lights, street, city, landmarks, far: 9000, every: 1, reach: 1, changed() {}, lived() {},
    update(x, y, camera, time, mood, now) {
      // Passos fixos evitam que as sombras tremam enquanto se anda.
      const sx = Math.round(x / 4) * 4, sz = -Math.round(y / 4) * 4
      sun.target.position.set(sx, height(sx, -sz), sz)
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
      city.far.cast(!light && mood > 0)
      sun.position.set(...now.key).lerp(low, mood).normalize().multiplyScalar(155 + (reach - 70) * 1.5).add(sun.target.position)
      sun.color.setRGB(...now.keyColor).lerp(golden, mood)
      sun.intensity = now.keyPower
      ambient.color.setRGB(...now.sky)
      ambient.groundColor.setRGB(...now.ground)
      ambient.intensity = now.skyPower * mix(1, 1.15 / 1.9, mood)
      lights.update(x, y, scenery.lamps, () => street.lamps(), street.present, street.fallen)
      // Na orla o ar abre: dá para ver o mar, a ponte e o continente.
      const shore = Math.max(THREE.MathUtils.smoothstep(y, 1150, 1400), THREE.MathUtils.smoothstep(-x, 820, 1080),
        // Na margem da Lagoa e no alto do morro, também.
        THREE.MathUtils.smoothstep(x, 8300, 8500), x > 6000 ? THREE.MathUtils.smoothstep(height(x, y), 55, 95) : 0)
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
      // De dentro de um lugar só se vê a rua pelas portas.
      this.far = mood > 0 ? 9000 : landmarks.indoors(camera) ? 200 : fog.far * (light ? 1.02 : 1.4)
      beaches.update(time, camera)
      scenery.update(camera, time, fog.near, fog.far, mood > 0)
    },
    prepare(camera, tall) {
      lights.show(lit('LAMPS'), tall)
      // De longe, no voo, basta refazer a sombra quando o sol anda.
      const close = camera.distanceTo(sun.target.position) < 250
      if (city.far.fresh) drawn.set(NaN, 0, 0)
      city.far.fresh = false
      // Dentro de um lugar o sol não entra: a sombra da rua, vista pelas portas, pode esperar.
      if ((close && ++frame % (landmarks.indoors(camera) ? 8 : this.every) === 0) || !drawn.equals(sun.position)) {
        sun.shadow.needsUpdate = true
        drawn.copy(sun.position)
      }
      fade(small, camera, this.reach)
      street.view(camera, this.reach)
      city.view(camera, this.reach)
      landmarks.view(camera, this.reach)
    },
  }
  return world
}
