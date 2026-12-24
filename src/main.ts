import * as THREE from 'three'
import './style.css'
import { Bag, bagPart, Wallet } from './bag/bag.ts'
import { reward, square } from './bag/entregas.ts'
import { BagUi } from './bag/ui.ts'
import { BigMap } from './bigmap.ts'
import data from './map/base.json'
import opening from './map/abertura.json'
import { Chart, KEEP } from './chart.ts'
import { Ambience } from './audio.ts'
import { Walls } from './collision.ts'
import { readTile, tileKeys } from './quadras.ts'
import { distance as tileDistance, type Focus } from './tiles.ts'
import { Deck } from './deck.ts'
import { stairs } from './stairs.ts'
import { ground as floorAt, height } from './relief.ts'
import { upward } from './drape.ts'
import { Hud } from './hud.ts'
import { Input } from './input.ts'
import { Life } from './life.ts'
import { clock as asTime, Mission } from './mission.ts'
import { PeopleView } from './actors.ts'
import { Menu } from './menu.ts'
import { DURATION, openingKeys, sample, TITLE, type Vec3 } from './path.ts'
import { earshot, FICHAS, furnish, locate, roofs, spot, trunks } from './places/index.ts'
import { Player } from './player.ts'
import { Governor, ladder, type Level } from './quality.ts'
import { missionPart, playerPart, type Stand, timePart, worldPart } from './save/parts.ts'
import { settle } from './save/place.ts'
import { Session } from './save/session.ts'
import { Store } from './save/store.ts'
import { SaveUi, TEXT as SAVED } from './save/ui.ts'
import { LEVELS, load, type Settings } from './settings.ts'
import { parkedFleet, parkedWalls } from './yards.ts'
import { createWorld } from './world.ts'
import { Effects } from './effects.ts'
import { Crates } from './oranges.ts'
import { createRain } from './rain.ts'
import { shared, Surfaces } from './surfaces.ts'
import { Weather } from './weather.ts'
import { type MapData, type Point, within } from './types.ts'

/** O mapa e os lugares com ficha (src/places). */
const map = furnish(data as unknown as MapData), places = locate(map)
/** Contorno de um obstáculo redondo. */
const ring = (at: Point, r: number) => Array.from({ length: 8 }, (_, i): Point => [at[0] + Math.cos(i * 0.785) * r, at[1] + Math.sin(i * 0.785) * r])
const touch = matchMedia('(pointer: coarse)').matches
document.body.classList.toggle('is-touch', touch)

const view = document.getElementById('view') as HTMLCanvasElement
const renderer = new THREE.WebGLRenderer({ canvas: view, antialias: true, powerPreference: 'high-performance' })
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.05
const camera = new THREE.PerspectiveCamera(62, 1, 0.3, 9000)

const start = map.route[0], next = map.route[3], goal = map.route[map.route.length - 1]
const deck = new Deck(opening.bridge as Point[], opening.bend as Point[])
// As paredes dos outros prédios entram e saem com os quadrados da cidade.
const walls = new Walls([...map.buildings.flatMap((b) => b.c ?? [b.p]), trunks(places).map(({ at, r }) => ring(at, r)), [deck.walls()]])
const world = createWorld(map, places, touch, walls), { city } = world
/** Onde não chove: coberturas dos terminais e dos lugares, como o pano do vão do Mercado. */
const dry = [...roofs(places), ...map.canopies.map(({ p }) => p[0])]
/** Altura do chão desenhado. */
const ground = (x: number, y: number) => 0.09 + floorAt(x, y)
world.street.settle(walls, ground)
const player = new Player(start[0], start[1], walls, map.limit, deck)
const input = new Input(view)
const chart = new Chart(map, tileKeys, readTile, start, touch ? KEEP.touch : KEEP.desk)
const hud = new Hud(map, goal, chart)
// Os carros que dá para dirigir ficam perto do começo: basta conferir as paredes de lá.
const nearby = tileKeys.filter((key) => tileDistance(key, ...start) < 420).map((key) => {
  const tile = readTile(key)
  chart.feed(key, tile)
  return tile
})
const parking = new Walls([...parkedWalls(map), ...map.buildings.flatMap((b) => b.c ?? [b.p]), ...nearby.flatMap((t) => t.buildings.map((b) => b.p))])
const life = new Life(walls, start, touch, parkedFleet(map), parking)
const ambience = new Ambience()
input.yaw = player.heading = Math.atan2(next[0] - start[0], next[1] - start[1])
world.scene.add(player.body, life.group)
world.beacon.position.set(goal[0], height(...goal), -goal[1])
const surfaces = new Surfaces(world.scene, touch), effects = new Effects(renderer), rain = createRain(touch ? 1400 : 2600), weather = new Weather()
const pile = spot('mercado', 'caixotes'), crates = new Crates(pile.at, pile.facing, walls, ground)
world.scene.add(rain.mesh, crates.group, crates.oranges.mesh)
world.changed = (group, entered) => {
  if (entered) surfaces.adopt(group)
  else surfaces.forget(group)
  reflect()
}
/** 1 a céu aberto, 0 embaixo de uma cobertura. */
let open = 1, detail: Level

