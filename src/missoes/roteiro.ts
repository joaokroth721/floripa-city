import type { ItemId } from '../bag/itens.ts'
import type { Kind } from '../frota.ts'
import type { PlaceId, SpotName } from '../places/index.ts'
import type { FalasCom, FraseCom } from '../textos/index.ts'
import type { Gesto } from '../bichos/corpo.ts'
import type { Point } from '../types.ts'
import type { BichoId, CoisaId, PersonagemId, QuemId } from './personagens.ts'

// O formato de um roteiro. São dados em TypeScript, sem funções: a compilação confere cada id e cada chave de texto.

/** O que as falas podem citar: onde está a pessoa do passo, minutos do relógio, tempo gasto e melhor tempo. */
export type Valor = 'lugar' | 'minutos' | 'tempo' | 'melhor'
type Falas = FalasCom<Valor>
type Itens = Partial<Record<ItemId, number>>

/** Um ponto de encontro de um lugar (src/places/fichas.ts) e a que distância dele já se chegou, em metros. */
export type Ponto = { [K in PlaceId]: { place: K; meet: SpotName<K>; raio: number } }[PlaceId]

/** Se acabar, a missão falha. alerta: segundos finais em destaque. */
export interface Relogio { segundos: number; alerta: number; texto: FraseCom<'tempo'>; acabou: FraseCom<never> }

/** custa: a opção tira este valor, em centavos, de quem a escolhe; sem dinheiro para isso ela aparece apagada, com o motivo escrito em falta. */
export interface Opcao { id: string; texto: FraseCom<never>; falas?: Falas; custa?: { valor: number; motivo: string; falta: FraseCom<never> } }
/** Pergunta no fim das falas do passo. A resposta fica no jogo salvo, pelo id da escolha e o da opção: os dois não mudam mais. */
export interface Escolha { id: string; opcoes: Opcao[] }

/** Corrida a pé até o ponto de ate: ganha quem cruza primeiro. Quem perde pode tentar de novo na hora. */
export interface Corrida {
  /** O adversário. Sai do ponto de encontro dele, que fica no começo do caminho, e volta para lá depois. */
  contra: PersonagemId
  /** Meio do caminho, da largada até o ponto de ate, e quanto se pode desviar para cada lado, em metros. */
  caminho: Point[]
  folga: number
  /** Passo dele no começo e no fim, em m/s; no meio, vai mudando aos poucos. Quem joga corre a 6,5. */
  ritmo: [number, number]
  /** No relógio da tela: segundos até a largada e tempo de corrida. */
  contagem: FraseCom<'tempo'>
  tempo: FraseCom<'tempo'>
  /** Avisos passageiros: a largada, quem saiu antes dela e quem usou carro ou bicicleta. */
  ja: FraseCom<never>
  queimou: FraseCom<never>
  so_a_pe: FraseCom<never>
  /** Legendas: o que ele diz ao largar e ao vencer. Se quem joga vence, são as falas do passo. */
  largada: Falas
  perdeu: Falas
  /** Botão que leva de volta à largada, sem repetir a conversa. */
  denovo: FraseCom<never>
}

