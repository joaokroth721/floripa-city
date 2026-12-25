import type { ItemId } from '../bag/itens.ts'
import type { PlaceId, SpotName } from '../places/index.ts'
import type { FalasCom, FraseCom } from '../textos/index.ts'
import type { PersonagemId } from './personagens.ts'

// O formato de um roteiro. São dados em TypeScript, sem funções: a compilação confere cada id e cada chave de texto.

/** O que as falas podem citar: onde está a pessoa do passo, minutos do relógio, tempo gasto e melhor tempo. */
export type Valor = 'lugar' | 'minutos' | 'tempo' | 'melhor'
type Falas = FalasCom<Valor>
type Itens = Partial<Record<ItemId, number>>

/** Um ponto de encontro de um lugar (src/places/fichas.ts) e a que distância dele já se chegou, em metros. */
export type Ponto = { [K in PlaceId]: { place: K; meet: SpotName<K>; raio: number } }[PlaceId]

/** Um passo. O que se faz nele é um destes campos, e só um: com, ate ou telefone. */
export interface Passo {
  /** Não muda mais: os jogos salvos apontam para ele. */
  id: string
  /** Conversar com esta pessoa. */
  com?: PersonagemId
  /** Chegar a este ponto, de qualquer jeito. Não tem falas. */
  ate?: Ponto
  /** Áudio ou ligação, sem ninguém na frente. 'toca' começa sozinho assim que quem joga está a pé; um texto é o botão que ele aperta. */
  telefone?: 'toca' | FraseCom<never>
  /** No alto da tela, enquanto o passo não é cumprido. */
  objetivo: FraseCom<'lugar'>
  falas?: Falas
  /** Aviso passageiro, ao chegar ao ponto de ate. */
  aviso?: FraseCom<never>
  /** O relógio anda enquanto este passo espera. */
  corre?: true
  /** Mochila, ao cumprir o passo. Só itens de missão. */
  entram?: Itens
  saem?: Itens
  /** Em centavos; motivo é o de src/bag/ui.ts. */
  paga?: { valor: number; motivo: string }
  /** Paga também pelo tempo que sobrou no relógio. */
  gorjeta?: true
  /** Como o menu resume um jogo guardado neste passo. */
  salvo?: FraseCom<never>
}

export interface Roteiro {
  /** Igual ao nome do arquivo. Não muda mais: os jogos salvos apontam para ele. */
  id: string
  /** Id da missão que precisa terminar antes de esta abrir. */
  depois?: string
  /** Enquanto anda, deixa outra missão começar, e fica à espera dela. */
  espera?: true
  /** Se acabar, a missão falha e volta ao começo. alerta: segundos finais em destaque. */
  relogio?: { segundos: number; alerta: number; texto: FraseCom<'tempo'>; acabou: FraseCom<never> }
  /** Cumprir o primeiro passo começa a missão; cumprir o último termina. */
  passos: Passo[]
  /** O que se ouve de cada um fora da vez dele: com a missão parada ou durante. {lugar} é o do passo atual. */
  foraDaVez: Partial<Record<PersonagemId, { parada?: Falas; durante?: Falas }>>
  /** Falas do último passo na primeira vez que a missão termina, no lugar das outras. */
  primeira?: Falas
  /** Guarda o melhor tempo. São as falas do último passo quando ele é batido. */
  recorde?: Falas
  /** Objetivo depois de terminar: falar de novo com a pessoa do primeiro passo recomeça a missão. Sem isto, ela acontece uma vez só. */
  repetir?: FraseCom<'lugar'>
}