type Stage = 'menu' | 'opening' | 'playing'
let stage: Stage = 'menu', flight = 0, clock = 0
let stale = true, frames = 0, counted = 0
let arrived = false, elapsed = 0, distance = 5.2, streetTimer = 0

function resize() {
  renderer.setSize(innerWidth, innerHeight, false)
  camera.aspect = innerWidth / innerHeight
  // Com o painel inicial aberto, a cena sobe para o personagem aparecer inteiro.
  const covered = document.getElementById('start')!.offsetHeight
  if (covered) camera.setViewOffset(innerWidth, innerHeight, 0, covered / 2, innerWidth, innerHeight)
  else camera.clearViewOffset()
  camera.updateProjectionMatrix()
  stale = true
}
addEventListener('resize', resize)
resize()

const byId = (id: string) => document.getElementById(id)!

function setStage(next: Stage) {
  stage = next
  governor.rest()
  byId('start').hidden = next !== 'menu'
  byId('skip').hidden = next !== 'opening'
  byId('title').classList.remove('on')
  document.body.classList.toggle('playing', next === 'playing')
  input.enabled = next === 'playing'
  resize()
  if (next === 'playing') warmUp()
}

/** O mouse foi preso desde que a cena atual começou? Soltura atrasada de antes não conta como Esc. */
let held = false

function enter(withOpening: boolean) {
  held = false
  ambience.start()
  input.capture()
  setStage(withOpening ? 'opening' : 'playing')
  if (!withOpening) veil()
}

/** Quem pula a abertura vê um clarão curto em vez de um salto seco. */
function veil() {
  const cover = byId('veil')
  cover.classList.add('on')
  requestAnimationFrame(() => requestAnimationFrame(() => cover.classList.remove('on')))
}

function skip() {
  if (stage !== 'opening') return
  veil()
  setStage('playing')
}

// Quem pediu menos movimento ao sistema começa direto na rua.
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
byId('play').addEventListener('click', () => saves.begin(() => enter(!calm)))
byId('direct').addEventListener('click', () => saves.begin(() => enter(false)))
byId('skip').addEventListener('click', skip)
addEventListener('keydown', (e) => {
  if (stage === 'opening' && ['Space', 'Enter', 'Escape'].includes(e.code)) {
    e.preventDefault()
    skip()
  }
})

const mission = new Mission()
const cast = mission.contacts.map((c) => ({ x: c.at[0], y: c.at[1], heading: c.facing, speed: 0, phase: 0, look: c.look, size: 1 }))
const castView = new PeopleView(cast, !touch)
world.scene.add(castView.group)
let lines: string[] = []

/** Mostra a próxima fala; no fim devolve os controles. */
function nextLine() {
  const line = lines.shift()
  byId('talk').hidden = !line
  document.body.classList.toggle('talking', !!line)
  input.enabled = !line && stage === 'playing' && !menu.isOpen
  if (line) {
    byId('talk-text').textContent = line
    byId('talk-next').textContent = lines.length ? 'Continuar' : 'Fechar'
    byId('talk-next').focus()
  } else view.focus()
}
byId('talk-next').addEventListener('click', () => { nextLine(); if (!lines.length && input.enabled) input.capture() })

