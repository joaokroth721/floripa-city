import type { ItemId } from '../bag/itens.ts'
import type { Kind } from '../frota.ts'
import type { Key } from '../path.ts'
import type { PlaceId, SpotName } from '../places/index.ts'
import type { FalasCom, FraseCom } from '../textos/index.ts'
import type { Gesto } from '../bichos/corpo.ts'
import type { Point } from '../types.ts'
import type { BichoId, CoisaId, PersonagemId, QuemId } from './personagens.ts'

// O formato de um roteiro. São dados em TypeScript, sem funções: a compilação confere cada id e cada chave de texto.

/** O que as falas podem citar: onde está a pessoa do passo, minutos do relógio, tempo gasto e melhor tempo. */
export type Valor = 'lugar' | 'minutos' | 'tempo' | 'melhor'
/** O que o objetivo pode citar. conta de total: os descuidos, em um passo com batidas; senão, os passos do grupo com o mesmo objetivo que já foram feitos. */
export type ValorObjetivo = 'lugar' | 'conta' | 'total'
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

/**
 * Uma cena sem controles, que dá para pular. voo: por onde a câmera passa depois de sair de trás de quem joga, em segundos e metros (src/path.ts);
 * no último ponto a cena acaba. legenda: o segundo em que entram as falas do passo. title: o título e a linha de baixo, de from a to.
 */
export interface Cena { voo: Key[]; legenda: number; title: { from: number; to: number; texto: FraseCom<never>; linha: FraseCom<never> } }

