import * as THREE from 'three'
import './style.css'
import data from './map/centro.json'
import { Walls } from './collision.ts'
import { Hud } from './hud.ts'
import { Input } from './input.ts'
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
const camera = new THREE.PerspectiveCamera(62, 1, 0.3, 1000)

const start = map.route[0], next = map.route[3], goal = map.route[map.route.length - 1]
const world = createWorld(map, touch ? 1024 : 2048)
const walls = new Walls(map.buildings.map((b) => b.p))
const player = new Player(start[0], start[1], walls, map.center, map.walkRadius)
const input = new Input(view)
const hud = new Hud(map, goal)
input.yaw = player.heading = Math.atan2(next[0] - start[0], next[1] - start[1])
world.scene.add(player.body)
world.beacon.position.set(goal[0], 0, -goal[1])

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

document.getElementById('play')!.addEventListener('click', () => {
  document.getElementById('start')!.hidden = true
  resize()
  document.body.classList.add('playing')
  input.enabled = true
  input.capture()
})

function placeCamera(dt: number) {
  const eye = 1.55 + player.height
  const flat = Math.cos(input.pitch), sin = Math.sin(input.yaw), cos = Math.cos(input.yaw)
  const full = 5.2
  const free = walls.sight(player.x, player.y, player.x - sin * (full * flat + 0.5), player.y - cos * (full * flat + 0.5))
  const room = Math.max(0.9, free * (full + 0.5) - 0.5)
  // Aproxima na hora para não atravessar parede; afasta devagar.
  distance = room < distance ? room : distance + (room - distance) * Math.min(1, dt * 4)
  camera.position.set(player.x - sin * flat * distance,
    Math.max(0.35, eye + 0.35 + Math.sin(input.pitch) * distance), -(player.y - cos * flat * distance))
  camera.lookAt(player.x + sin * 2, eye + 0.2 - Math.sin(input.pitch) * 2, -(player.y + cos * 2))
}

function tick(dt: number) {
  const intent = input.enabled ? input.read() : { x: 0, y: 0, run: false, jump: false }
  const moving = Math.hypot(intent.x, intent.y) > 0.1
  if (moving && intent.y > -0.2 && performance.now() / 1000 - input.lastLook > 1.5 && document.pointerLockElement !== view) {
    input.yaw += Math.sin(player.heading - input.yaw) * dt * 1.1
  }
  if (player.update(dt, intent, input.yaw)) hud.toast('Por enquanto o mapa vai até aqui.', 2)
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
  world.follow(player.x, player.y)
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

// Usado pelos testes automáticos.
Object.assign(window, { __game: { player, input, walls, map, renderer, isDone: () => arrived } })
