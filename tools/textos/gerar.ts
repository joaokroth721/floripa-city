import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'
import { type Frase, ler, type Texto } from './ler.ts'

/** reserva: frases que o jogo ainda não usa; entram na conferência e na folha, mas não na página. */
export interface Grupo { arquivo: string; grupo: string; titulo: string[]; textos: Texto[]; reserva?: boolean }

/** Linha do começo do arquivo que o deixa de fora do jogo. */
const RESERVA = 'Ainda sem uso no jogo.'
/** Assunto da tela de carregamento, que vai em um código à parte (src/partida.ts). */
const ANTES = 'carregando'

/** Lê textos/*.toml na ordem dos números do nome. Qualquer erro para tudo, com a lista completa. */
export function carregar(raiz: string): Grupo[] {
  const erros: string[] = [], dono = new Map<string, string>()
  const grupos = readdirSync(join(raiz, 'textos')).filter((n) => n.endsWith('.toml')).sort((a, b) => a.localeCompare(b, 'pt', { numeric: true })).map((n) => {
    const arquivo = `textos/${n}`, grupo = /^\d+-([a-z][a-z0-9_]*)\.toml$/.exec(n)?.[1] ?? ''
    if (!grupo) erros.push(`${arquivo}: o nome precisa ser um número, um traço e o assunto, como 40-avisos.toml.`)
    if (dono.has(grupo)) erros.push(`${arquivo}: já existe o assunto "${grupo}" em ${dono.get(grupo)}.`)
    dono.set(grupo, arquivo)
    const lido = ler(readFileSync(join(raiz, arquivo), 'utf8'), arquivo, grupo)
    erros.push(...lido.erros)
    return { arquivo, grupo, titulo: lido.titulo, textos: lido.textos, reserva: lido.titulo.includes(RESERVA) }
  })
  if (erros.length) throw new Error(`Há erro nos textos do jogo:\n${erros.map((e) => `  ${e}`).join('\n')}`)
  return grupos
}

/** Código com as chaves e os valores de cada uma: é por ele que a compilação confere quem usa os textos. */
export function codigo(grupos: Grupo[]): string {
  const uso = grupos.filter((g) => !g.reserva), todos = uso.flatMap((g) => g.textos)
  const linhas = (nome: string, quais: Grupo[]) => [`export const ${nome} = {`, ...quais.flatMap((g) => g.textos).map((t) => `  ${JSON.stringify(t.chave)}: ${JSON.stringify(t.valor)},`), '} as const', '']
  return [
    '// Gerado a partir de textos/*.toml: não edite nem envie ao git. Refaz-se com npm run textos, dev, build ou test.',
    ...linhas('CARREGANDO', uso.filter((g) => g.grupo === ANTES)), ...linhas('TEXTOS', uso.filter((g) => g.grupo !== ANTES)),
    '/** Nomes dos valores que cada texto recebe. */',
    'export interface Valores {',
    ...todos.filter((t) => Object.keys(t.valores).length).map((t) => `  ${JSON.stringify(t.chave)}: ${Object.keys(t.valores).map((n) => `'${n}'`).join(' | ')}`),
    '}', '',
  ].join('\n')
}

/** Grava só quando muda, para não acordar o Vite à toa. */
export function gerar(raiz: string): Grupo[] {
  const grupos = carregar(raiz), saida = join(raiz, 'src/textos/gerado.ts'), novo = codigo(grupos)
  if (!existsSync(saida) || readFileSync(saida, 'utf8') !== novo) writeFileSync(saida, novo)
  return grupos
}

const seguro = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Troca {{assunto.chave}} pelo texto. Fora de atributos, [nome](https://...) vira link. */
export function preencher(html: string, grupos: Grupo[]): string {
  const todos = new Map(grupos.filter((g) => !g.reserva).flatMap((g) => g.textos).map((t) => [t.chave, t]))
  return html.replace(/(=")?\{\{\s*([^{}]*?)\s*\}\}/g, (_, atributo: string | undefined, chave: string, at: number) => {
    const texto = todos.get(chave), linha = html.slice(0, at).split('\n').length
    if (!texto) throw new Error(`index.html, linha ${linha}: não existe o texto "${chave}" em textos/`)
    if (typeof texto.valor !== 'string' || Object.keys(texto.valores).length)
      throw new Error(`index.html, linha ${linha}: "${chave}" é lista ou recebe valores; só o código do jogo pode usar`)
    const limpo = seguro(texto.valor)
    return atributo ? atributo + limpo : limpo.replace(/\[([^\]]+)\]\((https:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
  })
}

/** Uma folha só, na ordem em que os textos aparecem para quem joga. */
export function folha(grupos: Grupo[], lugares: Record<string, { name: string; short: string; spots?: Record<string, { text: string }> }>): string {
  const mostra = (f: Frase) => typeof f === 'string' ? [f] : 'quem' in f ? [`**${f.quem}:** ${f.fala}`]
    : [...(f.nenhum ? [`${f.nenhum}  (nenhum)`] : []), `${f.um}  (um)`, `${f.outros}  (outros)`]
  const out = ['# Textos do Floripa City', '', 'Folha de revisão, gerada por `npm run textos`. Para mudar uma frase, edite o arquivo e a linha indicados, não esta folha.']
  for (const { arquivo, titulo, textos } of grupos) {
    out.push('', `## ${titulo[0] ?? arquivo}`, '', `Arquivo: ${arquivo}`, ...titulo.slice(1).flatMap((l) => ['', l]))
    let antes = ''
    for (const t of textos) {
      const cabeca = [...t.onde, ...Object.entries(t.valores).map(([n, v]) => `{${n}}: ${v}`)].join(' ')
      if (cabeca !== antes) out.push('', `*${cabeca}*`, '')
      antes = cabeca
      const linhas = (Array.isArray(t.valor) ? t.valor : [t.valor]).flatMap(mostra)
      const quem = t.quem ? `**${t.quem}:** ` : ''
      if (linhas.length === 1) out.push(`- ${quem}${linhas[0]}  \`linha ${t.linha}\``)
      else out.push(`- ${quem}\`linha ${t.linha}\``, ...linhas.map((l) => `  - ${l}`))
    }
  }
  out.push('', '## Nomes dos lugares', '', 'Arquivo: src/places/fichas.ts', '', '*Letreiro e mapa grande; depois, como o lugar aparece no meio de uma frase.*', '')
  for (const { name, short, spots } of Object.values(lugares))
    out.push(`- ${short}${name === short ? '' : ` (${name})`}`, ...Object.values(spots ?? {}).map((s) => `  - “… ${s.text}”`))
  return `${out.join('\n')}\n`
}

/** No Vite: gera o código antes de tudo, preenche o index.html e acompanha as mudanças de textos/ durante o npm run dev. */
export function textos(): Plugin {
  let raiz = '', grupos: Grupo[] = []
  return {
    name: 'textos',
    configResolved(config) {
      raiz = config.root
      grupos = gerar(raiz)
    },
    transformIndexHtml: { order: 'pre', handler: (html) => preencher(html, grupos) },
    configureServer(server) {
      server.watcher.add(join(raiz, 'textos'))
      server.watcher.on('all', (_, arquivo) => {
        if (!arquivo.endsWith('.toml') || !arquivo.startsWith(join(raiz, 'textos'))) return
        try {
          grupos = gerar(raiz)
          server.ws.send({ type: 'full-reload' })
        } catch (e) {
          const { message } = e as Error
          server.config.logger.error(message)
          server.ws.send({ type: 'error', err: { message, stack: '' } })
        }
      })
    },
  }
}