/** Um passo. O que se faz nele é um destes campos, e só um: com, ate, telefone ou cena. */
export interface Passo {
  /** Não muda mais: os jogos salvos apontam para ele. */
  id: string
  /** Só existe para quem deu esta resposta; para os outros, passa-se ao seguinte. */
  se?: { escolha: string; opcao: string }
  /** Conversar com esta pessoa, ou mexer nesta coisa. Com uma coisa, as falas podem faltar. */
  com?: QuemId
  /** Passos seguidos com o mesmo grupo se fazem em qualquer ordem. A missão só passa adiante com todos feitos. */
  grupo?: string
  /** Só em um grupo: passos de antes, do mesmo grupo, que este espera. */
  apos?: string[]
  /** Só com uma pessoa: o botão, no lugar de "Conversar". */
  botao?: FraseCom<never>
  /** Só com uma coisa que tem desenho: ela sai do lugar e vai nas mãos, até um passo com larga. Com uma pessoa, é o id do que ela entrega. */
  pega?: true | CoisaId
  /** O que está nas mãos fica no lugar desta coisa. true: fica com a pessoa, e sai de cena. */
  larga?: CoisaId | true
  /** Só com uma coisa que tem desenho: está no chão enquanto o passo pode ser feito. O bicho que acompanha quem joga vai até ela e late. */
  acha?: true
  /** Com acha: perto deste ponto não há alvo na tela, só o objetivo. De longe, o alvo é ele. */
  procura?: Ponto
  /** Só com uma coisa que tem o desenho de aberta: ela fica assim daqui em diante. */
  abre?: true
  /** Só com uma pessoa: a conversa é neste banco, os dois sentados. */
  senta?: CoisaId
  /** A figura deste item toma a tela durante a primeira fala, que é a legenda dela. */
  mostra?: ItemId
  /** Chegar a este ponto, de qualquer jeito. Sem carro nem corrida, não tem falas. */
  ate?: Ponto
  /** Só com ate: o bicho do roteiro vai na frente até o ponto, passando por aqui, e o passo se cumpre quando os dois chegam. Ele é o alvo na tela. */
  guia?: Point[]
  /** O que o bicho do roteiro faz enquanto este passo espera. Sentado, também chama. */
  faz?: Gesto
  /** Pelos primeiros segundos não há objetivo nem alvo na tela, e só se pode fazer o que o passo pede. */
  silencio?: number
  /** Só com ate: vale ao volante do carro do roteiro, parando no ponto ou só passando por ele. As falas viram legenda, sem interromper a direção. */
  carro?: 'para' | 'passa'
  /** Só com ate: chegar lá correndo, antes de alguém. As falas viram legenda. */
  corrida?: Corrida
  /** Quem espera no próprio ponto de encontro até este passo ser cumprido, e então some para dentro do carro. */
  embarca?: PersonagemId[]
  /** Quem saiu do próprio ponto de encontro enquanto este passo espera. Se acabou de falar com quem joga, só some quando ele se afasta. */
  fora?: PersonagemId[]
  /** Falha volta a este passo anterior, e não ao começo da missão. Jogo salvo aqui também continua de lá. */
  recomeca?: string
  /** Só deste passo: anda enquanto ele espera. */
  relogio?: Relogio
  /** Conta as batidas do carro, somadas às do passo de antes se ele também contar. A fala de número n é a da batida n; na de número limite, a missão falha.
   * Com algo nas mãos, a carga é frágil: conta correr, pular e esbarrar em quem está parado. */
  batidas?: { falas: Falas; limite?: { vezes: number; aviso: FraseCom<never> } }
  /** Áudio ou ligação, sem ninguém na frente. 'toca' começa sozinho assim que quem joga está a pé; um texto é o botão que ele aperta. */
  telefone?: 'toca' | FraseCom<never>
  /** Assistir a uma cena. As falas viram legenda. */
  cena?: Cena
  /** No alto da tela, enquanto o passo não é cumprido. */
  objetivo: FraseCom<ValorObjetivo>
  falas?: Falas
  /** No lugar das falas, quando se volta a este passo por causa de uma falha. */
  refaz?: Falas
  /** Em um passo com carro, as respostas são botões ao volante, que aparecem com a última legenda. Lá responder não é preciso: o passo se cumpre ao chegar. */
  escolha?: Escolha
  /** A tela fica escura enquanto as falas passam. */
  escurece?: true
  /** Aviso passageiro, ao chegar ao ponto de ate. */
  aviso?: FraseCom<never>
  /** O relógio da missão anda enquanto este passo espera. */
  corre?: true
  /** As conversas opcionais da missão podem acontecer enquanto este passo espera. */
  opcionais?: true
  /** Mochila, ao cumprir o passo. Só itens de missão. O que é lembrança (src/bag/itens.ts) fica com quem joga depois da missão. */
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
  /** O carro dos passos com carro; qualquer um do tipo serve, ou dos tipos, e o que vem sozinho é do primeiro. vaga: onde ele espera enquanto alguém embarca; sem ela, perto de quem joga.
   * O que se lê fora dele, o botão que traz outro e o aviso de que ele vem. */
  carro?: { tipo: Kind | Kind[]; vaga?: Omit<Ponto, 'raio'>; objetivo: FraseCom<never>; chamar: FraseCom<never>; aviso: FraseCom<never> }
  /** O bicho desta missão. acompanha: depois dela, ele anda com quem joga. */
  bicho?: BichoId
  acompanha?: true
  /** Cumprir o primeiro passo começa a missão; cumprir o último termina. */
  passos: Passo[]
  /** O que se ouve de cada um, ou se lê em uma coisa, fora da vez dele: com a missão parada, durante ou, no lugar de parada, depois de feita. {lugar} é o do passo atual. */
  foraDaVez: Partial<Record<QuemId, { parada?: Falas; durante?: Falas; depois?: Falas }>>
  /** Conversas que se podem fazer ou pular, nos passos com opcionais: uma vez só cada uma, antes de qualquer outra com a mesma pessoa. As feitas ficam no jogo salvo. */
  opcionais?: Partial<Record<PersonagemId, Falas>>
  /** Falas do primeiro passo quando a missão se repete. */
  outraVez?: Falas
  /** Falas do último passo na primeira vez que a missão termina, no lugar das outras. */
  primeira?: Falas
  /** Guarda o melhor tempo. São as falas do último passo quando ele é batido. */
  recorde?: Falas
  /** Objetivo depois de terminar: falar de novo com a pessoa do primeiro passo recomeça a missão. Sem isto, ela acontece uma vez só. true: sem objetivo, nas extras. */
  repetir?: FraseCom<'lugar'> | true
}
