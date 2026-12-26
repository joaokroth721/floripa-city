import type { Gesto } from '../bichos/corpo.ts'
import type { Point } from '../types.ts'
import { falasCom, fraseCom } from '../textos/index.ts'
import type { Fala } from '../textos/compor.ts'
import { type PlaceId, type Spot, spot } from '../places/index.ts'
import { type Bicho, BICHOS, type Coisa, COISAS, type PersonagemId, type Quem, QUEM } from './personagens.ts'
import type { Race } from './corrida.ts'
import type { Corrida, Escolha, Opcao, Passo, Roteiro, Valor } from './roteiro.ts'

// Executa os roteiros. Não sabe de tela, mochila nem dinheiro: avisa o que aconteceu e quem precisa reage.

/**
 * Uma missão em jogo. step: posição do passo que espera; left: segundos que restam no relógio; best: melhor tempo;
 * batidas: as contadas até aqui; repete: já terminou antes; aberta: não espera a missão de antes, para quem já a jogava quando ela não esperava.
 */
export interface Run { readonly roteiro: Roteiro; state: 'livre' | 'andando' | 'feita'; step: number; left: number; batidas: number; best: number | null; repete: boolean; aberta: boolean }
/** passo: o que acabou de ser cumprido; falta quando a missão falhou ou foi largada. left: segundos que restam no relógio; batidas: as que contam para o passo; repete: a missão já tinha terminado antes; opcao: a resposta que o cumpriu. */
export interface News { passo?: Passo; left: number; batidas: number; repete: boolean; opcao?: Opcao }

const waiting = ({ roteiro, step }: Run) => roteiro.passos[step]
/** A que está andando. Com duas, vale a que não espera pela outra. */
export const current = (runs: Run[]) => runs.find((r) => r.state === 'andando' && !r.roteiro.espera) ?? runs.find((r) => r.state === 'andando')
const time = ({ roteiro }: Run) => roteiro.relogio?.segundos ?? 0
/** Batida que conta, em m/s, e quanto tempo o mesmo tranco não conta de novo. */
const HIT = 3, AGAIN = 1.5
/** Parado, ou quase, em m/s. */
const STOPPED = 1.5

/** Todas as missões. Uma anda de cada vez; as outras esperam. A de espera pode ficar no meio enquanto outra anda. */
export class Missions {
  readonly runs: Run[]
  /** Tudo com que se pode falar ou em que se pode mexer, na ordem em que aparece. */
  readonly contacts: Quem[]
  /** Com quem é a conversa mais recente; null se foi por telefone. */
  speaker: Quem | null = null
  /** O que se ouve dentro do carro, para a tela tirar e mostrar uma de cada vez. */
  readonly radio: Fala[] = []
  /** Quem dirige está no carro que o passo pede? Fora dele, cab diz onde há um. Quem cuida dos carros os mantém em dia. */
  aboard = false
  cab: Spot | null = null
  /** O bicho que guia já está no ponto deste passo? Quem cuida dele o mantém em dia. */
  led = false
  /** Respostas dadas, por id da escolha. */
  escolhas: Record<string, string> = {}
  /** Há este dinheiro, em centavos? Quem cuida da carteira responde. */
  afford = (_valor: number) => true
  /** A corrida em andamento; quem a faz andar é src/acoes/corrida.ts. */
  race: Race | null = null
  /** Quem está fora do ponto de encontro, correndo, e não conversa. */
  busy: PersonagemId | null = null
  /** A missão da última corrida, que dá para refazer. */
  private raced: Run | null = null
  /** A missão que espera uma resposta na conversa de agora. */
  private asking: Run | null = null
  private calm = 0
  /** O passo que se vê e quanto falta do silêncio dele, em segundos. */
  private quiet: { step: Passo | null; left: number } = { step: null, left: 0 }
  private ears: ((news: News) => void)[] = []

