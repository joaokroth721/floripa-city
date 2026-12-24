import { type PlaceId, type Spot, spot, type SpotName } from './places/index.ts'
import { falas, texto } from './textos/index.ts'

/** place e meet: id do lugar e ponto de encontro; a posição e o rumo vêm da ficha. */
export interface Contact extends Spot { id: string; name: string; look: number; place: PlaceId; meet: string }
export interface Talk { who: string; lines: string[] }
type State = 'livre' | 'entregando' | 'voltando' | 'feita'

export const TIME = 240 // segundos até o gelo derreter

/** Alguém que espera em um ponto de encontro de um lugar. */
const waits = <K extends PlaceId>(id: string, name: string, look: number, place: K, meet: SpotName<K>): Contact =>
  ({ id, name, look, place, meet, ...spot(place, meet) })

/** Personagens fictícios da missão. */
export const NILO = waits('nilo', texto('entregas.nome_nilo'), 23, 'mercado', 'vao')
export const CLIENTS: Contact[] = [
  waits('zenaide', texto('entregas.nome_zenaide'), 14, 'alfandega', 'largo'),
  waits('didi', texto('entregas.nome_didi'), 35, 'figueira', 'banco'),
  waits('marlene', texto('entregas.nome_marlene'), 6, 'catedral', 'frente'),
]
const THANKS = [falas('entregas.entrega_zenaide'), falas('entregas.entrega_didi'), falas('entregas.entrega_marlene')]

export type Event = 'falhou' | null

/** Entrega do peixe: três clientes, com o gelo derretendo, e a volta ao Mercado. */
export class Mission {
  state: State = 'livre'
  step = 0
  left = TIME
  best: number | null = null

  get contacts() { return [NILO, ...CLIENTS] }

  /** Com quem é preciso falar agora. */
  get target(): Contact { return this.state === 'entregando' ? CLIENTS[this.step] : NILO }

  get objective(): string {
    if (this.state === 'entregando') return texto('entregas.objetivo_entregar', { lugar: CLIENTS[this.step].text })
    if (this.state === 'voltando') return texto('entregas.objetivo_voltar')
    return this.state === 'feita' ? texto('entregas.objetivo_livre') : texto('entregas.objetivo_falar', { lugar: NILO.text })
  }

  get running() { return this.state === 'entregando' }

  /** O relógio só anda durante as entregas. */
  update(dt: number): Event {
    if (!this.running) return null
    this.left -= dt
    if (this.left > 0) return null
    this.reset()
    return 'falhou'
  }

  reset() {
    if (this.state !== 'feita') this.state = 'livre'
    this.step = 0
    this.left = TIME
    if (this.best === null) this.state = 'livre'
  }

  /** Alguém ao alcance de conversa. */
  near(x: number, y: number): Contact | null {
    return this.contacts.find((c) => Math.hypot(c.at[0] - x, c.at[1] - y) < 2.6) ?? null
  }

  /** Conversa com a pessoa e avança a missão quando for a vez dela. */
  talk(contact: Contact): Talk {
    const say = (lines: string[]): Talk => ({ who: contact.name, lines })
    if (contact.id === 'nilo') {
      if (this.state === 'entregando') return say(falas('entregas.sem_enrolar', { lugar: CLIENTS[this.step].text }))
      if (this.state === 'voltando') {
        const used = TIME - this.left, record = this.best === null || used < this.best
        this.best = record ? used : this.best
        this.state = 'feita'
        return say(record ? falas('entregas.fim_recorde', { tempo: clock(used) }) : falas('entregas.fim', { tempo: clock(used), melhor: clock(this.best!) }))
      }
      this.state = 'entregando'
      this.step = 0
      this.left = TIME
      return say(falas('entregas.pedido', { minutos: TIME / 60 }))
    }
    if (this.running && CLIENTS[this.step].id === contact.id) {
      const lines = THANKS[this.step++]
      if (this.step === CLIENTS.length) this.state = 'voltando'
      return say([...lines])
    }
    return say(this.state === 'livre' || this.state === 'feita' ? falas('entregas.cliente_espera') : falas('entregas.cliente_atendido'))
  }
}

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
