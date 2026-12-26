import type { Activity, Profile } from './routines.ts'
import { falas } from './textos/index.ts'

/** Lugares com ficha (src/places) de que se fala por perto. */
export const TALKED = ['mercado', 'catedral', 'figueira', 'ponte'] as const
/** Situações em que alguém pode soltar uma frase: o que está fazendo, a hora, o lugar ou o que acabou de acontecer. */
export type Moment = Activity | typeof TALKED[number] | 'manha' | 'tarde' | 'noite' | 'passando' | 'correndo' | 'bicicleta' | 'carro' | 'buzina'
  | 'batida' | 'taxi' | 'esbarrao' | 'tombo' | 'laranjas' | 'chuva' | 'estiagem' | 'sentado' | 'didi' | 'fuga' | 'cachorro'

/** O que só diz quem mora aqui. As frases estão em textos/75-pedestres.toml, com as regras para criar outras. */
const ILHA: Partial<Record<Moment, string[]>> = {
  carro: falas('pedestres.carro_ilha'), buzina: falas('pedestres.buzina_ilha'), esbarrao: falas('pedestres.esbarrao_ilha'), batida: falas('pedestres.batida_ilha'),
  correndo: falas('pedestres.correndo_ilha'), bicicleta: falas('pedestres.bicicleta_ilha'), chuva: falas('pedestres.chuva_ilha'), estiagem: falas('pedestres.estiagem_ilha'),
  sentado: falas('pedestres.sentado_ilha'), didi: falas('pedestres.didi_ilha'), passando: falas('pedestres.passando_ilha'), passeio: falas('pedestres.passeio_ilha'),
  conversa: falas('pedestres.conversa_ilha'), manha: falas('pedestres.manha_ilha'), noite: falas('pedestres.noite_ilha'),
  mercado: falas('pedestres.mercado_ilha'), figueira: falas('pedestres.figueira_ilha'), ponte: falas('pedestres.ponte_ilha'),
}
/** O que só diz quem está de visita. */
const TURISTA: Partial<Record<Moment, string[]>> = {
  carro: falas('pedestres.carro_turista'), passando: falas('pedestres.passando_turista'), passeio: falas('pedestres.passeio_turista'),
  conversa: falas('pedestres.conversa_turista'), figueira: falas('pedestres.figueira_turista'), ponte: falas('pedestres.ponte_turista'),
}
/** O que qualquer um diz. */
const TODOS: Record<Exclude<Moment, 'passando' | 'passeio' | 'figueira' | 'didi'>, string[]> = {
  carro: falas('pedestres.carro'),
  buzina: falas('pedestres.buzina'),
  batida: falas('pedestres.batida'),
  taxi: falas('pedestres.taxi'),
  correndo: falas('pedestres.correndo'),
  bicicleta: falas('pedestres.bicicleta'),
  esbarrao: falas('pedestres.esbarrao'),
  tombo: falas('pedestres.tombo'),
  laranjas: falas('pedestres.laranjas'),
  chuva: falas('pedestres.chuva'),
  fuga: falas('pedestres.fuga'),
  cachorro: falas('pedestres.cachorro'),
  estiagem: falas('pedestres.estiagem'),
  sentado: falas('pedestres.sentado'),
  manha: falas('pedestres.manha'),
  tarde: falas('pedestres.tarde'),
  noite: falas('pedestres.noite'),
  mercado: falas('pedestres.mercado'),
  catedral: falas('pedestres.catedral'),
  ponte: falas('pedestres.ponte'),
  trabalho: falas('pedestres.trabalho'),
  vitrine: falas('pedestres.vitrine'),
  banco: falas('pedestres.banco'),
  onibus: falas('pedestres.onibus'),
  conversa: falas('pedestres.conversa'),
  descanso: falas('pedestres.descanso'),
  compras: falas('pedestres.compras'),
  foto: falas('pedestres.foto'),
  venda: falas('pedestres.venda'),
  visita: falas('pedestres.visita'),
  abrigo: falas('pedestres.abrigo'),
}

/** Tudo o que os pedestres dizem, por situação. */
export const LINES = Object.fromEntries([...new Set([TODOS, ILHA, TURISTA].flatMap(Object.keys))]
  .map((m) => [m, [TODOS, ILHA, TURISTA].flatMap((t) => (t as Partial<Record<string, string[]>>)[m] ?? [])])) as Record<Moment, string[]>

const local = new Set(Object.values(ILHA).flat()), visitor = new Set(Object.values(TURISTA).flat())
/** Esta frase combina com quem a diz? Turista não fala manezês, e quem mora aqui não pergunta onde está. */
export const suits = (line: string, profile: Profile) => !(profile === 'turista' ? local : visitor).has(line)
