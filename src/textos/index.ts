import { TEXTOS, type Valores } from './gerado.ts'

// Tudo o que aparece ao jogador sai de textos/*.toml, por chave. Chave ou valor errado nem compila.

type Todos = typeof TEXTOS
/** Chaves de listas: as falas de uma conversa, os letreiros. */
export type ChaveDeFalas = { [K in keyof Todos]: Todos[K] extends readonly unknown[] ? K : never }[keyof Todos]
export type Chave = Exclude<keyof Todos, ChaveDeFalas>
type Dados<K> = K extends keyof Valores ? [valores: Record<Valores[K] & string, string | number>] : []

interface Plural { conta: string; nenhum?: string; um: string; outros: string }
type Frase = string | Plural
type Entrada = Record<string, string | number>

const regra = new Intl.PluralRules('pt-BR')

/** Preenche a frase; com quantidade, escolhe antes a forma certa. Zero usa nenhum ou, sem ele, outros. */
export function compor(frase: Frase, valores?: Entrada): string {
  if (typeof frase !== 'string') {
    const n = Number(valores?.[frase.conta])
    frase = n === 0 ? frase.nenhum ?? frase.outros : regra.select(n) === 'one' ? frase.um : frase.outros
  }
  return valores ? frase.replace(/\{(\w+)\}/g, (_, nome: string) => String(valores[nome])) : frase
}

/** Uma frase: texto('mapa.marcador', { metros: 12 }). */
export const texto = <K extends Chave>(chave: K, ...[valores]: Dados<K>): string => compor(TEXTOS[chave] as Frase, valores)

/** Uma lista de falas, nova a cada chamada. */
export const falas = <K extends ChaveDeFalas>(chave: K, ...[valores]: Dados<K>): string[] =>
  (TEXTOS[chave] as unknown as readonly Frase[]).map((f) => compor(f, valores))

/** Número com casas fixas, como se escreve em português: 1,5. */
export const decimal = (n: number, casas: number) => n.toFixed(casas).replace('.', ',')
