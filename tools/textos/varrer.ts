import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/** Texto que parece visível ao jogador, escrito direto no código. */
export interface Solto { arquivo: string; linha: number; texto: string }

/** O que parece texto do jogo e não é. Cada exceção diz por quê; texto de verdade vai para textos/, não para cá. */
export const EXCECOES: { arquivo: RegExp; texto?: RegExp; motivo: string }[] = [
  { arquivo: /^src\/map\//, motivo: 'nomes de ruas e prédios do mapa aberto' },
  { arquivo: /^src\/places\/fichas\.ts$/, motivo: 'os nomes dos lugares moram nas fichas' },
  { arquivo: /^src\/textos\/gerado\.ts$/, motivo: 'cópia de textos/*.toml' },
  { arquivo: /^src\/vehicles\.ts$/, texto: /^TICEN$/, motivo: 'letreiro do ônibus: desenhado ponto a ponto, só com as letras que existem em DOTS' },
  { arquivo: /^src\/acoes\//, texto: /^a pé$/, motivo: 'nome interno do estado de quem joga (src/acoes/estados.ts)' },
  { arquivo: /^src\/(player|pessoas\/ler)\.ts$/, texto: /^pé$/, motivo: 'nome interno de uma parte do corpo' },
  { arquivo: /^src\/frota\.ts$/, texto: /^(Carro popular|Sedã|SUV|Picape|Táxi|Ônibus)$/, motivo: 'nome da ficha do veículo, só para quem faz o jogo' },
  { arquivo: /^src\/(peso|objetos\/catalogo)\.ts$/, motivo: 'nomes das partes no relatório de peso, para quem faz o jogo' },
  { arquivo: /^src\/city\.ts$/, texto: /^(prédios|pátios e meio-fio)$/, motivo: 'nomes das partes no relatório de peso, para quem faz o jogo' },
  { arquivo: /^src\/(daylight|actors|glow|world)\.ts$/, texto: /^[A-Z]+$/, motivo: 'trocas dentro dos shaders' },
  { arquivo: /^src\/(glow|dissolver)\.ts$/, texto: /^(lâmpada|\{\} \{\} em troca)$/, motivo: 'apelido de material' },
]

interface Trecho { linha: number; texto: string; antes: string }

/** Os textos entre aspas de um arquivo .ts, sem os comentários. Em `a ${b} c` devolve "a {} c" e, à parte, o que houver em b. */
export function trechos(src: string): Trecho[] {
  const out: Trecho[] = []
  let i = 0, limpo = ''
  const linha = (at: number) => src.slice(0, at).split('\n').length
  function codigo(ate: string) {
    let fundo = 0
    while (i < src.length) {
      const c = src[i], par = src.slice(i, i + 2)
      if (par === '//') { while (i < src.length && src[i] !== '\n') i++; continue }
      if (par === '/*') { i = src.indexOf('*/', i + 2) + 2 || src.length; if (i < 2) i = src.length; continue }
      if (c === "'" || c === '"') {
        const from = i++
        while (i < src.length && src[i] !== c) i += src[i] === '\\' ? 2 : 1
        out.push({ linha: linha(from), texto: src.slice(from + 1, i++), antes: limpo.slice(-200) })
        limpo += "''"
        continue
      }
      if (c === '`') {
        const from = i++, antes = limpo.slice(-200)
        let texto = ''
        while (i < src.length && src[i] !== '`') {
          if (src[i] === '\\') { texto += src.slice(i, i + 2); i += 2 }
          else if (src.startsWith('${', i)) { i += 2; codigo('}'); i++; texto += '{}' }
          else texto += src[i++]
        }
        i++
        out.push({ linha: linha(from), texto, antes })
        limpo += '``'
        continue
      }
      // Uma barra depois de operador começa uma expressão regular; depois de nome ou parêntese é divisão.
      if (c === '/' && /(^|[(,=:[!&|?{};+\n>]|\breturn)\s*$/.test(limpo.slice(-20))) {
        for (let classe = false; ++i < src.length && src[i] !== '\n' && (classe || src[i] !== '/');) {
          if (src[i] === '\\') i++
          else if (src[i] === '[') classe = true
          else if (src[i] === ']') classe = false
        }
        i++
        limpo += '//'
        continue
      }
      if (ate && c === ate && !fundo) return
      if (c === '{') fundo++
      if (c === '}') fundo--
      limpo += c
      i++
    }
  }
  codigo('')
  return out
}

/** Lugares que vão direto para a tela: aí até uma palavra solta conta. */
const TELA = /((textContent|innerText|innerHTML|ariaLabel|ariaDescription|placeholder|\.title|\.alt)\s*\+?=[^=;\n]*|(toast|objective|countdown|action|describe|fillText|strokeText|alert|confirm|prompt|createTextNode|insertAdjacentHTML)\s*\((?:(?!\)\s*\{)[^;\n])*|\b(setAttribute|write)\(\s*''\s*,[^;\n]*|\b(text|about|enter|label): )$/
/** Nomes internos: chaves de texto, seletores, eventos e apelidos de materiais guardados por once(). */
const INTERNO = /\b(texto|falas|byId|getElementById|querySelector(All)?|matches|closest|matchMedia|createElement|(add|remove)EventListener|(get|has)Attribute|classList\.\w+|once|replace(All)?|getContext)(<[^>]*>)?\(\s*$|(customProgramCacheKey|\.font) = (\(\) => )?$|\b(className|method): $/
const TECLA = /^(Key[A-Z]|Digit\d|Numpad\w+|F\d+|Arrow(Up|Down|Left|Right)?|(Shift|Control|Alt|Meta)(Left|Right)?|Space|Enter|Escape|Tab|Delete|Backspace|Home|End|PageUp|PageDown|Minus|Equal)$/

function visivel({ texto, antes }: Trecho): boolean {
  if (/(throw new \w*Error|\bError|console\.\w+)\([^;\n]*$/.test(antes) || /\b(from|import)\s*\(?\s*$/.test(antes)) return false
  if (INTERNO.test(antes)) return false
  const plano = texto.replace(/\\u\{?[0-9a-f]+\}?|\\./gi, ' ').replace(/\{\}/g, ' ')
  if (!/\p{L}/u.test(plano) || TECLA.test(texto)) return false
  if (/#(include|define|ifdef|endif)\b|\b(vec|mat)[234]\b|\buniform\b/.test(texto)) return false
  if (/<\/[a-z]+>|<\/?(p|b|i|a|s|h\d|div|span|strong|em|small|button|label|output|input|kbd|li|ul|ol|dl|dt|dd|section|header|footer|legend|option|img|br)\b/.test(texto)) return /\p{L}/u.test(plano.replace(/<[^>]*(aria-label|title|alt|placeholder)="([^"]*)"[^>]*>/g, ' $2 ').replace(/<[^>]*>/g, ' ').replace(/&\w+;/g, ' '))
  // Comparação com um valor interno, como stage === 'playing', ou índice de objeto.
  if (/([=!]==?|\bcase|[\w)\]]\[)\s*$/.test(antes)) return false
  if (/[À-ÿ]/.test(plano)) return true
  if (TELA.test(antes)) return true
  // Shaders, estilos e fontes.
  if (/[;=]|\w\(|\bpx\b|\bsans-serif\b|#[0-9a-f]{3}|\/\//i.test(plano)) return false
  return /^\W*\p{Lu}\p{Ll}+([\s.,:!?…]|$)/u.test(plano) || /^\p{Lu}{4,}$/u.test(plano) || /\p{L}{2,}[,:]? \p{L}{2,}/u.test(plano) || /^ ?\{\} ?\p{L}+$/u.test(texto)
}

export function soltosNoCodigo(src: string, arquivo: string): Solto[] {
  return trechos(src).filter(visivel).map(({ linha, texto }) => ({ arquivo, linha, texto }))
}

/** Texto do HTML fora de {{ }}: entre as marcas e nos atributos que se leem ou se ouvem. */
export function soltosNoHtml(html: string, arquivo: string): Solto[] {
  const out: Solto[] = []
  const limpo = html.replace(/<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1>|\{\{[^}]*\}\}/g, (m) => m.replace(/[^\n]/g, ' '))
  const acha = (re: RegExp) => {
    for (const m of limpo.matchAll(re)) if (/\p{L}/u.test(m[1].replace(/&\w+;/g, ''))) out.push({ arquivo, linha: limpo.slice(0, m.index + m[0].indexOf(m[1].trim())).split('\n').length, texto: m[1].trim() })
  }
  acha(/>([^<]+)(?=<)/g)
  acha(/\s(?:aria-label|aria-description|title|alt|placeholder)="([^"]*)"/g)
  acha(/<meta name="(?:description|claude:search)" content="([^"]*)"/g)
  return out
}

/** Os .ts de src/ e o index.html, com o caminho a partir da raiz. */
export function fontes(raiz: string): { arquivo: string; src: string }[] {
  const nomes = readdirSync(join(raiz, 'src'), { recursive: true }) as string[]
  return [...nomes.filter((n) => n.endsWith('.ts')).map((n) => `src/${n.replaceAll('\\', '/')}`).sort(), 'index.html']
    .map((arquivo) => ({ arquivo, src: readFileSync(join(raiz, arquivo), 'utf8') }))
}

export function varrer(raiz: string): Solto[] {
  return fontes(raiz).flatMap(({ arquivo, src }) => arquivo.endsWith('.html') ? soltosNoHtml(src, arquivo) : soltosNoCodigo(src, arquivo))
    .filter((s) => !EXCECOES.some((e) => e.arquivo.test(s.arquivo) && (e.texto?.test(s.texto) ?? true)))
}

/** Chaves citadas no código ou no HTML. Precisam estar escritas inteiras: 'menu.voltar'. */
export function usadas(raiz: string): Set<string> {
  const out = new Set<string>()
  for (const { arquivo, src } of fontes(raiz)) {
    if (arquivo.startsWith('src/textos/')) continue
    if (arquivo.endsWith('.html')) for (const m of src.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)) out.add(m[1])
    else for (const { texto } of trechos(src)) if (/^[a-z]\w*\.\w+$/.test(texto)) out.add(texto)
  }
  return out
}