function talk() {
  const contact = mission.near(player.x, player.y)
  if (!contact) return false
  const said = mission.talk(contact)
  byId('talk-who').textContent = said.who
  lines = said.lines
  input.reset()
  player.heading = Math.atan2(contact.at[0] - player.x, contact.at[1] - player.y)
  nextLine()
  return true
}

/** Conversa, entra no carro estacionado mais próximo, ou desce do atual. */
function useCar() {
  if (stage !== 'playing' || menu.isOpen) return
  if (!byId('talk').hidden) return nextLine()
  if (life.driving) {
    const moving = Math.abs(life.driving.speed) > 3, spot = life.leave()
    if (!spot) return hud.toast(moving ? 'Pare o carro para descer.' : 'Não há espaço para descer aqui.', 2)
    ;[player.x, player.y] = spot
    player.body.visible = true
  } else if (player.aloft) {
    return
  } else if (talk()) {
    return
  } else if (life.enter(player.x, player.y)) {
    player.body.visible = false
    input.pitch = 0.2
  }
}
byId('action').addEventListener('click', useCar)
addEventListener('keydown', (e) => {
  if (e.code === 'KeyE' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) useCar()
})

/** Põe quem joga em pé em um lugar: a pé, parado e sem conversa aberta. */
function stand(x: number, y: number, heading: number, aloft = false) {
  if (life.driving) life.driving.speed = 0
  life.driving = null
  player.body.visible = true
  ;[player.x, player.y] = [x, y]
  input.yaw = player.heading = heading
  input.pitch = 0.2
  player.height = 0
  player.floor = floorAt(x, y)
  player.aloft = aloft
  player.update(1, { x: 0, y: 0, run: false, jump: false }, input.yaw) // perde o embalo e o pulo
  lines = []
  nextLine()
  distance = 5.2
}

/** O começo do percurso, com a rua arrumada. */
function home() {
  stand(...start, Math.atan2(next[0] - start[0], next[1] - start[1]))
  crates.reset()
  world.street.reset()
}

/** Volta ao Mercado, com o percurso zerado. */
function restart() {
  home()
  arrived = false
  elapsed = 0
  mission.cancel()
  setGoal(goal)
  veil()
}

function setGoal(at: Point) {
  hud.goal = at
  world.beacon.position.set(at[0], height(...at), -at[1])
  world.beacon.visible = true
}

const suns: THREE.DirectionalLight[] = []
world.scene.traverse((o) => { if (o instanceof THREE.DirectionalLight && o.castShadow) suns.push(o) })

const steps = ladder(touch, devicePixelRatio), governor = new Governor(steps.length)
let automatic = true, refresh = 1

function tune(level: Level) {
  const { ratio, shadow, every, reach } = level
  detail = level
  renderer.setPixelRatio(Math.min(devicePixelRatio, ratio))
  for (const sun of suns) {
    sun.castShadow = shadow > 0
    sun.shadow.needsUpdate = true
    if (!shadow || sun.shadow.mapSize.x === shadow) continue
    sun.shadow.mapSize.set(shadow, shadow)
    sun.shadow.map?.dispose()
    sun.shadow.map = null // recriado no tamanho novo no próximo quadro
  }
  refresh = every
  world.reach = reach
  effects.screen = level.screen && effects.able
  finish()
  effects.release()
  stale = true
}

/** Escolhe o acabamento das superfícies conforme a qualidade e o tempo. */
function finish() {
  const wet = weather.wet > 0, mirror = wet && detail.mirror && effects.able
  const how = !detail.fine ? 'plain' : mirror ? 'mirror' : wet ? 'wet' : 'dry'
  if (surfaces.current === how) return
  // O material simples não sabe refletir; o molhado volta a secar antes de sair de cena.
  if (wet !== (surfaces.current === 'wet' || surfaces.current === 'mirror')) governor.retry()
  surfaces.set(how)
  reflect()
}