  constructor(roteiros: Roteiro[]) {
    this.runs = roteiros.map((roteiro) => ({ roteiro, state: 'livre', step: 0, left: 0, batidas: 0, best: null, repete: false, aberta: false }))
    const steps = roteiros.flatMap(({ passos }) => passos.flatMap((p) => [...p.com ? [p.com] : [], ...p.embarca ?? []]))
    // Uma coisa pode só ter o que se ler nela, sem ser de passo nenhum.
    const things = roteiros.flatMap(({ foraDaVez }) => (Object.keys(foraDaVez) as Quem['id'][]).filter((id) => id in COISAS))
    this.contacts = [...new Set([...steps, ...things])].map((id) => QUEM[id])
  }

  /** Avisa a cada passo, falha ou desistência, depois que a missão já mudou. */
  listen(ear: (news: News) => void) { this.ears.push(ear) }
  private tell({ left, batidas, repete }: Run, passo?: Passo, opcao?: Opcao) { for (const ear of this.ears) ear({ passo, left, batidas, repete, opcao }) }

  get running(): Run | undefined { return current(this.runs) }
  /** A missão da tela: a que está andando; senão, a primeira da história por fazer; senão, a primeira que se repete. */
  get now(): Run {
    const story = this.runs.filter((r) => !r.roteiro.extra)
    return this.running ?? story.find((r) => r.state === 'livre' && this.open(r)) ?? story.find((r) => r.roteiro.repetir) ?? this.runs[0]
  }
  /** As extras que esperam ser começadas, para o mapa grande. */
  get extras(): { name: string; at: Quem['at'] }[] {
    return this.running && !this.running.roteiro.espera ? [] : this.runs.filter((r) => r.roteiro.extra && this.open(r) && (r.state === 'livre' || r.roteiro.repetir)).map((r) => {
      const [first] = r.roteiro.passos, { at, text } = where(first)!
      return { name: fraseCom(first.objetivo, { lugar: text }), at }
    })
  }
  /** O passo que espera; null com tudo feito e nada para repetir. */
  private get step(): Passo | null { const { now } = this; return now.state === 'feita' && !now.roteiro.repetir ? null : waiting(now) }

  /** Já pode começar? A missão de antes precisa ter terminado, se houver uma. */
  private open({ roteiro: { depois }, aberta }: Run) { return aberta || (this.runs.find((r) => r.roteiro.id === depois)?.state ?? 'feita') === 'feita' }

  /** Com quem falar ou aonde ir agora; null se o passo se cumpre em qualquer lugar. Fora do carro que o passo pede, é o carro. */
  get target(): Quem | Spot | null { return this.silent ? null : this.car && !this.aboard ? this.cab : this.guide ?? (this.step && where(this.step)) }

  /** O bicho que vai na frente neste passo. */
  get guide(): Bicho | null { return this.step?.guia ? BICHOS[this.now.roteiro.bicho!] : null }
  /** Trecho sem objetivo nem alvo. */
  get silent() { const { step, quiet } = this; return !!step?.silencio && (quiet.step !== step || quiet.left > 0) }
  /** Só se pode fazer o que a missão pede: há algo nas mãos, ou é um trecho de silêncio. */
  get strict() { return this.silent || !!this.hands }

  /** O que um bicho faz agora. posto: onde fica; guia: por onde vai na frente, até o fim; espera: chama de vez em quando; solto: anda com quem joga. */
  animal({ id, at: _, ...home }: Bicho): { faz: Gesto; posto: Spot; guia: Point[] | null; espera: boolean; solto: boolean } {
    const mine = this.runs.filter((r) => r.roteiro.bicho === id), { now, step } = this, busy = now.roteiro.bicho === id && step
    const stops = mine.flatMap((r) => r.roteiro.passos.filter((p, i) => p.guia && (r.state === 'feita' || (r.state === 'andando' && i < r.step)))), last = stops.at(-1)
    const posto = last ? where(last)! : spot(home.place as 'mercado', home.meet as 'pirao'), end = busy && busy.guia ? where(busy)!.at : null
    return {
      posto, faz: (busy && busy.faz) || 'deitado', guia: end && [posto.at, ...(busy as Passo).guia!, end], espera: !!busy && now.state === 'andando',
      solto: !(busy && now.state === 'andando') && mine.some((r) => r.state === 'feita' && r.roteiro.acompanha),
    }
  }

