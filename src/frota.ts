import { texto } from './textos/index.ts'

/** Som do motor: giro parado e quanto sobe em cada marcha (Hz), marchas, volume e abafamento (Hz). */
export interface Motor { idle: number; rev: number; gears: number; loud: number; muffle: number }

/** Ficha de um veículo: tudo o que muda de um para outro. Velocidades em m/s, acelerações em m/s², medidas em metros. */
export interface Veiculo {
  /** Só para quem faz o jogo: não aparece na tela. */
  name: string
  /** Texto do botão de entrar. */
  enter: string
  /** Desenho, pela posição em MODELS (src/vehicles.ts). */
  model: number
  top: number
  reverse: number
  /** Arrancada; perto da máxima ela some aos poucos. */
  accel: number
  brake: number
  /** Toneladas: quem é mais pesado empurra o outro e perde menos na batida. */
  mass: number
  /** Quanto a ladeira segura: 0 = não sente, 1 = peso inteiro. */
  climb: number
  /** Menor raio de curva. */
  radius: number
  /** Aceleração lateral que os pneus seguram, no seco e no molhado. */
  grip: { dry: number; wet: number }
  size: { width: number; length: number; axles: number }
  seats: number
  motor: Motor
  /** Tom da buzina, em Hz. */
  horn: number
  camera: { eye: number; full: number }
  /** Faróis, para quem cuida da luz: distância do meio e altura. */
  lights: { side: number; high: number }
}

export const FROTA = {
  popular: {
    name: 'Carro popular', enter: texto('jogo.entrar_popular'), model: 0,
    top: 17, reverse: 4.5, accel: 4.6, brake: 12, mass: 1, climb: 0.6, radius: 4, grip: { dry: 11, wet: 7 },
    size: { width: 1.8, length: 4, axles: 2.5 }, seats: 5, motor: { idle: 42, rev: 52, gears: 5, loud: 0.05, muffle: 420 }, horn: 470,
    camera: { eye: 1.8, full: 7.2 }, lights: { side: 0.58, high: 0.7 },
  },
  seda: {
    name: 'Sedã', enter: texto('jogo.entrar_seda'), model: 1,
    top: 23, reverse: 5, accel: 6.4, brake: 14, mass: 1.3, climb: 0.45, radius: 4.8, grip: { dry: 13, wet: 8.5 },
    size: { width: 1.8, length: 4.2, axles: 2.56 }, seats: 5, motor: { idle: 36, rev: 44, gears: 6, loud: 0.042, muffle: 340 }, horn: 420,
    camera: { eye: 1.8, full: 7.6 }, lights: { side: 0.58, high: 0.67 },
  },
  suv: {
    name: 'SUV', enter: texto('jogo.entrar_suv'), model: 2,
    top: 20, reverse: 5, accel: 5.4, brake: 11, mass: 1.8, climb: 0.3, radius: 5.4, grip: { dry: 9.5, wet: 7.5 },
    size: { width: 1.85, length: 4.1, axles: 2.59 }, seats: 5, motor: { idle: 31, rev: 38, gears: 5, loud: 0.055, muffle: 300 }, horn: 380,
    camera: { eye: 2.1, full: 8.2 }, lights: { side: 0.58, high: 0.87 },
  },
  picape: {
    name: 'Picape', enter: texto('jogo.entrar_picape'), model: 3,
    top: 19, reverse: 5, accel: 5, brake: 10.5, mass: 1.7, climb: 0.35, radius: 5.6, grip: { dry: 9, wet: 6 },
    size: { width: 1.8, length: 4.2, axles: 2.66 }, seats: 2, motor: { idle: 28, rev: 34, gears: 5, loud: 0.062, muffle: 270 }, horn: 360,
    camera: { eye: 2, full: 8.2 }, lights: { side: 0.58, high: 0.8 },
  },
  taxi: {
    name: 'Táxi', enter: texto('jogo.entrar_taxi'), model: 4,
    top: 21, reverse: 5.5, accel: 5.6, brake: 14.5, mass: 1.3, climb: 0.5, radius: 4.3, grip: { dry: 13, wet: 9 },
    size: { width: 1.8, length: 4.2, axles: 2.56 }, seats: 5, motor: { idle: 38, rev: 46, gears: 5, loud: 0.045, muffle: 360 }, horn: 440,
    camera: { eye: 1.8, full: 7.4 }, lights: { side: 0.58, high: 0.67 },
  },
  onibus: {
    name: 'Ônibus', enter: texto('jogo.entrar_onibus'), model: 5,
    top: 14, reverse: 2.5, accel: 2.1, brake: 7, mass: 11, climb: 0.55, radius: 8.5, grip: { dry: 5.5, wet: 4.2 },
    size: { width: 2.5, length: 10.4, axles: 5.4 }, seats: 38, motor: { idle: 21, rev: 25, gears: 6, loud: 0.085, muffle: 210 }, horn: 270,
    camera: { eye: 3.3, full: 14 }, lights: { side: 0.93, high: 0.92 },
  },
} satisfies Record<string, Veiculo>
export type Kind = keyof typeof FROTA

const BY_MODEL: Kind[] = ['popular', 'seda', 'suv', 'picape', 'taxi', 'onibus', 'onibus']
/** Ficha a partir do desenho; os dois ônibus, urbano e executivo, têm a mesma. */
export const fichaOf = (model: number): Veiculo => FROTA[BY_MODEL[model]]