/** Os pisos à vista mudam com os quadrados: refaz a lista do que fica fora do reflexo. */
function reflect() {
  effects.mirrored = surfaces.current === 'mirror' ? [...surfaces.floors, rain.mesh] : []
}

/** Deixa os materiais da chuva prontos antes da primeira gota. */
function warmUp() {
  const now = surfaces.current
  if (!detail.fine || now !== 'dry') return
  surfaces.set(detail.mirror && effects.able ? 'mirror' : 'wet')
  effects.warm(world.scene, camera)
  surfaces.set(now)
}

function apply(settings: Settings) {
  input.sensitivity = settings.sensitivity
  input.invertY = settings.invertY
  ambience.volume(settings.volume)
  weather.mode = settings.weather
  document.body.classList.toggle('no-minimap', !settings.minimap)
  byId('fps').hidden = !settings.fps
  hud.pace = settings.minimap ? touch ? 50 : 33 : Infinity
  automatic = settings.quality === 'auto'
  tune(settings.quality === 'auto' ? steps[governor.level] : LEVELS[settings.quality])
}

const bigmap = new BigMap(map, places, chart,
  () => ({ x: player.x, y: player.y, heading: player.heading, goal: hud.goal, marker: hud.marker }),
  (point) => { hud.marker = point })
const menu = new Menu({
  playing: () => stage === 'playing',
  pause() {
    input.enabled = false
    input.reset()
    ambience.pause()
    document.exitPointerLock?.()
    session.now()
  },
  opened(panel) {
    if (panel === 'salvo') saves.opened()
    if (panel === 'mochila') bags.opened()
  },
  resume() {
    input.enabled = stage === 'playing' && !!byId('talk').hidden
    if (stage !== 'menu') ambience.start()
    if (input.enabled) input.capture()
  },
  restart,
  replay() {
    // O voo termina atrás de quem joga: só há caminho livre conferido até o começo do percurso.
    restart()
    flight = 0
    enter(true)
  },
  apply,
}, bigmap, load())
// Na abertura, o Esc que solta o mouse também conta como pular.
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement) held = true
  else if (held && document.hasFocus()) {
    held = false
    skip()
  }
})

/** O lugar salvo não servia mais, e quem joga ficou perto dele? */
let displaced = false

/** Volta a um lugar salvo, ou ao ponto livre mais próximo; sem nenhum, ao começo. */
function put({ x, y, rumo, ponte }: Stand) {
  displaced = false
  if (ponte && deck.local(x, y)[0] >= 0) {
    const { at } = deck.hold(x, y)
    if (Math.hypot(at[0] - x, at[1] - y) < 2) return stand(...at, rumo, true)
  }
  city.ensure(x, y) // as paredes de lá precisam existir para a conferência
  const solids = [...map.buildings.flatMap((b) => b.c ?? [b.p]),
    ...tileKeys.filter((key) => tileDistance(key, x, y) < 60).flatMap((key) => readTile(key).buildings.map((b) => b.p))]
  const at = settle(x, y, walls, solids, map.limit)
  displaced = !at || Math.hypot(at[0] - x, at[1] - y) > 1
  if (at) stand(...at, rumo)
  else home()
}

const bag = new Bag(), wallet = new Wallet(), bags = new BagUi(bag, wallet)
reward(mission, bag, wallet)
const store = new Store()
const session = new Session([
  playerPart(() => ({ x: player.x, y: player.y, rumo: player.heading, ponte: player.aloft }), put, home),
  missionPart(mission),
  bagPart(bag, wallet),
  timePart(weather),
  worldPart(() => ({ passeio: arrived, marcador: hud.marker }), ({ passeio, marcador }) => {
    arrived = passeio
    hud.marker = marcador && within(map.limit, ...marcador) ? marcador : null
  }),
], store, () => stage === 'playing')
session.lost = () => hud.toast(SAVED.lost, 5)
mission.listen(() => session.ask())
const saves = new SaveUi(session, store, {
  loaded(bad) {
    square(mission, bag)
    veil()
    hud.toast(bad.length ? SAVED.partly : displaced ? SAVED.moved : SAVED.resumed, 4)
  },
  erased() {
    veil()
    hud.toast(SAVED.erased, 4)
  },
  close: () => menu.close(),
})
saves.offer(() => enter(false))
resize() // a tela inicial pode ter mudado de altura
addEventListener('pagehide', () => session.now())

