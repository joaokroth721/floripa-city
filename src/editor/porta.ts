import type * as THREE from 'three'
import { carga } from '../baixados.ts'
import type { City } from '../city.ts'
import type { Hud } from '../hud.ts'
import type { Input } from '../input.ts'
import type { Landmarks } from '../places/scene.ts'
import type { Player } from '../player.ts'
import type { Street } from '../street.ts'
import type { MapData } from '../types.ts'
import { texto } from '../textos/index.ts'

/** O que o editor usa do jogo. */
export interface Game {
  city: City; player: Player; input: Input; hud: Hud; street: Street; landmarks: Landmarks; map: MapData
  camera: THREE.PerspectiveCamera; scene: THREE.Scene; view: HTMLCanvasElement
  /** Celular: os prédios longe do percurso têm menos relevo. */
  light: boolean
  /** Altura do chão desenhado. */
  ground(x: number, y: number): number
  /** Um modelo entrou ou saiu de cena: os acabamentos precisam saber. */
  changed(group: THREE.Object3D, entered: boolean): void
  /** Na rua, a pé, sem conversa nem menu. */
  ready(): boolean
}
/** Lugar para onde voltar depois de gravar, que recarrega a página. */
export const BACK = 'floripa-city:editor-volta'

/**
 * A porta do editor de correções. Quem só joga não vê nada: o editor só é carregado quando alguém pede, com #editor no
 * endereço, Ctrl + Alt + E, ou cinco toques no título de Controles, na pausa. Devolve o que chamar a cada quadro.
 */
export function door(game: Game): () => void {
  let wanted = location.hash === '#editor', loading = false, open: { frame(): void; closed: boolean } | null = null
  let back: { x: number; y: number; yaw: number; pitch: number } | null = null
  try { back = JSON.parse(sessionStorage.getItem(BACK) ?? 'null'); sessionStorage.removeItem(BACK) } catch { /* sem gravação */ }
  if (back) {
    wanted = true
    // Com um jogo guardado, Direto perguntaria antes de substituí-lo.
    const go = document.getElementById('continue')!
    ;(go.hidden ? document.getElementById('direct')! : go).click()
  }
  addEventListener('hashchange', () => { if (location.hash === '#editor') wanted = true })
  addEventListener('keydown', (e) => {
    if (e.code !== 'KeyE' || !e.ctrlKey || !e.altKey || e.repeat) return
    e.preventDefault()
    wanted = true
    if (!game.ready()) game.hud.toast(texto('editor.abre_a_pe'), 3)
  })
  let taps: number[] = []
  document.getElementById('h-controles')!.addEventListener('click', (e) => {
    taps = [...taps.filter((t) => e.timeStamp - t < 3000), e.timeStamp]
    if (taps.length < 5) return
    taps = []
    wanted = true
    document.getElementById('resume')!.click()
  })
  return () => {
    if (open?.closed) open = null
    if (open) open.frame()
    else if (wanted && !loading && game.ready()) {
      wanted = false
      loading = true
      if (back) {
        const { x, y, yaw, pitch } = back
        Object.assign(game.player, { x, y, floor: game.ground(x, y) - 0.09 })
        Object.assign(game.input, { yaw, pitch })
        back = null
      }
      // O editor lê qualquer quadrado na hora: espera a cidade toda chegar.
      void carga().whole().then(() => import('./editor.ts')).then(({ Editor }) => { open = new Editor(game) }).finally(() => { loading = false })
    }
  }
}
