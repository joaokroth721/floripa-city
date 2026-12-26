import { current, type Missions, pending, type Run } from '../missoes/motor.ts'
import type { PersonagemId } from '../missoes/personagens.ts'
import { fraseCom } from '../textos/index.ts'
import type { Weather } from '../weather.ts'
import { type Dict, isDict, isNumber, round } from './format.ts'
import type { Part } from './session.ts'

// Uma função por sistema. Os nomes dos campos são os do arquivo salvo: mudar um pede versão nova em format.ts.

/** Longe demais para ser um lugar de verdade, em metros. */
const FAR = 1e5
/** Recorde de corrida maior que isto não é de verdade, em segundos. */
const LONG = 3600
const near = (v: unknown): v is number => isNumber(v) && Math.abs(v) < FAR

/** ponte: em cima do tabuleiro, que passa por cima de outras ruas. piso: altura dele, em qualquer passagem; falta em quem está na rua e nos jogos antigos. */
export interface Stand { x: number; y: number; rumo: number; ponte: boolean; piso?: number }

/** Onde quem joga está. put confere se o lugar ainda serve; home leva ao começo. */
export const playerPart = (where: () => Stand, put: (at: Stand) => void, home: () => void): Part<Stand> => ({
  id: 'jogador',
  write() {
    const { x, y, rumo, ponte, piso } = where()
    return { x: round(x), y: round(y), rumo: round(Math.atan2(Math.sin(rumo), Math.cos(rumo)), 3), ponte, ...(piso === undefined ? {} : { piso: round(piso) }) }
  },
  check: (raw) => isDict(raw) && near(raw.x) && near(raw.y)
    ? { x: raw.x, y: raw.y, rumo: near(raw.rumo) ? raw.rumo : 0, ponte: raw.ponte === true, ...(near(raw.piso) ? { piso: raw.piso } : {}) } : null,
  apply: put,
  fresh: home,
})

type Progress = Omit<Run, 'roteiro'>
/** runs: na ordem das missões do jogo. outras: missões que esta versão não conhece, guardadas como vieram. resumo: em que pé está, para o menu. */
interface Missoes { runs: Progress[]; outras: { recordes: Dict; andamento: Dict; abertas: string[] }; escolhas: Record<string, string>; resumo: string }

/**
 * No arquivo, por id de missão: o melhor tempo em recordes; em andamento, o estado e, no meio dela, o passo que espera, os segundos
 * que restam e se já terminou antes; ditas são as conversas opcionais já feitas; feitos, os passos cumpridos do grupo em que está; descuidos, os da carga
 * frágil nas mãos; falhou, se voltou ao passo por causa de uma falha. escolhas: as respostas dadas nas conversas, id da escolha e id da opção. abertas: as que não esperam a missão de antes, por já serem jogadas quando ela não existia.
 */
