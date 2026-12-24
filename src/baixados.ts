import type { Carga } from './carga.ts'

/** A carga que src/partida.ts criou. Só o tipo é importado: a página e o jogo são dois arquivos, e nada pode ser dos dois. */
export const carga = () => (globalThis as unknown as { __carga: Carga }).__carga