const slant = new THREE.Vector3()
const WET_LOW = new THREE.Color(0x74808c), WET_HIGH = new THREE.Color(0x46525f)

/** Câmera do jogo, atrás de quem joga. */
function gameView(dt: number): { eye: Vec3; look: Vec3 } {
  const eye = (life.driving ? 1.9 : 1.55) + player.height + player.floor
  const flat = Math.cos(input.pitch), sin = Math.sin(input.yaw), cos = Math.cos(input.yaw)
  const full = life.driving ? 7.6 : 5.2
  const free = player.aloft ? 1 : walls.sight(player.x, player.y, player.x - sin * (full * flat + 0.5), player.y - cos * (full * flat + 0.5))
  const room = Math.max(0.9, free * (full + 0.5) - 0.5)
  // Aproxima na hora para não atravessar parede; afasta devagar.
  distance = room < distance ? room : distance + (room - distance) * Math.min(1, dt * 4)
  const [x, y] = [player.x - sin * flat * distance, player.y - cos * flat * distance]
  // Em ladeira o chão pode ficar entre a câmera e quem joga: ela sobe até a linha de visão passar por cima dele.
  let up = Math.max(floorAt(x, y) + 0.35, eye + 0.35 + Math.sin(input.pitch) * distance)
  if (!player.aloft) for (const t of [0.35, 0.7]) up = Math.max(up, eye + (floorAt(player.x + (x - player.x) * t, player.y + (y - player.y) * t) + 0.2 - eye) / t)
  return {
    eye: [x, y, up],
    look: [player.x + sin * 2, player.y + cos * 2, eye + 0.2 - Math.sin(input.pitch) * 2],
  }
}

function placeCamera(dt: number) {
  let shot = gameView(dt), mood = 0
  if (stage !== 'playing') {
    // O último ponto é a própria câmera do jogo: a passagem não tem corte.
    shot = sample(openingKeys(shot), flight)
    if (stage === 'menu') shot.eye[2] += Math.sin(clock * 0.7) * 0.35
    mood = 1 - THREE.MathUtils.smoothstep(flight, DURATION - 7, DURATION)
  }
  camera.position.set(shot.eye[0], shot.eye[2], -shot.eye[1])
  camera.lookAt(shot.look[0], shot.look[2], -shot.look[1])
  const low = height(shot.eye[0], shot.eye[1])
  // No alto, afastar o plano próximo evita que as camadas do chão pisquem.
  const near = THREE.MathUtils.clamp((shot.eye[2] - low) / 14, 0.3, 4)
  if (Math.abs(near - camera.near) > 0.01 || camera.far !== world.far) {
    camera.near = near
    camera.far = world.far
    camera.updateProjectionMatrix()
  }
  const falling = stage === 'playing' ? weather.rain : 0
  world.update(player.x, player.y, camera.position, clock, mood, falling)
  const covered = camera.position.y - low < 9 && dry.some((roof) => within(roof, camera.position.x, -camera.position.z))
  open += ((covered ? 0 : 1) - open) * Math.min(1, dt * 4)
  rain.set(falling * open, Math.min(low, ...[[-10, 0], [10, 0], [0, -10], [0, 10]].map(([i, j]) => height(shot.eye[0] + i, shot.eye[1] + j))))
  if (effects.mirrored.length) {
    const [x, y, z] = [player.x, height(player.x, player.y) + 0.09, -player.y], { floor } = effects
    floor.setFromNormalAndCoplanarPoint(floor.normal.lerp(slant.set(...upward(player.x, player.y)), Math.min(1, dt * 6)).normalize(), slant.set(x, y, z))
  }
  ambience.rain(falling * (0.5 + 0.5 * open))
  shared.uTime.value = clock % 3600
  shared.uRain.value = falling
  shared.uWet.value = weather.wet
  shared.uSkyLow.value.set(0xf3c9a0).lerp(WET_LOW, falling)
  shared.uSkyHigh.value.set(0x5b93bd).lerp(WET_HIGH, falling)
}

