/**
 * Lê os arquivos de textos/. O formato é um pedaço do TOML (o mesmo de tools/correcoes.toml), sem dependência nova:
 *   chave = "frase"      chave = ["fala 1", "fala 2"]      chave = { um = "1 minuto", outros = "{minutos} minutos" }
 * O leitor é próprio para os erros saírem em português, com a linha, e para guardar os comentários da folha de revisão.
 *   e, em uma lista, { quem = "Turista", fala = "Toda vida até onde?" }, para conversas entre várias pessoas.
 */
import type { Fala, Plural } from '../../src/textos/compor.ts'

export type Frase = string | Plural | Fala
export interface Texto {
  chave: string; linha: number; valor: string | Plural | Frase[]
  /** Comentário do bloco: onde aparece. */
  onde: string[]
  quem: string
  /** Valores que o jogo entrega: nome e explicação. */
  valores: Record<string, string>
}
export interface Arquivo { titulo: string[]; textos: Texto[]; erros: string[] }

class Erro extends Error {
  at: number
  constructor(at: number, message: string) {
    super(message)
    this.at = at
  }
}

/** nome: como o arquivo aparece nos avisos; grupo: começo das chaves. */
export function ler(fonte: string, nome: string, grupo: string): Arquivo {
  const src = fonte.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  let i = 0
  const linhaDe = (at: number) => src.slice(0, at).split('\n').length
  const fim = (at: number) => { const n = src.indexOf('\n', at); return n < 0 ? src.length : n }
  const branco = () => { while (src[i] === ' ' || src[i] === '\t') i++ }
  /** Pula também linhas e comentários: vale dentro de listas. */
  const folga = () => {
    for (;;) {
      if (/\s/.test(src[i] ?? '')) i++
      else if (src[i] === '#') i = fim(i)
      else return
    }
  }
  const erros: string[] = [], textos: Texto[] = [], titulo: string[] = [], vistas = new Map<string, number>()

  function aspas(): string {
    const quote = src[i], from = i
    if (/[“”‘’«»]/.test(quote ?? '')) throw new Erro(i, `o texto começa com ${quote}. Por fora, use aspas retas: "`)
    if (quote !== '"' && quote !== "'") throw new Erro(i, 'o texto precisa ficar entre aspas, assim: "Bom dia!"')
    let out = ''
    for (i++; src[i] !== quote; i++) {
      if (i >= src.length || src[i] === '\n') throw new Erro(from, 'faltou fechar as aspas no fim desta frase')
      if (quote === '"' && src[i] === '\\') {
        if (!'"\\'.includes(src[++i] ?? '\n')) throw new Erro(i, 'a barra \\ só serve antes de aspas: \\"')
      }
      out += src[i]
    }
    i++
    if (/^[^\s,\]}#]/.test(src.slice(i))) throw new Erro(i, 'há aspas no meio do texto. Dentro da frase, use “estas” no lugar de "estas"')
    if (!out.trim()) throw new Erro(from, 'o texto está vazio')
    if (out !== out.trim() || out.includes('  ')) throw new Erro(from, 'há espaço sobrando no texto (no começo, no fim ou dobrado)')
    return out
  }

  function tabela(valores: Record<string, string>, naLista: boolean): Plural | Fala {
    const from = i, out: Record<string, string> = {}
    for (i++; ;) {
      folga()
      if (src[i] === '}') { i++; break }
      const nome = /^\w+/.exec(src.slice(i))?.[0]
      if (!nome) throw new Erro(from, 'faltou fechar com }')
      if (!['um', 'outros', 'nenhum', 'conta', 'quem', 'fala'].includes(nome)) throw new Erro(i, `"${nome}" não existe aqui. Use um, outros e, se quiser, nenhum; ou quem e fala`)
      if (nome in out) throw new Erro(i, `"${nome}" aparece duas vezes`)
      i += nome.length
      branco()
      if (src[i] !== '=') throw new Erro(i, `faltou o sinal de = depois de "${nome}"`)
      i++
      folga()
      out[nome] = aspas()
      folga()
      if (src[i] === ',') i++
      else if (src[i] !== '}') throw new Erro(i, 'faltou a vírgula, ou o } do fim')
    }
    if (out.quem || out.fala) {
      if (!naLista) throw new Erro(from, 'quem e fala só servem dentro de uma lista, entre [ ]')
      if (!out.quem || !out.fala || Object.keys(out).length > 2) throw new Erro(from, 'cada fala da conversa precisa de quem = "..." e fala = "...", e só')
      return { quem: out.quem, fala: out.fala }
    }
    if (!out.um || !out.outros) throw new Erro(from, 'a frase que muda com a quantidade precisa de um = "..." e outros = "..."')
    const nomes = Object.keys(valores)
    if (!out.conta && nomes.length !== 1) throw new Erro(from, nomes.length ? `diga qual valor decide, por exemplo conta = "${nomes[0]}"` : 'explique no comentário de cima qual valor decide, por exemplo # {minutos}: quanto falta')
    const conta = out.conta ?? nomes[0]
    if (!(conta in valores)) throw new Erro(from, `conta = "${conta}" não é um valor deste texto; ${lista(nomes)}`)
    return { conta, ...(out.nenhum && { nenhum: out.nenhum }), um: out.um, outros: out.outros }
  }

  const frase = (valores: Record<string, string>, naLista = false): Frase => {
    const from = i, out = src[i] === '{' ? tabela(valores, naLista) : aspas()
    for (const [parte, texto] of typeof out === 'string' ? [['', out]] : Object.entries(out)) {
      if (parte === 'conta') continue
      const at = Math.max(from, src.indexOf(texto, from)), resto = texto.replace(/\{(\w+)\}/g, (_, nome: string) => {
        if (!(nome in valores)) throw new Erro(at, `{${nome}} não é um valor deste texto; ${lista(Object.keys(valores))}`)
        return ''
      })
      if (/[{}]/.test(resto)) throw new Erro(at, 'há uma chave { ou } solta. Os valores se escrevem assim: {metros}')
    }
    return out
  }

  function valor(valores: Record<string, string>): string | Plural | Frase[] {
    if (src[i] !== '[') return frase(valores) as string | Plural
    const from = i, out: Frase[] = []
    for (i++; ;) {
      folga()
      if (src[i] === ']') { i++; break }
      if (i >= src.length || /^\w+\s*=/.test(src.slice(i, i + 60))) throw new Erro(from, 'faltou fechar a lista de falas com ]')
      out.push(frase(valores, true))
      const depois = i
      folga()
      if (src[i] === ',') i++
      else if (src[i] === '"' || src[i] === "'" || src[i] === '{') throw new Erro(depois - 1, 'faltou a vírgula no fim desta fala')
      else if (src[i] !== ']') throw new Erro(from, 'faltou fechar a lista de falas com ]')
    }
    if (!out.length) throw new Erro(from, 'a lista de falas está vazia')
    const donos = out.filter((f) => typeof f !== 'string' && 'quem' in f).length
    if (donos && donos < out.length) throw new Erro(from, 'nesta conversa, algumas falas têm quem e outras não')
    return out
  }

  // Um bloco é o comentário e as chaves logo abaixo; a linha em branco encerra. O primeiro, sem chaves, apresenta o arquivo.
  let notas: string[] = [], aberto = false
  while (i < src.length) {
    const from = i, linha = src.slice(i, fim(i)).trim()
    if (!linha || linha.startsWith('#')) {
      if (!linha) {
        if (!textos.length && !titulo.length && !aberto) titulo.push(...notas)
        notas = []
        aberto = false
      } else {
        if (aberto) notas = []
        aberto = false
        notas.push(linha.replace(/^#\s?/, ''))
      }
      i = fim(i) + 1
      continue
    }
    aberto = true
    try {
      branco()
      if (src[i] === '[') throw new Erro(i, 'aqui não se usam [títulos]. Para separar assuntos, use um comentário com #')
      const chave = /^[^\s=]*/.exec(src.slice(i, fim(i)))![0]
      if (!/^[a-z][a-z0-9_]*$/.test(chave)) throw new Erro(i, `"${chave}" não serve como chave: só letras minúsculas sem acento, números e _`)
      i += chave.length
      branco()
      if (src[i] !== '=') throw new Erro(i, `faltou o sinal de = depois de "${chave}"`)
      i++
      branco()
      const valores: Record<string, string> = {}
      for (const nota of notas) {
        const v = /^\{(\w+)\}:\s*(.+)/.exec(nota)
        if (v) valores[v[1]] = v[2]
      }
      const lido = valor(valores)
      branco()
      if (i < src.length && src[i] !== '\n' && src[i] !== '#') throw new Erro(i, `sobrou "${src.slice(i, fim(i)).trim()}" depois do texto`)
      const antes = vistas.get(chave)
      if (antes) throw new Erro(from, `a chave "${chave}" já existe na linha ${antes}`)
      vistas.set(chave, linhaDe(from))
      const quem = notas.map((n) => /^Quem fala:\s*(.+)/.exec(n)?.[1]).find(Boolean) ?? ''
      const onde = notas.filter((n) => !/^\{\w+\}:|^Quem fala:/.test(n))
      if (!onde.length) throw new Erro(from, `falta um comentário com # em cima de "${chave}", dizendo onde o texto aparece`)
      textos.push({ chave: `${grupo}.${chave}`, linha: linhaDe(from), valor: lido, onde, quem, valores })
      i = fim(i) + 1
    } catch (e) {
      if (!(e instanceof Erro)) throw e
      erros.push(`${nome}, linha ${linhaDe(e.at)}: ${e.message}.`)
      // Retoma na próxima chave, para mostrar todos os erros de uma vez.
      i = fim(Math.max(from, Math.min(i, e.at))) + 1
      while (i < src.length && !/^(\w+\s*=|#|\s*\n)/.test(src.slice(i, fim(i) + 1))) i = fim(i) + 1
    }
  }
  if (!textos.length && !erros.length) erros.push(`${nome}: não há nenhum texto no arquivo.`)
  return { titulo, textos, erros }
}

const lista = (nomes: string[]) => nomes.length ? `os que existem são ${nomes.map((n) => `{${n}}`).join(', ')}` : 'este texto não recebe nenhum. Cada valor é explicado no comentário de cima, assim: # {metros}: distância'
