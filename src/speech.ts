import type { Activity } from './routines.ts'
import { falas } from './textos/index.ts'

/** Situações em que alguém pode soltar uma frase: o que está fazendo ou o que acabou de acontecer. */
export type Moment = Activity | 'carro' | 'buzina' | 'esbarrao' | 'tombo' | 'laranjas' | 'chuva' | 'fuga' | 'cachorro'

/** Tudo o que os pedestres dizem. As frases estão em textos/75-pedestres.toml, com as regras para criar outras. */
export const LINES: Record<Moment, string[]> = {
  carro: falas('pedestres.carro'),
  buzina: falas('pedestres.buzina'),
  esbarrao: falas('pedestres.esbarrao'),
  tombo: falas('pedestres.tombo'),
  laranjas: falas('pedestres.laranjas'),
  chuva: falas('pedestres.chuva'),
  fuga: falas('pedestres.fuga'),
  cachorro: falas('pedestres.cachorro'),
  trabalho: falas('pedestres.trabalho'),
  passeio: falas('pedestres.passeio'),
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
