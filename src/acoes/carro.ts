import { height } from '../relief.ts'
import { stairs } from '../stairs.ts'
import { within } from '../types.ts'
import type { Maker } from './index.ts'

/** Entrar em um carro estacionado, dirigir e descer. */
export const cars: Maker = ({ player, life, input, street, deck, ambience, limit, toast }, { machine }) => {
  let wanted = life.parked[0]
  return {
    states: [{
      name: 'dirigindo', to: ['a pé'],
      controls: true, visible: false, afoot: false, girth: 1.1,
      buttons: { run: null, jump: null },
      camera: () => ({ eye: 1.9, full: 7.6 }),
      speed: () => life.driving!.speed,
      enter() {
        life.driving ??= wanted
        input.pitch = 0.2
        player.stand(life.driving.x, life.driving.y)
      },
      leave(forced) {
        const car = life.driving
        if (!car) return true
        const moving = Math.abs(car.speed) > 3, spot = life.leave()
        if (!spot && !forced) {
          toast(moving ? 'Pare o carro para descer.' : 'Não há espaço para descer aqui.', 2)
          return false
        }
        car.speed = 0
        life.driving = null
        ambience.engine(null)
        if (spot) player.stand(...spot)
        return true
      },
      step(dt, intent) {
        const car = life.driving!, before = [car.x, car.y]
        ambience.knock(street.strike(car, dt))
        life.drive(dt, intent.y, intent.x)
        if (!within(limit, car.x, car.y) || deck.blocks(car.x, car.y) || stairs(car.x, car.y) > 0) {
          ;[car.x, car.y] = before
          car.speed *= -0.2
          toast(deck.blocks(car.x + Math.sin(car.heading) * 2, car.y + Math.cos(car.heading) * 2) ? 'A ponte é só para quem está a pé.' : 'Por enquanto o mapa vai até aqui.', 2)
        }
        player.ride(car.x, car.y, car.heading)
        input.follow(car.heading, Math.abs(car.speed) > 1 ? dt * 2.6 : 0)
        ambience.engine(Math.abs(car.speed))
      },
      offers: () => [{ text: 'Descer', at: [player.x, player.y], reach: 1, act: () => { machine.change('a pé') } }],
    }],
    offers: () => life.parked.map((c) => ({
      text: 'Entrar no carro', at: [c.x, c.y], reach: 3.2, priority: 5, floor: height(c.x, c.y),
      act() {
        wanted = c
        machine.change('dirigindo')
      },
    })),
  }
}
