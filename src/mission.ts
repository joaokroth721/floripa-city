import type { Point } from './types.ts'

export interface Contact { id: string; name: string; at: Point; facing: number; look: number }
export interface Talk { who: string; lines: string[] }
type State = 'livre' | 'entregando' | 'voltando' | 'feita'

export const TIME = 240 // segundos até o gelo derreter

/** Personagens fictícios da missão. */
export const NILO: Contact = { id: 'nilo', name: 'Seu Nilo', at: [-271.4, 298.8], facing: 2.6, look: 23 }
export const CLIENTS: Contact[] = [
  { id: 'zenaide', name: 'Dona Zenaide', at: [-186, 246], facing: 0.55, look: 14 },
  { id: 'didi', name: 'Seu Didi', at: [22, 263.5], facing: -0.6, look: 35 },
  { id: 'marlene', name: 'Dona Marlene', at: [50, 359.5], facing: 3.55, look: 6 },
]
const PLACES = ['no Largo da Alfândega', 'na Velha Figueira', 'em frente à Catedral']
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
    if (this.state === 'entregando') return `Entregue o peixe ${PLACES[this.step]}`
    if (this.state === 'voltando') return 'Volte ao Seu Nilo, no Mercado'
    return this.state === 'feita' ? 'Passeio livre. Seu Nilo tem mais entregas' : 'Fale com Seu Nilo, no vão do Mercado'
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
      if (this.state === 'entregando') return say(`O peixe não vai sozinho! Leva ${PLACES[this.step]}, rápido.`)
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
