import { KEYS } from '../acoes/interacoes.ts'
import { hash, lookOf } from '../buildings.ts'
import { BAYS, type Bay } from '../facades.ts'
import { FICHAS, type Ficha } from '../places/index.ts'
import longe from '../map/longe.json'
import origem from '../map/origem.json'
import { readTile, tileKeys, writeTile } from '../quadras.ts'
import type { Building, Fix, Point } from '../types.ts'
import css from './editor.css?inline'
import { type Aim, aim, Mark, middleOf, rayAt } from './mira.ts'
import { type Aspect, type Block, contains, dressed, type Entry, type FarTile, footprint, homeOf, type Kind, Model, type NewFix, type OldFix, origin, PARTS, round, type Spot, type SpotFix, type Thing, turns } from './modelo.ts'
import { BAY_NAMES, button, check, choice, colors, el, PART_NAMES, select, stepper } from './painel.ts'
import { BACK, type Game } from './porta.ts'
import { decimal, texto } from '../textos/index.ts'

const DRAFT = 'floripa-city:editor'
const NAMES: Record<Kind, string> = { arvore: texto('editor.arvore'), poste: texto('editor.poste'), banco: texto('editor.banco') }
const TYPES: Record<Kind, [string, string][]> = {
  arvore: [['comum', texto('editor.arvore_comum')], ['alta', texto('editor.arvore_alta')], ['palmeira', texto('editor.arvore_palmeira')], ['imperial', texto('editor.arvore_imperial')]],
  poste: [['globo', texto('editor.poste_globo')], ['orla', texto('editor.poste_orla')]], banco: [['orla', texto('editor.banco_orla')]],
}
const ROOFS: [NonNullable<Fix['telhado']>, string][] = [['telha', texto('editor.telha')], ['platibanda', texto('editor.platibanda')], ['laje', texto('editor.laje')]]
const meters = (v: number) => texto('editor.metros', { n: decimal(v, 1) })
/** Vizinhos podem ter o primeiro canto igual: o que não se repete é o contorno inteiro. */
const shape = (b: Building) => b.p[0].join()
/** Prédio que vem da ficha do lugar, e não do mapa. */
const own = (b: Building) => Object.values(FICHAS as Record<string, Ficha>).some(({ name, plot }) => !!plot && name === b.n)
/** Quem fecha e abre de novo na mesma visita encontra tudo como deixou: a cena já tem as mudanças. */
let kept: Model | null = null
const heights = new Map<string, number>()

/** O que se está pondo ou mudando de lugar. */
type Task = { kind: Kind | 'predio'; tipo: string; move?: Thing }

/** Corrige a cidade de dentro do jogo. As correções saem no formato de tools/correcoes.toml. */
export class Editor {
  closed = false
  readonly model: Model
  private chosen: Thing | null = null
  private task: Task | null = null
  private hover = new Mark(false)
  private mark = new Mark(true)
  private aimed: Aim | null = null
  private next = 0
  /** Onde está o mouse, em pixels; null quando vale a mira do meio da tela. */
  private mouse: Point | null = null
  private press: { id: number; x: number; y: number; at: number } | null = null
  private off = new AbortController()
  private touch = document.body.classList.contains('is-touch')
  private reach = this.touch ? 160 : 260
  private stored = true
  private pressed = false
  private late = false
  private subject = ''
  private details = false

  private panel = el('aside', { id: 'editor', 'aria-label': texto('editor.nome') })
  private cross = el('div', { id: 'ed-mira', 'aria-hidden': 'true' })
  private style = el('style', {}, css)
  private aimText = el('span')
  private pick = button(texto('editor.escolher'), () => this.act(this.look(), true))
  private body = el('div', { className: 'corpo' })
  private notice = el('p', { className: 'aviso', role: 'status' })
  private tools = el('div', { className: 'botoes' })

