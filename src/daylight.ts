/**
 * A luz de cada hora, em um só lugar: sol, lua, céu, neblina, nuvens, mar, vidros e o quanto a cidade está acesa.
 * Só contas, sem Three.js. Quem desenha lê o resultado: os shaders, por L_*; as luzes da cena, por Lights.
 * Regra para material novo: docs/PLANO.md, "Luz". tests/daylight.test.ts acusa cor de luz escrita à mão em shader.
 */
export type V3 = [number, number, number]

const RAD = Math.PI / 180, { sin, cos, max, min, PI, floor } = Math
const clamp = (v: number, a = 0, b = 1) => max(a, min(b, v))
const smooth = (t: number) => t * t * (3 - 2 * t)
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const unit = ([x, y, z]: V3): V3 => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l] }
const turnY = ([x, y, z]: V3, a: number): V3 => [x * cos(a) - z * sin(a), y, x * sin(a) + z * cos(a)]
/** Direção a partir do rumo (0 = norte, 90 = leste) e da elevação, em graus. Na cena, x = leste, y = altura e z = sul. */
const aim = (heading: number, up: number): V3 => [sin(heading * RAD) * cos(up * RAD), sin(up * RAD), -cos(heading * RAD) * cos(up * RAD)]

// ---- Sol e lua ----

/** Florianópolis no solstício de verão. Pelo relógio daqui, o sol passa no ponto mais alto às 12h13. */
const LATITUDE = -27.6 * RAD, TILT = -23.44 * RAD, MIDDAY = 12.22
/** Direção do sol na hora de abertura, a oeste-sudoeste. É a cara do jogo: o arco do dia passa exatamente por aqui. */
export const SUNSET = unit([-0.845, 0.16, 0.51])

function arc(hour: number): V3 {
  const h = (hour - MIDDAY) * 15 * RAD
  return [-cos(TILT) * sin(h), sin(LATITUDE) * sin(TILT) + cos(LATITUDE) * cos(TILT) * cos(h), sin(LATITUDE) * cos(TILT) * cos(h) - cos(LATITUDE) * sin(TILT)]
}
/** Hora da abertura: quando o sol de verdade está na altura de SUNSET. */
export const GOLDEN = MIDDAY + Math.acos((SUNSET[1] - sin(LATITUDE) * sin(TILT)) / (cos(LATITUDE) * cos(TILT))) / (15 * RAD)
/** O sol da abertura fica alguns graus mais ao sul que o de verdade: o desvio aparece aos poucos em volta dessa hora. */
const SWERVE = (() => { const a = arc(GOLDEN); return Math.atan2(SUNSET[2], SUNSET[0]) - Math.atan2(a[2], a[0]) })()
export const sunAt = (hour: number): V3 => turnY(arc(hour), SWERVE * Math.exp(-(((hour - GOLDEN) / 1.8) ** 2)))

/** Do anoitecer ao amanhecer quem ilumina é a lua. As trocas caem quando nenhum dos dois ilumina. */
const DUSK = 19.45, DAWN = 5.05, DARK = 24 - DUSK + DAWN
export const night = (hour: number) => hour >= DUSK || hour < DAWN
/** Parte da noite que já passou, de 0 a 1. */
const passed = (hour: number) => ((hour - DUSK + 24) % 24) / DARK
export const moonAt = (hour: number): V3 => { const t = passed(hour); return aim(75 - 150 * t, 16 + 34 * sin(PI * t)) }

