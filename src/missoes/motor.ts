import { falasCom, fraseCom } from '../textos/index.ts'
import type { Fala } from '../textos/compor.ts'
import { type PlaceId, type Spot, spot } from '../places/index.ts'
import { type Personagem, PERSONAGENS } from './personagens.ts'
import type { Passo, Roteiro, Valor } from './roteiro.ts'

// Executa os roteiros. Não sabe de tela, mochila nem dinheiro: avisa o que aconteceu e quem precisa reage.

/**
 * Uma missão em jogo. step: posição do passo que espera; left: segundos que restam no relógio; best: melhor tempo;
 * repete: já terminou antes; aberta: não espera a missão de antes, para quem já a jogava quando ela não esperava.
 */
export interface Run { readonly roteiro: Roteiro; state: 'livre' | 'andando' | 'feita'; step: number; left: number; best: number | null; repete: boolean; aberta: boolean }
/** passo: o que acabou de ser cumprido; falta quando a missão falhou ou foi largada. left: segundos que restam no relógio. */
export interface News { passo?: Passo; left: number }

const waiting = ({ roteiro, step }: Run) => roteiro.passos[step]
/** A que está andando. Com duas, vale a que não espera pela outra. */
export const current = (runs: Run[]) => runs.find((r) => r.state === 'andando' && !r.roteiro.espera) ?? runs.find((r) => r.state === 'andando')
const time = ({ roteiro }: Run) => roteiro.relogio?.segundos ?? 0

/** Todas as missões. Uma anda de cada vez; as outras esperam. A de espera pode ficar no meio enquanto outra anda. */
export class Missions {
  readonly runs: Run[]
  /** Quem faz parte de alguma missão, na ordem em que aparece. */
  readonly contacts: Personagem[]
  /** Com quem é a conversa mais recente; null se foi por telefone. */
  speaker: Personagem | null = null
  private ears: ((news: News) => void)[] = []

  constructor(roteiros: Roteiro[]) {
    this.runs = roteiros.map((roteiro) => ({ roteiro, state: 'livre', step: 0, left: 0, best: null, repete: false, aberta: false }))
    this.contacts = [...new Set(roteiros.flatMap(({ passos }) => passos.flatMap((p) => p.com ? PERSONAGENS[p.com] : [])))]
  }

  /** Avisa a cada passo, falha ou desistência, depois que a missão já mudou. */
  listen(ear: (news: News) => void) { this.ears.push(ear) }
  private tell({ left }: Run, passo?: Passo) { for (const ear of this.ears) ear({ passo, left }) }

  get running(): Run | undefined { return current(this.runs) }
  /** A missão da tela: a que está andando; senão, a primeira por fazer; senão, a primeira que se repete. */
  get now(): Run { return this.running ?? this.runs.find((r) => r.state === 'livre' && this.open(r)) ?? this.runs.find((r) => r.roteiro.repetir) ?? this.runs[0] }
  /** O passo que espera; null com tudo feito e nada para repetir. */
  private get step(): Passo | null { const { now } = this; return now.state === 'feita' && !now.roteiro.repetir ? null : waiting(now) }

  /** Já pode começar? A missão de antes precisa ter terminado, se houver uma. */
  private open({ roteiro: { depois }, aberta }: Run) { return aberta || (this.runs.find((r) => r.roteiro.id === depois)?.state ?? 'feita') === 'feita' }

  /** Com quem falar ou aonde ir agora; null se o passo se cumpre em qualquer lugar. */
  get target(): Personagem | Spot | null { return this.step && where(this.step) }

  get objective(): string {
    const { now, step } = this, chave = now.state === 'feita' ? now.roteiro.repetir : step!.objetivo
    return chave ? fraseCom(chave, { lugar: this.target?.text ?? '' }) : ''
  }

  /** Há telefone neste passo? 'toca' começa sozinho; um texto é o botão. */
  get phone() { return this.step?.telefone }

  /** O relógio, só enquanto anda. */
  private get ticking() {
    const { running: run } = this, relogio = run?.roteiro.relogio
    return run && relogio && waiting(run).corre ? { run, relogio } : null
  }

  /** O relógio da tela; texto vazio quando está parado. */
  get countdown(): { text: string; hurry: boolean } {
    if (!this.ticking) return { text: '', hurry: false }
    const { run, relogio } = this.ticking
    return { text: fraseCom(relogio.texto, { tempo: clock(run.left) }), hurry: run.left < relogio.alerta }
  }

