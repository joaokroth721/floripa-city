import type { Person } from '../crowd.ts'
import type { Profile } from '../routines.ts'

/** Os corpos que existem; cada um tem um .bin e um .webp nesta pasta, feitos por tools/pessoas.mjs. */
export const GENTE = ['ana', 'fabio', 'bia', 'gil', 'carla', 'helio', 'dora', 'ivo', 'elisa', 'jorge', 'lia', 'nina', 'ruth', 'oto', 'rui'] as const
export type Modelo = typeof GENTE[number]
/** Quem combina com cada rotina: idade, roupa e jeito de andar. */
const TYPES: Record<Profile, Modelo[]> = {
  trabalhador: ['elisa', 'gil', 'jorge', 'nina', 'helio', 'ruth'],
  morador: ['ana', 'jorge', 'carla', 'ivo', 'lia', 'gil', 'dora'],
  turista: ['fabio', 'bia', 'dora', 'oto', 'ana', 'carla'],
  estudante: ['rui', 'bia', 'helio', 'lia', 'fabio', 'nina'],
  idoso: ['ivo', 'ruth', 'oto'],
  vendedor: ['jorge', 'carla', 'gil', 'lia', 'ivo'],
}

/** O que é preciso para desenhar alguém. seat: altura do assento, 0 em pé; far: não se desenha além disto, em metros. */
export type Figure = Pick<Person, 'x' | 'y' | 'heading' | 'speed' | 'phase' | 'size' | 'move' | 'seat'> & { z?: number; far?: number; who: Modelo }
/** Alguém que não sai do lugar. */
export const standing = (who: Modelo, x: number, y: number, heading: number, more: Partial<Figure> = {}): Figure => ({ who, x, y, heading, speed: 0, phase: 0, size: 1, move: 'parado', seat: 0, ...more })
/** Escolhe um corpo para cada pedestre, em rodízio dentro da rotina dele. */
export function cast<P extends { profile: Profile }>(people: P[]): (P & { who: Modelo })[] {
  const turn = {} as Record<Profile, number>
  return people.map((p) => Object.assign(p, { who: TYPES[p.profile][(turn[p.profile] = (turn[p.profile] ?? -1) + 1) % TYPES[p.profile].length] }))
}