/** Luz que faz sombra na abertura: no mesmo rumo do sol, porém mais alta, para as sombras não cobrirem a rua toda. */
const KEY = unit([-95, 105, 60]), KEY_HEADING = Math.atan2(KEY[0], -KEY[2]) / RAD + 360, KEY_UP = Math.asin(KEY[1]) / RAD
/** Direção da luz que faz sombra. Anda em passos de um minuto do jogo: sombras que mudam a cada quadro tremem. */
export function keyAt(hour: number): V3 {
  if (hour === GOLDEN) return KEY
  const h = Math.round(hour * 60) / 60
  if (night(h)) { const t = passed(h); return aim(75 - 150 * t, 38 + 14 * sin(PI * t)) }
  // Do leste ao oeste pelo norte, sempre no mesmo passo; o sol de verdade quase passa a pino e viraria de uma vez.
  const half = GOLDEN - MIDDAY, from = clamp(h, MIDDAY - half, GOLDEN), beyond = h - from
  return aim(KEY_HEADING + (GOLDEN - from) * 18.9 - beyond * 5, KEY_UP + 20 * cos(clamp((h - MIDDAY) / half, -1, 1) * PI / 2) ** 2)
}

// ---- Cores de cada hora ----

/** Cor de tela para a escala linear dos shaders. */
export const hex = (c: number): V3 => [c >> 16, (c >> 8) & 255, c & 255].map((v) => v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4) as V3

interface Look {
  /** Ar no horizonte, o mesmo ar do lado do sol e quanto ele aparece, e o alto do céu. */
  haze: V3; warm: V3; warmth: number; zenith: V3
  /** Clarão em volta do sol ou da lua, o disco, e a trilha no mar. */
  halo: V3; disc: V3; glitter: V3
  /** Nuvens: miolo, borda iluminada e contraluz. */
  cloudDark: V3; cloudLit: V3; cloudRim: V3
  /** O que o vidro reflete: horizonte e alto. */
  glassLow: V3; glassHigh: V3
  /** Quanta luz chega aos morros do horizonte e à cor da água. */
  hill: V3; sea: V3
  /** Claridade dentro da Catedral e do Mercado: a do dia, que entra, e a das lâmpadas, que fica. */
  room: V3
  /** Riscos de chuva. */
  veil: V3
  /** Luz com sombra, e a do céu e do chão: cor e força. */
  key: V3; keyPower: number; sky: V3; ground: V3; skyPower: number
  /** Com chuva as cores são as de WET, nesta medida. */
  dim: V3
  stars: number
  /** Parte das janelas acesas de perto e de longe; lojas abertas; postes, faróis e a luz dos monumentos, de 0 a 1. */
  near: number; far: number; shops: number; lamps: number; flood: number
}

