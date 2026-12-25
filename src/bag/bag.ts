import { type Dict, isDict } from '../save/format.ts'
import type { Part } from '../save/session.ts'
import { type Item, ITENS } from './itens.ts'
import { VALORES } from './valores.ts'

// Mochila e dinheiro: só regras, sem tela, para poder ser testado.

/** Lugares na mochila; itens de missão não contam. */
export const SLOTS = 12

/** done: quantos entraram ou saíram. É tudo ou nada: se não couber ou faltar, nada muda e why diz por quê. */
export type Result = { ok: true; done: number } | { ok: false; done: 0; why: 'cheia' | 'faltam' | 'desconhecido' }
const no = (why: 'cheia' | 'faltam' | 'desconhecido'): Result => ({ ok: false, done: 0, why })
const whole = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) > 0 && (v as number) <= max

export class Bag {
  readonly fichas: Record<string, Item>
  readonly slots: number
  /** Na ordem em que entraram. */
  private held = new Map<string, number>()
  changed = () => {}

  constructor(fichas: Record<string, Item> = ITENS, slots = SLOTS) {
    this.fichas = fichas
    this.slots = slots
  }

  count(id: string) { return this.held.get(id) ?? 0 }
  list() { return [...this.held].map(([id, count]) => ({ id, count, item: this.fichas[id] })) }
  private room(id: string, count: number) { const { quest, stack } = this.fichas[id]; return quest ? 0 : Math.ceil(count / stack) }
  get used() { return [...this.held].reduce((sum, [id, count]) => sum + this.room(id, count), 0) }

  add(id: string, count = 1): Result {
    if (!Object.hasOwn(this.fichas, id) || !whole(count, 1e6)) return no('desconhecido')
    const had = this.count(id)
    if (this.used - this.room(id, had) + this.room(id, had + count) > this.slots) return no('cheia')
    this.held.set(id, had + count)
    this.changed()
    return { ok: true, done: count }
  }

  remove(id: string, count = 1): Result {
    if (!Object.hasOwn(this.fichas, id) || !whole(count, 1e6)) return no('desconhecido')
    const left = this.count(id) - count
    if (left < 0) return no('faltam')
    if (left) this.held.set(id, left)
    else this.held.delete(id)
    this.changed()
    return { ok: true, done: count }
  }

  clear() {
    this.held.clear()
    this.changed()
  }
}

/** motivo: id de uma razão; o texto dela fica em ui.ts. */
export interface Entry { valor: number; motivo: string }
export const HISTORY = 10
/** R$ 999.999,99. */
export const RICH = 999_999_99

/** Dinheiro em centavos inteiros: reais com vírgula somariam errado. */
export class Wallet {
  balance = 0
  /** Do mais novo ao mais antigo. */
  history: Entry[] = []
  /** Chamado depois de cada entrada ou saída; entry null quando tudo mudou de uma vez. */
  changed: (entry: Entry | null) => void = () => {}

  /** valor negativo é gasto. Recusa o que não for centavo inteiro ou deixaria o saldo abaixo de zero. */
  move(valor: number, motivo: string): boolean {
    if (!Number.isInteger(valor) || !valor || this.balance + valor < 0) return false
    this.balance = Math.min(RICH, this.balance + valor)
    const entry = { valor, motivo }
    this.history = [entry, ...this.history].slice(0, HISTORY)
    this.changed(entry)
    return true
  }

  set(balance: number, history: Entry[]) {
    this.balance = balance
    this.history = history
    this.changed(null)
  }
}

interface Saved { itens: [string, number][]; dinheiro: number; historico: Entry[]; outros: Dict }

/** A parte da mochila e do dinheiro no jogo salvo. */
export function bagPart(bag: Bag, wallet: Wallet): Part<any> {
  /** Itens de outra versão do jogo: não aparecem, mas voltam para o arquivo. */
  let outros: Dict = {}
  return {
    id: 'inventario',
    write: () => ({
      itens: { ...outros, ...Object.fromEntries(bag.list().map(({ id, count }) => [id, count])) },
      dinheiro: wallet.balance, historico: wallet.history,
    }),
    check(raw): Saved | null {
      if (!isDict(raw)) return null
      const all = isDict(raw.itens) ? Object.entries(raw.itens) : [], known = (id: string) => Object.hasOwn(bag.fichas, id)
      const { dinheiro, historico } = raw
      return {
        itens: all.filter((e): e is [string, number] => known(e[0]) && whole(e[1], 9999)),
        outros: Object.fromEntries(all.filter(([id]) => !known(id))),
        dinheiro: whole(dinheiro, Infinity) ? Math.min(RICH, dinheiro) : 0,
        historico: (Array.isArray(historico) ? historico : []).filter((e): e is Entry => isDict(e) && Number.isInteger(e.valor)
          && Math.abs(e.valor as number) <= RICH && typeof e.motivo === 'string' && e.motivo.length <= 40)
          .slice(0, HISTORY).map(({ valor, motivo }) => ({ valor, motivo })),
      }
    },
    apply(saved: Saved) {
      outros = saved.outros
      bag.clear()
      // O que passar do limite da mochila fica de fora.
      for (const [id, count] of saved.itens) bag.add(id, count)
      wallet.set(saved.dinheiro, saved.historico)
    },
    fresh(_, novo) {
      outros = {}
      bag.clear()
      wallet.set(novo ? VALORES.comeco : 0, [])
    },
  }
}
