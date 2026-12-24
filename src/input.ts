import type { Intent } from './player.ts'

const STICK = 48

/** Teclado, mouse e toque. */
export class Input {
  yaw = 0
  pitch = 0.2
  lastLook = -10
  enabled = false
  sensitivity = 1
  invertY = false
  /** Mouse solto: olha-se arrastando, e ele também serve para o painel do editor. */
  free = false
  private keys = new Set<string>()
  private stick = { id: -1, x: 0, y: 0, ox: 0, oy: 0 }
  private look = { id: -1, x: 0, y: 0 }
  private runLock = false
  private jumpAsked = false

  constructor(private view: HTMLCanvasElement) {
    addEventListener('keydown', (e) => {
      if (!this.enabled || e.ctrlKey || e.metaKey || e.altKey) return
      if (/^(Arrow|Space)/.test(e.code)) e.preventDefault()
      if (e.code === 'Space' && !e.repeat) this.jumpAsked = true
      this.keys.add(e.code)
    })
    addEventListener('keyup', (e) => this.keys.delete(e.code))
    addEventListener('blur', () => this.reset())
    view.addEventListener('pointerdown', (e) => this.down(e))
    addEventListener('pointermove', (e) => this.move(e))
    addEventListener('pointerup', (e) => this.up(e))
    addEventListener('pointercancel', (e) => this.up(e))
    view.addEventListener('contextmenu', (e) => e.preventDefault())
    const run = document.getElementById('run')!
    run.addEventListener('click', () => { this.runLock = !this.runLock; run.classList.toggle('on', this.runLock) })
    document.getElementById('jump')!.addEventListener('pointerdown', () => { this.jumpAsked = true })
  }

  /** Solta teclas e dedos, para nada continuar andando depois da pausa. */
  reset() {
    this.keys.clear()
    this.release()
    this.jumpAsked = false
  }

  /** Prende o mouse; onde o navegador recusa, arrastar continua funcionando. */
  capture() {
    if (this.free || document.body.classList.contains('is-touch')) return
    try {
      const asked = this.view.requestPointerLock?.() as unknown as Promise<void> | undefined
      asked?.catch?.(() => {})
    } catch { /* arrastar basta */ }
  }

  private down(e: PointerEvent) {
    if (!this.enabled) return
    if (e.pointerType === 'mouse') this.capture()
    if (e.pointerType !== 'mouse' && e.clientX < innerWidth * 0.45 && this.stick.id < 0) {
      this.stick = { id: e.pointerId, x: 0, y: 0, ox: e.clientX, oy: e.clientY }
      this.drawStick(true)
    } else if (this.look.id < 0) this.look = { id: e.pointerId, x: e.clientX, y: e.clientY }
  }

  private move(e: PointerEvent) {
    if (!this.enabled) return
    if (e.pointerId === this.stick.id) {
      const dx = e.clientX - this.stick.ox, dy = e.clientY - this.stick.oy
      const scale = 1 / Math.max(STICK, Math.hypot(dx, dy))
      this.stick.x = dx * scale
      this.stick.y = -dy * scale
      this.drawStick(true)
    } else if (document.pointerLockElement === this.view) {
      // Ao prender o mouse, alguns navegadores mandam um salto enorme.
      if (Math.hypot(e.movementX, e.movementY) < 250) this.turn(e.movementX, e.movementY, 0.0024)
    }
    else if (e.pointerId === this.look.id) {
      this.turn(e.clientX - this.look.x, e.clientY - this.look.y, 0.0055)
      this.look.x = e.clientX
      this.look.y = e.clientY
    }
  }

  private up(e: PointerEvent) {
    if (e.pointerId === this.stick.id || e.pointerId === this.look.id) this.release(e.pointerId)
  }

  private release(id?: number) {
    if (id === undefined || id === this.stick.id) {
      this.stick = { id: -1, x: 0, y: 0, ox: 0, oy: 0 }
      this.drawStick(false)
    }
    if (id === undefined || id === this.look.id) this.look.id = -1
  }

  private drawStick(on: boolean) {
    const base = document.getElementById('stick')!
    base.style.left = on ? `${this.stick.ox - 58}px` : ''
    base.style.top = on ? `${this.stick.oy - 58}px` : ''
    base.style.bottom = on ? 'auto' : ''
    ;(base.firstElementChild as HTMLElement).style.transform = `translate(${this.stick.x * STICK}px, ${-this.stick.y * STICK}px)`
  }

  private turn(dx: number, dy: number, rate: number) {
    rate *= this.sensitivity
    this.yaw += dx * rate
    this.pitch = Math.max(-0.35, Math.min(1.1, this.pitch + (this.invertY ? -dy : dy) * rate))
    this.lastLook = performance.now() / 1000
  }

  read(): Intent {
    const on = (...codes: string[]) => (codes.some((c) => this.keys.has(c)) ? 1 : 0)
    const intent = {
      x: on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft') + this.stick.x,
      y: on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown') + this.stick.y,
      run: this.runLock || on('ShiftLeft', 'ShiftRight') === 1,
      jump: this.jumpAsked,
    }
    this.jumpAsked = false
    return intent
  }
}
