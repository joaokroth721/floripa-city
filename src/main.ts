import * as THREE from 'three'
import { Bag, bagPart, Wallet } from './bag/bag.ts'
import { reward, square } from './bag/missoes.ts'
import { BagUi } from './bag/ui.ts'
import { BigMap } from './bigmap.ts'
import data from './map/base.json'
import opening from './map/abertura.json'
import { Chart, KEEP } from './chart.ts'
import { Atleta } from './atleta.ts'
import { Ambience } from './audio.ts'
import { Walls } from './collision.ts'
import { bringTiles, hasTile, readTile, tileKeys, wishTiles } from './quadras.ts'
import { distance as tileDistance, essential, type Focus, tileAt } from './tiles.ts'
import { carga } from './baixados.ts'
import { Wait } from './espera.ts'
import { benches } from './street.ts'
import { Deck, rise } from './deck.ts'
import { door } from './editor/porta.ts'
import { outline, passages } from './passages.ts'
import { DayClock, daylight, put as dye } from './daylight.ts'
import { ground as floorAt, height } from './relief.ts'
import { upward } from './drape.ts'
import { Actions } from './acoes/index.ts'
import { KEYS } from './acoes/interacoes.ts'
import { ACTIONS, Hud } from './hud.ts'
import { Input } from './input.ts'
import { Life } from './life.ts'
import { Medidor } from './medidor.ts'
import { Menu } from './menu.ts'
import { ROTEIROS } from './missoes/index.ts'
import { Missions } from './missoes/motor.ts'
import type { Cena } from './missoes/roteiro.ts'
import { OPENING, sample, type Shot } from './path.ts'
import { earshot, FICHAS, furnish, locate, roofs, spot, trunks } from './places/index.ts'
import { standing } from './pessoas/elenco.ts'
import { Davi } from './pessoas/index.ts'
import { complaints, heaviest, LIMITS, SCENES, SEEN } from './peso.ts'
import { Player } from './player.ts'
import { Posturas } from './postura.ts'
import { Governor, ladder, type Level } from './quality.ts'
import { missionPart, playerPart, type Stand, timePart, worldPart } from './save/parts.ts'
import { settle } from './save/place.ts'
import { Session } from './save/session.ts'
import { Store } from './save/store.ts'
import { SaveUi, TEXT as SAVED } from './save/ui.ts'
import { LEVELS, load, type Settings } from './settings.ts'
import { parkedFleet } from './yards.ts'
import { createWorld } from './world.ts'
import { Effects } from './effects.ts'
import { Crates } from './oranges.ts'
import { cathedralPaths, faithful } from './cathedral.ts'
import { marketPaths, vendors } from './market.ts'
import { SEATED } from './coisas.ts'
import { createRain } from './rain.ts'
import { shared, Surfaces } from './surfaces.ts'
import { Weather } from './weather.ts'
import { type MapData, type Point, within } from './types.ts'
import { fraseCom, texto } from './textos/index.ts'

/** O mapa e os lugares com ficha (src/places). */
const map = furnish(data as unknown as MapData), places = locate(map)
/** Contorno de um obstáculo redondo. */
const ring = (at: Point, r: number) => Array.from({ length: 8 }, (_, i): Point => [at[0] + Math.cos(i * 0.785) * r, at[1] + Math.sin(i * 0.785) * r])
const touch = matchMedia('(pointer: coarse)').matches

const view = document.getElementById('view') as HTMLCanvasElement
const renderer = new THREE.WebGLRenderer({ canvas: view, antialias: true, powerPreference: 'high-performance' })
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.05
const camera = new THREE.PerspectiveCamera(62, 1, 0.3, 9000)

