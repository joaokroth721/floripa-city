import type * as THREE from 'three'
import type { City } from './city.ts'
import { heaviest, none, number, type Report } from './peso.ts'
import { tileAt } from './tiles.ts'

const byId = (id: string) => document.getElementById(id)!

/** O que o medidor precisa saber de quem joga e do aparelho. */
export interface Scene { renderer: THREE.WebGLRenderer; city: City; at(): { x: number; y: number }; quality(): string }

/** Resumo do ritmo e do peso, junto da opção de quadros por segundo, para medir em aparelho de verdade. */
export class Medidor {
  /** Duração dos últimos quadros, em ms. */
  private frames: number[] = []
  private counted = 0
  private since = performance.now()
  private shown = false
  private fps = 0
  private scene: Scene

  constructor(scene: Scene) {
    this.scene = scene
    for (const id of ['copy-stats', 'copy-options']) byId(id).addEventListener('click', () => void this.copy(byId(id)))
  }

  set on(on: boolean) {
    this.shown = on
    for (const id of ['fps', 'medidor', 'copy-options']) byId(id).hidden = !on
  }

  /** Esquece o quadro em andamento: a pausa não conta. */
  rest(now: number) {
    this.counted = 0
    this.since = now
  }

  frame(now: number, gap: number) {
    if (this.frames.push(gap) > 240) this.frames.shift()
    this.counted++
    if (now - this.since < 500) return
    this.fps = Math.round((this.counted * 1000) / (now - this.since))
    this.rest(now)
    byId('fps').textContent = `${this.fps} fps`
    if (this.shown) byId('medidor-texto').textContent = this.lines().join('\n')
  }

  /** Um em cada vinte quadros demora mais do que isto. */
  private slow() { return [...this.frames].sort((a, b) => a - b)[Math.floor(this.frames.length * 0.95)] ?? 0 }

  private here(): Report | null {
    const { x, y } = this.scene.at()
    return this.scene.city.weight(tileAt(x, y))
  }

  private lines(): string[] {
    const { renderer: { info }, city, at } = this.scene, { x, y } = at(), tile = this.here(), all = city.loaded()
    const mega = (kb: number) => `${(kb / 1024).toFixed(1).replace('.', ',')} MB`
    return [
      `quadros lentos: ${Math.round(this.slow())} ms`,
      `quadrado ${tileAt(x, y)}: ${number((tile?.total ?? none()).triangulos)} triângulos, ${mega((tile?.total ?? none()).memoria)}`,
      `na tela: ${number(info.render.triangles)} triângulos, ${info.render.calls} desenhos`,
      `memória: ${mega(all.memoria)} em ${all.quadrados} quadrados, ${info.memory.geometries} formas, ${info.memory.textures} texturas`,
    ]
  }

  /** Tudo o que interessa a quem vai ler a medida longe do aparelho. */
  text(): string {
    const { renderer, at, quality } = this.scene, { x, y } = at(), gl = renderer.getContext(), tile = this.here()
    const card = gl.getExtension('WEBGL_debug_renderer_info'), heap = (performance as { memory?: { usedJSHeapSize: number } }).memory
    return ['Floripa City, medidas', `${this.fps} fps`, ...this.lines(), ...(tile ? [`mais pesado aqui: ${heaviest(tile, 'triangulos')}`] : []),
      `lugar: ${Math.round(x)}, ${Math.round(y)}`, `qualidade: ${quality()}`, `tela: ${renderer.domElement.width} x ${renderer.domElement.height}`,
      ...(heap ? [`memória do jogo: ${Math.round(heap.usedJSHeapSize / 1048576)} MB`] : []),
      `placa: ${gl.getParameter(card ? card.UNMASKED_RENDERER_WEBGL : gl.RENDERER)}`, `navegador: ${navigator.userAgent}`].join('\n')
  }

  private async copy(button: HTMLElement) {
    const text = this.text()
    let done = true
    try { await navigator.clipboard.writeText(text) } catch {
      // Sem permissão ou aberto de um arquivo: o jeito antigo. O campo fica junto do botão porque a janela do menu prende o foco.
      const field = document.createElement('textarea')
      field.value = text
      field.style.cssText = 'position:fixed;opacity:0'
      button.after(field)
      field.select()
      done = document.execCommand('copy')
      field.remove()
      button.focus()
    }
    button.textContent = done ? 'Copiado' : 'Não deu para copiar'
    setTimeout(() => { button.textContent = 'Copiar medidas' }, 1800)
  }
}