/** O fim de tarde da abertura. Mexer aqui muda a cara do jogo. */
const golden: Look = {
  haze: hex(0xf3c9a0), warm: hex(0xff9a4d), warmth: 0.75, zenith: hex(0x5b93bd),
  halo: hex(0xff9a4d), disc: [3.4, 2.5, 1.5], glitter: [2.4, 1.392, 0.624],
  cloudDark: [0.52, 0.42, 0.47], cloudLit: [1.15, 0.80, 0.60], cloudRim: [0.7, 0.315, 0.112],
  glassLow: [0.85, 0.55, 0.36], glassHigh: [0.20, 0.40, 0.60], hill: [1, 1, 1], sea: [1, 1, 1], veil: [0.75, 0.82, 0.92],
  key: hex(0xffdcab), keyPower: 2.6, sky: hex(0xcfe3f2), ground: hex(0xb58f70), skyPower: 1.9, dim: [1, 1, 1], room: [1, 1, 1],
  stars: 0, near: 0, far: 0.07, shops: 0, lamps: 0, flood: 0,
}
const nightfall: Look = {
  haze: [0.040, 0.046, 0.072], warm: [0.040, 0.046, 0.072], warmth: 0, zenith: [0.0065, 0.0115, 0.030],
  halo: [0.055, 0.068, 0.095], disc: [1.15, 1.2, 1.25], glitter: [0.42, 0.50, 0.62],
  cloudDark: [0.012, 0.015, 0.026], cloudLit: [0.050, 0.058, 0.082], cloudRim: [0.09, 0.105, 0.14],
  glassLow: [0.045, 0.050, 0.075], glassHigh: [0.010, 0.016, 0.035], hill: [0.055, 0.065, 0.11], sea: [0.10, 0.12, 0.20], veil: [0.20, 0.23, 0.30],
  key: hex(0xa3bcea), keyPower: 1.0, sky: hex(0x8aa3d6), ground: hex(0x66667c), skyPower: 0.95, dim: [0.085, 0.095, 0.125], room: [0.80, 0.69, 0.54],
  stars: 1, near: 0.42, far: 0.32, shops: 1, lamps: 1, flood: 1,
}
const noon: Look = {
  ...golden,
  haze: [0.47, 0.66, 0.84], warm: [0.58, 0.72, 0.83], warmth: 0.2, zenith: [0.070, 0.21, 0.54],
  halo: [0.55, 0.50, 0.40], disc: [4, 3.8, 3.3], glitter: [1.5, 1.45, 1.3],
  cloudDark: [0.54, 0.61, 0.71], cloudLit: [1.10, 1.13, 1.16], cloudRim: [0.14, 0.12, 0.09],
  glassLow: [0.46, 0.62, 0.78], glassHigh: [0.14, 0.32, 0.64], hill: [1.15, 1.45, 1.35], sea: [1.3, 1.6, 1.6], veil: [0.82, 0.88, 0.94],
  key: hex(0xfff4e2), keyPower: 2.9, sky: hex(0xd6e8fa), ground: hex(0xb8a68a), skyPower: 1.85, dim: [1.4, 1.42, 1.45], room: [1.12, 1.16, 1.22], far: 0,
}
const sunset: Look = {
  ...golden,
  haze: [0.74, 0.40, 0.30], warm: [1, 0.27, 0.07], warmth: 0.9, zenith: [0.060, 0.135, 0.30],
  halo: [0.85, 0.22, 0.05], disc: [3.2, 1.5, 0.6], glitter: [1.5, 0.6, 0.22],
  cloudDark: [0.30, 0.22, 0.31], cloudLit: [0.95, 0.46, 0.34], cloudRim: [0.75, 0.22, 0.07],
  glassLow: [0.66, 0.34, 0.24], glassHigh: [0.10, 0.20, 0.36], hill: [0.55, 0.52, 0.66], sea: [0.55, 0.6, 0.7], veil: [0.5, 0.54, 0.64],
  key: hex(0xffa878), keyPower: 1.3, sky: hex(0xb9c3e4), ground: hex(0x9a7a72), skyPower: 1.45, dim: [0.55, 0.57, 0.64], room: [0.93, 0.85, 0.77],
  near: 0.18, far: 0.16, shops: 0.6, lamps: 0.5, flood: 0.2,
}
/** Hora azul: sem sol nem lua. */
const dusk: Look = {
  ...sunset,
  haze: [0.17, 0.14, 0.23], warm: [0.52, 0.19, 0.13], warmth: 0.8, zenith: [0.021, 0.043, 0.125],
  halo: [0, 0, 0], disc: [0, 0, 0], glitter: [0, 0, 0], cloudDark: [0.055, 0.052, 0.10], cloudLit: [0.20, 0.13, 0.19], cloudRim: [0.04, 0.02, 0.02],
  glassLow: [0.17, 0.13, 0.20], glassHigh: [0.035, 0.06, 0.14], hill: [0.15, 0.16, 0.26], sea: [0.24, 0.27, 0.40], veil: [0.30, 0.33, 0.44],
  keyPower: 0, sky: hex(0x95a6dc), ground: hex(0x6b6478), skyPower: 1.6, dim: [0.20, 0.22, 0.28], room: [0.83, 0.74, 0.62],
  stars: 0.35, near: 0.36, far: 0.28, shops: 1, lamps: 1, flood: 0.8,
}
const sunrise: Look = {
  ...golden,
  haze: hex(0xf2c6b6), warm: hex(0xffa877), zenith: hex(0x6c97bf), halo: hex(0xffaa74), disc: [3.3, 2.4, 1.6], glitter: [2.0, 1.2, 0.7],
  cloudDark: [0.46, 0.40, 0.50], cloudLit: [1.08, 0.78, 0.70], cloudRim: [0.6, 0.28, 0.16], glassLow: [0.80, 0.54, 0.44], glassHigh: [0.20, 0.36, 0.56],
  hill: [0.85, 0.85, 0.95], sea: [0.85, 0.9, 0.95], key: hex(0xffd4b2), keyPower: 1.9, sky: hex(0xc9d6f0), ground: hex(0xa58a7c), skyPower: 1.6, dim: [0.8, 0.82, 0.86], room: [0.92, 0.91, 0.94],
  near: 0.05, far: 0.06, lamps: 0, flood: 0,
}
/** As horas marcadas; entre elas, mistura. */
const DAY: [number, Look][] = [
  [0, { ...nightfall, near: 0.16, far: 0.2, shops: 0.12 }],
  [4.2, { ...nightfall, near: 0.1, far: 0.15, shops: 0 }],
  [DAWN, { ...dusk, warm: [0.50, 0.22, 0.17], near: 0.1, far: 0.14, shops: 0, flood: 0.4 }],
  [5.75, sunrise],
  [8.4, { ...noon, halo: [0.62, 0.50, 0.36], key: hex(0xffeccc), keyPower: 2.8, skyPower: 1.8, dim: [1.25, 1.26, 1.28] }],
  [MIDDAY, noon],
  [15.6, { ...noon, key: hex(0xffefd4) }],
  [GOLDEN, golden],
  [19.02, sunset],
  [DUSK, dusk],
  [20.4, nightfall],
  [22, nightfall],
  [24, { ...nightfall, near: 0.16, far: 0.2, shops: 0.12 }],
]
/** Céu fechado de chuva no fim de tarde; dim leva às outras horas. */
const WET = {
  haze: hex(0x74808c), zenith: hex(0x3f4a57), cloudDark: [0.075, 0.09, 0.11] as V3, cloudLit: [0.20, 0.23, 0.26] as V3,
  glassLow: [0.17, 0.22, 0.27] as V3, glassHigh: [0.07, 0.09, 0.12] as V3, hill: [0.10, 0.12, 0.14] as V3,
  key: hex(0x9fb0c4), sky: hex(0xa9bbcf),
}
/** Postes, janelas e faróis têm a mesma cor a noite toda. */
const LAMP: V3 = [1, 0.70, 0.40], WINDOW: V3 = [1, 0.62, 0.27], BEAM: V3 = [1, 0.93, 0.80]