const start = map.route[0], next = map.route[3]
const deck = new Deck(opening.bridge as Point[], opening.bend as Point[])
// As paredes dos outros prédios entram e saem com os quadrados da cidade.
const walls = new Walls([...map.buildings.flatMap((b) => b.c ?? [b.p]), trunks(places).map(({ at, r }) => ring(at, r))])
const bridge = deck.passage()
passages.add([bridge])
walls.barriers(bridge.walls)
const world = createWorld(map, places, touch, walls), { city } = world
/** Onde não chove: coberturas dos terminais e dos lugares, como o pano do vão do Mercado. */
const dry = [...roofs(places), ...map.canopies.map(({ p }) => p[0])]
/** Altura do chão desenhado. */
const ground = (x: number, y: number) => 0.09 + floorAt(x, y)
world.street.settle(walls, ground)
const player = new Player(start[0], start[1], walls, map.limit)
const davi = new Davi(player), posturas = new Posturas(davi, player)
const input = new Input(view)
const chart = new Chart(map, tileKeys, { has: hasTile, read: readTile, wish: (list) => wishTiles('mapa', list) }, start, touch ? KEEP.touch : KEEP.desk, [outline(bridge)])
const hud = new Hud(map, chart)
for (const key of essential(tileKeys, start)) chart.feed(key, readTile(key))
const market = map.buildings.find((b) => b.n === FICHAS.mercado.name)!
const mission = new Missions(ROTEIROS)
/** Quem faz parte das missões, no seu ponto de encontro. */
const people = mission.contacts.flatMap((c) => 'who' in c ? [c] : []), cast = people.map((c) => standing(c.who, ...c.at, c.facing))
/** Quem corre tem desenho próprio. */
const figure = (id: string) => cast[people.findIndex((c) => c.id === id)], runners = mission.rivals.map(figure)
const life = new Life(walls, start, touch, parkedFleet(map), (x, y) => city.ready(x, y, 30), { places, paths: [...marketPaths(market), ...cathedralPaths(FICHAS.catedral.front)], still: [...vendors(market), ...faithful(FICHAS.catedral.front), ...cast.filter((f) => !runners.includes(f))] })
// Os bancos do começo do percurso são da base, não dos quadrados: entram com o quadrado em que estão.
const own = benches(world.street.items)
world.lived = (key, data, patch) => life.settle(key, data && { ...data, benches: [...benches(patch.items), ...own.filter((b) => tileAt(b.x, b.y) === key)] })
world.street.struck = (x, y) => life.crowd.event('tombo', x, y)
const ambience = new Ambience()
input.yaw = player.heading = Math.atan2(next[0] - start[0], next[1] - start[1])
const athletes = runners.map((f) => new Atleta(f, touch))
life.group.add(...athletes.map((a) => a.mesh))
world.scene.add(player.body, life.group)
world.beacon.visible = false
const surfaces = new Surfaces(world.scene, touch), effects = new Effects(renderer), rain = createRain(touch ? 1400 : 2600), weather = new Weather(), time = new DayClock()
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
/** opening: a câmera voa sozinha, na abertura do jogo ou em uma cena de missão. film diz qual. */
let stage: Stage = 'menu', film = OPENING, flight = 0, clock = 0
/** A hora, a chuva e o que se guarda já são os do jogo? Na abertura, não. */
const live = () => stage === 'playing' || film !== OPENING
let stale = true
/** Segura quem chega antes da rua. */
const wait = new Wait(city)
/** Câmera: distância até quem joga, a que o estado pede e a altura do olhar. */
let distance = 5.2, span = 5.2, eyes = 1.55
let streetTimer = 0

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

/** resumed: jogo guardado, que já trouxe a própria hora. */
function enter(withOpening: boolean, resumed = false) {
  held = false
  ambience.start()
  input.capture()
  setStage(withOpening ? 'opening' : 'playing')
  // A abertura é sempre no fim de tarde; quem vai direto para a rua já chega na hora escolhida.
  if (!resumed) time.begin()
  if (!withOpening) {
    time.settle()
    veil()
  }
}

/** Quem pula a abertura vê um clarão curto em vez de um salto seco. */
function veil() {
  const cover = byId('veil')
  cover.classList.add('on')
  requestAnimationFrame(() => requestAnimationFrame(() => cover.classList.remove('on')))
}

