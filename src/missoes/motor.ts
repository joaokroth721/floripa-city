import type { Gesto } from '../bichos/corpo.ts'
import type { ItemId } from '../bag/itens.ts'
import type { Point } from '../types.ts'
import { falasCom, fraseCom } from '../textos/index.ts'
import type { Fala } from '../textos/compor.ts'
import { type PlaceId, type Spot, spot } from '../places/index.ts'
import { type Bicho, BICHOS, type Coisa, COISAS, type PersonagemId, type Quem, QUEM } from './personagens.ts'
import type { Race } from './corrida.ts'
import type { Cena, Corrida, Escolha, Opcao, Passo, Ponto, Roteiro, Valor, ValorObjetivo } from './roteiro.ts'

// Executa os roteiros. Não sabe de tela, mochila nem dinheiro: avisa o que aconteceu e quem precisa reage.

/**
 * Uma missão em jogo. step: posição do passo que espera; left: segundos que restam no relógio; best: melhor tempo;
 * batidas: as contadas até aqui; repete: já terminou antes; aberta: não espera a missão de antes, para quem já a jogava quando ela não esperava;
 * ditas: as conversas opcionais já feitas; feitos: os passos já cumpridos do grupo em que está; falhou: voltou a um passo por causa de uma falha.
 */
export interface Run { readonly roteiro: Roteiro; state: 'livre' | 'andando' | 'feita'; step: number; left: number; batidas: number; best: number | null; repete: boolean; aberta: boolean; ditas: PersonagemId[]; feitos: string[]; falhou: boolean }
/**
 * passo: o que acabou de ser cumprido; falta quando a missão falhou, foi largada ou só há uma conversa para guardar. left: segundos que restam no relógio;
 * batidas: as que contam para o passo; repete: a missão já tinha terminado antes; opcao: a resposta que o cumpriu.
 */
export interface News { passo?: Passo; left: number; batidas: number; repete: boolean; opcao?: Opcao }

type Load = [Coisa, Coisa | null | undefined]
const waiting = ({ roteiro, step }: Run) => roteiro.passos[step]
/** Os passos já cumpridos: os de antes do que espera e, do grupo em que ele está, os que já foram feitos. */
export const done = ({ roteiro: { passos }, state, step, feitos }: Run) => passos.filter((p, i) =>
  state === 'feita' || (state === 'andando' && (p.grupo && p.grupo === passos[step].grupo ? feitos.includes(p.id) : i < step)))
/** Os passos deste grupo que já não esperam por nenhum outro. */
export const pending = (passos: Passo[], grupo: string, feitos: string[]) =>
  passos.filter((p) => p.grupo === grupo && !feitos.includes(p.id) && (p.apos ?? []).every((id) => feitos.includes(id)))
/** A que está andando. Com duas, vale a que não espera pela outra. */
export const current = (runs: Run[]) => runs.find((r) => r.state === 'andando' && !r.roteiro.espera) ?? runs.find((r) => r.state === 'andando')
const time = ({ roteiro }: Run) => roteiro.relogio?.segundos ?? 0
/** Batida que conta, em m/s, e quanto tempo o mesmo tranco não conta de novo. */
const HIT = 3, AGAIN = 1.5
/** Segundos para ler o aviso de um descuido com a carga antes de outro contar. */
const CALM = 4
/** No meio de um grupo, o alvo só troca por outro que esteja tantos metros mais perto. */
const NEARER = 8
/** Parado, ou quase, em m/s. */
const STOPPED = 1.5
/** A esta distância, em metros, ninguém nota que alguém foi embora. */
const AWAY = 40

