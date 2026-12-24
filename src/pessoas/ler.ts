/** Leitura do .bin que tools/pessoas.mjs grava. Sem tela, para poder ser testada. */
export interface Body {
  vertices: number
  /** Posição em metros, com os pés em y = 0 e de frente para -z. */
  position: Float32Array
  /** De 0 a 65535 na folha de texturas; normal de -127 a 127. */
  uv: Uint16Array; normal: Int8Array
  /** Três ossos por vértice, e quanto cada um pesa, de 0 a 255. */
  bone: Uint8Array; weight: Uint8Array
  /** Triângulos de perto, a meia distância e de longe, sobre os mesmos vértices. */
  levels: Uint16Array[]
  bones: number
  /** Quadros guardados do passo e do descanso; o último de cada um repete o primeiro. */
  walk: number; idle: number
  /** Matriz de cada osso (três linhas de quatro) em cada quadro: primeiro o passo, depois o descanso. */
  motion: Float32Array
  /** Metros por passada completa, velocidade natural em m/s e segundos do descanso. */
  stride: number; pace: number; look: number
}
type Head = Pick<Body, 'vertices' | 'bones' | 'walk' | 'idle' | 'stride' | 'pace' | 'look'> & { levels: number[] }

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
  const motion = metres(take(Int16Array, (head.walk + head.idle) * head.bones * 12))
  const triangles = levels.map((count) => take(Uint16Array, count))
  const normal = take(Int8Array, n), bone = take(Uint8Array, n), weight = take(Uint8Array, n)
  if (at !== file.byteLength) throw new Error('Arquivo de pessoa com tamanho errado')
  return { ...head, position, uv, normal, bone, weight, levels: triangles, motion }
}

/**
 * Onde a pessoa está nos seus movimentos: quadro do passo, quadro do descanso e quanto anda, de 0 a 1.
 * walked: metros já andados; clock: segundos; o passo acompanha o chão, então os pés não escorregam.
 */
export function moment(body: Body, walked: number, speed: number, clock: number): [number, number, number] {
  const turn = (v: number) => v - Math.floor(v), ease = Math.max(0, Math.min(1, (speed / body.pace - 0.1) / 0.5))
  return [turn(walked / body.stride) * (body.walk - 1), body.walk + turn(clock / body.look) * (body.idle - 1), ease * ease * (3 - 2 * ease)]
}
