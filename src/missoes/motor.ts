import { falasCom, fraseCom } from '../textos/index.ts'
import { type Personagem, PERSONAGENS } from './personagens.ts'
import type { Passo, Roteiro, Valor } from './roteiro.ts'

// Executa os roteiros. Não sabe de tela, mochila nem dinheiro: avisa o que aconteceu e quem precisa reage.

/** Uma missão em jogo. step: posição do passo que espera; left: segundos que restam no relógio; best: melhor tempo. */
export interface Run { readonly roteiro: Roteiro; state: 'livre' | 'andando' | 'feita'; step: number; left: number; best: number | null }
export interface Talk { who: string; lines: string[] }
/** passo: o que acabou de ser cumprido; falta quando a missão falhou ou foi largada. left: segundos que restam no relógio. */
export interface News { passo?: Passo; left: number }

const waiting = ({ roteiro, step }: Run) => roteiro.passos[step]
const time = ({ roteiro }: Run) => roteiro.relogio?.segundos ?? 0

/** Todas as missões. Uma anda de cada vez; as outras esperam. */
export class Missions {
  readonly runs: Run[]
  /** Quem faz parte de alguma missão, na ordem em que aparece. */
  readonly contacts: Personagem[]
  private ears: ((news: News) => void)[] = []

  constructor(roteiros: Roteiro[]) {
    this.runs = roteiros.map((roteiro) => ({ roteiro, state: 'livre', step: 0, left: 0, best: null }))
    this.contacts = [...new Set(roteiros.flatMap(({ passos }) => passos.map((p) => PERSONAGENS[p.com])))]
  }

  /** Avisa a cada passo, falha ou desistência, depois que a missão já mudou. */
  listen(ear: (news: News) => void) { this.ears.push(ear) }
  private tell({ left }: Run, passo?: Passo) { for (const ear of this.ears) ear({ passo, left }) }

  get running(): Run | undefined { return this.runs.find((r) => r.state === 'andando') }
  /** A missão da tela: a que está andando; senão, a primeira por fazer; senão, a primeira. */
  get now(): Run { return this.running ?? this.runs.find((r) => r.state === 'livre') ?? this.runs[0] }
  /** Nenhuma começou ainda? */
  get untouched() { return this.runs.every((r) => r.state === 'livre') }

  /** Com quem é preciso falar agora. */
  get target(): Personagem { return PERSONAGENS[waiting(this.now).com] }

  get objective(): string {
    const { now } = this
    return fraseCom(now.state === 'feita' ? now.roteiro.repetir : waiting(now).objetivo, { lugar: this.target.text })
  }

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

  /** Larga tudo no meio, como ao recomeçar o percurso. */
  cancel() {
    for (const run of this.runs) {
      const busy = run.state === 'andando'
      this.drop(run)
      if (busy) this.tell(run)
    }
  }

  private drop(run: Run) {
    run.state = 'livre'
    run.step = 0
  }

  /** A missão em que é a vez desta pessoa, já andando ou para começar. */
  private turn({ id }: Personagem): Run | undefined {
    if (this.running) return waiting(this.running).com === id ? this.running : undefined
    const mine = this.runs.filter((r) => r.roteiro.passos[0].com === id)
    return mine.find((r) => r.state === 'livre') ?? mine[0]
  }

  /** O que ela diz fora da vez. */
  private aside({ id }: Personagem): string[] | null {
    const { running } = this, during = running?.roteiro.foraDaVez[id]?.durante
    if (during) return this.lines(running, during)
    const idle = this.runs.find((r) => r !== running && r.roteiro.foraDaVez[id]?.parada)
    return idle ? this.lines(idle, idle.roteiro.foraDaVez[id]!.parada!) : null
  }

  /** Esta pessoa tem o que dizer agora? */
  speaks(who: Personagem) { return !!(this.turn(who) ?? this.aside(who)) }

  /** Conversa com a pessoa e avança a missão quando for a vez dela. */
  talk(who: Personagem): Talk {
    const run = this.turn(who)
    return { who: who.name, lines: run ? this.advance(run) : this.aside(who) ?? [] }
  }

  private advance(run: Run): string[] {
    const { roteiro } = run, passo = waiting(run), last = run.step === roteiro.passos.length - 1
    if (run.step === 0) run.left = time(run)
    const used = time(run) - run.left, record = last && (run.best === null || used < run.best) ? roteiro.recorde : undefined
    if (record) run.best = used
    const lines = this.lines(run, record ?? passo.falas)
    run.state = last ? 'feita' : 'andando'
    run.step = last ? 0 : run.step + 1
    this.tell(run, passo)
    return lines
  }

  private lines(run: Run, falas: Passo['falas']): string[] {
    const valores: Record<Valor, string | number> = {
      lugar: PERSONAGENS[waiting(run).com].text, minutos: time(run) / 60, tempo: clock(time(run) - run.left), melhor: clock(run.best ?? 0),
    }
    return falasCom(falas, valores)
  }
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
