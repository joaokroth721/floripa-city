import type { BigMap } from './bigmap.ts'
import type { Hours } from './daylight.ts'
import type { Sky } from './weather.ts'
import { type Quality, save, type Settings } from './settings.ts'
import { decimal, texto } from './textos/index.ts'

export type Panel = 'pausa' | 'mapa' | 'opcoes' | 'controles' | 'salvo' | 'mochila'

export interface Game {
  playing(): boolean
  /** Solta os controles e o mouse. */
  pause(): void
  /** Devolve os controles; chamado dentro do clique, para o navegador aceitar prender o mouse. */
  resume(): void
  /** Um painel vai aparecer. */
  opened(panel: Panel): void
  restart(): void
  replay(): void
  apply(settings: Settings): void
}

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

/** Pausa, mapa, opções e controles, em uma única janela modal. */
export class Menu {
  private box = byId<HTMLDialogElement>('menu')
  private panel: Panel | null = null
  /** Painel de onde se veio; null volta direto para o jogo. */
  private from: Panel | null = null
  private opener: HTMLElement | null = null
  private openedAt = 0
  /** Mouse preso desde que o menu fechou: a soltura pedida pela própria pausa chega atrasada e não conta. */
  private held = false

  constructor(private game: Game, private map: BigMap, private settings: Settings) {
    const click = (id: string, act: () => void) => byId(id).addEventListener('click', act)
    click('pause', () => this.open('pausa'))
    click('radar', () => this.open('mapa'))
    click('bag', () => this.open('mochila'))
    click('start-options', () => this.open('opcoes'))
    click('resume', () => this.close())
    click('restart', () => { this.game.restart(); this.close() })
    click('replay', () => { this.game.replay(); this.close() })
    for (const b of this.box.querySelectorAll<HTMLElement>('[data-open]'))
      b.addEventListener('click', () => this.open(b.dataset.open as Panel))
    for (const b of this.box.querySelectorAll('[data-back]')) b.addEventListener('click', () => this.back())

    addEventListener('keydown', (e) => this.key(e))
    // Botão voltar do Android; e, se o navegador fechar a janela sozinho, o jogo não fica preso.
    this.box.addEventListener('cancel', (e) => { e.preventDefault(); this.back() })
    this.box.addEventListener('close', () => { if (this.panel && !this.box.open) this.close() })
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.interrupt() })
    // Com o mouse preso, o navegador engole o Esc: só se percebe porque o mouse foi solto.
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement) {
        this.held = true
        if (this.panel) document.exitPointerLock()
      } else if (this.held) {
        this.held = false
        this.interrupt()
      }
    })
    this.options()
  }

  get isOpen() { return this.panel !== null }

  private interrupt() {
    if (!this.panel && this.game.playing()) this.open('pausa')
  }

  open(panel: Panel) {
    this.from = this.panel === 'pausa' ? 'pausa' : null
    if (!this.panel) {
      this.opener = document.activeElement as HTMLElement | null
      this.openedAt = performance.now()
    }
    const first = !this.panel
    this.show(panel)
    if (first) this.game.pause()
  }

  private show(panel: Panel, focus?: HTMLElement | null) {
    this.panel = panel
    this.box.dataset.panel = panel
    for (const s of this.box.querySelectorAll<HTMLElement>('section')) s.hidden = s.dataset.name !== panel
    const section = this.box.querySelector<HTMLElement>(`[data-name=${panel}]`)!
    this.box.setAttribute('aria-labelledby', section.querySelector('h2')!.id)
    if (!this.box.open) this.box.showModal()
    this.box.scrollTop = 0
    if (panel === 'mapa') this.map.open()
    this.game.opened(panel)
    ;// Sem rolar: em tela baixa, o primeiro botão pode estar no fim, e o painel abre pelo título.
    if (focus) focus.focus()
    else section.querySelector<HTMLElement>('[data-first]')?.focus({ preventScroll: true })
  }

  back() {
    if (!this.from) return this.close()
    const left = this.panel
    this.from = null
    this.show('pausa', this.box.querySelector<HTMLElement>(`[data-name=pausa] [data-open=${left}]`))
  }

  close() {
    if (!this.panel) return
    this.panel = this.from = null
    this.held = false
    this.box.close()
    // No jogo o foco vai para a cena: espaço é pular, não apertar o botão de pausa de novo.
    if (this.game.playing()) byId('view').focus()
    else this.opener?.focus()
    this.game.resume()
  }

  private key(e: KeyboardEvent) {
    if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
    // Escrevendo em um campo, as letras são do texto.
    if (e.target instanceof HTMLTextAreaElement && e.code !== 'Escape') return
    if (!this.panel) {
      if (!this.game.playing()) return
      if (e.code === 'Escape' || e.code === 'KeyP') this.open('pausa')
      else if (e.code === 'KeyM') this.open('mapa')
      else if (e.code === 'KeyI') this.open('mochila')
      else return
    } else if (e.code === 'Escape') {
      // Alguns navegadores soltam o mouse e ainda entregam o mesmo Esc.
      if (performance.now() - this.openedAt > 250) this.back()
    } else if (e.code === 'KeyP' && this.game.playing()) this.close()
    else if (e.code === 'KeyM' && this.panel === 'mapa') this.back()
    else if (e.code === 'KeyM' && this.panel === 'pausa') this.open('mapa')
    else if (e.code === 'KeyI' && this.panel === 'mochila') this.back()
    else if (e.code === 'KeyI' && this.panel === 'pausa') this.open('mochila')
    else if (this.panel === 'pausa' && /^Arrow(Up|Down)$/.test(e.code)) {
      const list = [...this.box.querySelectorAll<HTMLElement>('[data-name=pausa] button')]
      const at = list.indexOf(document.activeElement as HTMLElement)
      list[(at + (e.code === 'ArrowDown' ? 1 : -1) + list.length) % list.length].focus()
    } else return
    e.preventDefault()
  }

  private options() {
    const s = this.settings
    const volume = byId<HTMLInputElement>('volume')
    const speed = byId<HTMLInputElement>('sensitivity')
    const changed = () => {
      byId('volume-value').textContent = s.volume ? texto('menu.volume_atual', { porcento: Math.round(s.volume * 100) }) : texto('menu.mudo')
      byId('sensitivity-value').textContent = texto('menu.sensibilidade_atual', { vezes: decimal(s.sensitivity, 1) })
      this.game.apply(s)
    }
    const commit = () => { changed(); save(s) }
    volume.value = String(s.volume)
    volume.addEventListener('input', () => { s.volume = volume.valueAsNumber; commit() })
    speed.value = String(s.sensitivity)
    speed.addEventListener('input', () => { s.sensitivity = speed.valueAsNumber; commit() })
    for (const key of ['invertY', 'minimap', 'fps'] as const) {
      const box = byId<HTMLInputElement>(`opt-${key}`)
      box.checked = s[key]
      box.addEventListener('change', () => { s[key] = box.checked; commit() })
    }
    for (const radio of this.box.querySelectorAll<HTMLInputElement>('[name=quality]')) {
      radio.checked = radio.value === s.quality
      radio.addEventListener('change', () => { s.quality = radio.value as Quality; commit() })
    }
    for (const radio of this.box.querySelectorAll<HTMLInputElement>('[name=weather]')) {
      radio.checked = radio.value === s.weather
      radio.addEventListener('change', () => { s.weather = radio.value as Sky; commit() })
    }
    for (const radio of this.box.querySelectorAll<HTMLInputElement>('[name=time]')) {
      radio.checked = radio.value === s.time
      radio.addEventListener('change', () => { s.time = radio.value as Hours; commit() })
    }
    changed()
  }
}
