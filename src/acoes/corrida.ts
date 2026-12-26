import { type Other, Race, Runner, Track } from '../missoes/corrida.ts'
import { PERSONAGENS } from '../missoes/personagens.ts'
import { STRIDE } from '../crowd.ts'
import { ground } from '../relief.ts'
import type { Point } from '../types.ts'
import type { Maker } from './index.ts'
import { fraseCom } from '../textos/index.ts'

/** Depois da corrida: segundos de descanso, volta trotando a esta velocidade, e a esta distância já volta sem ninguém ver, em metros. */
const REST = 10, JOG = 5, UNSEEN = 300
/** Entre os dois na largada, em metros: perto o bastante para se verem na tela de um celular em pé. */
const APART = 1.3
/** Até onde do fim da corrida ainda se oferece outra, em metros. */
const AGAIN = 60

/** Corrida contra alguém das missões: põe os dois na largada, move o adversário e avisa a missão de quem ganhou. */
export const races: Maker = ({ player, input, life, mission, toast, veil, figure }, { machine }) => {
  /** Quem está fora do ponto de encontro: correndo, descansando ou voltando. */
  let rival: Runner | null = null
  /** Acabada a corrida: até onde ele ainda vai, e quanto falta de descanso. */
  let until = 0, rest = 0
  /** Onde a última corrida acabou. */
  let ended: Point | null = null

  const others = (): Other[] => machine.is('a pé') ? [player, ...life.crowd.people] : life.crowd.people
  /** Leva o corpo para onde o corredor está. */
  const show = (dt: number, way = 1) => {
    const f = figure(mission.busy!), [x, y] = rival!.at, dx = x - f.x, dy = y - f.y, moved = Math.hypot(dx, dy)
    const want = rival!.speed > 0.3 ? rival!.track.heading(rival!.s) + (way < 0 ? Math.PI : 0) : mission.race ? rival!.track.heading(0) : Math.atan2(player.x - x, player.y - y)
    Object.assign(f, { x, y, z: ground(x, y, f.z), speed: rival!.speed, phase: f.phase + moved * STRIDE })
    f.heading += Math.atan2(Math.sin(want - f.heading), Math.cos(want - f.heading)) * Math.min(1, dt * 8)
  }
  const home = () => {
    if (mission.busy) {
      const { at: [x, y], facing: heading } = PERSONAGENS[mission.busy]
      Object.assign(figure(mission.busy), { x, y, heading, z: undefined, speed: 0 })
    }
    rival = mission.race = mission.busy = null
  }
  /** Quem joga vai para o lado do adversário, atrás da linha. */
  const line = () => {
    const { track, lane } = rival!, [x, y] = track.at(-0.3, lane + (lane < 0 ? APART : -APART))
    player.ride(x, y, track.heading(0), ground(x, y))
    input.yaw = player.heading
  }
  const begin = () => {
    const { contra, caminho, folga, ritmo } = mission.dash!, track = new Track(caminho), [, lane] = track.local(...PERSONAGENS[contra].at)
    home()
    ended = null
    rival = new Runner(track, lane, folga)
    mission.busy = contra
    mission.race = new Race(rival, ritmo, folga + 1.5)
    line()
    veil()
  }
  const end = (seconds: number | null, lost = true) => {
    ended = [player.x, player.y]
    mission.finish(seconds, lost)
    mission.race = null
    // Quem perde também cruza a linha, e os dois se encontram lá.
    until = lost ? rival!.track.length + 2 : rival!.s
    rest = REST
  }

  return {
    offers() {
      const { again } = mission
      if (!again || !ended || Math.hypot(ended[0] - player.x, ended[1] - player.y) > AGAIN) return []
      return [{ text: fraseCom(again.denovo, {}), at: [player.x, player.y], reach: 1, priority: 2, act: () => mission.rematch() }]
    },
    update(dt) {
      const { dash, race } = mission
      if (dash && !race) {
        // Espera a conversa, ou o jogo salvo, terminar de abrir.
        if (input.enabled && machine.is('a pé')) begin()
      } else if (race && !dash) home()
      else if (dash && race) {
        if (!machine.is('a pé')) {
          toast(fraseCom(dash.so_a_pe, {}), 4)
          end(null, false)
        } else {
          const news = race.step(dt, player, life.crowd.people)
          if (news === 'queimou') {
            toast(fraseCom(dash.queimou, {}), 3)
            line()
          } else if (news === 'ja') {
            toast(fraseCom(dash.ja, {}), 1)
            mission.shout()
          } else if (news) end(news === 'venceu' ? race.time : null)
        }
        show(dt)
      } else if (rival) {
        const arriving = rest > 0 && rival.s < until, way = rest > 0 ? 1 : -1, [x, y] = rival.at
        if (!arriving) rest -= dt
        rival.step(dt, arriving || way < 0 ? JOG : 0, others(), way)
        show(dt, way)
        if (rival.s <= 0 || Math.hypot(x - player.x, y - player.y) > UNSEEN) home()
      }
    },
    reset() {
      home()
      ended = null
    },
  }
}