  /** O carro de que este passo precisa; null se não precisa de nenhum. */
  get car() { return this.step?.carro ? this.now.roteiro.carro! : null }
  /** A tela deve ficar escura nas falas deste passo? */
  get dark() { return !!this.step?.escurece }
  /** Está na rua? Quem embarca só aparece enquanto espera o carro. */
  present({ id }: Quem) {
    const boards = (p: Passo | null) => !!p?.embarca?.some((quem) => quem === id)
    return !this.step?.fora?.some((quem) => quem === id) && (boards(this.step) || !this.runs.some((r) => r.roteiro.passos.some(boards)))
  }

  /** Este passo vale para as respostas dadas? */
  private fits({ se }: Passo) { return !se || this.escolhas[se.escolha] === se.opcao }

  /** O que se carrega nas missões e onde está agora: no lugar de uma coisa ou, com null, nas mãos. */
  get loads(): [Coisa, Coisa | null][] {
    return this.runs.flatMap(({ roteiro: { passos }, state, step }) => {
      const all: [Coisa, Coisa | null][] = []
      let held: [Coisa, Coisa | null] | null = null
      passos.forEach((p, i) => {
        const done = (state === 'feita' || (state === 'andando' && i < step)) && this.fits(p)
        if (p.pega) {
          const what = COISAS[p.com as Coisa['id']], load: [Coisa, Coisa | null] = [what, done ? null : what]
          all.push(load)
          if (done) held = load
        }
        if (p.larga && done && held) held[1] = COISAS[p.larga]
      })
      return all
    })
  }
  /** O que está nas mãos de quem joga. */
  get hands(): Coisa | null { return this.loads.find(([, where]) => !where)?.[0] ?? null }

  get objective(): string {
    if (this.car && !this.aboard) return fraseCom(this.car.objetivo, {})
    if (this.silent) return ''
    const { now, step } = this, chave = now.state === 'feita' ? now.roteiro.repetir : step!.objetivo
    return typeof chave === 'string' ? fraseCom(chave, { lugar: (step && where(step)?.text) ?? '' }) : ''
  }

  /** Há telefone neste passo? 'toca' começa sozinho; um texto é o botão. */
  get phone() { return this.step?.telefone }

  /** O relógio, do passo ou da missão, só enquanto anda. */
  private get ticking() {
    const { running: run } = this, passo = run && waiting(run), relogio = passo?.relogio ?? (passo?.corre && run!.roteiro.relogio)
    return run && relogio ? { run, relogio } : null
  }

  /** O relógio da tela; texto vazio quando está parado. */
  get countdown(): { text: string; hurry: boolean } {
    if (this.race && this.dash) {
      const { count, time } = this.race, { contagem, tempo } = this.dash
      return count > 0 ? { text: fraseCom(contagem, { tempo: Math.ceil(count) }), hurry: true } : { text: fraseCom(tempo, { tempo: clock(time) }), hurry: false }
    }
    if (!this.ticking) return { text: '', hurry: false }
    const { run, relogio } = this.ticking
    return { text: fraseCom(relogio.texto, { tempo: clock(run.left) }), hurry: run.left < relogio.alerta }
  }

  /** Anda o relógio. Devolve o aviso, se o tempo acabou. */
  update(dt: number): string | null {
    this.calm -= dt
    if (this.quiet.step !== this.step) this.quiet = { step: this.step, left: this.step?.silencio ?? 0 }
    this.quiet.left -= dt
    if (!this.ticking) return null
    const { run, relogio } = this.ticking
    if ((run.left -= dt) > 0) return null
    this.fail(run)
    return fraseCom(relogio.acabou, {})
  }

  /** O carro bateu, com esta força em m/s. Devolve o aviso, se foi a batida que faltava para falhar. */
  bump(force: number): string | null {
    const { running: run } = this, batidas = run && waiting(run).batidas
    if (!batidas || !this.aboard || force < HIT || this.calm > 0) return null
    this.calm = AGAIN
    run.batidas++
    if (batidas.limite && run.batidas >= batidas.limite.vezes) {
      this.fail(run)
      return fraseCom(batidas.limite.aviso, {})
    }
    const fala = this.lines(run, batidas.falas, '')[run.batidas - 1]
    if (fala) this.radio.push(fala)
    return null
  }

