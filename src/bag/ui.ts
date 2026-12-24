import type { Bag, Wallet } from './bag.ts'

/** Todos os textos da mochila e do dinheiro. */
export const TEXT = {
  open: 'Abrir mochila',
  openWith: (items: number) => `Abrir mochila, ${items} ${items > 1 ? 'itens' : 'item'}`,
  empty: 'Nada na mochila.',
  used: (used: number, all: number) => `${used} de ${all} lugares ocupados`,
  quest: 'De missão, não ocupa lugar',
  reasons: { entrega: 'Entrega', bonus: 'Gorjeta do gelo' } as Record<string, string>,
  other: 'Outros',
}

const SPACE = '\u00a0'
/** Centavos como se lê em português: R$ 1.234,50. */
export function reais(cents: number): string {
  const [whole, rest] = (Math.abs(cents) / 100).toFixed(2).split('.')
  return `${cents < 0 ? '−' : ''}R$${SPACE}${whole.replace(/\B(?=(\d{3})+$)/g, '.')},${rest}`
}
const why = (motivo: string) => Object.hasOwn(TEXT.reasons, motivo) ? TEXT.reasons[motivo] : TEXT.other

const byId = (id: string) => document.getElementById(id)!
const make = (tag: string, text = '', kind = '') => {
  const e = document.createElement(tag)
  e.textContent = text
  if (kind) e.className = kind
  return e
}

/** Saldo e aviso de ganho em jogo, e o painel "Mochila". */
export class BagUi {
  private bag: Bag
  private wallet: Wallet
  private timer = 0

  constructor(bag: Bag, wallet: Wallet) {
    this.bag = bag
    this.wallet = wallet
    wallet.changed = (entry) => {
      this.hud()
      if (entry) this.gain(entry.valor, why(entry.motivo))
    }
    bag.changed = () => this.hud()
    this.hud()
  }

  private hud() {
    const { balance, history } = this.wallet
    // Quem ainda não ganhou nada não precisa ver um zero.
    byId('money').hidden = !balance && !history.length
    byId('balance').textContent = reais(balance)
    const items = this.bag.list().reduce((sum, { count }) => sum + count, 0), badge = byId('bag-count')
    badge.hidden = !items
    badge.textContent = String(items)
    byId('bag').setAttribute('aria-label', items ? TEXT.openWith(items) : TEXT.open)
  }

  private gain(cents: number, text: string) {
    const box = byId('gain')
    box.textContent = `${cents > 0 ? '+' : ''}${reais(cents)}  ${text}`
    box.classList.add('on')
    clearTimeout(this.timer)
    this.timer = window.setTimeout(() => {
      box.classList.remove('on')
      box.textContent = '' // vazio não ocupa lugar
    }, 5000)
  }

  /** Refaz o painel; o jogo está parado enquanto ele aparece. */
  opened() {
    const { bag, wallet } = this, list = byId('bag-list'), money = byId('bag-history')
    byId('bag-balance').textContent = reais(wallet.balance)
    byId('bag-room').textContent = TEXT.used(bag.used, bag.slots)
    list.replaceChildren(...bag.list().map(({ count, item }) => {
      const row = make('li'), art = make('span', '', 'art'), about = make('div')
      art.innerHTML = `<svg viewBox="0 0 48 48" aria-hidden="true">${item.art}</svg>`
      about.append(make('strong', item.name), make('p', item.about))
      if (item.quest) about.append(make('small', TEXT.quest))
      row.append(art, about, make('b', `× ${count}`))
      return row
    }))
    if (!list.children.length) list.append(make('li', TEXT.empty, 'none'))
    byId('bag-earned').hidden = !wallet.history.length
    money.replaceChildren(...wallet.history.map(({ valor, motivo }) => {
      const row = make('li')
      row.append(make('span', why(motivo)), make('b', (valor > 0 ? '+' : '') + reais(valor)))
      return row
    }))
  }
}
