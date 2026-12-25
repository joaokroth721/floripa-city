import * as THREE from 'three'
import { type Bike, BikeView, fleet, pedal, rack, STANDS } from '../bikes.ts'
import { passages } from '../passages.ts'
import { once } from '../shared.ts'
import { height, slope } from '../relief.ts'
import { stairs } from '../stairs.ts'
import type { Point } from '../types.ts'
import type { Maker } from './index.ts'
import { texto } from '../textos/index.ts'

/** Longe daqui, bicicleta largada volta sozinha para o paraciclo; menos a última usada. */
const LOST = 260
const climbs = (x: number, y: number, heading: number) => { const [e, n] = slope(x, y); return e * Math.sin(heading) + n * Math.cos(heading) }

/** Pegar uma bicicleta, pedalar e largar em qualquer lugar. */
export const bikes: Maker = ({ player, input, life, walls, street, ambience, road, scene, light, toast }, { machine }) => {
  const all = fleet(height, climbs), material = once('bicicleta', () => new THREE.MeshLambertMaterial({ vertexColors: true }))
  const views = all.map((bike) => new BikeView(bike, material)), group = new THREE.Group()
  for (const [i, { at, heading, bikes }] of STANDS.entries()) {
    const mesh = new THREE.Mesh(rack(bikes), material)
    mesh.position.set(at[0], 0.09 + height(...at), -at[1])
    mesh.rotation.y = -heading
    mesh.name = `paraciclo ${i}`
    group.add(mesh)
    for (let k = 0; k <= bikes; k++) {
      const beside = (k - bikes / 2) * 0.75, p = (a: number, b: number): Point => [at[0] + Math.cos(heading) * (beside + b) + Math.sin(heading) * a, at[1] - Math.sin(heading) * (beside + b) + Math.cos(heading) * a]
      walls.thing([p(-0.1, -0.03), p(-0.1, 0.03), p(0.45, 0.03), p(0.45, -0.03)], 0.72)
    }
  }
  group.add(...views.map((v) => v.group))
  scene.add(group)
  let ridden: Bike | null = null, last: Bike | null = null, coasted = 0, rang = false
  const reach = light ? 120 : 220

  const home = (bike: Bike) => Object.assign(bike, { x: bike.home.at[0], y: bike.home.at[1], heading: bike.home.heading, speed: 0, lean: 0, steer: 0, floor: height(...bike.home.at), climb: climbs(...bike.home.at, bike.home.heading) })
  const show = (bike: Bike) => {
    const view = views[all.indexOf(bike)]
    view.group.visible = bike === ridden || Math.hypot(bike.x - player.x, bike.y - player.y) < reach
    if (view.group.visible) view.update(bike, bike === ridden)
  }
  /** A roda da frente e a de trás também não entram na parede. */
  const clear = () => {
    const sin = Math.sin(player.heading), cos = Math.cos(player.heading)
    for (const end of [0.6, -0.45]) {
      const x = player.x + sin * end, y = player.y + cos * end, [qx, qy] = walls.move(x, y, 0, 0, 0.3, player.above, player.level)
      if (Math.hypot(qx - x, qy - y) > 1e-4) player.shove(qx - x, qy - y)
    }
  }

  return {
    states: [{
      name: 'pedalando', to: ['a pé'],
      controls: true, visible: true, afoot: false, girth: 0.5,
      buttons: { run: [texto('jogo.rapido'), 'correr'], jump: [texto('jogo.sino'), 'buzina'] },
      camera: () => ({ eye: 1.75, full: 5.8 }),
      speed: () => ridden!.speed,
      restrain(top, at) {
        const bike = ridden!
        if (Math.abs(bike.speed) > top) bike.speed = Math.sign(bike.speed) * top
        if (at) [bike.x, bike.y] = [player.x, player.y] = at
      },
      enter() {
        ridden = last!
        Object.assign(ridden, { speed: 0, steer: 0, lean: 0 })
        // Quem está em cima da ponte continua em cima dela.
        player.ride(ridden.x, ridden.y, ridden.heading, ridden.floor)
      },
      leave(forced) {
        const bike = ridden!
        if (!forced && Math.abs(bike.speed) > 3.5) {
          toast(texto('avisos.bicicleta_andando'), 2)
          return false
        }
        bike.speed = bike.lean = player.speed = 0
        ridden = null
        // Desce para o lado livre; apertado dos dois, fica onde está e sai andando.
        const sin = Math.sin(bike.heading), cos = Math.cos(bike.heading)
        for (const side of [-0.7, 0.7]) {
          const to: Point = [bike.x + cos * side, bike.y - sin * side]
          if (walls.sight(bike.x, bike.y, ...to, player.floor + 0.6) < 1 || walls.clearance(...to, 0.4, player.above, player.level) < 0.36) continue
          ;[player.x, player.y] = to
          break
        }
        return true
      },
      step(dt, intent) {
        const bike = ridden!, before: Point = [player.x, player.y], floor = player.floor
        pedal(bike, intent, dt)
        Object.assign(player, { heading: bike.heading, speed: bike.speed })
        const outside = player.advance(dt, false)
        const [px, py] = life.push(player.x, player.y, player.floor)
        if (px || py) player.shove(px, py)
        clear()
        // Escadaria só se desce: subindo, a roda trava no primeiro degrau.
        if (!player.aloft && stairs(player.x, player.y) > stairs(...before)) [player.x, player.y] = before
        if (player.floor > floor && passages.steps(player.x, player.y, player.floor)) {
          ;[player.x, player.y] = before
          player.floor = floor
        }
        if (outside) toast(texto('avisos.fim_do_mapa'), 2)

        const ahead = (player.x - before[0]) * Math.sin(bike.heading) + (player.y - before[1]) * Math.cos(bike.heading), want = bike.speed * dt
        if (Math.abs(want) > 1e-3 && ahead / want < 0.75) {
          if (Math.abs(bike.speed) > 3) ambience.knock(Math.abs(bike.speed) * 0.5)
          bike.speed *= Math.max(0, ahead / want) * 0.9
        }
        if (!player.aloft && street.bump(player.x, player.y, bike.heading, bike.speed)) {
          ambience.knock(4)
          bike.speed *= 0.7
        }
        if (Math.abs(ahead) > 0.01) {
          const up = Math.max(-0.5, Math.min(0.5, (player.floor - floor) / ahead))
          bike.climb += (up - bike.climb) * Math.min(1, dt * 5)
        }
        Object.assign(bike, { x: player.x, y: player.y, floor: player.floor + player.height })
        player.cycle(bike.climb, bike.lean, bike.pedals)
        input.follow(bike.heading, Math.abs(bike.speed) > 0.8 ? dt * 2.4 : 0)

        // Na banguela, só a catraca; pedalando, silêncio.
        if (intent.y <= 0.08 && Math.abs(bike.speed) > 1.2 && (coasted += Math.abs(ahead)) > 0.42) {
          coasted = 0
          road.tick()
        }
        if (intent.horn && !rang) road.bell()
        rang = !!intent.horn
        life.rolling = { x: bike.x, y: bike.y, z: bike.floor, heading: bike.heading, speed: bike.speed + (rang ? 9 : 0), length: 1.7, width: 0.6, horn: rang }
      },
      offers: () => [{ text: texto('jogo.descer'), at: [player.x, player.y], reach: 1, act: () => { machine.change('a pé') } }],
    }],
    offers: () => all.map((bike) => ({
      text: texto('jogo.pedalar'), at: [bike.x, bike.y], reach: 1.7, priority: 4, floor: bike.floor,
      act() {
        last = bike
        machine.change('pedalando')
      },
    })),
    update() {
      for (const bike of all) {
        if (bike !== last && bike !== ridden && Math.hypot(bike.x - player.x, bike.y - player.y) > LOST && bike.x !== bike.home.at[0]) home(bike)
        show(bike)
      }
    },
    reset() {
      last = null
      all.forEach(home)
    },
  }
}