  /** Quem joga está neste ponto, a esta velocidade se estiver ao volante. Devolve o aviso da chegada, se era aqui que o passo pedia e se houver um. */
  reach(x: number, y: number, speed = 0): string | null {
    const { step, target } = this
    // Sem target, o passo pede um carro e não há nenhum por perto.
    if (!step?.ate || step.corrida || !target || Math.hypot(target.at[0] - x, target.at[1] - y) > step.ate.raio) return null
    if (step.guia && !this.led) return null
    if (step.carro && (!this.aboard || (step.carro === 'para' && Math.abs(speed) > STOPPED))) return null
    this.radio.push(...this.advance(this.now))
    return step.aviso ? fraseCom(step.aviso, {}) : null
  }

  /** A corrida do passo de agora; null se não há. */
  get dash(): Corrida | null { return this.running && this.step?.corrida || null }
  /** Quem corre contra quem joga em alguma missão. */
  get rivals(): PersonagemId[] { return this.runs.flatMap((r) => r.roteiro.passos.flatMap((p) => p.corrida?.contra ?? [])) }

  /** Largou: ouve-se o adversário. */
  shout() { this.radio.push(...this.lines(this.running!, this.dash!.largada, '')) }

  /** Fim da corrida: seconds, se quem joga venceu; null, se perdeu. lost: false para quem foi desclassificado, que não ouve nada. */
  finish(seconds: number | null, lost = true) {
    const run = this.raced = this.running!, falas = lost && seconds === null ? this.lines(run, this.dash!.perdeu, '') : []
    if (seconds === null) this.fail(run)
    this.radio.push(...seconds === null ? falas : this.advance(run, '', undefined, seconds))
  }

  /** Dá para refazer a última corrida agora? */
  get again(): Corrida | null { return this.raced && !(this.running && !this.running.roteiro.espera) ? this.raced.roteiro.passos.find((p) => p.corrida)!.corrida! : null }
  /** Volta à largada da última corrida, sem repetir a conversa. */
  rematch() {
    const run = this.raced!
    Object.assign(run, { repete: run.state === 'feita', state: 'andando', step: run.roteiro.passos.findIndex((p) => p.corrida) })
    this.radio.length = 0
    this.tell(run)
  }

  /** Larga no meio o que corre contra o relógio ou tem volta marcada, como ao voltar ao começo do percurso. O resto continua de onde estava. */
  cancel() {
    for (const run of this.runs) if (run.state === 'andando' && (run.roteiro.relogio || waiting(run).recomeca || waiting(run).corrida)) this.fail(run)
  }

  /** O carro não é mais o mesmo: o trecho recomeça, se o passo tiver volta marcada. */
  retry() { if (this.running && waiting(this.running).recomeca) this.fail(this.running) }

  /** Nada feito, como em um jogo novo. */
  reset() {
    for (const run of this.runs) Object.assign(run, { state: 'livre', step: 0, batidas: 0, repete: false })
    this.escolhas = {}
    this.asking = this.raced = null
    this.radio.length = 0
  }

  private fail(run: Run) {
    const { recomeca } = waiting(run)
    if (!recomeca) run.state = run.repete ? 'feita' : 'livre'
    run.step = recomeca ? run.roteiro.passos.findIndex((p) => p.id === recomeca) : 0
    run.batidas = 0
    this.radio.length = 0
    this.tell(run)
  }

  /** A missão em que é a vez desta pessoa, já andando ou para começar. */
  private turn({ id }: Quem): Run | undefined {
    const { running } = this
    if (running && waiting(running).com === id) return running
    if (running && !running.roteiro.espera) return
    const mine = this.runs.filter((r) => r.roteiro.passos[0].com === id && this.open(r) && (r.state === 'livre' || r.roteiro.repetir) && !(running && r.roteiro.espera))
    return mine.find((r) => r.state === 'livre') ?? mine[0]
  }

