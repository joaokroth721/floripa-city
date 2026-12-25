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
}

/** Uma ficha por item; a chave é o id, que não muda mais: os jogos salvos apontam para ele. */
export const ITENS = {
  tainha: {
    name: texto('mochila.tainha'), about: texto('mochila.tainha_sobre'), stack: 10, quest: true,
    art: '<path d="M4 25C12 13 27 12 35 23l9-8c-2 6-2 12 0 18l-9-7C27 36 12 36 4 25Z" fill="#dfe9ee"/><path d="M9 21c8-8 19-7 26 2-9-2-18-2-26-2Z" fill="#7f9aa8"/><path d="M20 13l8-4-1 6Z" fill="#7f9aa8"/><path d="M16 20c2 3 2 7 0 11" fill="none" stroke="#7f9aa8" stroke-width="1.6"/><circle cx="11" cy="24" r="1.9" fill="#17323d"/>',
  },
} satisfies Record<string, Item>

export type ItemId = keyof typeof ITENS
