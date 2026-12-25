/** Todos os valores em dinheiro do jogo, em centavos. */
export const VALORES = {
  // O que o Davi traz no bolso quando chega à ilha.
  comeco: 40_00,
  // Uma entrega paga perto de uma corrida curta de motoboy: dinheiro de cafezinho, não de aluguel.
  entrega: 12_00,
  // Correndo sobram uns 2 minutos: o bônus vale mais ou menos uma quarta entrega, e cada segundo conta.
  bonusPorSegundo: 10,
  // Ninguém dá 7 centavos de gorjeta: arredonda para baixo.
  bonusMultiplo: 50,
}

/** Gorjeta pelo gelo que sobrou, em centavos. */
export const bonus = (secondsLeft: number) =>
  Math.floor(Math.max(0, secondsLeft) * VALORES.bonusPorSegundo / VALORES.bonusMultiplo) * VALORES.bonusMultiplo