/** Todas as missões. Uma anda de cada vez; as outras esperam. A de espera pode ficar no meio enquanto outra anda. */
export class Missions {
  readonly runs: Run[]
  /** Tudo com que se pode falar ou em que se pode mexer, na ordem em que aparece. */
  readonly contacts: Quem[]
  /** Com quem é a conversa mais recente; null se foi por telefone ou se quem joga já se afastou. */
  speaker: Quem | null = null
  /** O que se ouve dentro do carro, para a tela tirar e mostrar uma de cada vez. */
  readonly radio: Fala[] = []
  /** Quem dirige está no carro que o passo pede? Fora dele, cab diz onde há um. Quem cuida dos carros os mantém em dia. */
  aboard = false
  cab: Spot | null = null
  /** O bicho que guia já está no ponto deste passo? Quem cuida dele o mantém em dia. */
  led = false
  /** O banco e a figura da conversa mais recente, se ela os pede. */
  bench: Coisa | null = null
  picture: ItemId | null = null
  /** Onde está sentada a pessoa da conversa de agora. Quem cuida da conversa o mantém em dia. */
  seat: { at: Point; facing: number } | null = null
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
  private me: Point | null = null
  /** O passo que se vê e quanto falta do silêncio dele, em segundos. */
  private quiet: { step: Passo | null; left: number } = { step: null, left: 0 }
  private ears: ((news: News) => void)[] = []

