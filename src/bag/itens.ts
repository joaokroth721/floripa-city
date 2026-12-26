import { FOTO } from './foto.ts'
import { texto } from '../textos/index.ts'

/** O que se sabe de um item. */
export interface Item {
  name: string
  /** Uma frase curta, na mochila. */
  about: string
  /** Desenho: o miolo de um SVG de 48 x 48. Só código nosso, nunca texto de fora. */
  art: string
  /** Quantos cabem no mesmo lugar da mochila; 1 não empilha. */
  stack: number
  /** De missão: não ocupa lugar, para uma mochila cheia não travar a missão, e sai com ela. */
  quest?: boolean
  /** Lembrança: item de missão que fica com quem joga depois dela. */
  keep?: boolean
  /** Figura grande, para ver de perto: o miolo de um SVG de 400 x 400. */
  figure?: string
}

/** Uma ficha por item; a chave é o id, que não muda mais: os jogos salvos apontam para ele. */
export const ITENS = {
  tainha: {
    name: texto('mochila.tainha'), about: texto('mochila.tainha_sobre'), stack: 10, quest: true,
    art: '<path d="M4 25C12 13 27 12 35 23l9-8c-2 6-2 12 0 18l-9-7C27 36 12 36 4 25Z" fill="#dfe9ee"/><path d="M9 21c8-8 19-7 26 2-9-2-18-2-26-2Z" fill="#7f9aa8"/><path d="M20 13l8-4-1 6Z" fill="#7f9aa8"/><path d="M16 20c2 3 2 7 0 11" fill="none" stroke="#7f9aa8" stroke-width="1.6"/><circle cx="11" cy="24" r="1.9" fill="#17323d"/>',
  },
  domino: {
    name: texto('mochila.domino'), about: texto('mochila.domino_sobre'), stack: 10, quest: true,
    art: '<g transform="rotate(-24 24 24)"><rect x="7" y="15" width="34" height="18" rx="3.5" fill="#fff8e6"/><path d="M24 17v14" stroke="#17323d" stroke-width="1.6"/><path d="M11 20h.01M15.5 20h.01M20 20h.01M11 28h.01M15.5 28h.01M20 28h.01M28 20h.01M32.5 20h.01M37 20h.01M28 28h.01M32.5 28h.01M37 28h.01" stroke="#17323d" stroke-width="3.2" stroke-linecap="round"/></g>',
  },
  chave: {
    name: texto('mochila.chave'), about: texto('mochila.chave_sobre'), stack: 1, quest: true,
    art: '<g transform="rotate(-38 24 24)" fill="#e0b455"><path d="M20 21.500H43V32H38V27H34.500V31H30V26.500H20Z"/><path fill-rule="evenodd" d="M13 14a10 10 0 1 0 .01 0ZM11 20a4 4 0 1 1-.01 0Z"/></g>',
  },
  foto: {
    name: texto('mochila.foto'), about: texto('mochila.foto_sobre'), stack: 1, quest: true, keep: true, figure: FOTO,
    art: '<path d="M7 7H41V42H7Z" fill="#f4eddc"/><path d="M10 10H38V34H10Z" fill="#d9cfa8"/><path d="M10 24C18 20 28 23 38 20V34H10Z" fill="#8b9668"/><path d="M15 27c0-9 8-9 8 0ZM24.5 27c0-7 6-7 6 0Z" fill="#5f7f8c"/><circle cx="19" cy="17" r="3" fill="#3a281e"/><circle cx="27.5" cy="19" r="2.5" fill="#4a3222"/><path d="M10 27.500H38M10 31.500H38" stroke="#6b4f37" stroke-width="2.2"/>',
  },
  guia: {
    name: texto('mochila.guia'), about: texto('mochila.guia_sobre'), stack: 1, quest: true, keep: true,
    art: '<path d="M14 9c-9 9 1 17 11 14s16 3 9 10-20 1-18-5" fill="none" stroke="#c4553b" stroke-width="4" stroke-linecap="round"/><circle cx="16.5" cy="8.5" r="4.5" fill="none" stroke="#c4553b" stroke-width="3.5"/><path d="M15 27v8" stroke="#dfe9ee" stroke-width="3.5" stroke-linecap="round"/><circle cx="15" cy="38.5" r="3.5" fill="none" stroke="#dfe9ee" stroke-width="2.5"/>',
  },
  recibo: {
    name: texto('mochila.recibo'), about: texto('mochila.recibo_sobre'), stack: 1, quest: true, keep: true,
    art: '<path d="M11 5H37V43l-4.3-3-4.4 3-4.3-3-4.3 3-4.4-3L11 43Z" fill="#fff8e6"/><path d="M16 13H32M16 19H32M16 25H26" stroke="#7f9aa8" stroke-width="2.2" stroke-linecap="round"/><path d="M22 34c4-5 6-5 5-1s3 1 5-1" fill="none" stroke="#0b5d7a" stroke-width="2" stroke-linecap="round"/>',
  },
} satisfies Record<string, Item>

export type ItemId = keyof typeof ITENS
