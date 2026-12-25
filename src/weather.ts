/** Tempo: só regras, sem tela, para poder ser testado. */
export type Sky = 'variavel' | 'sol' | 'chuva'

/** Segundos de cada fase do tempo variável. A primeira chuva vem cedo; depois o sol dura mais. */
export const SPELL = { first: 90, rain: 100, sun: 220 }
const START = 6, STOP = 9, SOAK = 12, DRY = 35

export class Weather {
  mode: Sky = 'variavel'
  /** Força da chuva e quanto o chão está molhado, de 0 a 1. */
  rain = 0
  wet = 0
  private raining = false
  private left = SPELL.first

  /** O suficiente para o tempo voltar de onde parou. */
  state() { return { raining: this.raining, left: this.left, rain: this.rain, wet: this.wet } }

  restore({ raining, left, rain, wet }: ReturnType<Weather['state']>) {
    this.raining = raining
    this.left = Math.max(1, Math.min(raining ? SPELL.rain : SPELL.sun, left))
    this.rain = clamp(rain)
    this.wet = clamp(wet)
  }

  update(dt: number) {
    if (this.mode === 'variavel' && (this.left -= dt) <= 0) {
      this.raining = !this.raining
      this.left = this.raining ? SPELL.rain : SPELL.sun
    }
    const falling = this.mode === 'chuva' || (this.mode === 'variavel' && this.raining)
    this.rain = clamp(this.rain + (falling ? dt / START : -dt / STOP))
    this.wet = clamp(this.wet + (this.rain > 0.3 ? dt / SOAK : -dt / DRY))
  }
}

const clamp = (v: number) => Math.max(0, Math.min(1, v))
