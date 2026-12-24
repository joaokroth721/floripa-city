import { height } from '../relief.ts'
import type { Point } from '../types.ts'
import type { Maker } from './index.ts'

/** Ângulo das pernas com os pés no chão à frente do banco, e das mãos no colo. */
const POSE = [0.95, 0.95, 0.45, 0.45]

/** Sentar em qualquer peça da rua que tenha assento (seat, em src/objetos/catalogo.ts) e levantar. */
export const benches: Maker = ({ player, input, walls, street, life }, { machine }) => {
  type Bench = (typeof street.present)[number]
  let bench: Bench | null = null, heading = 0, moved = false, spot: Point = [0, 0]

  /** Para que lado o assento olha. */
  const facing = ({ angle, kind }: Bench): Point => [-Math.sin(angle) * kind.seat!.front, Math.cos(angle) * kind.seat!.front]
  /** Lugar do banco mais perto de quem chega: não é preciso sentar no meio. null se já não cabe mais ninguém. */
  const place = (b: Bench): Point | null => {
    const along = [Math.cos(b.angle), Math.sin(b.angle)], half = b.kind.size[0] / 2 - 0.4
    const want = Math.max(-half, Math.min(half, (player.x - b.x) * along[0] + (player.y - b.y) * along[1])), out = facing(b)
    // Lugares de quem já está sentado ou vindo sentar; na mesma ponta não cabem dois.
    const used = life.crowd.sitting(b.x, b.y, b.kind.size[0]).map(([x, y]) => (x - b.x) * along[0] + (y - b.y) * along[1])
    const at = [want, half, -half].find((k) => used.every((u) => Math.abs(u - k) > 0.7))
    if (at === undefined) return null
    return [b.x + along[0] * at + out[0] * 0.08, b.y + along[1] * at + out[1] * 0.08]
  }

  return {
    states: [{
      name: 'sentado', to: ['a pé'],
      controls: true, visible: true, afoot: false, girth: 0.3,
      buttons: { run: null, jump: ['Levantar', 'pular'] },
      camera: () => ({ eye: 1.25, full: 4.2 }),
      enter() {
        spot = place(bench!) ?? [bench!.x, bench!.y]
        const out = facing(bench!)
        heading = Math.atan2(out[0], out[1])
        // Quem chegou andando ainda está com o dedo na tecla: só levanta com um comando novo.
        moved = true
        player.stand(...spot)
      },
      leave() {
        const out = facing(bench!), side: Point = [out[1], -out[0]]
        for (const [ahead, beside] of [[0.75, 0], [0.75, 0.6], [0.75, -0.6], [0, 1.4], [0, -1.4], [-0.8, 0]]) {
          const x = bench!.x + out[0] * ahead + side[0] * beside, y = bench!.y + out[1] * ahead + side[1] * beside
          if (walls.clearance(x, y, 0.36) < 0.36 || walls.sight(...spot, x, y) < 1) continue
          player.stand(x, y)
          return true
        }
        // Cercado de coisas: fica em pé em cima do próprio assento, de onde sempre se desce pulando.
        player.stand(...spot, bench!.kind.seat!.high)
        return true
      },
      step(dt, intent) {
        const asked = Math.hypot(intent.x, intent.y) > 0.3
        // O banco foi arrancado por um carro, ou saiu de cena.
        if (bench!.body || intent.jump || (asked && !moved)) return void machine.change('a pé')
        moved &&= asked
        player.ride(...spot, heading)
        player.pose(bench!.kind.seat!.high + 0.09, 0.06, 0, POSE)
        input.follow(heading, dt * 1.5)
      },
      offers: () => [{ text: 'Levantar', at: spot, reach: 1, act: () => { machine.change('a pé') } }],
    }],
    offers: function* (me) {
      for (const b of street.present) {
        if (!b.kind.seat || b.body || Math.abs(b.x - me.x) + Math.abs(b.y - me.y) > 3) continue
        const at = place(b)
        if (at) yield { text: 'Sentar', at, reach: 1.25, floor: height(b.x, b.y), act: () => { bench = b; machine.change('sentado') } }
      }
    },
  }
}
