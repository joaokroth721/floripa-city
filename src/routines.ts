import type { SpotKind } from './spots.ts'

/**
 * As rotinas da rua, só em tabelas: quem existe, o que cada um gosta de fazer, quando e por quanto tempo.
 * Para criar uma rotina, acrescente uma linha em ACTIVITIES e dê peso a ela nos perfis; src/crowd.ts cuida do resto.
 */
export type Profile = 'trabalhador' | 'morador' | 'turista' | 'estudante' | 'idoso' | 'vendedor'
/** Movimento pedido ao desenho. Quem desenha pode ainda não saber fazer todos. */
export type Move = 'andar' | 'correr' | 'parado' | 'sentado' | 'conversando' | 'acenando' | 'susto' | 'olhando'
export type Activity = 'trabalho' | 'passeio' | 'vitrine' | 'banco' | 'onibus' | 'conversa' | 'descanso' | 'compras' | 'foto' | 'venda' | 'abrigo' | 'visita'

export interface Routine {
  /** Onde se faz. Vazio: em nenhum lugar, só andando até um destino. */
  at: SpotKind[]
  /** Quanto tempo se fica, em segundos: mínimo e máximo. */
  stay: [number, number]
  /** Movimentos enquanto se fica; vão se revezando. Sentado vale sempre que a vaga tiver assento. */
  moves: Move[]
  /** Pressa no caminho: multiplica o passo da pessoa. */
  haste: number
  /** Até onde vale a pena ir, em metros. */
  far: number
  /** Menor grupo que faz isto. */
  least?: number
  /** Pico e largura do movimento, em horas. Sem isto, vale o dia inteiro. */
  hours?: [number, number][]
}

export const ACTIVITIES: Record<Activity, Routine> = {
  trabalho: { at: [], stay: [0, 0], moves: ['andar'], haste: 1.25, far: 190, hours: [[8, 1.5], [13, 1], [18, 1.5]] },
  passeio: { at: [], stay: [0, 0], moves: ['andar'], haste: 0.9, far: 150 },
  vitrine: { at: ['vitrine'], stay: [10, 26], moves: ['olhando', 'parado'], haste: 0.9, far: 90, hours: [[14, 5]] },
  banco: { at: ['banco', 'mureta'], stay: [60, 160], moves: ['parado', 'olhando'], haste: 0.9, far: 130 },
  onibus: { at: ['onibus'], stay: [45, 120], moves: ['parado', 'olhando'], haste: 1.15, far: 170, hours: [[7.5, 1.5], [12.5, 1.5], [18, 2]] },
  conversa: { at: ['conversa', 'conversa', 'conversa', 'mureta'], stay: [70, 160], moves: ['conversando', 'parado', 'acenando'], haste: 0.95, far: 110, least: 2 },
  descanso: { at: ['mureta', 'banco', 'conversa'], stay: [60, 180], moves: ['olhando', 'parado'], haste: 0.85, far: 160 },
  compras: { at: ['compras'], stay: [25, 60], moves: ['olhando', 'conversando'], haste: 1, far: 150, hours: [[11, 4], [16.5, 3]] },
  foto: { at: ['foto'], stay: [14, 30], moves: ['olhando'], haste: 0.95, far: 140, hours: [[13, 6]] },
  venda: { at: ['balcao'], stay: [150, 360], moves: ['parado', 'acenando', 'conversando'], haste: 1, far: 200, hours: [[13, 6]] },
  visita: { at: ['visita'], stay: [40, 110], moves: ['olhando', 'olhando', 'parado'], haste: 0.8, far: 170, hours: [[10, 3], [17, 3]] },
  abrigo: { at: ['abrigo', 'onibus', 'vitrine', 'visita'], stay: [15, 40], moves: ['olhando', 'parado'], haste: 1.6, far: 130 },
}

export interface Habit {
  /** Quantos há, em proporção. */
  share: number
  /** Passo normal, em m/s: mínimo e máximo. */
  pace: [number, number]
  /** Chance de andar em dupla ou grupo. */
  company: number
  likes: Partial<Record<Activity, number>>
}

export const PROFILES: Record<Profile, Habit> = {
  trabalhador: { share: 26, pace: [1.35, 1.65], company: 0.2, likes: { trabalho: 5, onibus: 3, vitrine: 1, compras: 1, banco: 0.6 } },
  morador: { share: 24, pace: [1.05, 1.35], company: 0.4, likes: { passeio: 2, compras: 3, vitrine: 2, conversa: 5, banco: 1.5, onibus: 1, visita: 2 } },
  turista: { share: 14, pace: [0.9, 1.2], company: 0.8, likes: { foto: 5, passeio: 2, vitrine: 2, compras: 2, descanso: 1.5, visita: 4 } },
  estudante: { share: 16, pace: [1.2, 1.5], company: 0.65, likes: { conversa: 7, onibus: 3, passeio: 1.5, descanso: 2.5, vitrine: 1 } },
  idoso: { share: 14, pace: [0.7, 0.95], company: 0.45, likes: { descanso: 5, banco: 4, conversa: 5, compras: 2, passeio: 1, visita: 3 } },
  vendedor: { share: 6, pace: [1, 1.3], company: 0, likes: { venda: 9, compras: 2, passeio: 1, banco: 1 } },
}

/** Hora usada enquanto ninguém informa outra: fim de tarde. */
export const DUSK = 17.5

/** Distância entre duas horas do relógio. */
const between = (a: number, b: number) => { const d = Math.abs(a - b) % 24; return Math.min(d, 24 - d) }
const bump = (hour: number, [peak, width]: [number, number]) => Math.exp(-((between(hour, peak) / width) ** 2))

/** Quanto a hora favorece a atividade, de 0,15 a 1. */
export function favor(activity: Activity, hour: number): number {
  const { hours } = ACTIVITIES[activity]
  return hours ? 0.15 + 0.85 * Math.max(...hours.map((h) => bump(hour, h))) : 1
}

/** Parte das pessoas que está na rua, de 0 a 1: o centro enche de dia e esvazia de madrugada; a chuva espanta quase metade. */
export function presence(hour: number, rain: number): number {
  const day = Math.max(bump(hour, [8.5, 2]), bump(hour, [12.5, 3]), bump(hour, [17.5, 3]), 0.45 * bump(hour, [20.5, 3]))
  return Math.max(0.08, Math.min(1, day * 1.05)) * (1 - 0.45 * rain)
}
