import type { Buttons } from '../input.ts'
import type { Intent } from '../player.ts'
import type { Point } from '../types.ts'
import type { Offer } from './interacoes.ts'

/** Acrescentar aqui o nome de um estado novo, como 'no barco' ou 'nadando'. */
export type StateName = 'a pé' | 'conversando' | 'sentado' | 'dirigindo' | 'pedalando' | 'carregando'

/** Um jeito de estar no jogo, com todas as suas regras. */
export interface State {
  name: StateName
  /** Para onde se pode ir daqui. Voltar ao primeiro estado com reset vale sempre. */
  to: StateName[]
  /** O jogo lê os controles? Falso enquanto uma janela pede resposta. */
  controls: boolean
  /** O corpo do personagem aparece? */
  visible: boolean
  /** O que fazem os dois botões de toque. */
  buttons: Buttons
  /** Está com os pés na rua: faz som de passos, derruba lixeira e é empurrado por carro. */
  afoot: boolean
  /** Meia largura de quem passa, para o que esbarra. */
  girth: number
  /** Câmera: altura do olhar a partir do piso e distância. */
  camera(): { eye: number; full: number }
  enter?(): void
  /** Sai do estado. Devolve false se agora não dá; com forced não pode recusar e precisa arrumar tudo. */
  leave?(forced: boolean): boolean
  /** Um passo da física. */
  step(dt: number, intent: Intent): void
  /** O que os botões de ação oferecem; sem isto, vale o que há em volta. */
  offers?(): Offer[]
  /** A rua à frente ainda não chegou: limita a velocidade a top e, com at, desfaz o passo e volta para ali. */
  restrain?(top: number, at?: Point): void
  /** Velocidade para o mostrador, em m/s. */
  speed?(): number
}

/** Guarda o estado atual e só aceita as trocas previstas. */
export class Machine {
  private states = new Map<StateName, State>()
  now!: State
  private changed: (now: State) => void

  /** changed: chamado depois de toda troca, para o resto do jogo acompanhar. */
  constructor(changed: (now: State) => void = () => {}) { this.changed = changed }

  /** O primeiro estado acrescentado é o de repouso. */
  add(state: State) {
    this.states.set(state.name, state)
    this.now ??= state
  }

  get names() { return [...this.states.keys()] }
  get(name: StateName) { return this.states.get(name) }
  is(name: StateName) { return this.now.name === name }

  /** Troca de estado. Devolve false, sem mexer em nada, se a troca não existe ou se ainda não dá para sair. */
  change(name: StateName): boolean {
    const next = this.states.get(name)
    if (!next || !this.now.to.includes(name) || this.now.leave?.(false) === false) return false
    this.set(next)
    return true
  }

  /** Larga tudo e volta ao repouso, de qualquer estado. */
  reset() {
    this.now.leave?.(true)
    this.set(this.states.values().next().value!)
  }

  private set(next: State) {
    this.now = next
    next.enter?.()
    this.changed(next)
  }
}
