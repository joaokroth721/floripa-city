/** Todos os valores em dinheiro do jogo, em centavos. */
export const VALORES = {
  // O que o Davi traz no bolso quando chega à ilha.
  comeco: 40_00,
  // Uma entrega paga perto de uma corrida curta de motoboy: dinheiro de cafezinho, não de aluguel.
  entrega: 12_00,
  // Uma corrida de táxi pelo Centro. Cada batida sai do bolso de quem dirige, mas ninguém trabalha de graça.
  corrida: 30_00,
  batida: 5_00,
  corridaMinima: 10_00,
  // O que o Caio ficou devendo ao Seu Valmor. Quase tudo o que se ganha até ali: pagar dói.
  divida: 150_00,
  // A aposta do Cabeça: paga uma vez só, na primeira vitória.
  aposta: 20_00,
  // Correndo sobram uns 2 minutos: o bônus vale mais ou menos uma quarta entrega, e cada segundo conta.
  bonusPorSegundo: 10,
  // Ninguém dá 7 centavos de gorjeta: arredonda para baixo.
  bonusMultiplo: 50,
}

/** Gorjeta pelo gelo que sobrou, em centavos. */
export const bonus = (secondsLeft: number) =>
  Math.floor(Math.max(0, secondsLeft) * VALORES.bonusPorSegundo / VALORES.bonusMultiplo) * VALORES.bonusMultiplo
