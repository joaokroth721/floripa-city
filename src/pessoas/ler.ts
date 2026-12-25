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
  /** Quadros de todos os movimentos, um atrás do outro. Só o Davi corre e pedala; só os pedestres conversam e acenam. */
  frames: number
  clips: { walk: Clip; idle: Clip; sit: Clip } & Partial<Record<'run' | 'ride' | 'talk' | 'wave', Clip>>
  /** Matriz de cada osso (três linhas de quatro) em cada quadro. */
  motion: Float32Array
}
type Head = Pick<Body, 'vertices' | 'bones' | 'frames' | 'clips'> & { levels: number[] }

/** Posições são guardadas em passos de 1/8192. */
const metres = (from: Int16Array) => Float32Array.from(from, (v) => v / 8192)

/** Giro (quatro números) e deslocamento de cada osso viram as três linhas da matriz dele. */
function matrices(from: Int16Array): Float32Array {
  const out = new Float32Array((from.length / 7) * 12)
  for (let i = 0, o = 0; i < from.length; i += 7, o += 12) {
    let [x, y, z, w] = [from[i], from[i + 1], from[i + 2], from[i + 3]]
    const k = 1 / Math.hypot(x, y, z, w)
    x *= k; y *= k; z *= k; w *= k
    out.set([
      1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), from[i + 4] / 8192,
      2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), from[i + 5] / 8192,
      2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), from[i + 6] / 8192,
    ], o)
  }
  return out
}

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
  const motion = matrices(take(Int16Array, head.frames * head.bones * 7))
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

/** Altura do assento em que os movimentos de sentar foram feitos, e quanto o corpo recua até o encosto. */
export const SEAT = 0.47, BACK = 0.15

/** Segundos para o corpo passar de uma postura a outra. */
const CHANGE = 0.18, SLOWLY = 0.45
/** Parte da corrida em que as pernas estão abertas: serve para o pulo. */
const LEAP = 0.02
const still = (at: number): Moment => [at, at, 1]

/** Guarda a postura de alguém e emenda uma na outra, sem salto. */
class Change<Kind> {
  private kind?: Kind
  /** Quadro de onde vem a troca de postura, e quanto falta para ela terminar. */
  private old = 0
  private left = 0
  private last: Moment = [0, 0, 1]

  private time: number

  constructor(time: number) { this.time = time }

  to(kind: Kind, now: Moment, dt: number): Moment {
    if (kind !== this.kind) {
      if (this.kind !== undefined) {
        this.old = this.last[2] > 0.5 ? this.last[0] : this.last[1]
        this.left = this.time
      }
      this.kind = kind
    }
    this.left = Math.max(0, this.left - dt)
    return this.last = this.left ? [now[2] > 0.5 ? now[0] : now[1], this.old, smooth(1 - this.left / this.time)] : now
  }
}

/** Movimentos do Davi: anda e corre no ritmo do chão. */
export class Gait {
  private step = 0
  private clock = 0
  private change = new Change<Stance['kind']>(CHANGE)
  private clips: Body['clips']

  constructor(clips: Body['clips']) { this.clips = clips }

  update(dt: number, { kind, speed, turn: round }: Stance): Moment {
    const { walk, idle, run, sit, ride } = this.clips, v = Math.abs(speed)
    this.clock += dt
    // Entre andar e correr, os dois passos seguem juntos, com o mesmo pé à frente.
    const hurry = part((v - pace(walk)) / (pace(run!) - pace(walk)))
    this.step = turn(this.step + (speed * dt) / (walk.stride + (run!.stride - walk.stride) * hurry))
    return this.change.to(kind, kind === 'sentado' ? still(frame(sit, this.clock / sit.seconds)) : kind === 'pedalando' ? still(frame(ride!, round / (Math.PI * 2)))
      : kind === 'ar' ? still(frame(run!, LEAP)) : hurry > 0 ? [frame(run!, this.step), frame(walk, this.step), hurry]
      : [frame(walk, this.step), frame(idle, this.clock / idle.seconds), smooth(part(v / pace(walk) / 0.6))], dt)
  }
}

/** Movimentos de um pedestre, conforme o que ele está fazendo. */
export class Habit {
  private change = new Change<string>(SLOWLY)

  /** move: o que faz, como em src/routines.ts; walked: metros já andados; clock: segundos, diferentes para cada pessoa. */
  update(body: Body, move: string, walked: number, speed: number, clock: number, dt: number): Moment {
    const { sit, talk, wave } = body.clips, clip = move === 'sentado' ? sit : speed > 0.4 ? undefined : move === 'conversando' ? talk : move === 'acenando' ? wave : undefined
    return clip ? this.change.to(move, still(frame(clip, clock / clip.seconds)), dt) : this.change.to('', moment(body, walked, speed, clock), dt)
  }
}