  constructor(private game: Game) {
    this.model = kept ?? new Model({ keys: tileKeys, read: readTile, far: longe as unknown as Record<string, FarTile>, base: { buildings: game.map.buildings, area: game.map.area, route: game.map.route } })
    this.freeMouse()
    const fold = button(texto('editor.recolher'), () => {
      const small = this.panel.classList.toggle('recolhido')
      fold.textContent = small ? texto('editor.mostrar') : texto('editor.recolher')
      fold.setAttribute('aria-expanded', String(!small))
      this.fit()
    }, { 'aria-expanded': 'true' })
    this.panel.append(
      el('header', {}, el('h2', {}, texto('editor.titulo')), fold, button(texto('editor.sair'), () => this.close())),
      el('p', { className: 'dica' }, this.touch ? texto('editor.dica_toque')
        : texto('editor.dica_mouse')),
      el('div', { className: 'alvo' }, this.aimText, this.pick), this.body,
      el('footer', {}, this.notice, this.tools))
    document.head.append(this.style)
    document.body.append(this.cross, this.panel)
    document.body.classList.add('editando')
    game.scene.add(this.hover.group, this.mark.group)
    this.listen()
    this.fit()

    const { changed, dropped } = kept ? { changed: [], dropped: 0 } : this.model.restore(this.load())
    kept = this.model
    this.model.light = game.light
    this.repaint(changed)
    this.landmarks()
    if (dropped) {
      this.say(texto('editor.sairam', { correcoes: dropped }))
      this.save()
    }
    this.draw()
    Object.assign(window, { __editor: this })
  }

  // ---------- entrada ----------

  /** Solta o mouse sem que o menu entenda a soltura como um pedido de pausa. */
  private freeMouse() {
    this.game.input.free = true
    if (!document.pointerLockElement) return
    addEventListener('pointerlockchange', (e) => e.stopPropagation(), { capture: true, once: true })
    document.exitPointerLock()
  }

  private listen() {
    const { view } = this.game, { signal } = this.off
    // O que se digita no painel não anda, não pausa e não entra em carro.
    this.panel.addEventListener('keydown', (e) => { if (this.typing(e.target) || /^(Space|Enter|Arrow|Tab)/.test(e.code)) e.stopPropagation() })
    this.panel.addEventListener('pointerdown', () => { this.pressed = true })
    this.panel.addEventListener('click', () => { this.pressed = false }, true)
    // O clique vem logo depois de soltar: antes dele o painel não pode ser refeito.
    for (const end of ['pointerup', 'pointercancel'] as const) addEventListener(end, () => setTimeout(() => {
      this.pressed = false
      if (this.late && !this.closed) this.draw()
    }), { signal })
    addEventListener('keydown', (e) => this.key(e), { capture: true, signal })
    // Depois do jogo, que também refaz a câmera quando a janela muda.
    addEventListener('resize', () => this.fit(), { signal })
    view.addEventListener('pointerdown', (e) => { this.press = { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp } }, { signal })
    view.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') this.mouse = [e.clientX, e.clientY] }, { signal })
    view.addEventListener('pointerleave', () => { this.mouse = null }, { signal })
    view.addEventListener('pointerup', (e) => {
      const p = this.press
      this.press = null
      // Clique ou toque curto escolhe; o resto foi olhar em volta.
      if (!p || p.id !== e.pointerId || !this.game.ready() || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8 || e.timeStamp - p.at > 500 || e.button > 0) return
      this.act(this.look([e.clientX, e.clientY]))
    }, { signal })
  }

  /** Está escrevendo ou escolhendo em uma lista? Marcar uma opção não conta. */
  private typing(target: EventTarget | null) {
    const t = target as HTMLInputElement
    return /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && t.type !== 'radio' && t.type !== 'checkbox'
  }

