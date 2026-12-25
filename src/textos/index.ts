import { compor, type Entrada, type Fala, type Frase } from './compor.ts'
import { TEXTOS, type Valores } from './gerado.ts'

// Tudo o que aparece ao jogador sai de textos/*.toml, por chave. Chave ou valor errado nem compila.
// A tela de carregamento roda antes e tem os dela em carregando.ts: nenhum texto vai duas vezes na página.

type Todos = typeof TEXTOS
type Com<T> = { [K in keyof Todos]: Todos[K] extends T ? K : never }[keyof Todos]
/** Conversas entre várias pessoas. */
export type ChaveDeConversa = Com<readonly Fala[]>
/** Outras listas: as falas de alguém, os letreiros. */
export type ChaveDeFalas = Exclude<Com<readonly unknown[]>, ChaveDeConversa>
export type Chave = Exclude<keyof Todos, ChaveDeFalas | ChaveDeConversa>
type Dados<K> = K extends keyof Valores ? [valores: Record<Valores[K] & string, string | number>] : []

/** Uma frase: texto('jogo.marcador', { metros: 12 }). */
export const texto = <K extends Chave>(chave: K, ...[valores]: Dados<K>): string => compor(TEXTOS[chave] as Frase, valores)

/** Uma lista de falas, nova a cada chamada. */
export const falas = <K extends ChaveDeFalas>(chave: K, ...[valores]: Dados<K>): string[] =>
  (TEXTOS[chave] as unknown as readonly Frase[]).map((f) => compor(f, valores))

/** Uma conversa: quem diz o quê, em ordem. */
export const conversa = <K extends ChaveDeConversa>(chave: K, ...[valores]: Dados<K>): Fala[] =>
  (TEXTOS[chave] as unknown as readonly Fala[]).map(({ quem, fala }) => ({ quem, fala: compor(fala, valores as Entrada | undefined) }))

/** Número com casas fixas, como se escreve em português: 1,5. */
export const decimal = (n: number, casas: number) => n.toFixed(casas).replace('.', ',')
