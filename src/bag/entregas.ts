import { CLIENTS, type Mission } from '../mission.ts'
import type { Bag, Wallet } from './bag.ts'
import type { ItemId } from './itens.ts'
import { bonus, VALORES } from './valores.ts'

const FISH: ItemId = 'tainha'

/** Quantos peixes quem joga deve ter neste ponto da missão. */
export const due = (mission: Mission) => mission.running ? CLIENTS.length - mission.step : 0

/** Acerta os peixes com a missão, para um jogo salvo com as duas partes em desacordo não ficar sem saída. */
export function square(mission: Mission, bag: Bag) {
  const gap = due(mission) - bag.count(FISH)
  if (gap > 0) bag.add(FISH, gap)
  else if (gap < 0) bag.remove(FISH, -gap)
}

/** Liga a entrega do Seu Nilo à mochila e ao dinheiro. A missão não sabe de nenhum dos dois. */
export function reward(mission: Mission, bag: Bag, wallet: Wallet) {
  mission.listen(({ mission: which, kind, left }) => {
    if (which !== 'entregas') return
    square(mission, bag)
    if (kind === 'entregue') wallet.move(VALORES.entrega, 'entrega')
    // O que já foi pago fica, mesmo se o gelo derreter depois.
    if (kind === 'concluida' && bonus(left)) wallet.move(bonus(left), 'bonus')
  })
}