  /** O que ela diz fora da vez. */
  private aside({ id, name }: Quem): Fala[] | null {
    const { running } = this, during = running?.roteiro.foraDaVez[id]?.durante
    if (during) return this.lines(running, during, name)
    const idle = this.runs.find((r) => r !== running && r.roteiro.foraDaVez[id]?.parada)
    return idle ? this.lines(idle, idle.roteiro.foraDaVez[id]!.parada!, name) : null
  }

  /** Esta pessoa tem o que dizer agora, ou esta coisa serve para alguma coisa? */
  speaks(who: Quem) { return who.id !== this.busy && this.present(who) && !!(this.awaits(who) || this.aside(who)) }
  /** É a vez dela? */
  awaits(who: Quem) { return !!this.turn(who) }

  /** Conversa com a pessoa e avança a missão quando for a vez dela. */
  talk(who: Quem): Fala[] {
    const run = this.turn(who)
    this.speaker = who
    this.asking = null
    return run ? this.say(run, who.name) : this.aside(who) ?? []
  }

  /** Ouve o áudio ou faz a ligação deste passo, e avança a missão. */
  call(): Fala[] {
    this.speaker = null
    return this.phone ? this.say(this.now) : []
  }

  /** As falas do passo, que se cumpre na hora ou, com uma escolha, só depois da resposta. */
  private say(run: Run, quem = ''): Fala[] {
    this.radio.length = 0
    const { falas, escolha } = waiting(run)
    this.asking = escolha ? run : null
    return escolha ? this.lines(run, falas!, quem) : this.advance(run, quem)
  }

  /** O que se pode responder no fim das falas de agora. */
  get choice(): Escolha['opcoes'] | null { return this.asking && waiting(this.asking).escolha!.opcoes }

  /** Dá para escolher esta opção? */
  able({ custa }: Opcao) { return !custa || this.afford(custa.valor) }

  /** Guarda a resposta e avança a missão. Devolve o que se ouve em troca. */
  answer(n: number): Fala[] {
    const run = this.asking!, { id, opcoes } = waiting(run).escolha!, { falas } = opcoes[n]
    if (!this.able(opcoes[n])) throw new Error('Opção sem dinheiro para ela')
    this.escolhas[id] = opcoes[n].id
    const lines = falas ? this.lines(run, falas, this.speaker?.name ?? '') : []
    this.asking = null
    this.advance(run, '', opcoes[n])
    return lines
  }

  /** used: segundos gastos; sem isto, os do relógio da missão. */
  private advance(run: Run, quem = '', opcao?: Opcao, used?: number): Fala[] {
    const { roteiro } = run, passo = waiting(run), next = roteiro.passos.findIndex((p, i) => i > run.step && this.fits(p)), last = next < 0
    if (run.step === 0) {
      run.left = time(run)
      run.repete = run.state === 'feita'
    }
    used ??= time(run) - run.left
    const record = last && (run.best === null || used < run.best) ? roteiro.recorde : undefined
    if (record) run.best = used
    const falas = (last && !run.repete ? roteiro.primeira : undefined) ?? record ?? (run.step === 0 && run.repete ? roteiro.outraVez : undefined) ?? passo.falas, lines = falas ? this.lines(run, falas, quem, used) : []
    run.state = last ? 'feita' : 'andando'
    run.step = last ? 0 : next
    this.led = false
    const { relogio, batidas } = waiting(run)
    if (relogio) run.left = relogio.segundos
    this.tell(run, passo, opcao)
    if (!batidas) run.batidas = 0
    return lines
  }

  private lines(run: Run, falas: NonNullable<Passo['falas']>, quem: string, used = time(run) - run.left): Fala[] {
    const valores: Record<Valor, string | number> = {
      lugar: where(waiting(run))?.text ?? '', minutos: time(run) / 60, tempo: clock(used), melhor: clock(run.best ?? 0),
    }
    return falasCom(falas, valores, quem)
  }
}

const where = ({ com, ate }: Passo): Quem | Spot | null => com ? QUEM[com] : ate ? (spot as (id: PlaceId, meet: string) => Spot)(ate.place, ate.meet) : null
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