/** O texto do título e o do botão que pula. */
function card(title: string, line: string, pass: string) {
  const box = byId('title'), [b, span] = box.children
  b.textContent = title
  span.textContent = line
  // O nome do jogo já foi lido no painel; o título de uma cena, não.
  box.ariaHidden = String(film === OPENING)
  box.classList.toggle('long', film !== OPENING)
  byId('skip').textContent = pass
}

/** Cena de missão: sai de trás de quem joga e segue o voo do roteiro. */
function play({ voo, title }: Cena) {
  film = { keys: (now) => [{ t: 0, ...now }, ...voo], duration: voo.at(-1)!.t, title }
  flight = 0
  card(fraseCom(title.texto, {}), fraseCom(title.linha, {}), texto('jogo.pular_cena'))
  input.reset()
  if (calm) veil()
  setStage('opening')
}

function land(skipped: boolean) {
  if (film !== OPENING) mission.seen()
  else if (skipped) time.settle()
  if (skipped || film !== OPENING) veil()
  setStage('playing')
}

function skip() {
  // Quem chega freando com o espaço não pula a cena sem querer.
  if (stage === 'opening' && (film === OPENING || flight > 1)) land(true)
}

// Quem pediu menos movimento ao sistema começa direto na rua e vê as cenas de missão paradas, no último ponto do voo.
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
byId('play').addEventListener('click', () => saves.begin(() => enter(!calm)))
byId('direct').addEventListener('click', () => saves.begin(() => enter(false)))
byId('skip').addEventListener('click', skip)
addEventListener('keydown', (e) => {
  if (stage === 'opening' && ['Space', 'Enter', 'Escape'].includes(e.code)) {
    e.preventDefault()
    if (!e.repeat) skip()
  }
})

/** Tudo o que se pode fazer na rua e o estado de quem joga: a pé, sentado, dirigindo (src/acoes). */
const actions = new Actions({
  player, life, input, walls, street: world.street, ambience, mission, weather, scene: world.scene, limit: map.limit, light: touch, view,
  toast: (text, seconds) => hud.toast(text, seconds), veil, figure,
}, () => { input.enabled = steering() })
/** Os controles valem agora? */
const steering = () => stage === 'playing' && !menu.isOpen && actions.now.controls

const act = (n: number) => { if (stage === 'playing' && !menu.isOpen) actions.use(n) }
ACTIONS.forEach((id, n) => byId(id).addEventListener('click', () => act(n)))
addEventListener('keydown', (e) => {
  const n = KEYS.indexOf(e.code)
  if (n >= 0 && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) act(n)
})

/** Põe quem joga em pé em um lugar, no piso dado ou na rua: a pé, parado, fora de carro, bicicleta, banco e conversa. */
function stand(x: number, y: number, heading: number, floor = floorAt(x, y)) {
  actions.reset()
  player.ride(x, y, heading, floor)
  player.stand(x, y)
  input.yaw = player.heading = heading
  input.pitch = 0.2
  distance = span = 5.2
}

/** O começo do percurso, com a rua arrumada. */
function home() {
  stand(...start, Math.atan2(next[0] - start[0], next[1] - start[1]))
  crates.reset()
  world.street.reset()
}

/** Volta ao Mercado. O que corria contra o relógio recomeça. */
function restart() {
  home()
  mission.cancel()
  veil()
}

/** O ponto da missão no mapa e no chão; null apaga os dois. */
function setGoal(at: Point | null) {
  hud.goal = at && [...at]
  if (at) world.beacon.position.set(at[0], mission.target?.floor ?? height(...at), -at[1])
}

const suns: THREE.DirectionalLight[] = []
world.scene.traverse((o) => { if (o instanceof THREE.DirectionalLight && o.castShadow) suns.push(o) })

/** Ritmo e peso, para medir em aparelho de verdade. */
let chosen: Settings['quality'] = 'auto'
const medidor = new Medidor({ renderer, city, at: () => player, quality: () => chosen === 'auto' ? texto('medidor.automatica', { degrau: governor.level + 1, total: steps.length }) : chosen })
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

