/** Leitura do .bin que tools/pessoas.mjs grava. Sem tela, para poder ser testada. */
/** Um movimento guardado: primeiro quadro, quantos são, segundos e metros por passada. O último quadro repete o primeiro. */
export interface Clip { from: number; frames: number; seconds: number; stride: number }
export interface Body {
  vertices: number
  /** Posição em metros, com os pés em y = 0 e de frente para -z. */
  position: Float32Array
  /** De 0 a 65535 na folha de texturas; normal de -127 a 127. */
  uv: Uint16Array; normal: Int8Array
  /** Três ossos por vértice, e quanto cada um pesa, de 0 a 255. */
  bone: Uint8Array; weight: Uint8Array
  /** Triângulos de cada versão, da mais detalhada à mais leve, sobre os mesmos vértices. */
  levels: Uint16Array[]
  bones: number
  /** Quadros de todos os movimentos, um atrás do outro. Todos têm walk e idle; só o Davi tem os outros. */
  frames: number
  clips: { walk: Clip; idle: Clip } & Partial<Record<'run' | 'sit' | 'ride', Clip>>
  /** Matriz de cada osso (três linhas de quatro) em cada quadro. */
  motion: Float32Array
}
type Head = Pick<Body, 'vertices' | 'bones' | 'frames' | 'clips'> & { levels: number[] }

/** Posições e matrizes são guardadas em passos de 1/8192. */
const metres = (from: Int16Array) => Float32Array.from(from, (v) => v / 8192)

export function read(file: ArrayBuffer): Body {
  const size = new DataView(file).getUint32(0, true)
  const { levels, ...head } = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, size))) as Head, n = head.vertices * 3
  let at = 4 + size
  const take = <T>(Kind: { new (b: ArrayBuffer, o: number, n: number): T; BYTES_PER_ELEMENT: number }, count: number): T => {
    const part = new Kind(file, at, count)
    at += count * Kind.BYTES_PER_ELEMENT
    return part
  }
  const position = metres(take(Int16Array, n)), uv = take(Uint16Array, head.vertices * 2)
  const motion = metres(take(Int16Array, head.frames * head.bones * 12))
  const triangles = levels.map((count) => take(Uint16Array, count))
  const normal = take(Int8Array, n), bone = take(Uint8Array, n), weight = take(Uint8Array, n)
  if (at !== file.byteLength) throw new Error('Arquivo de pessoa com tamanho errado')
  return { ...head, position, uv, normal, bone, weight, levels: triangles, motion }
}

const turn = (v: number) => v - Math.floor(v), part = (v: number) => Math.max(0, Math.min(1, v)), smooth = (v: number) => v * v * (3 - 2 * v)
/** Velocidade natural de um movimento, em m/s. */
export const pace = ({ stride, seconds }: Clip) => stride / seconds
/** Quadro de um movimento a uma altura dele, de 0 a 1; dá a volta. */
export const frame = (clip: Clip, at: number) => clip.from + turn(at) * (clip.frames - 1)

/** Dois quadros e quanto o primeiro pesa sobre o segundo, de 0 a 1. */
export type Moment = [number, number, number]

/**
 * Onde um pedestre está nos seus movimentos: passo, descanso e quanto anda.
 * walked: metros já andados; clock: segundos; o passo acompanha o chão, então os pés não escorregam.
 */
export function moment({ clips: { walk, idle } }: Body, walked: number, speed: number, clock: number): Moment {
  return [frame(walk, walked / walk.stride), frame(idle, clock / idle.seconds), smooth(part((speed / pace(walk) - 0.1) / 0.5))]
}

/** O que quem joga está fazendo com o corpo. turn: volta dos pedais, em radianos. */
export interface Stance { kind: 'pé' | 'ar' | 'sentado' | 'pedalando'; speed: number; turn: number }

/** Segundos para o corpo passar de uma postura a outra. */
const CHANGE = 0.18
/** Parte da corrida em que as pernas estão abertas: serve para o pulo. */
const LEAP = 0.02

/** Movimentos do Davi: anda e corre no ritmo do chão e passa sem salto de uma postura a outra. */
export class Gait {
  private step = 0
  private clock = 0
  private kind: Stance['kind'] = 'pé'
  /** Quadro de onde vem a troca de postura, e quanto falta para ela terminar. */
  private old = 0
  private left = 0
  private last: Moment
  private clips: Required<Body['clips']>

  constructor(clips: Required<Body['clips']>) {
    this.clips = clips
    this.last = [clips.idle.from, clips.idle.from, 1]
  }

  update(dt: number, { kind, speed, turn: round }: Stance): Moment {
    const { walk, idle, run, sit, ride } = this.clips, v = Math.abs(speed)
    this.clock += dt
    // Entre andar e correr, os dois passos seguem juntos, com o mesmo pé à frente.
    const hurry = part((v - pace(walk)) / (pace(run) - pace(walk)))
    this.step = turn(this.step + (speed * dt) / (walk.stride + (run.stride - walk.stride) * hurry))
    if (kind !== this.kind) {
      this.kind = kind
      this.old = this.last[2] > 0.5 ? this.last[0] : this.last[1]
      this.left = CHANGE
    }
    const now: Moment = kind === 'sentado' ? still(frame(sit, this.clock / sit.seconds)) : kind === 'pedalando' ? still(frame(ride, round / (Math.PI * 2)))
      : kind === 'ar' ? still(frame(run, LEAP)) : hurry > 0 ? [frame(run, this.step), frame(walk, this.step), hurry]
      : [frame(walk, this.step), frame(idle, this.clock / idle.seconds), smooth(part(v / pace(walk) / 0.6))]
    this.left = Math.max(0, this.left - dt)
    return this.last = this.left ? [now[2] > 0.5 ? now[0] : now[1], this.old, smooth(1 - this.left / CHANGE)] : now
  }
}
const still = (at: number): Moment => [at, at, 1]
