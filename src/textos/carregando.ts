import { compor, type Entrada } from './compor.ts'
import { CARREGANDO, type Valores } from './gerado.ts'

// Só para src/partida.ts, que abre a página antes de o jogo chegar: leva só os textos de textos/15-carregando.toml.

type Dados<K> = K extends keyof Valores ? [valores: Record<Valores[K] & string, string | number>] : []
export const texto = <K extends keyof typeof CARREGANDO>(chave: K, ...[valores]: Dados<K>): string => compor(CARREGANDO[chave], valores as Entrada | undefined)