/** Deixa os materiais da chuva e da noite prontos antes da primeira gota e do primeiro poste aceso. */
function warmUp() {
  const now = surfaces.current
  // Faróis e halos dos postes só aparecem à noite: o shader deles não pode ser montado bem na hora em que acendem.
  if (!detail.fine || now !== 'dry') return effects.warm(world.scene, camera)
  surfaces.set(detail.mirror && effects.able ? 'mirror' : 'wet')
  effects.warm(world.scene, camera)
  surfaces.set(now)
}

function apply(settings: Settings) {
  input.sensitivity = settings.sensitivity
  input.invertY = settings.invertY
  ambience.volume(settings.volume)
  weather.mode = settings.weather
  time.mode = settings.time
  document.body.classList.toggle('no-minimap', !settings.minimap)
  medidor.on = settings.fps
  chosen = settings.quality
  hud.pace = settings.minimap ? touch ? 50 : 33 : Infinity
  automatic = settings.quality === 'auto'
  tune(settings.quality === 'auto' ? steps[governor.level] : LEVELS[settings.quality])
}

const bigmap = new BigMap(map, places, chart,
  () => ({ x: player.x, y: player.y, heading: player.heading, goal: hud.goal, others: hud.others, marker: hud.marker, extras: mission.extras }),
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
    input.enabled = steering()
    if (stage !== 'menu') ambience.start()
    if (input.enabled) input.capture()
  },
  restart,
  replay() {
    // O voo termina atrás de quem joga: só há caminho livre conferido até o começo do percurso.
    restart()
    film = OPENING
    flight = 0
    card(texto('inicio.titulo'), texto('inicio.subtitulo'), texto('inicio.pular_abertura'))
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
function put({ x, y, rumo, ponte, piso }: Stand) {
  displaced = false
  city.ensure(x, y) // as paredes e as passagens de lá precisam existir para a conferência
  // Em cima de um viaduto, passarela ou ponte volta ao mesmo piso, se ele ainda estiver lá.
  const floor = piso ?? (ponte ? rise(deck.local(x, y)[0]) : null), way = floor === null ? null : passages.on(x, y, floor)
  if (floor !== null && way && !passages.closed(way, x, y) && walls.clearance(x, y, 0.35, 0, floor) > 0.3) return stand(x, y, rumo, floor)
  const solids = [...map.buildings.flatMap((b) => b.c ?? [b.p]),
    ...tileKeys.filter((key) => hasTile(key) && tileDistance(key, x, y) < 60).flatMap((key) => readTile(key).buildings.map((b) => b.p))]
  const at = settle(x, y, walls, solids, map.limit)
  // Sair do carro ou levantar do banco dá um passo ou dois; mais que isso, foi o mapa.
  displaced = !at || Math.hypot(at[0] - x, at[1] - y) > 3
  if (at) stand(...at, rumo)
  else home()
}

const bag = new Bag(), wallet = new Wallet(), bags = new BagUi(bag, wallet)
reward(mission, bag, wallet)
const store = new Store()
const session = new Session([
  playerPart(() => ({ x: player.x, y: player.y, rumo: player.heading, ponte: player.on?.id === 'ponte', ...(player.on ? { piso: player.floor } : {}) }), put, home),
  missionPart(mission),
  bagPart(bag, wallet),
  timePart(weather, { hour: () => time.hour, set: (hour) => time.jump(hour), reset: () => time.begin() }),
  worldPart(() => ({ marcador: hud.marker }), ({ marcador }) => {
    hud.marker = marcador && within(map.limit, ...marcador) ? marcador : null
  }),
], store, live)
session.lost = () => hud.toast(SAVED.lost, 5)
mission.listen(() => session.ask())
const saves = new SaveUi(session, store, {
  near(file) {
    const at = session.view(file, 'jogador') as Stand | null
    return at && bringTiles(at.x, at.y)
  },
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
saves.offer(() => enter(false, true))
resize() // a tela inicial pode ter mudado de altura
addEventListener('pagehide', () => session.now())

const slant = new THREE.Vector3()

/** Câmera do jogo, atrás de quem joga. */
function gameView(dt: number): Shot {
  const want = actions.now.camera(), ease = Math.min(1, dt * 6)
  eyes += (want.eye - eyes) * ease
  span += (want.full - span) * ease
  const eye = eyes + player.height + player.floor, full = span
  const flat = Math.cos(input.pitch), sin = Math.sin(input.yaw), cos = Math.cos(input.yaw)
  const free = walls.sight(player.x, player.y, player.x - sin * (full * flat + 0.5), player.y - cos * (full * flat + 0.5), player.floor + 1.5)
  const room = Math.max(0.9, free * (full + 0.5) - 0.5)
  // Aproxima na hora para não atravessar parede; afasta devagar.
  distance = room < distance ? room : distance + (room - distance) * Math.min(1, dt * 4)
  const [x, y] = [player.x - sin * flat * distance, player.y - cos * flat * distance]
  // Em ladeira o chão pode ficar entre a câmera e quem joga: ela sobe até a linha de visão passar por cima dele.
  let up = Math.max(floorAt(x, y, player.floor) + 0.35, eye + 0.35 + Math.sin(input.pitch) * distance)
  for (const t of [0.35, 0.7]) up = Math.max(up, eye + (floorAt(player.x + (x - player.x) * t, player.y + (y - player.y) * t, player.floor) + 0.2 - eye) / t)
  // Embaixo de um viaduto a câmera também fica embaixo.
  up = Math.min(up, ...[0, 0.5, 1].map((t) => passages.ceiling(player.x + (x - player.x) * t, player.y + (y - player.y) * t, player.floor) - 0.4))
  return {
    eye: [x, y, up],
    look: [player.x + sin * 2, player.y + cos * 2, eye + 0.2 - Math.sin(input.pitch) * 2],
  }
}

/** O farol do carro de quem joga acende o que estiver à frente. */
function headlights() {
  const car = life.driving
  if (!car) return dye('CAR', 0, 0, 0, 0)
  const sin = Math.sin(car.heading), cos = Math.cos(car.heading), nose = car.length / 2
  dye('CAR', car.x + sin * nose, car.z + 0.7, -car.y - cos * nose, 1)
  dye('CAR_WAY', sin, 0, -cos)
}

function placeCamera(dt: number) {
  let shot = gameView(dt), mood = 0
  if (stage !== 'playing') {
    // O último ponto da abertura e o primeiro de uma cena são a própria câmera do jogo: a passagem não tem corte.
    shot = sample(film.keys(shot), calm && film !== OPENING ? film.duration : flight)
    if (stage === 'menu') shot.eye[2] += Math.sin(clock * 0.7) * 0.35
    if (film === OPENING) mood = 1 - THREE.MathUtils.smoothstep(flight, film.duration - 7, film.duration)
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
  const falling = live() ? weather.rain : 0
  headlights()
  world.update(player.x, player.y, camera.position, clock, mood, daylight(time.hour, falling))
  const covered = camera.position.y - low < 9 && (dry.some((roof) => within(roof, camera.position.x, -camera.position.z)) || passages.ceiling(shot.eye[0], shot.eye[1], shot.eye[2] - 1.2) < Infinity)
  open += ((covered ? 0 : 1) - open) * Math.min(1, dt * 4)
  rain.set(falling * open, Math.min(low, ...[[-10, 0], [10, 0], [0, -10], [0, 10]].map(([i, j]) => height(shot.eye[0] + i, shot.eye[1] + j))))
  if (effects.mirrored.length) {
    const [x, y, z] = [player.x, player.floor + 0.09, -player.y], { floor } = effects
    floor.setFromNormalAndCoplanarPoint(floor.normal.lerp(slant.set(...upward(player.x, player.y)), Math.min(1, dt * 6)).normalize(), slant.set(x, y, z))
  }
  ambience.rain(falling * (0.5 + 0.5 * open))
  shared.uTime.value = clock % 3600
  shared.uRain.value = falling
  shared.uWet.value = weather.wet
}

function tick(dt: number) {
  clock += dt
  if (stage === 'playing') city.ensure(player.x, player.y)
  if (stage === 'opening') {
    const { scene } = mission, { title, duration } = film
    flight += dt
    if (film !== OPENING && scene && flight >= scene.legenda && flight - dt < scene.legenda) mission.cue()
    byId('title').classList.toggle('on', flight > title.from && flight < title.to)
    if (flight >= duration) land(false)
  }
  const intent = input.enabled ? input.read() : { x: 0, y: 0, run: false, jump: false }
  const moving = Math.hypot(intent.x, intent.y) > 0.1
  if (actions.now.afoot && moving && intent.y > -0.2 && performance.now() / 1000 - input.lastLook > 1.5 && document.pointerLockElement !== view) {
    input.yaw += Math.sin(player.heading - input.yaw) * dt * 1.1
  }
  const from: Point = [player.x, player.y]
  player.view = input.yaw
  if (stage === 'playing') wait.ease(player, actions.now, intent, input.yaw)
  actions.step(dt, intent)
  if (stage === 'playing') wait.stop(from, player, actions.now)
  const { now } = actions
  davi.update(dt)
  life.hour = time.hour
  life.rain = live() ? weather.rain : 0
  life.update(dt, player.x, player.y, player.floor)
  ambience.knock(world.street.update(dt, !now.afoot || player.aloft ? null : [player.x, player.y], life.vehicles), world.street.sound)
  if (stage === 'playing') {
    weather.update(dt)
    time.update(dt)
    finish()
    if (crates.step(dt, player.x, player.y, now.girth)) {
      hud.toast(texto('avisos.laranjas'), 3)
      life.crowd.event('laranjas', ...pile.at)
    }
  }
  hud.action(stage === 'playing' && now.controls ? actions.options() : [], now.speed?.() ?? null)
  ambience.night(time.hush)
  // Na abertura a câmera está longe: o movimento do Mercado só aparece na chegada.
  const away = stage === 'playing' ? 0 : Math.max(0, film.duration - flight) * 12
  ambience.update(dt, !now.afoot ? 0 : Math.hypot(player.x - from[0], player.y - from[1]), player.grounded, intent.run,
    away + earshot(places, 'feira', player.x, player.y))

  const news = stage === 'playing' && now.controls ? mission.update(dt) ?? mission.reach(player.x, player.y, life.driving?.speed) : null
  if (news) hud.toast(news, 5)
  if (mission.scene && steering()) play(mission.scene)
}

/** O que só precisa acontecer uma vez por quadro, por mais passos que a física dê. */
function show(dt: number) {
  // Quem está falando com o Davi gesticula.
  cast.forEach((c, i) => {
    c.move = actions.machine.is('conversando') && people[i] === mission.speaker ? 'conversando' : 'parado'
    const seat = people[i] === mission.speaker ? mission.seat : null
    if (!!seat !== !!c.seat) {
      const { at: [x, y], facing: heading } = seat ?? people[i]
      Object.assign(c, { x, y, heading, seat: seat ? SEATED : 0 })
    }
    if (seat) c.move = 'sentado'
    c.far = mission.present(people[i]) ? undefined : 0
  })
  posturas.set(player.pose)
  for (const a of athletes) a.update(dt, player.x, player.y)
  hud.captions(dt, mission.radio)
  const at = mission.target?.at ?? null
  if (hud.goal?.[0] !== at?.[0] || hud.goal?.[1] !== at?.[1]) setGoal(at)
  // De perto, o bicho que vai na frente se vê sozinho; e a coluna de luz não fica na frente de quem espera uma resposta.
  world.beacon.visible = !!at && !mission.choice && !(mission.guide && Math.hypot(at[0] - player.x, at[1] - player.y) < 12)
  hud.others = mission.others
  hud.objective(at ? texto('jogo.objetivo', { objetivo: mission.objective, metros: Math.round(Math.hypot(at[0] - player.x, at[1] - player.y)) }) : mission.objective)
  const { text, hurry } = mission.countdown
  hud.countdown(text, hurry)
  if ((streetTimer -= dt) <= 0) {
    streetTimer = 0.4
    hud.street(player.x, player.y, player.on ? player.on.n : places.find((p) => (p.id === 'mercado' || p.id === 'catedral') && within(p.building!.p[0], player.x, player.y))?.short ?? '', passages.over(player.x, player.y, player.floor))
  }
  hud.pin(player.x, player.y)
  hud.minimap(player.x, player.y, input.yaw, player.heading, life.parked)
  placeCamera(dt)
  wait.show(stage)
  session.step(dt)
}

/** Alcance da cidade completa em volta de quem joga; além dele fica a versão leve. */
const REACH = touch ? 200 : 320
let planned = -Infinity, streamed = performance.now()

/** Pede a cidade em volta de quem joga; na abertura, também ao longo do voo que falta. */
function stream(now: number) {
  if (now - planned > 200) {
    planned = now
    const here: Focus = { x: player.x, y: player.y, reach: REACH }
    if (stage === 'playing') {
      city.focus([here], wait.ahead(player, now))
      world.landmarks.focus([here])
    } else {
      const keys = film.keys(gameView(0)), path: Focus[] = []
      for (let t = Math.max(0, flight - 1.5); t < film.duration; t += 1.5) {
        const [x, y] = sample(keys, t).eye
        path.push({ x, y, reach: touch ? 170 : 260 })
      }
      city.focus([...path, here])
      world.landmarks.focus([...path, here])
    }
  }
  // Parado no menu sobra tempo; em jogo, só uma fatia de cada quadro. Em aparelho muito lento a fatia cresce com o quadro,
  // senão a cidade em volta demoraria minutos.
  city.work(Math.max(stage === 'menu' ? 9 : stage === 'opening' ? 5 : 3.5, Math.min(40, (now - streamed) * 0.08)))
  streamed = now
  chart.step()
}

function draw(dt = 0) {
  life.draw(camera, dt)
  // No carro, uma sombra atrasada tremeria debaixo dele.
  world.every = life.driving ? 1 : refresh
  world.prepare(camera.position, renderer.domElement.height)
  effects.render(world.scene, camera)
}

const editor = door({
  city, player, input, hud, street: world.street, landmarks: world.landmarks, map, camera, scene: world.scene, view, ground,
  changed: (group, entered) => world.changed(group as THREE.Group, entered),
  ready: () => stage === 'playing' && !menu.isOpen && actions.now.name === 'a pé', light: touch,
})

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
    medidor.rest(now)
    governor.rest()
    return
  }
  if (automatic && stage !== 'menu' && governor.frame(gap, stage === 'playing')) tune(steps[governor.level])
  medidor.frame(now, gap)
  const spent = rest
  do {
    const dt = Math.min(rest, 0.05)
    tick(dt)
    rest -= dt
  } while (rest > 1e-4)
  show(spent)
  editor()
  stream(now)
  draw(spent)
  // Primeiro quadro pronto: sai a tela de carregamento e entram os botões.
  if (document.body.classList.contains('loading')) {
    document.body.classList.remove('loading')
    resize()
  }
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
Object.assign(window, { __game: { carga: carga(), wait, actions, davi, editor, bag, wallet, session, store, passages, height, ground: floorAt, city, landmarks: world.landmarks, places, stream, deck, street: world.street, weather, time, lights: world.lights, effects, surfaces, crates, mission, governor, tick, show, draw, life, ambience, player, input, walls, map, renderer, camera, scene: world.scene, hud, bigmap, menu, medidor, peso: { LIMITS, SCENES, SEEN, complaints, heaviest }, tileKeys, suns, stage: () => stage, flight: () => flight } })
