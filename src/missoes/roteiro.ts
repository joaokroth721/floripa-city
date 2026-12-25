import type { ItemId } from '../bag/itens.ts'
import type { FalasCom, FraseCom } from '../textos/index.ts'
import type { PersonagemId } from './personagens.ts'

// O formato de um roteiro. São dados em TypeScript, sem funções: a compilação confere cada id e cada chave de texto.

/** O que as falas podem citar: onde está a pessoa do passo, minutos do relógio, tempo gasto e melhor tempo. */
export type Valor = 'lugar' | 'minutos' | 'tempo' | 'melhor'
type Falas = FalasCom<Valor>
type Itens = Partial<Record<ItemId, number>>

/** Um passo: ir até alguém e conversar. Outro tipo de passo, um dia, entra aqui com o próprio campo no lugar de com. */
export interface Passo {
  /** Não muda mais: os jogos salvos apontam para ele. */
  id: string
  com: PersonagemId
  /** No alto da tela, enquanto a conversa não acontece. */
  objetivo: FraseCom<'lugar'>
  falas: Falas
  /** O relógio anda enquanto este passo espera. */
  corre?: true
  /** Mochila, ao fim da conversa. Só itens de missão. */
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
  /** Se acabar, a missão falha e volta ao começo. alerta: segundos finais em destaque. */
  relogio?: { segundos: number; alerta: number; texto: FraseCom<'tempo'>; acabou: FraseCom<never> }
  /** A conversa do primeiro passo começa a missão; a do último termina. */
  passos: Passo[]
  /** O que se ouve de cada um fora da vez dele: com a missão parada ou durante. {lugar} é o do passo atual. */
  foraDaVez: Partial<Record<PersonagemId, { parada?: Falas; durante?: Falas }>>
  /** Guarda o melhor tempo. São as falas do último passo quando ele é batido. */
  recorde?: Falas
  /** Objetivo depois de terminar: falar de novo com a pessoa do primeiro passo recomeça a missão. */
  repetir: FraseCom<'lugar'>
}