function tick(dt: number) {
  clock += dt
  if (stage === 'playing') city.ensure(player.x, player.y)
  if (stage === 'opening') {
    flight += dt
    byId('title').classList.toggle('on', flight > TITLE.from && flight < TITLE.to)
    if (flight >= DURATION) setStage('playing')
  }
  const intent = input.enabled ? input.read() : { x: 0, y: 0, run: false, jump: false }
  const moving = Math.hypot(intent.x, intent.y) > 0.1
  if (!life.driving && moving && intent.y > -0.2 && performance.now() / 1000 - input.lastLook > 1.5 && document.pointerLockElement !== view) {
    input.yaw += Math.sin(player.heading - input.yaw) * dt * 1.1
  }
  const from = [player.x, player.y]
  const car = life.driving
  let outside = false
  if (car) {
    const before = [car.x, car.y]
    ambience.knock(world.street.strike(car, dt))
    life.drive(dt, intent.y, intent.x)
    outside = !within(map.limit, car.x, car.y) || deck.blocks(car.x, car.y) || stairs(car.x, car.y) > 0
    if (outside) {
      ;[car.x, car.y] = before
      car.speed *= -0.2
    }
    ;[player.x, player.y, player.heading] = [car.x, car.y, car.heading]
    // A câmera volta para trás do carro quando ninguém está mexendo nela.
    if (Math.abs(car.speed) > 1 && performance.now() / 1000 - input.lastLook > 1) input.yaw += Math.sin(car.heading - input.yaw) * dt * 2.6
  } else {
    outside = player.update(dt, intent, input.yaw)
    const [px, py] = player.aloft ? [0, 0] : life.push(player.x, player.y)
    if (px || py) [player.x, player.y] = walls.move(player.x, player.y, px, py, 0.35, player.height)
    if (player.grounded && !player.aloft && world.street.bump(player.x, player.y, player.heading, player.speed)) ambience.knock(4)
  }
  if (outside) hud.toast(car && deck.blocks(car.x + Math.sin(car.heading) * 2, car.y + Math.cos(car.heading) * 2) ? 'A ponte é só para quem está a pé.' : 'Por enquanto o mapa vai até aqui.', 2)
  life.update(dt, player.x, player.y, player.aloft)
  ambience.knock(world.street.update(dt, car || player.aloft ? null : [player.x, player.y], life.vehicles))
  if (stage === 'playing') {
    weather.update(dt)
    finish()
    if (crates.step(dt, player.x, player.y, car ? 1.1 : 0.3)) hud.toast('Ih, as laranjas!', 3)
  }
  hud.action(stage !== 'playing' || player.aloft ? '' : !byId('talk').hidden ? '' : car ? 'Descer' : mission.near(player.x, player.y) ? 'Conversar' : life.nearby(player.x, player.y) ? 'Entrar no carro' : '', car ? car.speed : null)
  ambience.engine(car ? Math.abs(car.speed) : null)
  // Na abertura a câmera está longe: o movimento do Mercado só aparece na chegada.
  const away = stage === 'playing' ? 0 : Math.max(0, DURATION - flight) * 12
  ambience.update(dt, car ? 0 : Math.hypot(player.x - from[0], player.y - from[1]), player.grounded, intent.run,
    away + earshot(places, 'feira', player.x, player.y))
  if (input.enabled && !arrived) elapsed += dt

  if (stage === 'playing' && byId('talk').hidden && mission.update(dt) === 'falhou')
    hud.toast('O gelo derreteu! Fale com Seu Nilo para tentar de novo.', 5)
  const left = Math.hypot(goal[0] - player.x, goal[1] - player.y)
  if (!arrived && left < 2.5) {
    arrived = true
    if (mission.state === 'livre') hud.toast('Casa da Alfândega! Agora fale com Seu Nilo, no vão do Mercado.', 7)
  }
}