export function missionPart(missions: Missions): Part<any> {
  const known = new Set(missions.runs.map((r) => r.roteiro.id))
  const others = (raw: unknown): Dict => isDict(raw) ? Object.fromEntries(Object.entries(raw).filter(([id]) => !known.has(id))) : {}
  let outras: Missoes['outras'] = { recordes: {}, andamento: {}, abertas: [] }

  function read({ roteiro: { id, passos, relogio, opcionais = {} } }: Run, recordes: Dict, andamento: Dict, abertas: unknown[]): Progress {
    const top = relogio?.segundos ?? (passos.some((p) => p.corrida) ? LONG : 0), best = recordes[id], now = andamento[id]
    const out: Progress = { state: 'livre', step: 0, left: 0, batidas: 0, best: isNumber(best) && best > 0 && best <= top ? best : null, repete: false, aberta: abertas.includes(id), ditas: [], feitos: [], falhou: isDict(now) && now.falhou === true }
    if (!isDict(now)) return out
    if (Array.isArray(now.ditas)) out.ditas = (Object.keys(opcionais) as PersonagemId[]).filter((quem) => (now.ditas as unknown[]).includes(quem))
    if (now.estado === 'feita') return { ...out, state: 'feita' }
    // Com passageiro a bordo, volta-se ao embarque: o carro não é guardado.
    const saved = passos.find((p) => p.id === now.passo), grupo = saved?.grupo
    let step = saved ? passos.findIndex((p) => p.id === (saved.carro ? saved.recomeca ?? saved.id : saved.id)) : -1
    if (grupo) {
      const feitos = Array.isArray(now.feitos) ? now.feitos : []
      // Um passo só conta como feito se os de que ele depende também contam.
      for (const { grupo: g, id: p, apos = [] } of passos) if (g === grupo && feitos.includes(p) && apos.every((a) => out.feitos.includes(a))) out.feitos.push(p)
      const open = pending(passos, grupo, out.feitos)
      if (!open.includes(saved!)) step = open.length ? passos.indexOf(open[0]) : passos.map((p) => p.grupo).lastIndexOf(grupo) + 1
      if (!open.length) out.feitos = []
    }
    if (passos[step]?.batidas && !passos[step].carro && Number.isInteger(now.descuidos)) out.batidas = Math.max(0, Math.min((passos[step].batidas!.limite?.vezes ?? Infinity) - 1, now.descuidos as number))
    const left = isNumber(now.resta) ? Math.min(top, now.resta) : 0
    // Sem relógio, ou em um passo que não existe mais, a missão volta ao começo em vez de travar.
    return now.estado === 'andando' && step > 0 && (left > 0 || !relogio) ? { ...out, state: 'andando', step, left, repete: now.repete === true } : out
  }

  return {
    id: 'missoes',
    write() {
      const recordes = { ...outras.recordes }, andamento = { ...outras.andamento }, abertas = [...outras.abertas]
      for (const { roteiro: { id, passos, relogio }, state, step, left, batidas, best, repete, aberta, ditas, feitos, falhou } of missions.runs) {
        if (aberta) abertas.push(id)
        if (best !== null) recordes[id] = round(best)
        andamento[id] = { estado: state, ...state === 'andando' ? { passo: passos[step].id, ...relogio ? { resta: round(left) } : {}, ...repete ? { repete } : {}, ...feitos.length ? { feitos: passos.flatMap((p) => feitos.includes(p.id) ? [p.id] : []) } : {}, ...batidas && !passos[step].carro ? { descuidos: batidas } : {}, ...falhou ? { falhou } : {} } : {}, ...ditas.length ? { ditas: [...ditas] } : {} }
      }
      return { recordes, andamento, ...abertas.length ? { abertas } : {}, ...Object.keys(missions.escolhas).length ? { escolhas: { ...missions.escolhas } } : {} }
    },
    check(raw): Missoes | null {
      if (!isDict(raw)) return null
      const { recordes, andamento } = raw, escolhas = isDict(raw.escolhas) ? Object.fromEntries(Object.entries(raw.escolhas).filter((e): e is [string, string] => typeof e[1] === 'string')) : {}
      const abertas = Array.isArray(raw.abertas) ? raw.abertas.filter((id) => typeof id === 'string') : []
      const runs = missions.runs.map((r) => ({ ...read(r, isDict(recordes) ? recordes : {}, isDict(andamento) ? andamento : {}, abertas), roteiro: r.roteiro }))
      const now = current(runs), salvo = now?.roteiro.passos[now.step].salvo
      return { runs, outras: { recordes: others(recordes), andamento: others(andamento), abertas: abertas.filter((id) => !known.has(id)) }, escolhas, resumo: salvo ? fraseCom(salvo, {}) : '' }
    },
    apply(saved: Missoes) {
      outras = saved.outras
      missions.radio.length = 0
      missions.escolhas = { ...saved.escolhas }
      missions.runs.forEach((run, i) => Object.assign(run, saved.runs[i]))
    },
    // O recorde é de quem joga: dura entre um jogo e outro. As missões abertas também.
    fresh(saved: Missoes | null) {
      outras = { recordes: saved?.outras.recordes ?? {}, andamento: {}, abertas: saved?.outras.abertas ?? [] }
      missions.reset()
      missions.runs.forEach((run, i) => Object.assign(run, { best: saved?.runs[i].best ?? null, aberta: saved?.runs[i].aberta ?? false }))
    },
  }
}

/** Relógio do jogo, em horas de 0 a 24. Quando o dia e a noite existirem, é só passar um a timePart. */
export interface Clock { hour(): number; set(hour: number): void; reset(): void }
interface Time { clima: ReturnType<Weather['state']> | null; hora: number | null }

export function timePart(weather: Weather, clock?: Clock): Part<any> {
  const first = weather.state()
  /** Hora de um arquivo feito com relógio, devolvida como veio enquanto não houver um. */
  let kept: number | null = null
  return {
    id: 'tempo',
    write() {
      const { raining, left, rain, wet } = weather.state(), hora = clock ? round(clock.hour(), 3) : kept
      return { clima: { chovendo: raining, resta: round(left), chuva: round(rain), molhado: round(wet) }, ...hora === null ? {} : { hora } }
    },
    check(raw): Time | null {
      if (!isDict(raw)) return null
      const c = raw.clima, hora = isNumber(raw.hora) && raw.hora >= 0 && raw.hora < 24 ? raw.hora : null
      const good = isDict(c) && typeof c.chovendo === 'boolean' && isNumber(c.resta) && isNumber(c.chuva) && isNumber(c.molhado)
      return { hora, clima: good ? { raining: c.chovendo as boolean, left: c.resta as number, rain: c.chuva as number, wet: c.molhado as number } : null }
    },
    apply({ clima, hora }: Time) {
      weather.restore(clima ?? first)
      kept = hora
      if (hora !== null) clock?.set(hora)
    },
    fresh() {
      weather.restore(first)
      kept = null
      clock?.reset()
    },
  }
}

/** marcador: o ponto que a pessoa marcou no mapa. */
export interface World { marcador: [number, number] | null }

export const worldPart = (get: () => World, set: (world: World) => void): Part<World> => ({
  id: 'mundo',
  write() {
    const { marcador } = get()
    return { marcador: marcador && [round(marcador[0]), round(marcador[1])] }
  },
  check(raw) {
    if (!isDict(raw)) return null
    const m = raw.marcador
    return { marcador: Array.isArray(m) && near(m[0]) && near(m[1]) ? [m[0], m[1]] : null }
  },
  apply: set,
  fresh: () => set({ marcador: null }),
})
