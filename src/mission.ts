import { type PlaceId, type Spot, spot, type SpotName } from './places/index.ts'

/** place e meet: id do lugar e ponto de encontro; a posição e o rumo vêm da ficha. */
export interface Contact extends Spot { id: string; name: string; look: number; place: PlaceId; meet: string }
export interface Talk { who: string; lines: string[] }
type State = 'livre' | 'entregando' | 'voltando' | 'feita'

export const TIME = 240 // segundos até o gelo derreter

/** Alguém que espera em um ponto de encontro de um lugar. */
const waits = <K extends PlaceId>(id: string, name: string, look: number, place: K, meet: SpotName<K>): Contact =>
  ({ id, name, look, place, meet, ...spot(place, meet) })

/** Personagens fictícios da missão. */
export const NILO = waits('nilo', 'Seu Nilo', 23, 'mercado', 'vao')
export const CLIENTS: Contact[] = [
  waits('zenaide', 'Dona Zenaide', 14, 'alfandega', 'largo'),
  waits('didi', 'Seu Didi', 35, 'figueira', 'banco'),
  waits('marlene', 'Dona Marlene', 6, 'catedral', 'frente'),
]
const THANKS: string[][] = [
  ['Ô, meu filho, chegou na hora! Estou aqui na renda desde cedo.', 'Agora vai até a figueira da Praça XV, que o Didi já está reclamando de fome.'],
  ['Até que enfim! Já perdi duas partidas de dominó esperando esse peixe.', 'Falta a Marlene, na frente da Catedral. Corre, que esse gelo não espera ninguém!'],
  ['Que beleza de peixe, fresquinho ainda!', 'Diz pro Nilo que domingo tem pirão lá em casa. E avisa que está tudo entregue.'],
]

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
    if (this.state === 'entregando') return `Entregue o peixe ${CLIENTS[this.step].text}`
    if (this.state === 'voltando') return 'Volte ao Seu Nilo, no Mercado'
    return this.state === 'feita' ? 'Passeio livre. Seu Nilo tem mais entregas' : `Fale com Seu Nilo, ${NILO.text}`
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
    const say = (...lines: string[]): Talk => ({ who: contact.name, lines })
    if (contact.id === 'nilo') {
      if (this.state === 'entregando') return say(`O peixe não vai sozinho! Leva ${CLIENTS[this.step].text}, rápido.`)
      if (this.state === 'voltando') {
        const used = TIME - this.left, record = this.best === null || used < this.best
        this.best = record ? used : this.best
        this.state = 'feita'
        return say(`Tudo entregue em ${clock(used)}, e o gelo nem derreteu!${record ? ' É o teu melhor tempo.' : ` O teu melhor é ${clock(this.best!)}.`}`,
          'Se quiseres tentar mais rápido, é só falar comigo de novo.')
      }
      this.state = 'entregando'
      this.step = 0
      this.left = TIME
      return say('Bom dia! Chegou tainha fresquinha e o meu ajudante sumiu.',
        'Preciso de três entregas: Dona Zenaide no Largo da Alfândega, Seu Didi na figueira da praça e Dona Marlene em frente à Catedral.',
        `O gelo aguenta ${TIME / 60} minutos. A pé dá tempo, mas não dá para passear!`)
    }
    if (this.running && CLIENTS[this.step].id === contact.id) {
      const lines = THANKS[this.step++]
      if (this.step === CLIENTS.length) this.state = 'voltando'
      return say(...lines)
    }
    return say(this.state === 'livre' || this.state === 'feita' ? 'Bom dia! Se vires o Nilo no Mercado, diz que estou esperando o meu peixe.' : 'Obrigado, viu? Vai com cuidado.')
  }
}

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