// ---- O que os shaders leem ----

/** Cada linha é um vec4 de uDay: o nome da cor ou direção e o do número que vai junto. Em GLSL, L_HAZE, L_STARS... */
const SLOTS = [
  ['SUN', 'WARMTH'], ['SHINE', 'MOON'], ['HAZE', 'STARS'], ['WARM', 'RAIN'], ['ZENITH', 'NEAR'], ['HALO', 'FAR'],
  ['DISC', 'LAMPS'], ['GLITTER', 'FLOOD'], ['CLOUD_DARK', 'SHOPS'], ['CLOUD_LIT', 'GLOOM'], ['CLOUD_RIM', 'PANES'], ['GLASS_LOW', ''], ['GLASS_HIGH', ''],
  ['HILL', ''], ['HILL_WET', ''], ['SEA', ''], ['VEIL', ''], ['LAMP', ''], ['WINDOW', ''], ['BEAM', ''], ['ROOM', ''],
  ['FIELD', ''], ['CAR', 'CAR_ON'], ['CAR_WAY', ''],
] as const
type Slot = (typeof SLOTS)[number]
const AT = Object.fromEntries(SLOTS.flatMap(([a, b], i) => [[a, i * 4], ...(b ? [[b, i * 4 + 3]] : [])])) as Record<Slot[0] | Exclude<Slot[1], ''>, number>

