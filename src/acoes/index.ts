import type * as THREE from 'three'
import type { Ambience } from '../audio.ts'
import type { Walls } from '../collision.ts'
import type { Input } from '../input.ts'
import type { Life } from '../life.ts'
import type { Missions } from '../missoes/motor.ts'
import type { PersonagemId } from '../missoes/personagens.ts'
import type { Figure } from '../pessoas/elenco.ts'
import type { Intent, Player } from '../player.ts'
import type { Street } from '../street.ts'
import type { Point } from '../types.ts'
import type { Weather } from '../weather.ts'
import { RoadSounds } from '../roadsounds.ts'
import { onFoot } from './a-pe.ts'
import { benches } from './banco.ts'
import { bikes } from './bicicleta.ts'
import { pets } from './bichos.ts'
import { cars } from './carro.ts'
import { carrying } from './carregar.ts'
import { talks } from './conversa.ts'
import { races } from './corrida.ts'
import { Machine, type State } from './estados.ts'
import { Interactions, KEYS, type Offer, type Source } from './interacoes.ts'

/** O que uma ação pode usar do jogo. */
export interface Game {
  player: Player; life: Life; input: Input; walls: Walls; street: Street; ambience: Ambience
  mission: Missions; weather: Weather; scene: THREE.Scene; limit: Point[]
  /** Celular: menos peças. */
  light: boolean
  view: HTMLElement
  toast(text: string, seconds?: number): void
  /** Clarão curto, em vez de um salto seco. */
  veil(): void
  /** O corpo de quem faz parte das missões, para quem precisa movê-lo. */
  figure(who: PersonagemId): Figure
  /** Sons de quem anda sobre rodas. */
  road: RoadSounds
}

/** Uma ação: o que oferece a quem está perto e, se precisar, o estado em que deixa quem joga. */
export interface Action {
  states?: State[]
  offers?: Source
  /** Roda a cada passo, em qualquer estado. */
  update?(dt: number): void
  /** Volta ao começo do jogo. */
  reset?(): void
}
export type Maker = (game: Game, actions: Actions) => Action

/** Tudo o que se pode fazer. Ação nova: um arquivo nesta pasta e uma linha aqui. O primeiro traz o estado de repouso. */
const ACTIONS: Maker[] = [onFoot, talks, cars, bikes, benches, carrying, pets, races]

export class Actions {
  readonly interactions = new Interactions()
  readonly machine: Machine
  readonly game: Game
  private all: Action[]

  /** changed: chamado depois de toda troca de estado. */
  constructor(base: Omit<Game, 'road'>, changed: (now: State) => void, makers = ACTIONS) {
    const game = this.game = { ...base, road: new RoadSounds(() => base.ambience.out) }
    this.machine = new Machine((now) => {
      game.player.body.visible = now.visible
      game.input.assign(now.buttons)
      game.life.rolling = null
      game.road.hush()
      changed(now)
    })
    this.all = makers.map((make) => make(game, this))
    for (const { states, offers } of this.all) {
      states?.forEach((state) => this.machine.add(state))
      if (offers) this.interactions.add(offers)
    }
    game.input.assign(this.now.buttons)
  }

  get now() { return this.machine.now }

  /** O que dá para fazer agora, na ordem das teclas. */
  options(): Offer[] { return (this.now.offers?.() ?? this.interactions.around(this.game.player, this.game.mission.strict)).slice(0, KEYS.length) }

  /** Aciona a opção de número n, se ainda existir. */
  use(n: number) { this.options()[n]?.act() }

  step(dt: number, intent: Intent) {
    // Quem mexe direto em life.driving, como os roteiros de teste, não pode deixar o estado para trás.
    const { life: { driving } } = this.game
    if (!!driving !== this.machine.is('dirigindo')) {
      this.machine.reset()
      this.game.life.driving = driving
      if (driving) this.machine.change('dirigindo')
    }
    this.now.step(dt, intent)
    if (!this.machine.is('dirigindo')) this.game.ambience.engine(null)
    for (const action of this.all) action.update?.(dt)
  }

  /** Recomeço: solta tudo, de qualquer estado. */
  reset() {
    this.machine.reset()
    for (const action of this.all) action.reset?.()
  }
}