  private key(e: KeyboardEvent) {
    if (!this.game.ready()) return
    const target = e.target as HTMLElement, inside = this.panel.contains(target), typing = inside && this.typing(target)
    const take = () => { e.preventDefault(); e.stopImmediatePropagation() }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !typing) {
      if (e.code === 'KeyZ' && !e.shiftKey) { take(); this.travel(false) }
      else if (e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey)) { take(); this.travel(true) }
      return
    }
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
    if (e.code === 'Escape') {
      if (!this.task && !this.chosen && !inside) return // aí é pausa mesmo
      take()
      if (this.task) this.begin(null)
      else if (this.chosen) this.choose(null)
      this.game.view.focus()
    } else if (inside) return
    else if (e.code === 'Enter' && (target === this.game.view || target === document.body)) { take(); this.act(this.look(), true) }
    else if (e.code === 'Delete' && this.chosen) { take(); this.remove() }
    else if (KEYS.includes(e.code)) take() // conversar, sentar e entrar no carro esperam o editor fechar
  }

  // ---------- mira ----------

  /** Meio da parte da tela que o painel não cobre, em pixels. */
  private middle: Point = [0, 0]
  /** Desloca a cena para o centro dela, e a mira junto, ficarem nessa parte. */
  private fit() {
    const { left, right, top } = this.panel.getBoundingClientRect(), below = left < 1 && right > innerWidth - 1, { camera } = this.game
    const [w, h] = [innerWidth, innerHeight], small = this.panel.classList.contains('recolhido')
    this.middle = below ? [w / 2, top / 2] : [small ? w / 2 : (right + w) / 2, h / 2]
    camera.setViewOffset(w, h, w / 2 - this.middle[0], h / 2 - this.middle[1], w, h)
    camera.updateProjectionMatrix()
    this.cross.style.cssText = `left:${this.middle[0]}px;top:${this.middle[1]}px`
    this.next = 0
  }

  /** O que está no caminho do olhar, no ponto dado ou na mira. */
  private look(at: Point | null = this.mouse) {
    const [x, y] = at ?? this.middle
    return aim(rayAt(this.game.camera, (x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), this.model, (a, b) => this.game.ground(a, b), this.game.street.items, this.reach)
  }

  frame() {
    const { player, camera } = this.game
    // Quem joga fica bem no meio da mira.
    player.body.visible = false
    this.cross.hidden = !!this.mouse
    if (performance.now() < this.next) return
    this.next = performance.now() + 120
    camera.updateMatrixWorld()
    this.aimed = this.look()
    this.pointed()
  }

  private pointed() {
    const a = this.aimed, thing = a?.thing
    let text: string, can: boolean
    if (this.task) {
      can = !!a && !a.thing && !a.fixed
      text = can ? texto('editor.mira_chao') : thing ? texto('editor.mira_ocupada', { alvo: this.title(thing).toLowerCase() }) : a ? texto('editor.aponte_chao') : texto('editor.longe')
      this.hover.clear()
      if (can) this.hover.spot([a!.at[0], a!.at[1]], a!.at[2], 0.6, 0.25)
    } else {
      can = !!thing
      text = thing ? texto('editor.mira', { alvo: this.summary(thing) }) : a?.fixed ? texto('editor.mira_fixa') : texto('editor.mira_nada')
      if (thing && !(this.chosen && this.sameThing(thing, this.chosen))) this.hover.show(thing, (x, y) => this.game.ground(x, y))
      else this.hover.clear()
    }
    if (this.aimText.textContent !== text) this.aimText.textContent = text
    this.pick.disabled = !can
    const label = this.task ? texto('editor.por_aqui') : texto('editor.escolher')
    if (this.pick.textContent !== label) this.pick.textContent = label
  }

  private sameThing(a: Thing, b: Thing) {
    return a.kind === 'predio' ? b.kind === 'predio' && shape(a.b) === shape(b.b) : a.kind === b.kind && a.at.join() === (b as Spot).at.join()
  }

  private act(a: Aim | null, focus = false) {
    if (this.task) return this.put(a)
    if (!a?.thing) {
      if (a?.fixed) this.say(texto('editor.peca_fixa'))
      else this.choose(null)
      return
    }
    this.say('')
    this.choose(a.thing)
    if (focus) this.body.querySelector<HTMLElement>('button, input, select')?.focus()
  }

  // ---------- textos ----------

  private title(t: Thing) { return t.kind !== 'predio' ? NAMES[t.kind] : t.b.n ?? (t.fix?.kind === 'novo_predio' ? texto('editor.predio_novo') : texto('editor.predio')) }
  private style_(b: Building) { return lookOf(hash(b.p[0][0]), b.h, middleOf(b), b.x) }
  private summary(t: Thing): string {
    if (t.kind !== 'predio') {
      const peca = NAMES[t.kind].toLowerCase()
      return TYPES[t.kind].length > 1 ? texto('editor.resumo_peca', { peca, tipo: TYPES[t.kind].find(([k]) => k === t.tipo)![1].toLowerCase() }) : peca
    }
    if (t.b.n) return texto('editor.resumo_marco', { nome: t.b.n, altura: meters(t.b.h) })
    const { floors, style } = this.style_(t.b)
    return texto('editor.resumo_predio', { predio: this.title(t).toLowerCase(), andares: floors, altura: meters(t.b.h), telhado: ROOFS.find(([k]) => k === style.roof)![1].toLowerCase() })
  }
  private source(b: Building) {
    return (origem as Record<string, number[]>)[homeOf(b)]?.includes(origin(b)) ? texto('editor.inventado')
      : b.k ? texto('editor.altura_informada') : texto('editor.altura_estimada')
  }
  private entryText(f: Entry): string {
    if (f.kind === 'novo_predio') return texto('editor.predio_novo')
    if (f.kind === 'predio') {
      if (f.remover) return texto('editor.predio_removido')
      const what = [f.cor && texto('editor.mudou_cor'), f.andares && texto('editor.mudou_andares'), f.altura && texto('editor.mudou_altura'), f.telhado && texto('editor.mudou_telhado'), f.janelas && texto('editor.mudou_janelas'), f.terreo && texto('editor.mudou_terreo'), f.marquise !== undefined && texto('editor.mudou_marquise'), f.elementos && texto('editor.mudou_detalhes'), f.sem_loja !== undefined && texto('editor.mudou_loja')].filter(Boolean)
      return texto('editor.mudancas', { predio: f.marco ?? texto('editor.predio'), lista: what.join(', ') })
    }
    const peca = NAMES[f.kind]
    return f.acrescentar ? texto('editor.peca_nova', { peca }) : f.remover ? texto('editor.peca_removida', { peca })
      : f.para!.join() === f.em!.join() ? texto('editor.peca_girada', { peca }) : texto('editor.peca_movida', { peca })
  }

  private say(text: string, bad = false) {
    this.notice.textContent = text
    this.notice.classList.toggle('erro', bad)
  }

  // ---------- correções ----------

  private load(): unknown {
    try { return JSON.parse(localStorage.getItem(DRAFT) ?? '[]') } catch { return [] }
  }
  private save() {
    try {
      if (this.model.fixes.length) localStorage.setItem(DRAFT, JSON.stringify(this.model.fixes))
      else localStorage.removeItem(DRAFT)
      this.stored = true
    } catch { this.stored = false }
  }

  /** Refaz, de perto e na versão leve, só os quadrados que mudaram. */
  private repaint(keys: string[]) {
    for (const key of keys) {
      writeTile(key, this.model.tile(key))
      this.game.city.far.replace(key, this.model.far(key))
      this.game.city.refresh(key)
    }
  }

  /** Marcos ficam fora dos quadrados: troca o modelo de quem mudou de altura. */
  private landmarks() {
    for (const { b } of this.model.landmarks()) {
      if ((heights.get(b.n!) ?? this.game.map.buildings.find((o) => o.n === b.n)!.h) === b.h) continue
      heights.set(b.n!, b.h)
      this.game.landmarks.resize(b.n!, b.h, this.game.changed)
    }
  }

  /** Faz uma correção no lugar de outra. Devolve se deu certo. */
  private change(old: Entry | undefined, put: Entry | null): boolean {
    const result = this.model.change(old, put)
    if (typeof result === 'string') {
      this.say(result, true)
      this.draw()
      return false
    }
    this.repaint(result)
    this.landmarks()
    this.save()
    this.say(this.stored ? '' : texto('editor.nao_guarda'), true)
    return true
  }

  private travel(forward: boolean) {
    const keys = forward ? this.model.redo() : this.model.undo()
    this.repaint(keys)
    this.landmarks()
    this.save()
    this.say('')
    this.task = null
    this.again()
  }

  /** Acha de novo, no mapa refeito, o que estava escolhido. */
  private again(at?: Point) {
    const t = this.chosen
    let found: Thing | null = null
    if (t?.kind === 'predio') {
      found = t.b.n ? this.model.landmarks().find(({ b }) => b.n === t.b.n)! : null
      if (t.fix?.kind === 'novo_predio') at ??= t.fix.ponto
      const [x, y] = at ?? middleOf(t.b), outline = shape(t.b)
      if (!found) for (const key of this.model.near(x, y, 60)) found ??= this.model.blocks(key).find(({ b, fix }) => at ? fix?.kind === 'novo_predio' && fix.ponto.join() === at.join() : shape(b) === outline) ?? null
    } else if (t) {
      const [x, y] = at ?? t.at
      for (const key of this.model.near(x, y, 5)) found ??= this.model.spots(key).find((s) => s.kind === t.kind && Math.hypot(s.at[0] - x, s.at[1] - y) < 0.06) ?? null
    }
    this.choose(found)
  }

  private choose(thing: Thing | null) {
    this.chosen = thing
    this.task = null
    if (thing) this.mark.show(thing, (x, y) => this.game.ground(x, y))
    else this.mark.clear()
    this.next = 0
    this.draw()
  }

  private begin(task: Task | null) {
    this.task = task
    this.next = 0
    this.say('')
    this.draw()
  }

  /** Muda a aparência do prédio escolhido. Os andares e a altura valem juntos. */
  private dress(look: Aspect) {
    const { b, fix } = this.chosen as Block
    const start: OldFix | NewFix | null = fix ?? this.target(b)
    if (!start) return
    // Dizer a cor à mão tira as peças sorteadas: quem só troca a cor quer o resto como está.
    const { parts } = this.style_(b), keep = look.cor && !b.x?.elementos && parts.length ? { elementos: parts } : {}
    const put = { ...start, ...keep, ...look } as OldFix
    for (const k of Object.keys(put) as (keyof OldFix)[]) if (put[k] === undefined) delete put[k]
    if (this.change(fix, put)) this.again()
  }

  /** Correção vazia para um prédio do mapa. */
  private target(b: Building): OldFix | null {
    const canto = b.p[0][0], ponto = b.n ? middleOf(b) : this.model.pointIn(b)
    if (!ponto) this.say(texto('editor.predio_coberto'), true)
    return ponto && { kind: 'predio', ponto, canto, ...(b.n ? { marco: b.n } : {}) }
  }

  private remove() {
    const t = this.chosen
    if (!t || (t.kind === 'predio' && t.b.n)) return
    let done: boolean
    if (t.kind === 'predio') {
      const old = t.fix?.kind === 'predio' ? t.fix : undefined, base = t.fix ? null : this.target(t.b)
      if (t.fix?.kind === 'novo_predio') done = this.change(t.fix, null)
      else if (!old && !base) return
      else done = this.change(old, { kind: 'predio', ponto: (old ?? base!).ponto, canto: (old ?? base!).canto, remover: true })
    } else done = t.fix?.acrescentar ? this.change(t.fix, null) : this.change(t.fix, { kind: t.kind, tipo: t.tipo, em: t.fix?.em ?? t.at, remover: true })
    if (!done) return
    this.choose(null)
    this.say(texto('editor.removido'))
  }

  /** Põe no chão o que se está acrescentando ou mudando de lugar. */
  private put(a: Aim | null) {
    const task = this.task!, { player, input } = this.game
    if (player.aloft) return this.say(texto('editor.desca_da_ponte'), true)
    if (!a || a.thing || a.fixed) return this.say(a ? texto('editor.aponte_livre') : texto('editor.longe'), true)
    const at: Point = [round(a.at[0], 1), round(a.at[1], 1)], facing = (Math.round((input.yaw * 180) / Math.PI / 15) * 15 + 180) % 360
    const rumo = (facing + 360) % 360
    if (task.kind === 'predio') {
      const old = task.move && ((task.move as Block).fix as NewFix)
      const put: NewFix = old ? { ...old, ponto: at } : { kind: 'novo_predio', ponto: at, largura: 8, fundo: 8, rumo, andares: 2 }
      if (contains([footprint(put)], player.x, player.y)) return this.say(texto('editor.dentro_do_contorno'), true)
      if (!this.change(old, put)) return
      this.chosen = { kind: 'predio', b: dressed({ p: [footprint(put)], h: 0, k: 0 }, put) }
    } else {
      const moved = task.move as Spot | undefined, fix = moved?.fix, turn = turns(task.kind, task.tipo) ? { rumo: moved?.rumo ?? rumo } : {}
      const put: SpotFix = moved && !fix?.acrescentar ? { kind: task.kind, tipo: task.tipo, em: fix?.em ?? moved.at, para: at, ...(fix?.rumo !== undefined ? { rumo: fix.rumo } : {}) }
        : { kind: task.kind, tipo: task.tipo, acrescentar: at, ...turn }
      if (!this.change(fix, put)) return
      this.chosen = { kind: task.kind, tipo: task.tipo, at, rumo: null }
    }
    this.again(at)
  }

  private turn(rumo: number) {
    const t = this.chosen as Spot, angle = ((rumo % 360) + 360) % 360
    const put: SpotFix = t.fix ? { ...t.fix, rumo: angle } : { kind: t.kind, tipo: t.tipo, em: t.at, para: t.at, rumo: angle }
    if (this.change(t.fix, put)) this.again()
  }

  // ---------- painel ----------

  /** Refaz o painel sem perder o foco nem a rolagem. */
  private draw() {
    // Refazer agora engoliria o clique que está no meio do caminho.
    this.late = this.pressed
    if (this.late) return
    const held = (document.activeElement as HTMLElement | null)?.dataset?.foco, inside = this.panel.contains(document.activeElement)
    // Refeito por causa de um campo, o painel fica onde estava; com outro alvo, começa do alto.
    const t = this.chosen, subject = this.task ? 'por' : !t ? '' : t.kind === 'predio' ? (t.fix?.kind === 'novo_predio' ? 'novo' : shape(t.b)) : t.kind + t.at.join()
    const scroll = subject === this.subject ? this.body.scrollTop : 0
    this.subject = subject
    this.panel.classList.toggle('ocupado', !!subject)
    const n = this.model.fixes.length
    this.body.replaceChildren(...(this.task ? this.placing(this.task) : this.chosen ? this.chosen.kind === 'predio' ? this.building(this.chosen) : this.piece(this.chosen) : this.home()))
    this.tools.replaceChildren(
      button(texto('editor.desfazer'), () => this.travel(false), { disabled: !this.model.canUndo }), button(texto('editor.refazer'), () => this.travel(true), { disabled: !this.model.canRedo }),
      button(n ? texto('editor.copiar_n', { correcoes: n }) : texto('editor.copiar'), () => void this.copy(), { className: 'main', disabled: !n, 'aria-label': texto('editor.copiar_lido', { correcoes: n }), 'data-foco': 'copiar' }))
    if (import.meta.env.DEV) this.tools.append(button(texto('editor.gravar'), () => void this.record(), { className: 'main', disabled: !n }))
    this.body.scrollTop = scroll
    if (inside && held) [...this.panel.querySelectorAll<HTMLElement>('[data-foco]')].find((e) => e.dataset.foco === held)?.focus()
    if (inside && !this.panel.contains(document.activeElement)) this.game.view.focus()
  }

  private home(): HTMLElement[] {
    const { fixes } = this.model
    return [
      el('h3', {}, texto('editor.acrescentar')),
      el('div', { className: 'dois' }, ...([[NAMES.arvore, 'arvore'], [NAMES.poste, 'poste'], [NAMES.banco, 'banco'], [texto('editor.predio'), 'predio']] as const).map(([name, kind]) =>
        button(name, () => this.begin({ kind, tipo: kind === 'predio' ? '' : TYPES[kind][0][0] })))),
      fixes.length ? el('details', { open: true }, el('summary', {}, texto('editor.rascunho', { correcoes: fixes.length })),
        el('ul', {}, ...fixes.map((f, i) => el('li', {}, el('span', {}, this.entryText(f)),
          button(texto('editor.tirar'), () => { if (this.change(f, null)) this.draw() }, { 'aria-label': texto('editor.tirar_lido', { correcao: this.entryText(f) }), 'data-foco': `tirar${i}` })))),
        button(texto('editor.apagar_rascunho'), () => {
          this.repaint(this.model.clear())
          this.landmarks()
          this.save()
          this.say(texto('editor.rascunho_apagado'))
          this.draw()
        }))
        : el('p', { className: 'fatos' }, texto('editor.rascunho_vazio')),
    ]
  }

  private placing(task: Task): HTMLElement[] {
    const name = (task.kind === 'predio' ? texto('editor.predio') : NAMES[task.kind]).toLowerCase()
    return [
      el('h3', {}, task.move ? texto('editor.mudar_peca', { peca: name }) : texto('editor.acrescentar_peca', { peca: name })),
      el('p', {}, this.touch ? texto('editor.toque_no_chao') : texto('editor.clique_no_chao')),
      ...(task.kind !== 'predio' && !task.move && TYPES[task.kind].length > 1 ? [select(texto('editor.tipo'), task.tipo, TYPES[task.kind], (tipo) => { task.tipo = tipo })] : []),
      button(texto('editor.cancelar'), () => this.begin(null)),
    ]
  }

  private done() { return button(texto('editor.pronto'), () => { this.choose(null); this.say('') }, { className: 'main' }) }

  private building({ b, fix }: Block): HTMLElement[] {
    const now = b.n ? texto('editor.marco') : this.source(b)
    const height = stepper(texto('editor.altura'), b.h, texto('editor.unidade_metros'), 0.5, b.n ? 5 : 2.5, b.n ? 30 : 150, (altura) => this.dress(b.n ? { altura } : { altura, andares: this.style_(b).floors }))
    const back = fix?.kind === 'predio' && button(texto('editor.voltar_original'), () => { if (this.change((this.chosen as Block).fix, null)) this.again() })
    if (b.n && own(b)) return [el('h3', {}, b.n), el('p', { className: 'fatos' }, texto('editor.da_ficha')), this.done()]
    if (b.n) return [el('h3', {}, b.n), el('p', { className: 'fatos' }, now), height, el('div', { className: 'botoes' }, this.done(), back)]
    const { floors, style, color, parts, pick } = this.style_(b)
    const window = style.upper.find((w) => w !== 'sacada') ?? 'arco'
    const ground: [Bay, Bay] = b.s && !b.x?.terreo ? ['portaReta', window] : pick(style.ground, 4)
    const bays = (name: string, key: 'janelas' | 'terreo', pair: [Bay, Bay]) => el('fieldset', {}, el('legend', {}, name), el('div', { className: 'dois' }, ...[0, 1].map((i) =>
      select(name, pair[i], BAYS.map((v) => [v, BAY_NAMES[v]]), (v) => { const two: [Bay, Bay] = [...pair]; two[i] = v as Bay; this.dress({ [key]: two }) }, i ? texto('editor.segundo_vao', { parte: name }) : texto('editor.primeiro_vao', { parte: name })))))
    const free = fix?.kind === 'novo_predio' ? fix : null
    const size = (name: string, key: 'largura' | 'fundo') => stepper(name, free![key], texto('editor.unidade_metros'), 0.5, 2.5, 80, (v) => this.dress({ [key]: v } as Aspect))
    return [
      el('h3', {}, this.title(this.chosen!)),
      el('p', { className: 'fatos' }, free ? texto('editor.predio_seu') : now),
      ...(free ? [size(texto('editor.largura'), 'largura'), size(texto('editor.fundo'), 'fundo'), stepper(texto('editor.frente'), free.rumo, texto('editor.unidade_graus'), 5, -5, 360, (v) => this.dress({ rumo: (v + 360) % 360 } as Aspect)),
        button(texto('editor.mudar_de_lugar'), () => this.begin({ kind: 'predio', tipo: '', move: this.chosen! }))] : []),
      colors(`#${color.toString(16).padStart(6, '0')}`, (cor) => this.dress({ cor })),
      stepper(texto('editor.andares'), floors, '', 1, 1, 45, (andares) => this.dress({ andares, altura: undefined })),
      height,
      choice(texto('editor.telhado'), style.roof, ROOFS, (telhado) => this.dress({ telhado: telhado as Fix['telhado'] })),
      ...(style.roof === 'telha' && b.p[0].length > 5 ? [el('p', { className: 'fatos' }, texto('editor.dica_telha'))] : []),
      ...(floors > 1 ? [bays(texto('editor.janelas'), 'janelas', style.upper)] : []),
      bays(texto('editor.terreo'), 'terreo', ground),
      el('p', { className: 'fatos' }, texto('editor.dica_terreo')),
      check(texto('editor.tem_loja'), !b.s, (on) => this.dress({ sem_loja: !on })),
      check(texto('editor.marquise'), !!style.marquise, (marquise) => this.dress({ marquise })),
      el('details', { open: this.details, ontoggle: (e: Event) => { this.details = (e.target as HTMLDetailsElement).open } }, el('summary', {}, texto('editor.detalhes')),
        el('p', { className: 'fatos' }, texto('editor.dica_detalhes')),
        ...PARTS.map((p) => check(PART_NAMES[p], parts.includes(p), (on) => this.dress({ elementos: on ? [...parts, p] : parts.filter((o) => o !== p) })))),
      el('div', { className: 'botoes' }, this.done(), back, button(texto('editor.remover_peca', { peca: texto('editor.predio').toLowerCase() }), () => this.remove())),
    ]
  }

  private piece(s: Spot): HTMLElement[] {
    const added = s.fix?.acrescentar ? s.fix : null, name = NAMES[s.kind].toLowerCase(), tipo = TYPES[s.kind].find(([k]) => k === s.tipo)![1]
    return [
      el('h3', {}, NAMES[s.kind]),
      el('p', { className: 'fatos' }, added ? texto('editor.peca_sua', { tipo }) : texto('editor.peca_do_mapa', { tipo })),
      ...(added && TYPES[s.kind].length > 1 ? [select(texto('editor.tipo'), s.tipo, TYPES[s.kind], (tipo) => {
        const now = (this.chosen as Spot).fix!, { rumo, ...rest } = now
        if (this.change(now, { ...rest, tipo, ...(turns(s.kind, tipo) ? { rumo: rumo ?? 0 } : {}) })) this.again()
      })] : []),
      ...(s.rumo !== null ? [stepper(s.kind === 'banco' ? texto('editor.olha_para') : texto('editor.braco_para'), ((s.rumo % 360) + 360) % 360, texto('editor.unidade_graus'), 15, -15, 375, (v) => this.turn(v))] : []),
      el('div', { className: 'botoes' }, button(texto('editor.mudar_de_lugar'), () => this.begin({ kind: s.kind, tipo: s.tipo, move: this.chosen! })), button(texto('editor.remover_peca', { peca: name }), () => this.remove()),
        s.fix && !added && button(texto('editor.voltar_original'), () => {
          const { fix } = this.chosen as Spot
          if (this.change(fix, null)) this.again(fix!.em)
        }), this.done()),
    ]
  }

  // ---------- saída ----------

  private text() { return this.model.toml() }

  private async copy() {
    const text = this.text(), n = this.model.fixes.length
    const area = el('textarea', { value: text, readOnly: true, 'aria-label': texto('editor.texto_lido') })
    this.choose(null)
    this.body.prepend(el('h3', {}, texto('editor.texto_titulo')), area)
    this.body.scrollTop = 0
    area.focus()
    area.select()
    // O jeito antigo primeiro: é o que funciona dentro da moldura do site publicado.
    let ok = false
    try { ok = document.execCommand('copy') } catch { /* tenta do outro jeito */ }
    if (!ok) try { await navigator.clipboard.writeText(text); ok = true } catch { /* fica selecionado */ }
    this.say(ok ? texto('editor.copiado', { correcoes: n })
      : texto('editor.copie_a_mao'), !ok)
  }

  /** Só em npm run dev: grava no arquivo, refaz o mapa e recarrega a página no mesmo lugar. */
  private async record() {
    if (!import.meta.env.DEV) return
    this.say(texto('editor.gravando'))
    for (const b of this.tools.querySelectorAll('button')) b.disabled = true
    try {
      const answer = await fetch('/__editor/gravar', { method: 'POST', headers: { 'Content-Type': 'application/toml' }, body: this.text() })
      const { saved, ready, message } = await answer.json() as { saved: boolean; ready: boolean; message: string }
      if (!saved) {
        this.draw()
        return this.say(message, true)
      }
      // Já está no arquivo: ficar no rascunho gravaria duas vezes.
      this.model.fixes = []
      this.save()
      if (!ready) {
        this.body.replaceChildren(el('p', {}, texto('editor.gravado_sem_mapa')))
        this.tools.replaceChildren()
        return this.say(message, true)
      }
      const { player, input } = this.game
      try { sessionStorage.setItem(BACK, JSON.stringify({ x: player.x, y: player.y, yaw: input.yaw, pitch: input.pitch })) } catch { /* volta ao começo */ }
      location.reload()
    } catch {
      this.draw()
      this.say(texto('editor.sem_servidor'), true)
    }
  }

  close() {
    this.closed = true
    this.off.abort()
    this.hover.clear()
    this.mark.clear()
    this.game.scene.remove(this.hover.group, this.mark.group)
    this.panel.remove()
    this.cross.remove()
    this.style.remove()
    document.body.classList.remove('editando')
    this.game.camera.clearViewOffset()
    this.game.camera.updateProjectionMatrix()
    this.game.input.free = false
    this.game.player.body.visible = true
    this.game.view.focus()
    if (this.model.fixes.length) this.game.hud.toast(texto('editor.fechado'), 3)
  }
}