  /** Anda o relógio. Devolve o aviso, se o tempo acabou. */
  update(dt: number): string | null {
    if (!this.ticking) return null
    const { run, relogio } = this.ticking
    if ((run.left -= dt) > 0) return null
    this.drop(run)
    this.tell(run)
    return fraseCom(relogio.acabou, {})
  }

  /** Quem joga está neste ponto. Devolve o aviso da chegada, se era aqui que o passo pedia e se houver um. */
  reach(x: number, y: number): string | null {
    const { step, target } = this
    if (!step?.ate || Math.hypot(target!.at[0] - x, target!.at[1] - y) > step.ate.raio) return null
    this.advance(this.now)
    return step.aviso ? fraseCom(step.aviso, {}) : null
  }

  /** Larga no meio o que corre contra o relógio, como ao voltar ao começo do percurso. O resto continua de onde estava. */
  cancel() {
    for (const run of this.runs) if (run.state === 'andando' && run.roteiro.relogio) {
      this.drop(run)
      this.tell(run)
    }
  }

  /** Nada feito, como em um jogo novo. */
  reset() { for (const run of this.runs) Object.assign(run, { state: 'livre', step: 0, repete: false }) }

  private drop(run: Run) {
    run.state = run.repete ? 'feita' : 'livre'
    run.step = 0
  }

  /** A missão em que é a vez desta pessoa, já andando ou para começar. */
  private turn({ id }: Personagem): Run | undefined {
    const { running } = this
    if (running && waiting(running).com === id) return running
    if (running && !running.roteiro.espera) return
    const mine = this.runs.filter((r) => r.roteiro.passos[0].com === id && this.open(r) && (r.state === 'livre' || r.roteiro.repetir) && !(running && r.roteiro.espera))
    return mine.find((r) => r.state === 'livre') ?? mine[0]
  }

  /** O que ela diz fora da vez. */
  private aside({ id, name }: Personagem): Fala[] | null {
    const { running } = this, during = running?.roteiro.foraDaVez[id]?.durante
    if (during) return this.lines(running, during, name)
    const idle = this.runs.find((r) => r !== running && r.roteiro.foraDaVez[id]?.parada)
    return idle ? this.lines(idle, idle.roteiro.foraDaVez[id]!.parada!, name) : null
  }

  /** Esta pessoa tem o que dizer agora? */
  speaks(who: Personagem) { return !!(this.turn(who) ?? this.aside(who)) }

  /** Conversa com a pessoa e avança a missão quando for a vez dela. */
  talk(who: Personagem): Fala[] {
    const run = this.turn(who)
    this.speaker = who
    return run ? this.advance(run, who.name) : this.aside(who) ?? []
  }

  /** Ouve o áudio ou faz a ligação deste passo, e avança a missão. */
  call(): Fala[] {
    this.speaker = null
    return this.phone ? this.advance(this.now) : []
  }

  private advance(run: Run, quem = ''): Fala[] {
    const { roteiro } = run, passo = waiting(run), last = run.step === roteiro.passos.length - 1
    if (run.step === 0) {
      run.left = time(run)
      run.repete = run.state === 'feita'
    }
    const used = time(run) - run.left, record = last && (run.best === null || used < run.best) ? roteiro.recorde : undefined
    if (record) run.best = used
    const falas = (last && !run.repete ? roteiro.primeira : undefined) ?? record ?? passo.falas, lines = falas ? this.lines(run, falas, quem) : []
    run.state = last ? 'feita' : 'andando'
    run.step = last ? 0 : run.step + 1
    this.tell(run, passo)
    return lines
  }

  private lines(run: Run, falas: NonNullable<Passo['falas']>, quem: string): Fala[] {
    const valores: Record<Valor, string | number> = {
      lugar: where(waiting(run))?.text ?? '', minutos: time(run) / 60, tempo: clock(time(run) - run.left), melhor: clock(run.best ?? 0),
    }
    return falasCom(falas, valores, quem)
  }
}

const where = ({ com, ate }: Passo): Personagem | Spot | null => com ? PERSONAGENS[com] : ate ? (spot as (id: PlaceId, meet: string) => Spot)(ate.place, ate.meet) : null
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
