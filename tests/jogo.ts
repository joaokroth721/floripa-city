import { Vector3 } from 'three'
import { type Action, type Actions as Kind, type Maker } from '../src/acoes/index.ts'
import { Walls } from '../src/collision.ts'
import { drive } from '../src/drive.ts'
import { park } from '../src/vagas.ts'
import { Player } from '../src/player.ts'
import { Weather } from '../src/weather.ts'
import { ROTEIROS } from '../src/missoes/index.ts'
import { Missions } from '../src/missoes/motor.ts'
import { type Figure, standing } from '../src/pessoas/elenco.ts'
import type { Point } from '../src/types.ts'
import { read } from './cidade.ts'

/** Página de mentira: só o que as ações mexem. */
const parts = new Map<string, any>()
export const element = (id: string) => {
  if (!parts.has(id)) parts.set(id, { id, hidden: false, textContent: '', focus() {}, addEventListener() {}, setAttribute(name: string, value: string) { this[name] = value }, classList: { toggle() {}, add() {}, remove() {} } })
  return parts.get(id)
}
// As peças do desenho não são usadas aqui, mas a página precisa existir para as ações.
Object.assign(globalThis, { document: { getElementById: element, body: element('body') } })

const { Actions } = await import('../src/acoes/index.ts')
export const STILL = { x: 0, y: 0, run: false, jump: false }

/** O jogo sem tela, em um descampado plano junto à orla, com um banco e um carro parados. */
export function game(makers?: Maker[], walls = new Walls([])) {
  const at: Point = [-250, 320], said: string[] = [], heard: string[] = []
  const limit: Point[] = [[-2000, -2000], [2000, -2000], [2000, 2000], [-2000, 2000]]
  const player = new Player(...at, walls, limit)
  const car = park('popular', at[0] + 20, at[1], 0, 0)
  const bench = { x: at[0], y: at[1] + 20, angle: 0, body: null as object | null, kind: { size: [1.75, 0.6, 0.86], seat: { high: 0.47, front: -1 } } }
  const life = {
    driving: null as typeof car | null, parked: [car], vehicles: [car], push: () => [0, 0], parking: { reset() {} }, crowd: { sitting: (): Point[] => [], people: [], remark() {}, bumped: (_: number) => false }, still: [], join() {}, sight: { to: () => Infinity, eye: new Vector3() },
    enter(c: typeof car) { this.driving = c },
    leave() { const c = this.driving!; if (Math.abs(c.speed) > 3) return null; this.driving = null; return [c.x + 2, c.y] },
    drive(dt: number, gas: number, wheel: number) { return drive(this.driving!, gas, wheel, dt, walls, []) },
  }
  const input = { buttons: null as object | null, yaw: 0, pitch: 0, enabled: false, assign(b: object) { this.buttons = b }, follow() {}, loosen() {}, walk() {}, reset() {}, capture() {} }
  const ambience = new Proxy({ out: null } as Record<string, unknown>, { get: (it, name) => name in it ? it[String(name)] : (value: unknown) => { heard.push(`${String(name)} ${value}`) } })
  const street = { present: [bench], strike: () => 0, bump: () => false }
  const cast: Record<string, Figure> = {}
  const actions = new Actions({
    player, life, input, walls, street, ambience, limit, light: true,
    mission: new Missions(ROTEIROS), weather: new Weather(), scene: { add() {} }, view: element('view'), toast: (t: string) => { said.push(t) },
    veil() {}, figure: (id: string) => cast[id] ??= standing('rui', 0, 0, 0),
  } as unknown as Kind['game'], () => {}, makers)
  return { at, player, car, bench, life, input, walls, street, actions, said, heard, machine: actions.machine }
}
export type { Action }