/** Declara uDay e os nomes L_*. Pode aparecer mais de uma vez no mesmo shader. tom(): cor própria de um material, que multiplica a luz. */
export const LIGHT = `
#ifndef LIGHT
#define LIGHT
#define tom vec3
uniform vec4 uDay[${SLOTS.length}];
${SLOTS.map(([a, b], i) => `#define L_${a} uDay[${i}].xyz${b ? `\n#define L_${b} uDay[${i}].w` : ''}`).join('\n')}
#endif
`
/** Um só vetor para todos os materiais: mudar a hora é trocar estes números, sem recompilar nada. */
export const day = new Float32Array(SLOTS.length * 4)
export const put = (name: keyof typeof AT, ...values: number[]) => day.set(values, AT[name])
export const read = (name: keyof typeof AT): V3 => [...day.subarray(AT[name], AT[name] + 3)] as V3

/** Um dos números que vão junto: level('LAMPS'). */
export const level = (name: Exclude<Slot[1], ''>) => day[AT[name]]

/** As luzes da própria cena. */
export interface Lights { key: V3; keyColor: V3; keyPower: number; sky: V3; ground: V3; skyPower: number }
const lights: Lights = { key: KEY, keyColor: [1, 1, 1], keyPower: 0, sky: [1, 1, 1], ground: [1, 1, 1], skyPower: 0 }

const now = structuredClone(golden)
/** Põe em day e devolve em Lights a luz de uma hora (0 a 24), com chuva de 0 a 1. */
export function daylight(hour: number, rain: number): Lights {
  const h = ((hour % 24) + 24) % 24, i = max(1, DAY.findIndex(([t]) => t > h)), [t0, a] = DAY[i - 1], [t1, b] = DAY[i], t = smooth((h - t0) / (t1 - t0))
  for (const k in now) {
    const name = k as keyof Look, x = a[name], y = b[name]
    if (typeof x === 'number') (now[name] as number) = mix(x, y as number, t)
    else for (let c = 0; c < 3; c++) (now[name] as V3)[c] = mix(x[c], (y as V3)[c], t)
  }
  const wet = (c: V3, w: V3): V3 => [0, 1, 2].map((k) => mix(c[k], w[k] * now.dim[k], rain)) as V3
  const less = (c: V3): V3 => c.map((v) => v * (1 - rain)) as V3, dark = night(h)
  put('SUN', ...sunAt(h), now.warmth)
  put('SHINE', ...(dark ? moonAt(h) : sunAt(h)), dark ? 1 : 0)
  put('HAZE', ...wet(now.haze, WET.haze), now.stars * (1 - rain))
  put('WARM', ...wet(now.warm, WET.haze), rain)
  // Com chuva o dia escurece e mais gente acende a luz.
  put('ZENITH', ...wet(now.zenith, WET.zenith), max(now.near, 0.55 * rain * mix(1, now.near * 2, now.lamps) / max(1, now.dim[1]) ** 2))
  put('HALO', ...less(now.halo), max(now.far, 0.2 * rain * (1 - now.lamps)))
  put('DISC', ...now.disc, now.lamps)
  put('GLITTER', ...less(now.glitter), now.flood)
  put('CLOUD_DARK', ...wet(now.cloudDark, WET.cloudDark), now.shops)
  // GLOOM: quanto o céu está escuro; o brilho próprio das coisas claras não pode passar disso.
  put('CLOUD_LIT', ...wet(now.cloudLit, WET.cloudLit), clamp(now.skyPower / golden.skyPower * mix(1, 0.8, rain)))
  // PANES: quanta luz vem de fora por um vitral, para quem está dentro.
  put('CLOUD_RIM', ...less(now.cloudRim), clamp(read('HAZE')[1] / golden.haze[1], 0.05, 1.2))
  put('ROOM', ...now.room.map((v) => v * (1 - 0.1 * rain * clamp(1 - now.lamps))) as V3)
  put('GLASS_LOW', ...wet(now.glassLow, WET.glassLow))
  put('GLASS_HIGH', ...wet(now.glassHigh, WET.glassHigh))
  put('HILL', ...less(now.hill))
  put('HILL_WET', ...WET.hill.map((v, k) => v * now.dim[k] * rain))
  put('SEA', ...now.sea)
  put('VEIL', ...now.veil)
  put('LAMP', ...LAMP); put('WINDOW', ...WINDOW); put('BEAM', ...BEAM)
  lights.key = keyAt(h)
  lights.keyColor = [0, 1, 2].map((k) => mix(now.key[k], WET.key[k], rain)) as V3
  // De dia as nuvens deixam passar mais luz que no fim de tarde.
  const over = max(1, now.dim[1])
  // Força da luz na chuva: a mesma proporção do fim de tarde, sem passar da luz seca à noite.
  lights.keyPower = now.keyPower * mix(1, (0.6 / golden.keyPower) * over, rain)
  lights.sky = [0, 1, 2].map((k) => mix(now.sky[k], WET.sky[k], rain * clamp(now.skyPower / golden.skyPower))) as V3
  lights.ground = now.ground
  lights.skyPower = now.skyPower * mix(1, (1.25 / golden.skyPower) * over, rain * clamp(now.skyPower / golden.skyPower))
  return lights
}

// ---- Relógio ----

export type Hours = 'passa' | 'tarde' | 'dia' | 'noite'
/** Horas fixas das opções. */
export const FIXED: Record<Exclude<Hours, 'passa'>, number> = { tarde: GOLDEN, dia: 15, noite: 21.5 }

/**
 * Um dia dura 24 minutos, mas não no mesmo passo: minuto de jogo em que cada hora chega. Quem começa tem uns seis
 * minutos de pôr do sol, o bastante para a primeira entrega; a noite dura pouco mais de seis minutos e o dia, nove.
 */
const PACE: [number, number][] = [[0, GOLDEN], [4, 18.62], [6, 19.02], [7.2, 19.45], [8.4, 20.4], [13, 28], [14, 29.05], [15.4, 29.75], [18, 33], [21.5, 39.6], [24, 24 + GOLDEN]]
export const CYCLE = 24

export const hourAt = (minute: number) => {
  const m = ((minute % CYCLE) + CYCLE) % CYCLE, i = PACE.findIndex(([t]) => t > m), [a, p] = PACE[i - 1], [b, q] = PACE[i]
  return mix(p, q, (m - a) / (b - a)) % 24
}
export const minuteAt = (hour: number) => {
  const h = hour < GOLDEN ? hour + 24 : hour, i = max(1, PACE.findIndex(([, t]) => t > h)), [a, p] = PACE[i - 1], [b, q] = PACE[i]
  return mix(a, b, (h - p) / (q - p))
}

/** Horas de jogo por segundo quando a opção muda: o céu corre até a hora escolhida, em vez de saltar. */
const RUSH = 1.1

export class DayClock {
  mode: Hours = 'passa'
  hour = GOLDEN

  /** A abertura é sempre no fim de tarde. */
  begin() { this.hour = GOLDEN }
  /** Vai direto para a hora pedida, atrás do clarão de quem pula a abertura. */
  settle() { if (this.mode !== 'passa') this.hour = FIXED[this.mode] }
  jump(hour: number) { this.hour = ((hour % 24) + 24) % 24 }

  update(dt: number) {
    if (this.mode === 'passa') return this.jump(hourAt(minuteAt(this.hour) + dt / 60))
    const gap = ((FIXED[this.mode] - this.hour + 36) % 24) - 12, step = dt * RUSH * clamp(Math.abs(gap) * 1.5, 0.15, 1)
    this.hour = Math.abs(gap) <= step ? FIXED[this.mode] : ((this.hour + Math.sign(gap) * step + 24) % 24)
  }

  /** Quanto é noite para os ouvidos: 0 de dia, 1 com a noite fechada. */
  get hush() { return now.stars }
  /** 18:20, em passos de cinco minutos. */
  get text() { const m = floor(this.hour * 12) * 5; return `${floor(m / 60)}:${String(m % 60).padStart(2, '0')}` }
}
