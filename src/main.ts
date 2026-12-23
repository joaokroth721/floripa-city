import * as THREE from 'three'
import './style.css'
import data from './map/centro.json'
import { Ambience } from './audio.ts'
import { Walls } from './collision.ts'
import { Hud } from './hud.ts'
import { Input } from './input.ts'
import { DURATION, openingKeys, sample, TITLE, type Vec3 } from './path.ts'
import { Player } from './player.ts'
import { createWorld } from './world.ts'
import type { MapData } from './types.ts'

const map = data as unknown as MapData
const touch = matchMedia('(pointer: coarse)').matches
document.body.classList.toggle('is-touch', touch)

const view = document.getElementById('view') as HTMLCanvasElement
const renderer = new THREE.WebGLRenderer({ canvas: view, antialias: true, powerPreference: 'high-performance' })
renderer.setPixelRatio(Math.min(devicePixelRatio, touch ? 1.5 : 2))
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.05
const camera = new THREE.PerspectiveCamera(62, 1, 0.3, 9000)

const start = map.route[0], next = map.route[3], goal = map.route[map.route.length - 1]
const world = createWorld(map, touch)
const walls = new Walls(map.buildings.flatMap((b) => b.c ?? [b.p]))
const player = new Player(start[0], start[1], walls, map.center, map.walkRadius)
const input = new Input(view)
const hud = new Hud(map, goal)
const ambience = new Ambience()
const market = map.buildings.find((b) => b.n?.startsWith('Mercado'))!.p[0]
const marketCenter = [(market[0][0] + market[2][0]) / 2, (market[0][1] + market[2][1]) / 2]
input.yaw = player.heading = Math.atan2(next[0] - start[0], next[1] - start[1])
world.scene.add(player.body)
world.beacon.position.set(goal[0], 0, -goal[1])

type Stage = 'menu' | 'opening' | 'playing'
let stage: Stage = 'menu', flight = 0, clock = 0
let arrived = false, elapsed = 0, distance = 5.2, streetTimer = 0

function resize() {
  renderer.setSize(innerWidth, innerHeight, false)
  camera.aspect = innerWidth / innerHeight
  // Com o painel inicial aberto, a cena sobe para o personagem aparecer inteiro.
  const covered = document.getElementById('start')!.offsetHeight
  if (covered) camera.setViewOffset(innerWidth, innerHeight, 0, covered / 2, innerWidth, innerHeight)
  else camera.clearViewOffset()
  camera.updateProjectionMatrix()
}
addEventListener('resize', resize)
resize()

const byId = (id: string) => document.getElementById(id)!

function setStage(next: Stage) {
  stage = next
  byId('start').hidden = next !== 'menu'
  byId('skip').hidden = next !== 'opening'
  byId('title').classList.remove('on')
  document.body.classList.toggle('playing', next === 'playing')
  input.enabled = next === 'playing'
  resize()
}

function enter(withOpening: boolean) {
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
byId('play').addEventListener('click', () => enter(!calm))
byId('direct').addEventListener('click', () => enter(false))
byId('skip').addEventListener('click', skip)
addEventListener('keydown', (e) => {
  if (stage === 'opening' && ['Space', 'Enter', 'Escape'].includes(e.code)) {
    e.preventDefault()
    skip()
  }
})

/** Câmera do jogo, atrás de quem joga. */
function gameView(dt: number): { eye: Vec3; look: Vec3 } {
  const eye = 1.55 + player.height
  const flat = Math.cos(input.pitch), sin = Math.sin(input.yaw), cos = Math.cos(input.yaw)
  const full = 5.2
  const free = walls.sight(player.x, player.y, player.x - sin * (full * flat + 0.5), player.y - cos * (full * flat + 0.5))
  const room = Math.max(0.9, free * (full + 0.5) - 0.5)
  // Aproxima na hora para não atravessar parede; afasta devagar.
  distance = room < distance ? room : distance + (room - distance) * Math.min(1, dt * 4)
  return {
    eye: [player.x - sin * flat * distance, player.y - cos * flat * distance,
      Math.max(0.35, eye + 0.35 + Math.sin(input.pitch) * distance)],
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
  // No alto, afastar o plano próximo evita que as camadas do chão pisquem.
  const near = THREE.MathUtils.clamp(shot.eye[2] / 14, 0.3, 4)
  if (Math.abs(near - camera.near) > 0.01) {
    camera.near = near
    camera.updateProjectionMatrix()
  }
  world.update(player.x, player.y, camera.position, clock, mood)
}

function tick(dt: number) {
  clock += dt
  if (stage === 'opening') {
    flight += dt
    byId('title').classList.toggle('on', flight > TITLE.from && flight < TITLE.to)
    if (flight >= DURATION) setStage('playing')
  }
  const intent = input.enabled ? input.read() : { x: 0, y: 0, run: false, jump: false }
  const moving = Math.hypot(intent.x, intent.y) > 0.1
  if (moving && intent.y > -0.2 && performance.now() / 1000 - input.lastLook > 1.5 && document.pointerLockElement !== view) {
    input.yaw += Math.sin(player.heading - input.yaw) * dt * 1.1
  }
  const from = [player.x, player.y]
  if (player.update(dt, intent, input.yaw)) hud.toast('Por enquanto o mapa vai até aqui.', 2)
  // Na abertura a câmera está longe: o movimento do Mercado só aparece na chegada.
  const away = stage === 'playing' ? 0 : Math.max(0, DURATION - flight) * 12
  ambience.update(dt, Math.hypot(player.x - from[0], player.y - from[1]), player.height === 0, intent.run,
    away + Math.hypot(player.x - marketCenter[0], player.y - marketCenter[1]))
  if (input.enabled && !arrived) elapsed += dt

  const left = Math.hypot(goal[0] - player.x, goal[1] - player.y)
  if (!arrived && left < 2.5) {
    arrived = true
    world.beacon.visible = false
    hud.toast(`Você chegou à Casa da Alfândega em ${Math.round(elapsed)} segundos.`, 7)
  }
  hud.objective(arrived ? 'Passeio livre pelo Centro' : `Casa da Alfândega a ${Math.round(left)} m`)
  if ((streetTimer -= dt) <= 0) {
    streetTimer = 0.4
    hud.street(player.x, player.y)
  }
  hud.minimap(player.x, player.y, input.yaw, player.heading, !arrived)
  placeCamera(dt)
}

let last = performance.now()
renderer.setAnimationLoop((now) => {
  // Em aparelho lento, vários passos curtos mantêm a física estável.
  let rest = Math.min(0.25, Math.max(0, now - last) / 1000)
  last = now
  do {
    const dt = Math.min(rest, 0.05)
    tick(dt)
    rest -= dt
  } while (rest > 1e-4)
  renderer.render(world.scene, camera)
})

document.addEventListener('visibilitychange', () => {
  if (document.hidden) ambience.pause()
  else if (stage !== 'menu') ambience.start()
})

// Usado pelos testes automáticos.
Object.assign(window, { __game: { ambience, player, input, walls, map, renderer, camera, scene: world.scene, isDone: () => arrived, stage: () => stage, flight: () => flight } })
