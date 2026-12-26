import type { Parked } from '../drive.ts'
import { FROTA } from '../frota.ts'
import { Marks } from '../marks.ts'
import { passages } from '../passages.ts'
import { stairs } from '../stairs.ts'
import { type Point, within } from '../types.ts'
import type { Maker } from './index.ts'
import { fraseCom, texto } from '../textos/index.ts'

/** Ponto do eixo do carro mais perto de quem chega: um ônibus se alcança de qualquer porta. */
const beside = (c: Parked, me: { x: number; y: number }): Point => {
  const sin = Math.sin(c.heading), cos = Math.cos(c.heading), half = c.length / 2 - 0.8
  const at = Math.max(-half, Math.min(half, (me.x - c.x) * sin + (me.y - c.y) * cos))
  return [c.x + sin * at, c.y + cos * at]
}

/** Entrar em um carro estacionado, dirigir e descer. O jeito de cada carro está em src/frota.ts. */
export const cars: Maker = ({ player, life, input, street, ambience, mission, road, weather, scene, limit, toast }, { machine }) => {
  const marks = new Marks()
  scene.add(marks.mesh)
  let wanted: Parked | null = null
  /** O carro que a missão pede: o que se dirige ou o que espera quem joga. Se ele sumir, vem outro. */
  let cab: Parked | null = null, wait = 0

  /** Outro carro no lugar do de antes: quem estava a bordo volta ao embarque. */
  const replace = (car: Parked | null | undefined) => {
    if (!car) return
    cab = car
    mission.retry()
  }
  const errand = (dt: number) => {
    const { car, vaga } = mission, { driving } = life, kinds = car ? [car.tipo].flat() : [], fits = (c: Parked | null) => kinds.some((kind) => FROTA[kind] === c?.ficha)
    // Longe demais da vaga, o carro espera perto de quem joga.
    const there = vaga && Math.hypot(vaga.at[0] - player.x, vaga.at[1] - player.y) < 150, [x, y] = there ? vaga.at : [player.x, player.y]
    mission.aboard = fits(driving)
    if (!car) cab = null
    else if (mission.aboard) cab = driving
    else if ((!cab || !life.parked.includes(cab)) && (wait -= dt) <= 0) {
      wait = 0.5
      cab = null
      replace(life.parked.find((c) => fits(c) && Math.hypot(c.x - x, c.y - y) < (there ? 20 : 60)) ?? life.parking.bring(kinds[0], x, y))
    }
    if (!cab) mission.cab = null
    else if (mission.cab?.at[0] !== cab.x || mission.cab.at[1] !== cab.y) mission.cab = { at: [cab.x, cab.y], facing: cab.heading, text: '' }
  }

  /** Risca o chão com as rodas de trás. */
  const scratch = ({ x, y, z, heading, skid, ficha: { size } }: Parked) => {
    const sin = Math.sin(heading), cos = Math.cos(heading), dark = skid > 0.3 ? skid * (1 - weather.wet * 0.75) : 0
    for (const side of [-1, 1]) {
      const out = side * (size.width / 2 - 0.2), back = -size.axles / 2
      marks.drag(`${side}`, x + sin * back + cos * out, y + cos * back - sin * out, dark, z)
    }
  }
  const lift = () => { for (const side of ['-1', '1']) marks.drag(side, 0, 0, 0) }

  return {
    states: [{
      name: 'dirigindo', to: ['a pé'],
      controls: true, visible: false, afoot: false, girth: 1.1,
      buttons: { run: [texto('jogo.buzina'), 'buzina'], jump: [texto('jogo.freio'), 'freio'] },
      camera: () => {
        const { ficha: { camera }, speed } = life.driving!
        return { eye: camera.eye, full: camera.full + Math.abs(speed) * 0.06 }
      },
      speed: () => life.driving!.speed,
      restrain(top, at) {
        const car = life.driving!
        if (Math.abs(car.speed) > top) car.speed = Math.sign(car.speed) * top
        if (!at) return
        ;[car.x, car.y] = at
        car.side = 0
        player.ride(car.x, car.y, car.heading)
      },
      enter() {
        const car = life.driving ?? wanted!
        life.enter(car)
        car.speed = car.side = car.steer = 0
        input.pitch = 0.2
        player.ride(car.x, car.y, car.heading, car.z)
      },
      leave(forced) {
        const car = life.driving
        lift()
        if (!car) return true
        const moving = Math.abs(car.speed) > 3, spot = life.leave()
        if (!spot && !forced) {
          toast(moving ? texto('avisos.carro_andando') : texto('avisos.sem_espaco'), 2)
          return false
        }
        car.speed = car.side = car.skid = 0
        life.driving = null
        if (spot) player.stand(...spot)
        return true
      },
      step(dt, intent) {
        const car = life.driving!, { ficha } = car, before = [car.x, car.y, car.z], wet = weather.wet
        ambience.knock(street.strike(car, dt), street.sound)
        const bump = life.drive(dt, intent.y, intent.x, !!intent.hand, wet)
        if (bump > 1.5) ambience.knock(bump)
        if (bump > 3) life.crowd.event(ficha === FROTA.taxi ? 'taxi' : 'batida', car.x, car.y)
        const failed = mission.bump(bump)
        if (failed) toast(failed, 5)
        // Passagem de pedestre já barra no para-choque; nas outras, o limite é o fim delas, e não o da área desenhada.
        const nose = (car.length / 2 - 0.4) * Math.sign(car.speed), on = passages.on(car.x, car.y, car.z)
        const way = [on, passages.on(car.x + Math.sin(car.heading) * nose, car.y + Math.cos(car.heading) * nose, car.z)].find((p) => p?.k === 'pe')
        if (way || (on ? passages.closed(on, car.x, car.y) : !within(limit, car.x, car.y)) || stairs(car.x, car.y) > 0) {
          ;[car.x, car.y, car.z] = before
          car.speed *= -0.2
          car.side = 0
          toast(way?.id === 'ponte' ? texto('avisos.ponte_a_pe') : way ? texto('avisos.passarela_a_pe') : texto('avisos.fim_do_mapa'), 2)
        }
        player.ride(car.x, car.y, car.heading, car.z)
        input.follow(car.heading, Math.abs(car.speed) > 1 ? dt * 2.6 : 0)
        ambience.engine(Math.abs(car.speed), ficha.motor, ficha.top, Math.abs(intent.y))
        road.horn(!!intent.horn, ficha.horn)
        road.skid(car.skid, wet)
        scratch(car)
        // Quem ouve a buzina sai da frente antes.
        life.rolling = { x: car.x, y: car.y, z: car.z, heading: car.heading, length: car.length, width: car.width, horn: !!intent.horn, speed: car.speed + (intent.horn ? 14 : 0) }
      },
      offers: () => [{ text: texto('jogo.descer'), at: [player.x, player.y], reach: 1, act: () => { machine.change('a pé') } },
        ...mission.replies.map((o, n) => ({ text: fraseCom(o.texto, {}), at: [player.x, player.y] as Point, reach: 1, act: () => mission.reply(n) }))],
    }],
    offers: (me) => [...life.parked.map((c) => ({
      text: c.ficha.enter, at: beside(c, me), reach: 2.6, priority: 5, floor: c.z,
      act() {
        wanted = c
        machine.change('dirigindo')
      },
    })), ...mission.car && cab?.moved ? [{
      // Perdido, preso ou longe: sempre dá para continuar.
      text: fraseCom(mission.car.chamar, {}), at: [player.x, player.y] as Point, reach: 1, priority: -1,
      act() {
        const { tipo, aviso } = mission.car!, car = life.parking.bring([tipo].flat()[0], player.x, player.y)
        replace(car)
        toast(car ? fraseCom(aviso, {}) : texto('avisos.sem_vaga'), 4)
      },
    }] : []],
    update(dt) {
      marks.update(dt)
      errand(dt)
    },
    reset() {
      marks.clear()
      cab = null
      wait = 0
      life.parking.reset()
    },
  }
}
