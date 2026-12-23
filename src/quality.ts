/** Qualidade automática: mede o ritmo dos quadros e troca de degrau. Só regras, sem tela, para poder ser testada. */

/** ratio: pixels por ponto da tela; shadow: lado do mapa de sombras (0 = sem); every: quadros entre sombras; reach: alcance dos enfeites;
 * fine: materiais trabalhados; mirror: reflexo da cena no chão molhado; screen: sombras de canto, brilho e cor na tela toda. */
export interface Level { ratio: number; shadow: number; every: number; reach: number; fine: boolean; mirror: boolean; screen: boolean }

/** Do melhor para o mais leve. O primeiro é o visual completo do aparelho. */
export function ladder(touch: boolean, screen: number): Level[] {
  const full = Math.min(screen, touch ? 1.5 : 2)
  const at = (scale: number) => Math.min(full, Math.max(0.6, full * scale))
  const plain = { fine: false, mirror: false, screen: false }, best = { ratio: full, shadow: touch ? 1024 : 2048, every: 1, reach: 1, fine: true, mirror: true }
  return [
    // Os efeitos de tela pesam demais para o celular.
    ...(touch ? [] : [{ ...best, screen: true }]),
    { ...best, screen: false },
    { ...plain, ratio: at(0.8), shadow: 1024, every: 2, reach: 1, fine: true },
    { ...plain, ratio: at(0.65), shadow: 1024, every: 2, reach: 0.7 },
    { ...plain, ratio: at(0.65), shadow: 0, every: 1, reach: 0.7 },
    { ...plain, ratio: at(0.5), shadow: 0, every: 1, reach: 0.6 },
  ]
}

const WINDOW = 2000, SETTLE = 700, CALM = 5
/** Acima de slow desce um degrau; abaixo de fast, por bastante tempo, tenta subir. Em ms por quadro. */
const LIMIT = { slow: 26, fast: 18.5 }

export class Governor {
  level = 0
  /** Melhor degrau permitido: sobe quando uma tentativa de melhorar não deu certo. */
  private best = 0
  private sum = 0
  private count = 0
  private skip = SETTLE
  private calm = 0
  private rising = false
  /** Ritmo no degrau mais leve, enquanto se confere se a qualidade é mesmo o que pesa. */
  private floor = 0
  private probed = false
  private locked = false
  private levels: number

  constructor(levels: number) { this.levels = levels }

  /** Esquece a medida em andamento: a pausa e as trocas de cena não contam. */
  rest() {
    if (this.floor) { // conferência interrompida: não vale
      this.floor = 0
      this.probed = false
    }
    this.clear()
  }

  private clear() {
    this.sum = this.count = this.calm = 0
    this.skip = SETTLE
  }

  /** O peso da cena mudou (a chuva parou): o que era pesado demais merece outra tentativa. */
  retry() { if (!this.locked) this.best = 0 }

  /** Recebe a duração de um quadro; devolve true quando o degrau mudou. steady: a cena não está mudando sozinha, como no voo. */
  frame(ms: number, steady = true): boolean {
    if (this.locked || ms <= 0 || ms > 3000) return false
    if (this.skip > 0) {
      this.skip -= ms
      return false
    }
    this.sum += ms
    this.count++
    if (this.sum < WINDOW || this.count < 5) return false
    const mean = this.sum / this.count, calm = this.calm
    this.sum = this.count = 0

    if (this.floor) {
      // Mesma cena, no melhor e no mais leve: se quase não muda, o limite é outro
      // (economia de bateria, processador) e fica o visual melhor.
      this.locked = mean < this.floor * 1.15
      this.floor = 0
      return !this.locked && this.go(this.levels - 1, false)
    }
    if (mean > LIMIT.slow) {
      this.calm = 0
      if (this.rising) this.best = this.level + 1
      if (this.level < this.levels - 1) return this.go(this.level + 1, false)
      if (this.probed || !steady) return false
      this.probed = true
      this.go(this.best, false)
      this.floor = mean
      return true
    }
    if (mean > LIMIT.fast) {
      this.calm = 0
      return false
    }
    this.rising = false
    this.calm = calm + 1
    return this.calm >= CALM && this.level > this.best && this.go(this.level - 1, true)
  }

  private go(level: number, rising: boolean): boolean {
    this.clear()
    this.rising = rising
    this.level = level
    return true
  }
}
