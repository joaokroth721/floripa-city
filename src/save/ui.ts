import { reais } from '../bag/ui.ts'
import { pack, type Reading, type SaveFile, unpack } from './format.ts'
import { Session } from './session.ts'
import type { Store } from './store.ts'

/** Todos os textos do jogo salvo que aparecem na tela. */
export const TEXT = {
  when: (date: string) => `Jogo salvo em ${date}`,
  undated: 'Jogo salvo',
  states: { entregando: 'entrega em andamento', voltando: 'falta avisar Seu Nilo' } as Record<string, string>,
  ask: (what: string) => `Começar do zero e substituir o jogo guardado? ${what}. O recorde continua.`,
  broken: 'O jogo salvo está estragado e não pôde ser lido. Jogar começa um novo.',
  newer: 'O jogo salvo é de uma versão mais nova do jogo e não abre aqui. Jogar começa um novo.',
  noStore: 'Este navegador não guarda o progresso. No jogo, a pausa tem “Copiar jogo salvo”.',
  lost: 'O progresso não está sendo guardado neste navegador.',
  auto: 'O jogo se guarda sozinho neste navegador, a cada poucos segundos e ao pausar.',
  copied: 'Copiado. Cole o texto no outro aparelho, em “Colar jogo salvo”.',
  copyByHand: 'O navegador não deixou copiar sozinho. Selecione o texto acima e copie.',
  wrong: { vazio: 'Cole o texto no campo antes de conferir.', estragado: 'Este texto não é um jogo salvo, ou está incompleto.', 'mais-nova': 'Este jogo foi salvo por uma versão mais nova. Atualize a página e tente de novo.' },
  replace: (what: string) => `${what}. Ele substitui o jogo de agora.`,
  replaceYes: 'Usar este jogo',
  erase: 'Apagar posição, missão, mochila, dinheiro e recorde, e começar do zero? Não dá para desfazer.',
  eraseYes: 'Apagar tudo',
  coming: 'Trazendo o lugar em que você parou…',
  resumed: 'Jogo retomado.',
  moved: 'O mapa mudou aqui. Você está no ponto livre mais próximo.',
  partly: 'Parte do jogo salvo não pôde ser lida. O resto voltou.',
  erased: 'Jogo apagado. Começando do zero.',
}

export interface Hooks {
  /** O mapa em volta do lugar salvo ainda está chegando? Então, a espera; null quando já está à mão. */
  near(file: SaveFile): Promise<void> | null
  /** O jogo salvo acabou de ser aplicado; bad: partes que não serviram. */
  loaded(bad: string[]): void
  erased(): void
  /** Fecha o menu e devolve os controles. */
  close(): void
}

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const show = (id: string, on: boolean) => { byId(id).hidden = !on }

/** Continuar na tela inicial e o painel "Jogo salvo" da pausa. */
export class SaveUi {
  private session: Session
  private store: Store
  private hooks: Hooks
  /** O que o "sim" da pergunta aberta faz. */
  private yes = () => {}
  private asker: HTMLElement | null = null
  private waiting = false

  constructor(session: Session, store: Store, hooks: Hooks) {
    this.session = session
    this.store = store
    this.hooks = hooks
    const click = (id: string, act: () => void) => byId(id).addEventListener('click', act)
    click('save-copy', () => void this.copy())
    click('save-paste', () => {
      this.reset()
      show('save-in', true)
      byId('save-text').focus()
    })
    click('save-check', () => this.check())
    click('save-erase', () => this.ask('save-erase', TEXT.erase, TEXT.eraseYes, () => {
      this.session.erase()
      this.hooks.close()
      this.hooks.erased()
    }))
    click('save-yes', () => this.yes())
    click('save-no', () => { this.reset(); this.asker?.focus() })
    click('start-keep', () => { this.question(null); byId('play').focus() })
  }

