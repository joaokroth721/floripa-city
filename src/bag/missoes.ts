import type { Missions } from '../missoes/motor.ts'
import type { Bag, Wallet } from './bag.ts'
import type { ItemId } from './itens.ts'
import { bonus } from './valores.ts'

/** Quantos deste item quem joga deve ter neste ponto das missões. */
export const due = (missions: Missions, id: ItemId) => missions.runs.filter((r) => r.state === 'andando')
  .flatMap(({ roteiro, step }) => roteiro.passos.slice(0, step))
  .reduce((sum, { entram, saem }) => sum + (entram?.[id] ?? 0) - (saem?.[id] ?? 0), 0)

/** Acerta os itens de missão, para um jogo salvo com as duas partes em desacordo não ficar sem saída. */
export function square(missions: Missions, bag: Bag) {
  for (const [id, { quest }] of Object.entries(bag.fichas)) {
    if (!quest) continue
    const gap = due(missions, id as ItemId) - bag.count(id)
    if (gap > 0) bag.add(id, gap)
    else if (gap < 0) bag.remove(id, -gap)
  }
}

/** Liga as missões à mochila e ao dinheiro. O motor não sabe de nenhum dos dois. */
export function reward(missions: Missions, bag: Bag, wallet: Wallet) {
  missions.listen(({ passo, left }) => {
    square(missions, bag)
    // O que já foi pago fica, mesmo se a missão falhar depois.
    if (passo?.paga) wallet.move(passo.paga.valor, passo.paga.motivo)
    if (passo?.gorjeta && bonus(left)) wallet.move(bonus(left), 'bonus')
  })
}
