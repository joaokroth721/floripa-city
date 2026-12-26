import { ITENS, type ItemId } from './itens.ts'

/** Mostra em tela cheia a figura de um item, atrás da caixa de conversa; null a tira. */
export function picture(id: ItemId | null) {
  const box = document.getElementById('picture')!
  box.hidden = !id
  box.innerHTML = id ? drawing(id) : ''
}

/** A figura de um item, para a tela e para a mochila; vazio se ele não tiver uma. */
export const drawing = (id: string) => { const { figure } = ITENS[id as ItemId] as { figure?: string }; return figure ? `<svg viewBox="0 0 400 400" aria-hidden="true">${figure}</svg>` : '' }
