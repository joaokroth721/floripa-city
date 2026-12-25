/** Caminho da câmera na abertura. Sem Three.js, para poder ser testado sozinho. */
export type Vec3 = [number, number, number] // leste, norte, altura
export interface Shot { eye: Vec3; look: Vec3 }
export interface Key extends Shot { t: number }
/** Um voo da câmera, com um título no meio. keys: por onde ela passa; now é a câmera do jogo naquele instante. */
export interface Film { keys(now: Shot): Key[]; duration: number; title: { from: number; to: number } }

export const TITLE = { from: 9.2, to: 14.2 }
export const DURATION = 25

/** Da água, por cima da ponte, sobre o Centro e até a câmera do jogo. */
export function openingKeys(end: Shot): Key[] {
  return [
    { t: 0, eye: [-1335, 1180, 3.5], look: [-1605, 690, 36] },
    { t: 5, eye: [-1420, 1010, 7], look: [-1600, 670, 40] },
    { t: 9, eye: [-1535, 775, 45], look: [-1580, 560, 44] },
    { t: 11, eye: [-1560, 655, 57], look: [-1480, 420, 42] },
    { t: 14, eye: [-1440, 500, 82], look: [-1050, 400, 40] },
    { t: 18, eye: [-960, 480, 92], look: [-480, 370, 15] },
    { t: 21.5, eye: [-560, 475, 48], look: [-300, 310, 4] },
    { t: DURATION, ...end },
  ]
}
export const OPENING: Film = { keys: openingKeys, duration: DURATION, title: TITLE }

/** Curva suave pelos pontos, começando e terminando parada. */
export function sample(keys: Key[], time: number): Shot {
  const t = Math.max(keys[0].t, Math.min(keys[keys.length - 1].t, time))
  let i = 0
  while (i < keys.length - 2 && t > keys[i + 1].t) i++
  const a = keys[i], b = keys[i + 1], span = b.t - a.t, u = (t - a.t) / span
  const slope = (n: number, part: 'eye' | 'look', axis: number) =>
    n === 0 || n === keys.length - 1 ? 0
      : (keys[n + 1][part][axis] - keys[n - 1][part][axis]) / (keys[n + 1].t - keys[n - 1].t)
  const mix = (part: 'eye' | 'look') => [0, 1, 2].map((axis) => {
    const u2 = u * u, u3 = u2 * u
    return (2 * u3 - 3 * u2 + 1) * a[part][axis] + (u3 - 2 * u2 + u) * span * slope(i, part, axis)
      + (3 * u2 - 2 * u3) * b[part][axis] + (u3 - u2) * span * slope(i + 1, part, axis)
  }) as Vec3
  return { eye: mix('eye'), look: mix('look') }
}
