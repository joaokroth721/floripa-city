/** Frase que muda com a quantidade; conta é o nome do valor que decide. */
export interface Plural { conta: string; nenhum?: string; um: string; outros: string }
/** Fala com dono, nas conversas entre várias pessoas. */
export interface Fala { quem: string; fala: string }
export type Frase = string | Plural
export type Entrada = Record<string, string | number>

const regra = new Intl.PluralRules('pt-BR')

/** Preenche a frase; com quantidade, escolhe antes a forma certa. Zero usa nenhum ou, sem ele, outros. */
export function compor(frase: Frase, valores?: Entrada): string {
  if (typeof frase !== 'string') {
    const n = Number(valores?.[frase.conta])
    frase = n === 0 ? frase.nenhum ?? frase.outros : regra.select(n) === 'one' ? frase.um : frase.outros
  }
  return valores ? frase.replace(/\{(\w+)\}/g, (_, nome: string) => String(valores[nome])) : frase
}
