/** Onde o jogo fica guardado. Em iframe restrito, até ler localStorage pode lançar erro; aqui nada lança. */
export const KEY = 'floripa-city:jogo'
/** Última gravação que saiu de cena sem ser continuada: estragada, de versão mais nova ou substituída por quem joga. */
export const SPARE = 'floripa-city:jogo-anterior'
/** Onde ficava só o recorde, antes de existir jogo salvo. */
export const OLD = 'floripa-entregas'

export class Store {
  /** false: o progresso só dura enquanto a página estiver aberta. */
  works = false

  constructor() {
    const probe = KEY + ':teste'
    try {
      localStorage.setItem(probe, '1')
      this.works = localStorage.getItem(probe) === '1'
      localStorage.removeItem(probe)
    } catch { /* sem gravação */ }
  }

  read(key = KEY): string | null {
    try { return localStorage.getItem(key) } catch { return null }
  }

  write(text: string, key = KEY): boolean {
    try {
      localStorage.setItem(key, text)
      this.works = true
    } catch { this.works = false }
    return this.works
  }

  /** Apaga tudo o que o jogo guardou de progresso; as opções ficam. */
  clear() {
    for (const key of [KEY, SPARE, OLD]) try { localStorage.removeItem(key) } catch { /* nada guardado */ }
  }
}