  constructor(roteiros: Roteiro[]) {
    this.runs = roteiros.map((roteiro) => ({ roteiro, state: 'livre', step: 0, left: 0, batidas: 0, best: null, repete: false, aberta: false, ditas: [], feitos: [], falhou: false }))
    const steps = roteiros.flatMap(({ passos }) => passos.flatMap((p) => [...p.com ? [p.com] : [], ...p.embarca ?? []]))
    // Uma coisa pode só ter o que se ler nela, sem ser de passo nenhum.
    const things = roteiros.flatMap(({ passos, foraDaVez }) => [...(Object.keys(foraDaVez) as Quem['id'][]).filter((id) => id in COISAS), ...passos.flatMap((p) => p.senta ?? [])])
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
      return { name: fraseCom(first.objetivo, { lugar: text, conta: 0, total: 0 }), at }
    })
  }
  /** O passo que espera; null com tudo feito e nada para repetir. */
  private get step(): Passo | null { const { now } = this; return now.state === 'feita' && !now.roteiro.repetir ? null : waiting(now) }

  /** Já pode começar? A missão de antes precisa ter terminado, se houver uma. */
  private open({ roteiro: { depois }, aberta }: Run) { return aberta || (this.runs.find((r) => r.roteiro.id === depois)?.state ?? 'feita') === 'feita' }

  /** Com quem falar ou aonde ir agora; null se o passo se cumpre em qualquer lugar ou se é aqui que se procura. Fora do carro que o passo pede, é o carro. */
  get target(): Quem | Spot | null {
    const { step } = this
    if (this.silent || (step?.procura && this.me && gap(step, this.me) === 0)) return null
    return this.car && !this.aboard ? this.cab : this.guide ?? (step && (step.procura ? at(step.procura) : where(step)))
  }

  /** Os passos que esta missão espera agora. No meio de um grupo podem ser vários; de mãos ocupadas, só o de quem recebe o que está nelas. */
  private ready({ roteiro: { passos }, step, feitos }: Run): Passo[] {
    const { grupo } = passos[step]
    if (!grupo) return [passos[step]]
    const all = pending(passos, grupo, feitos)
    return this.hands ? all.filter((p) => p.larga) : all
  }
  /** Os outros alvos do grupo, além do que está na tela. */
  get others(): Point[] {
    const { running: run, step } = this
    if (!run || !step?.grupo) return []
    const points = this.ready(run).map((p) => p.procura ? at(p.procura) : where(p)!), now = step.procura ? at(step.procura) : where(step)
    return [...new Set(points)].filter((p) => p !== now).map((p) => p.at)
  }
  /** O que está no chão para achar. */
  get finds(): Coisa[] { return this.running ? this.ready(this.running).filter((p) => p.acha).map((p) => COISAS[p.com as Coisa['id']]) : [] }
  /** Esta coisa já foi aberta? */
  opened({ id }: Coisa) { return this.runs.some((r) => done(r).some((p) => p.abre && p.com === id)) }

  /** No meio de um grupo, o passo da tela é o mais perto de quem joga. */
  private focus() {
    const { running: run, me } = this
    if (!run || !me || !waiting(run).grupo) return
    const all = this.ready(run), now = waiting(run), best = all.reduce((a, b) => gap(b, me) < gap(a, me) ? b : a)
    if (!all.includes(now) || gap(best, me) < gap(now, me) - NEARER) run.step = run.roteiro.passos.indexOf(best)
  }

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
  /** Onde o carro deve esperar, enquanto alguém ainda vai embarcar; null se for perto de quem joga. */
  get vaga() { return this.car?.vaga && this.step!.embarca ? at(this.car.vaga) : null }
  /** A tela deve ficar escura nas falas deste passo? */
  get dark() { return !!this.step?.escurece }
  /** Está na rua? Quem embarca só aparece enquanto espera o carro. */
  present({ id }: Quem) {
    const boards = (p: Passo | null) => !!p?.embarca?.some((quem) => quem === id)
    if (this.step?.fora?.some((quem) => quem === id) && this.speaker?.id !== id) return false
    return boards(this.step) || !this.runs.some((r) => r.roteiro.passos.some(boards))
  }

  /** Este passo vale para as respostas dadas? */
  private fits({ se }: Passo) { return !se || this.escolhas[se.escolha] === se.opcao }

  /** O que se carrega nas missões e onde está agora: no lugar de uma coisa, com null nas mãos ou, com undefined, fora de cena. */
  get loads(): Load[] {
    return this.runs.flatMap((run) => {
      const all: Load[] = [], past = done(run)
      let held: Load | null = null
      for (const p of run.roteiro.passos) {
        const did = past.includes(p) && this.fits(p)
        if (p.pega) {
          const own = p.pega === true, what = COISAS[p.pega === true ? p.com as Coisa['id'] : p.pega], load: Load = [what, did ? null : own ? what : undefined]
          all.push(load)
          if (did) held = load
        }
        if (p.larga && did && held) held[1] = p.larga === true ? undefined : COISAS[p.larga]
      }
      return all
    })
  }
  /** O que está nas mãos de quem joga. */
  get hands(): Coisa | null { return this.loads.find(([, where]) => where === null)?.[0] ?? null }
  /** Descuidos com a carga frágil que está nas mãos; null se ela não for frágil. */
  get slips(): number | null { return this.running && waiting(this.running).batidas && this.hands ? this.running.batidas : null }

  get objective(): string {
    if (this.car && !this.aboard) return fraseCom(this.car.objetivo, {})
    if (this.silent) return ''
    const { now, step } = this, chave = now.state === 'feita' ? now.roteiro.repetir : step!.objetivo
    if (typeof chave !== 'string' || !step) return ''
    const same = now.roteiro.passos.filter((p) => p.grupo && p.grupo === step.grupo && p.objetivo === step.objetivo), limite = step.batidas?.limite
    const valores: Record<ValorObjetivo, string | number> = {
      lugar: (step.procura ? at(step.procura) : where(step))?.text ?? '',
      conta: limite ? now.batidas : same.filter((p) => now.feitos.includes(p.id)).length, total: limite?.vezes ?? same.length,
    }
    return fraseCom(chave, valores)
  }

  /** Há telefone neste passo? 'toca' começa sozinho; um texto é o botão. */
  get phone() { return this.step?.telefone }

  /** Conversas opcionais que ainda se podem fazer agora. */
  get opcionais(): PersonagemId[] {
    const { now, step } = this
    return step?.opcionais ? (Object.keys(now.roteiro.opcionais!) as PersonagemId[]).filter((id) => !now.ditas.includes(id)) : []
  }

  /** A cena deste passo, para quem cuida da câmera começar; null se não houver. */
  get scene(): Cena | null { return this.step?.cena ?? null }
  /** Chegou a hora das falas da cena. */
  cue() { this.radio.push(...this.lines(this.now, waiting(this.now).falas!, '')) }
  /** A cena acabou ou foi pulada. */
  seen() {
    this.radio.length = 0
    this.advance(this.now)
  }

  /** O que se pode responder ao volante, depois que a última fala saiu da fila. */
  get replies(): Escolha['opcoes'] {
    const { step } = this
    return this.aboard && step?.carro && step.escolha && !this.radio.length && !this.escolhas[step.escolha.id] ? step.escolha.opcoes : []
  }
  /** Guarda a resposta dada ao volante. O passo continua à espera da chegada. */
  reply(n: number) {
    const { now } = this, { id, opcoes } = waiting(now).escolha!, { falas } = opcoes[n]
    this.escolhas[id] = opcoes[n].id
    if (falas) this.radio.push(...this.lines(now, falas, ''))
    this.tell(now)
  }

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
    return this.aboard && force >= HIT ? this.slip(AGAIN) : null
  }

  /** Um descuido, com o carro ou com o que está nas mãos. Devolve o aviso, se foi o que faltava para falhar. */
  slip(again = CALM): string | null {
    const { running: run } = this, batidas = run && waiting(run).batidas
    if (!batidas || this.calm > 0) return null
    this.calm = again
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
    if (this.speaker && Math.hypot(this.speaker.at[0] - x, this.speaker.at[1] - y) > AWAY) this.speaker = null
    this.me = [x, y]
    this.focus()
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
    for (const run of this.runs) Object.assign(run, { state: 'livre', step: 0, batidas: 0, repete: false, ditas: [], feitos: [], falhou: false })
    this.escolhas = {}
    this.me = null
    this.asking = this.raced = null
    this.radio.length = 0
  }

  private fail(run: Run) {
    const { recomeca } = waiting(run), again = new Set([recomeca])
    // Do grupo, desfaz-se só o passo a que se volta e o que veio depois dele.
    for (const p of run.roteiro.passos) if (p.apos?.some((id) => again.has(id))) again.add(p.id)
    run.feitos = recomeca ? run.feitos.filter((id) => !again.has(id)) : []
    if (!recomeca) run.state = run.repete ? 'feita' : 'livre'
    run.step = recomeca ? run.roteiro.passos.findIndex((p) => p.id === recomeca) : 0
    run.batidas = 0
    run.falhou = !!recomeca
    this.radio.length = 0
    this.tell(run)
  }

  /** A missão em que é a vez desta pessoa, já andando ou para começar. */
  private turn({ id }: Quem): Run | undefined {
    const { running } = this
    if (running && this.ready(running).some((p) => p.com === id)) return running
    if (running && !running.roteiro.espera) return
    const mine = this.runs.filter((r) => r.roteiro.passos[0].com === id && this.open(r) && (r.state === 'livre' || r.roteiro.repetir) && !(running && r.roteiro.espera))
    return mine.find((r) => r.state === 'livre') ?? mine[0]
  }

  /** O que ela diz fora da vez. */
  private aside({ id, name }: Quem): Fala[] | null {
    const { running } = this, during = running?.roteiro.foraDaVez[id]?.durante
    if (during) return this.lines(running, during, name)
    const after = this.runs.filter((r) => r.state === 'feita' && r.roteiro.foraDaVez[id]?.depois).at(-1)
    if (after) return this.lines(after, after.roteiro.foraDaVez[id]!.depois!, name)
    const idle = this.runs.find((r) => r !== running && r.roteiro.foraDaVez[id]?.parada)
    return idle ? this.lines(idle, idle.roteiro.foraDaVez[id]!.parada!, name) : null
  }

  /** Esta pessoa tem o que dizer agora, ou esta coisa serve para alguma coisa? */
  speaks(who: Quem) { return who.id !== this.busy && this.present(who) && !!(this.extra(who) || this.awaits(who) || this.aside(who)) }
  /** O passo que ela cumpre agora, se for a vez dela. */
  awaits(who: Quem): Passo | undefined {
    const run = this.turn(who)
    return run && (run.state === 'andando' ? this.ready(run) : run.roteiro.passos).find((p) => p.com === who.id)
  }
  /** A conversa opcional que ainda se pode ter com ela. */
  private extra({ id }: Quem) { return this.opcionais.find((quem) => quem === id) }

  /** Conversa com a pessoa e avança a missão quando for a vez dela. */
  talk(who: Quem): Fala[] {
    const run = this.turn(who), extra = this.extra(who), { now } = this
    this.bench = this.picture = null
    this.speaker = who
    this.asking = null
    if (extra) {
      now.ditas.push(extra)
      this.tell(now)
      return this.lines(now, now.roteiro.opcionais![extra]!, who.name)
    }
    if (!run) return this.aside(who) ?? []
    if (run.state === 'andando') run.step = run.roteiro.passos.indexOf(this.awaits(who)!)
    return this.say(run, who.name)
  }

  /** Ouve o áudio ou faz a ligação deste passo, e avança a missão. */
  call(): Fala[] {
    this.speaker = this.bench = this.picture = null
    return this.phone ? this.say(this.now) : []
  }

  /** As falas do passo, que se cumpre na hora ou, com uma escolha, só depois da resposta. */
  private say(run: Run, quem = ''): Fala[] {
    this.radio.length = 0
    const { falas, escolha, senta, mostra } = waiting(run)
    this.asking = escolha ? run : null
    this.bench = senta ? COISAS[senta] : null
    this.picture = mostra ?? null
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
    const { roteiro } = run, passo = waiting(run), { grupo } = passo, { passos } = roteiro
    if (grupo) run.feitos.push(passo.id)
    // No grupo, primeiro o que esperava por este; depois, na ordem do roteiro.
    const open = grupo ? pending(passos, grupo, run.feitos) : [], inside = open.find((p) => p.apos?.includes(passo.id)) ?? open[0]
    const next = inside ? passos.indexOf(inside) : passos.findIndex((p, i) => i > run.step && !(grupo && p.grupo === grupo) && this.fits(p)), last = next < 0
    if (run.step === 0) {
      run.left = time(run)
      run.repete = run.state === 'feita'
    }
    used ??= time(run) - run.left
    const record = last && (run.best === null || used < run.best) ? roteiro.recorde : undefined
    if (record) run.best = used
    const falas = (last && !run.repete ? roteiro.primeira : undefined) ?? record ?? (run.step === 0 && run.repete ? roteiro.outraVez : undefined) ?? (run.falhou ? passo.refaz : undefined) ?? passo.falas, lines = falas ? this.lines(run, falas, quem, used) : []
    run.state = last ? 'feita' : 'andando'
    run.step = last ? 0 : next
    if (!inside) run.feitos = []
    run.falhou = this.led = false
    const { relogio, batidas } = waiting(run)
    if (relogio) run.left = relogio.segundos
    this.focus()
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

const where = ({ com, ate }: Passo): Quem | Spot | null => com ? QUEM[com] : ate ? at(ate) : null
const at = ({ place, meet }: Omit<Ponto, 'raio'>) => (spot as (id: PlaceId, meet: string) => Spot)(place, meet)
/** Metros de (x, y) até o passo; zero dentro de onde se procura. */
const gap = (passo: Passo, [x, y]: Point) => {
  const { procura } = passo, [a, b] = (procura ? at(procura) : where(passo)!).at
  return Math.max(0, Math.hypot(a - x, b - y) - (procura?.raio ?? 0))
}
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
