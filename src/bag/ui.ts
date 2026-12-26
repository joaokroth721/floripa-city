import type { Bag, Wallet } from './bag.ts'
import { drawing } from './lembrancas.ts'
import { texto } from '../textos/index.ts'

/** Textos da mochila e do dinheiro; as frases estão em textos/. */
export const TEXT = {
  open: texto('acessibilidade.abrir_mochila'),
  openWith: (items: number) => texto('acessibilidade.abrir_mochila_com', { itens: items }),
  empty: texto('mochila.vazia'),
  used: (used: number, all: number) => texto('mochila.lugares', { usados: used, total: all }),
  quest: texto('mochila.de_missao'),
  keep: texto('mochila.lembranca'),
  look: texto('mochila.ver'),
  reasons: { entrega: texto('mochila.motivo_entrega'), bonus: texto('mochila.motivo_bonus'), corrida: texto('mochila.motivo_corrida'), divida: texto('mochila.motivo_divida'), aposta: texto('mochila.motivo_aposta') } as Record<string, string>,
  other: texto('mochila.motivo_outros'),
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
    list.replaceChildren(...bag.list().map(({ id, count, item }) => {
      const row = make('li'), art = make('span', '', 'art'), about = make('div')
      art.innerHTML = `<svg viewBox="0 0 48 48" aria-hidden="true">${item.art}</svg>`
      about.append(make('strong', item.name), make('p', item.about))
      if (item.quest) about.append(make('small', item.keep ? TEXT.keep : TEXT.quest))
      row.append(art, about, make('b', `× ${count}`))
      if (item.figure) {
        const closer = make('details')
        closer.innerHTML = drawing(id)
        closer.prepend(make('summary', TEXT.look))
        row.append(closer)
      }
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