/** Um passo. O que se faz nele é um destes campos, e só um: com, ate ou telefone. */
export interface Passo {
  /** Não muda mais: os jogos salvos apontam para ele. */
  id: string
  /** Só existe para quem deu esta resposta; para os outros, passa-se ao seguinte. */
  se?: { escolha: string; opcao: string }
  /** Conversar com esta pessoa, ou mexer nesta coisa. Com uma coisa, as falas podem faltar. */
  com?: QuemId
  /** Só com uma coisa que tem desenho: ela sai do lugar e vai nas mãos, até um passo com larga. */
  pega?: true
  /** O que está nas mãos fica no lugar desta coisa. */
  larga?: CoisaId
  /** Chegar a este ponto, de qualquer jeito. Sem carro nem corrida, não tem falas. */
  ate?: Ponto
  /** Só com ate: o bicho do roteiro vai na frente até o ponto, passando por aqui, e o passo se cumpre quando os dois chegam. Ele é o alvo na tela. */
  guia?: Point[]
  /** O que o bicho do roteiro faz enquanto este passo espera. Sentado, também chama. */
  faz?: Gesto
  /** Pelos primeiros segundos não há objetivo nem alvo na tela, e só se pode fazer o que o passo pede. */
  silencio?: number
  /** Quem não está na rua enquanto este passo espera. */
  fora?: PersonagemId[]
  /** Só com ate: vale ao volante do carro do roteiro, parando no ponto ou só passando por ele. As falas viram legenda, sem interromper a direção. */
  carro?: 'para' | 'passa'
  /** Só com ate: chegar lá correndo, antes de alguém. As falas viram legenda. */
  corrida?: Corrida
  /** Quem espera no próprio ponto de encontro até este passo ser cumprido, e então some para dentro do carro. */
  embarca?: PersonagemId[]
  /** Falha volta a este passo anterior, e não ao começo da missão. Jogo salvo aqui também continua de lá. */
  recomeca?: string
  /** Só deste passo: anda enquanto ele espera. */
  relogio?: Relogio
  /** Conta as batidas do carro, somadas às do passo de antes se ele também contar. A fala de número n é a da batida n; na de número limite, a missão falha. */
  batidas?: { falas: Falas; limite?: { vezes: number; aviso: FraseCom<never> } }
  /** Áudio ou ligação, sem ninguém na frente. 'toca' começa sozinho assim que quem joga está a pé; um texto é o botão que ele aperta. */
  telefone?: 'toca' | FraseCom<never>
  /** No alto da tela, enquanto o passo não é cumprido. */
  objetivo: FraseCom<'lugar'>
  falas?: Falas
  escolha?: Escolha
  /** A tela fica escura enquanto as falas passam. */
  escurece?: true
  /** Aviso passageiro, ao chegar ao ponto de ate. */
  aviso?: FraseCom<never>
  /** O relógio da missão anda enquanto este passo espera. */
  corre?: true
  /** Mochila, ao cumprir o passo. Só itens de missão. */
  entram?: Itens
  saem?: Itens
  /** Em centavos; motivo é o de src/bag/ui.ts. */
  paga?: { valor: number; motivo: string; /** Só na primeira vez que a missão termina. */ umaVez?: true; porBatida?: { menos: number; minimo: number } }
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
  /** Fora da história: não aparece como objetivo antes de começar. O mapa grande mostra onde ela espera, com o objetivo do primeiro passo. */
  extra?: true
  /** Enquanto anda, deixa outra missão começar, e fica à espera dela. */
  espera?: true
  /** Um só para a missão toda, nos passos com corre. */
  relogio?: Relogio
  /** O carro dos passos com carro; qualquer um do tipo serve. O que se lê fora dele, o botão que traz outro e o aviso de que ele vem. */
  carro?: { tipo: Kind; objetivo: FraseCom<never>; chamar: FraseCom<never>; aviso: FraseCom<never> }
  /** O bicho desta missão. acompanha: depois dela, ele anda com quem joga. */
  bicho?: BichoId
  acompanha?: true
  /** Cumprir o primeiro passo começa a missão; cumprir o último termina. */
  passos: Passo[]
  /** O que se ouve de cada um, ou se lê em uma coisa, fora da vez dele: com a missão parada ou durante. {lugar} é o do passo atual. */
  foraDaVez: Partial<Record<QuemId, { parada?: Falas; durante?: Falas }>>
  /** Falas do primeiro passo quando a missão se repete. */
  outraVez?: Falas
  /** Falas do último passo na primeira vez que a missão termina, no lugar das outras. */
  primeira?: Falas
  /** Guarda o melhor tempo. São as falas do último passo quando ele é batido. */
  recorde?: Falas
  /** Objetivo depois de terminar: falar de novo com a pessoa do primeiro passo recomeça a missão. Sem isto, ela acontece uma vez só. true: sem objetivo, nas extras. */
  repetir?: FraseCom<'lugar'> | true
}
