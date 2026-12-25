// O formato do jogo salvo: só regras, sem tela nem navegador, para poder ser testado.

/** Versão do formato. Ao mudar: some 1, acrescente o passo em STEPS e um exemplo novo em tests/salvos. */
export const VERSION = 4
const GAME = 'floripa-city'
/** Um jogo salvo tem perto de 1 KB; muito acima disso não é um. */
export const MAX = 100_000

/** partes: uma por sistema, pelo id. O que ninguém conhece fica guardado como veio. */
export interface SaveFile { jogo: string; versao: number; quando: number; partes: Record<string, unknown> }
export type Reading = { ok: true; file: SaveFile } | { ok: false; why: 'vazio' | 'estragado' | 'mais-nova' }

export type Dict = Record<string, unknown>
export const isDict = (v: unknown): v is Dict => typeof v === 'object' && v !== null && !Array.isArray(v)
export const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
/** Duas casas bastam para metros e segundos. */
export const round = (v: number, places = 2) => Number(v.toFixed(places))

/** Leva da versão da chave para a seguinte. Um passo publicado não muda mais. */
const STEPS: Record<number, (old: unknown) => unknown> = {
  // 1: só o recorde da missão, um número sozinho, gravado antes de existir jogo salvo.
  1: (best) => ({ jogo: GAME, versao: 2, quando: 0, partes: { missoes: { recordes: { entregas: best } } } }),
  // 2: a entrega do peixe tinha estados só dela. Agora toda missão andando diz o passo em que está.
  2(old) {
    const { partes, ...rest } = old as SaveFile, missoes = partes.missoes as { andamento?: Dict } | null, now = isDict(missoes) && isDict(missoes.andamento) ? missoes.andamento.entregas : null
    const passo = isDict(now) && (now.estado === 'entregando' ? now.proximo : now.estado === 'voltando' && 'volta')
    if (!passo) return { ...rest, versao: 3, partes }
    const entregas = { estado: 'andando', passo, resta: (now as Dict).resta }
    return { ...rest, versao: 3, partes: { ...partes, missoes: { ...missoes, andamento: { ...missoes!.andamento, entregas } } } }
  },
  // 3: a entrega do peixe era a primeira missão. Agora espera a chegada do Davi, menos para quem já a jogava; e o passeio até a Alfândega saiu.
  3(old) {
    const { partes: { missoes, mundo, ...partes }, ...rest } = old as SaveFile
    if (isDict(mundo)) {
      const { passeio: _, ...others } = mundo
      partes.mundo = others
    } else if (mundo !== undefined) partes.mundo = mundo
    if (missoes !== undefined) partes.missoes = missoes
    if (isDict(missoes)) {
      const now = isDict(missoes.andamento) ? missoes.andamento.entregas : null, state = isDict(now) ? now.estado : null
      const best = isDict(missoes.recordes) && isNumber(missoes.recordes.entregas)
      if (best || state === 'andando' || state === 'feita') partes.missoes = { ...missoes, abertas: ['entregas'],
        ...best && state === 'andando' ? { andamento: { ...missoes.andamento as Dict, entregas: { ...now as Dict, repete: true } } } : {} }
    }
    return { ...rest, versao: 4, partes }
  },
}

export const blank = (): SaveFile => ({ jogo: GAME, versao: VERSION, quando: 0, partes: {} })

const versionOf = (data: unknown) => isNumber(data) ? data > 0 ? 1 : 0
  : isDict(data) && data.jogo === GAME && Number.isInteger(data.versao) && isDict(data.partes) ? data.versao as number : 0

/** Lê um texto de qualquer versão, já trazido para a atual. Nunca lança. */
export function open(raw: string | null): Reading {
  if (!raw?.trim()) return { ok: false, why: 'vazio' }
  if (raw.length > MAX) return { ok: false, why: 'estragado' }
  let data: unknown
  try { data = JSON.parse(raw) } catch { return { ok: false, why: 'estragado' } }
  let version = versionOf(data)
  if (version < 1) return { ok: false, why: 'estragado' }
  if (version > VERSION) return { ok: false, why: 'mais-nova' }
  while (version < VERSION) data = STEPS[version++](data)
  const { quando, partes } = data as Dict
  return { ok: true, file: { jogo: GAME, versao: VERSION, quando: isNumber(quando) ? quando : 0, partes: partes as Dict } }
}

const MARK = 'FLORIPA:'

/** Texto para levar a outro aparelho: em base64, sobrevive a aplicativos que trocam aspas e quebram linhas. */
export function pack(file: SaveFile): string {
  let bytes = ''
  for (const b of new TextEncoder().encode(JSON.stringify(file))) bytes += String.fromCharCode(b)
  return MARK + btoa(bytes)
}

/** Aceita o texto de pack ou o próprio JSON. */
export function unpack(text: string): Reading {
  const clean = text.trim()
  if (clean.slice(0, MARK.length) !== MARK) return open(clean)
  if (clean.length > MAX * 1.5) return { ok: false, why: 'estragado' }
  try {
    const bytes = atob(clean.slice(MARK.length).replace(/\s/g, ''))
    return open(new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bytes, (c) => c.charCodeAt(0))))
  } catch { return { ok: false, why: 'estragado' } }
}