  /** Tela inicial: oferece Continuar se houver o quê. go entra no jogo. */
  offer(go: () => void) {
    const found = this.session.peek(), able = found.ok && Session.resumable(found.file)
    show('continue', able)
    byId('start').classList.toggle('resumable', able)
    const note = able ? this.describe(found.file) : found.ok || found.why === 'vazio' ? this.store.works ? '' : TEXT.noStore
      : found.why === 'mais-nova' ? TEXT.newer : TEXT.broken
    byId('saved').textContent = note
    show('saved', !!note)
    byId('continue').addEventListener('click', () => {
      // Lê de novo: outra aba pode ter jogado enquanto esta esperava.
      const now = this.session.peek()
      if (!now.ok) return
      this.load(now.file, go)
    })
  }

  /** Jogar do zero: pergunta antes de passar por cima de um jogo em andamento. */
  begin(go: () => void) {
    const found = this.session.peek()
    const fresh = () => { this.question(null); this.session.start(); go() }
    if (!found.ok || !Session.resumable(found.file)) return fresh()
    this.question(TEXT.ask(this.describe(found.file)))
    byId('start-new').onclick = fresh
    byId('start-keep').focus()
  }

  private question(text: string | null) {
    byId('start-ask-text').textContent = text
    show('start-ask', text !== null)
    show('start-row', text === null)
    show('saved', text === null && !!byId('saved').textContent)
    dispatchEvent(new Event('resize')) // o painel mudou de altura, e a cena se ajusta a ele
  }

  /** O painel da pausa foi aberto. */
  opened() {
    this.reset()
    byId('save-state').textContent = this.store.works ? TEXT.auto : TEXT.lost
  }

  /** Volta ao jogo guardado assim que o lugar dele estiver à mão: na hora, quase sempre. */
  private load(file: SaveFile, then: () => void) {
    const apply = () => { this.waiting = false; this.hooks.loaded(this.session.resume(file)); then() }
    if (this.waiting) return
    const near = this.hooks.near(file)
    if (!near) return apply()
    this.waiting = true
    byId('saved').textContent = TEXT.coming
    this.note(TEXT.coming)
    void near.then(apply)
  }

  private reset() {
    for (const id of ['save-in', 'save-ask', 'save-out']) show(id, false)
    byId<HTMLTextAreaElement>('save-text').value = ''
    this.note('')
  }

  private note(text: string) { byId('save-note').textContent = text }

  private ask(from: string, text: string, yes: string, act: () => void) {
    this.reset()
    this.asker = byId(from)
    this.yes = act
    byId('save-ask-text').textContent = text
    byId('save-yes').textContent = yes
    show('save-ask', true)
    byId('save-no').focus()
    byId('save-ask').scrollIntoView({ block: 'nearest' })
  }

  /** Só dentro do clique: é quando o navegador deixa usar a área de transferência. */
  private async copy() {
    this.reset()
    const text = pack(this.session.file()), out = byId<HTMLTextAreaElement>('save-out')
    try {
      await navigator.clipboard.writeText(text)
      this.note(TEXT.copied)
    } catch {
      out.value = text
      show('save-out', true)
      out.focus()
      out.select()
      let done = false
      try { done = document.execCommand('copy') } catch { /* fica para a mão */ }
      this.note(done ? TEXT.copied : TEXT.copyByHand)
    }
  }

  private check() {
    const found: Reading = unpack(byId<HTMLTextAreaElement>('save-text').value)
    if (!found.ok) {
      this.note(TEXT.wrong[found.why])
      return byId('save-text').focus()
    }
    const { file } = found
    this.ask('save-paste', TEXT.replace(this.describe(file)), TEXT.replaceYes, () => {
      this.load(file, () => {
        this.session.ask()
        this.hooks.close()
      })
    })
  }

  /** Uma linha sobre o jogo salvo. Usa só o que passou na conferência. */
  private describe(file: SaveFile): string {
    const date = new Date(file.quando), known = file.quando > 0 && !Number.isNaN(date.getTime())
    const missions = this.session.view(file, 'missoes') as { entregas: { estado: string } } | null
    const bag = this.session.view(file, 'inventario') as { dinheiro: number } | null
    return [known ? TEXT.when(date.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })) : TEXT.undated,
      TEXT.states[missions?.entregas.estado ?? ''], bag?.dinheiro ? reais(bag.dinheiro) : ''].filter(Boolean).join(', ')
  }
}
