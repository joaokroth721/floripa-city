import { blank, open, type Reading, type SaveFile } from './format.ts'
import { OLD, SPARE, type Store } from './store.ts'

/**
 * A parte de um sistema no jogo salvo. id não muda mais.
 * write devolve só dados de JSON. check recebe dado não confiável e devolve o que presta, ou null; não muda o jogo.
 */
export interface Part<T> {
  id: string
  write(): T
  check(raw: unknown): T | null
  apply(value: T): void
  /** Começo do zero. saved: o que havia guardado, para o que deve durar, como recordes. novo: o jogo todo começa agora; falso se só esta parte faltou em um jogo guardado. */
  fresh(saved: T | null, novo: boolean): void
}

/** Segundos entre gravações quando nada de importante acontece. */
export const EVERY = 15

/** Junta as partes, lê e grava. Recusa o que não entende sem derrubar o resto e sem apagar. */
export class Session {
  /** Há um jogo em andamento para guardar? No menu inicial ainda não. */
  active = false
  /** Chamado quando a gravação deixa de funcionar. */
  lost = () => {}
  private parts: Part<unknown>[]
  private store: Store
  private safe: () => boolean
  /** Partes de sistemas que esta versão do jogo não conhece: voltam para o arquivo como vieram. */
  private others: Record<string, unknown> = {}
  private asked = false
  private timer = EVERY

  /** safe: o momento serve para gravar? */
  constructor(parts: Part<any>[], store: Store, safe: () => boolean = () => true) {
    this.parts = parts
    this.store = store
    this.safe = safe
  }

  /** O que há guardado, sem mexer no jogo. */
  peek(): Reading {
    const now = open(this.store.read())
    if (now.ok || now.why !== 'vazio') return now
    const old = open(this.store.read(OLD))
    return old.ok ? old : now
  }

  /** Dá para continuar daqui? Só o recorde não é um jogo em andamento. */
  static resumable(file: SaveFile) { return ['jogador', 'inventario'].some((id) => id in file.partes) }

  /** Volta ao jogo guardado. Devolve os ids das partes que não serviram. */
  resume(file: SaveFile): string[] {
    const bad: string[] = [], known = new Set(this.parts.map((p) => p.id))
    this.others = Object.fromEntries(Object.entries(file.partes).filter(([id]) => !known.has(id)))
    for (const part of this.parts) {
      const value = checked(file, part)
      if (value === null) {
        if (part.id in file.partes) bad.push(part.id)
        part.fresh(null, false)
      } else part.apply(value)
    }
    const kept = this.store.read()
    // A gravação de agora vai passar por cima desta: guarda a original se algo dela se perderia.
    if (kept && (bad.length || !same(kept, file))) this.store.write(kept, SPARE)
    this.active = true
    return bad
  }

  /** Começa do zero, mantendo o que cada parte faz durar. */
  start() {
    const saved = this.peek(), old = open(this.store.read(OLD)), kept = this.store.read()
    if (kept) this.store.write(kept, SPARE)
    const file = saved.ok ? saved.file : old.ok ? old.file : blank()
    this.others = {}
    for (const part of this.parts) part.fresh(checked(file, part), true)
    this.active = true
    this.ask()
  }

  /** Apaga o que está guardado e zera tudo, até os recordes. */
  erase() {
    this.store.clear()
    this.others = {}
    for (const part of this.parts) part.fresh(null, true)
  }

  /** Uma parte de um arquivo, já conferida; null se faltar ou não prestar. */
  view(file: SaveFile, id: string): unknown {
    const part = this.parts.find((p) => p.id === id)
    return part ? checked(file, part) : null
  }

  /** O jogo de agora, no formato de gravação. */
  file(): SaveFile {
    const partes: Record<string, unknown> = { ...this.others }
    for (const part of this.parts) partes[part.id] = part.write()
    return { ...blank(), quando: Date.now(), partes }
  }

  /** Algo importante mudou: grava no próximo quadro seguro, uma vez só. */
  ask() { this.asked = true }

  /** Uma vez por quadro. */
  step(dt: number) {
    this.timer -= dt
    if (this.asked || this.timer <= 0) this.now()
  }

  /** Grava já, se o momento servir. */
  now(): boolean {
    if (!this.active || !this.safe()) return false
    this.asked = false
    this.timer = EVERY
    const before = this.store.works, done = this.store.write(JSON.stringify(this.file()))
    if (before && !done) this.lost()
    return done
  }
}

/** Uma parte estragada, ou que faça o próprio conferidor falhar, vale como ausente. */
function checked(file: SaveFile, part: Part<unknown>): unknown {
  if (!(part.id in file.partes)) return null
  try { return part.check(file.partes[part.id]) } catch { return null }
}

function same(raw: string, file: SaveFile) {
  const now = open(raw)
  return now.ok && JSON.stringify(now.file) === JSON.stringify(file)
}