/** O que só precisa acontecer uma vez por quadro, por mais passos que a física dê. */
function show(dt: number) {
  const left = Math.hypot(goal[0] - player.x, goal[1] - player.y)
  // Antes da missão, o primeiro destino é só um passeio até a Alfândega.
  const walking = !arrived && mission.state === 'livre'
  const target = walking ? goal : mission.target.at
  if (hud.goal !== target) setGoal(target)
  hud.objective(walking ? `${FICHAS.alfandega.short} a ${Math.round(left)} m`
    : `${mission.objective} (${Math.round(Math.hypot(target[0] - player.x, target[1] - player.y))} m)`)
  hud.countdown(mission.running ? `Gelo: ${asTime(mission.left)}` : '', mission.left < 45)
  if ((streetTimer -= dt) <= 0) {
    streetTimer = 0.4
    hud.street(player.x, player.y, player.aloft ? FICHAS.ponte.short : '')
  }
  hud.pin(player.x, player.y)
  hud.minimap(player.x, player.y, input.yaw, player.heading, true, life.parked)
  placeCamera(dt)
  session.step(dt)
}

/** Alcance da cidade completa em volta de quem joga; além dele fica a versão leve. */
const REACH = touch ? 200 : 320
let planned = -Infinity

/** Pede a cidade em volta de quem joga; na abertura, também ao longo do voo que falta. */
function stream(now: number) {
  if (now - planned > 200) {
    planned = now
    const here: Focus = { x: player.x, y: player.y, reach: REACH }
    if (stage === 'playing') {
      city.focus([here])
      world.landmarks.focus([here])
    } else {
      const keys = openingKeys(gameView(0)), path: Focus[] = []
      for (let t = Math.max(0, flight - 1.5); t < DURATION; t += 1.5) {
        const [x, y] = sample(keys, t).eye
        path.push({ x, y, reach: touch ? 170 : 260 })
      }
      city.focus([...path, here])
      world.landmarks.focus([...path, here])
    }
  }
  // Parado no menu sobra tempo; em jogo, só uma fatia de cada quadro.
  city.work(stage === 'menu' ? 9 : stage === 'opening' ? 5 : 3.5)
  chart.step()
}

function draw() {
  life.draw(camera)
  castView.update(cast, life.sight)
  // No carro, uma sombra atrasada tremeria debaixo dele.
  world.every = life.driving ? 1 : refresh
  world.prepare(camera.position)
  effects.render(world.scene, camera)
}

let last = performance.now()
renderer.setAnimationLoop((now) => {
  // Em aparelho lento, vários passos curtos mantêm a física estável.
  const gap = now - last
  let rest = Math.min(0.25, Math.max(0, gap) / 1000)
  last = now
  // Em pausa nada anda, e só se redesenha quando a imagem mudou.
  if (menu.isOpen) {
    if (stale) draw()
    stale = false
    frames = 0
    counted = now
    governor.rest()
    return
  }
  if (automatic && stage !== 'menu' && governor.frame(gap, stage === 'playing')) tune(steps[governor.level])
  frames++
  if (now - counted > 500) {
    byId('fps').textContent = `${Math.round((frames * 1000) / (now - counted))} fps`
    frames = 0
    counted = now
  }
  const spent = rest
  do {
    const dt = Math.min(rest, 0.05)
    tick(dt)
    rest -= dt
  } while (rest > 1e-4)
  show(spent)
  stream(now)
  draw()
})

document.addEventListener('visibilitychange', () => {
  stale = true
  if (document.hidden) {
    ambience.pause()
    session.now()
  }
  else if (stage !== 'menu' && !menu.isOpen) ambience.start()
})

// Usado pelos testes automáticos.
Object.assign(window, { __game: { height, bag, wallet, session, store, ground: floorAt, city, landmarks: world.landmarks, places, stream, deck, street: world.street, weather, effects, surfaces, crates, mission, governor, tick, show, draw, life, ambience, player, input, walls, map, renderer, camera, scene: world.scene, hud, bigmap, menu, suns, isDone: () => arrived, stage: () => stage, flight: () => flight } })
