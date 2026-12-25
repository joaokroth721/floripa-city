import type { Objeto } from './ficha.ts'
import * as m from './modelos.ts'

const greens = (list: number[], scale = 1) => (luck: number) => {
  const wide = (0.85 + (luck % 50) / 110) * scale
  return { wide, tall: wide * (0.92 + (luck % 7) / 30), turn: luck, tint: list[luck % 4] }
}
const tree = { model: { casca: m.tronco, folhas: m.copa }, simple: { casca: m.tronco, folhas: m.copaLonge }, sound: 'madeira' } satisfies Partial<Objeto>

/**
 * O catálogo: uma ficha por objeto. Criar um objeto é escrever uma ficha aqui e o desenho dele em modelos.ts; os campos estão
 * em ficha.ts. Quem põe na rua é Patch.stand (ou Patch.line, para o que vai de um ponto a outro), em src/street.ts.
 * No mapa, objeto novo entra em `objetos`, pelo nome: por regra em tools/objetos.py ou à mão em tools/correcoes.toml.
 */
export const OBJETOS = {
  // Postes e placas
  poste: {
    name: 'poste de globos', model: m.poste, simple: m.posteLonge, swap: 45, far: 330, size: [0.34, 0.34, 3.7], tall: 3.7,
    speed: 7, slow: 0.62, sound: 'metal', shade: 0.5, light: { z: 3.45, out: 0, reach: 17 },
  },
  posteOrla: {
    name: 'poste da orla', model: m.posteOrla, far: 420, size: [0.34, 0.34, 8], tall: 8,
    speed: 9, slow: 0.5, sound: 'metal', shade: 0.5, light: { z: 7.8, out: 0, reach: 22 },
  },
  /** Onde não há fiação aérea: avenidas e centro antigo. */
  posteRua: {
    name: 'poste de rua', model: m.posteRua, far: 380, size: [0.3, 0.3, 7.6], tall: 7.6,
    speed: 9, slow: 0.5, sound: 'metal', shade: 0.45, light: { z: 7.3, out: 2, reach: 23 },
  },
  /** Concreto grosso, com transformador e fios: não tomba. */
  posteFiacao: {
    name: 'poste de fiação', model: m.posteFiacao, looks: 2, pick: (luck) => luck % 5 ? 1 : 0, simple: m.posteFiacaoLonge, swap: 70, far: 380, size: [0.34, 0.34, 9], tall: Infinity,
    sound: 'pedra', shade: 0.45, light: { z: 7.4, out: 1.98, reach: 22, power: 0.5 },
  },
  fios: { name: 'fiação', model: m.fios, simple: m.fiosLonge, swap: 45, far: 170, size: [1, 1.6, 9], tall: Infinity, bodies: [], step: 0 },
  placa: {
    name: 'placa de rua', model: { pintura: m.painted(m.placa), letreiro: m.placaTexto }, far: 200, size: [0.12, 0.12, 3], tall: 3,
    speed: 5, slow: 0.8, sound: 'metal', shade: 0.25,
  },
  semaforo: {
    name: 'semáforo', model: m.semaforo, far: 300, size: [0.3, 0.3, 5.7], tall: 5.7,
    speed: 9, slow: 0.5, sound: 'metal', shade: 0.4,
  },
  // Para sentar
  banco: {
    name: 'banco', model: m.banco, simple: m.bancoLonge, swap: 40, far: 240, size: [1.75, 0.6, 0.86], tall: 0.47,
    speed: 3, slow: 0.75, sound: 'madeira', shade: 1.1, seat: { high: 0.47, front: -1 },
  },
  bancoOrla: {
    name: 'banco da orla', model: m.bancoOrla, far: 260, size: [1.8, 0.6, 0.95], tall: 0.5,
    speed: 3, slow: 0.75, sound: 'madeira', shade: 1, seat: { high: 0.5, front: 1 },
  },
  bancoTerminal: { name: 'banco do terminal', model: m.bancoTerminal, far: 200, size: [2.2, 0.45, 0.66], tall: 0.57, sound: 'metal' },
  ponto: {
    name: 'ponto de ônibus', model: m.ponto, far: 330, size: [3.8, 1.5, 2.55], tall: 2.55, sound: 'metal',
    bodies: [{ at: [0, -0.65], w: 3.6, d: 0.1 }, { at: [0, -0.3], w: 2.6, d: 0.4, top: 0.42 }],
  },
  // Miudezas da calçada
  vaso: {
    name: 'vaso de flores', model: m.vaso, looks: 3, simple: m.vasoLonge, swap: 40, far: 240, size: [1.1, 1.1, 0.85], tall: 1.2,
    speed: 4, slow: 0.55, sound: 'pedra', shade: 0.95,
  },
  lixeira: { name: 'lixeira', model: m.lixeira, far: 200, size: [0.5, 0.5, 0.92], tall: 0.92, speed: 1, slow: 0.95, run: true, sound: 'plastico', shade: 0.5 },
  lixeiraCasa: {
    name: 'lixeira de casa', model: m.lixeiraCasa, looks: 3, simple: m.lixeiraCasaLonge, swap: 30, far: 150, size: [0.8, 0.42, 1.2], tall: 1.2,
    speed: 3, slow: 0.85, sound: 'metal', shade: 0.55,
  },
  orelhao: {
    name: 'orelhão', model: m.orelhao, looks: 2, simple: m.orelhaoLonge, swap: 35, far: 220, size: [0.95, 0.9, 2.1], tall: 2.1,
    speed: 5, slow: 0.7, sound: 'plastico', shade: 0.6,
  },
  bicicletario: { name: 'bicicletário', model: m.bicicletario, looks: 3, simple: m.bicicletarioLonge, swap: 60, far: 180, size: [3, 1.5, 1], tall: 1, sound: 'metal', shade: 1.5 },
  // Comércio de rua
  banca: { name: 'banca', model: m.banca, simple: m.bancaLonge, swap: 60, far: 330, size: [2.6, 1.7, 2.5], tall: Infinity, sound: 'metal', shade: 2 },
  tenda: { name: 'tenda', model: m.tenda, looks: 3, far: 480, size: [2.8, 2.8, 3], tall: Infinity, bodies: [{ w: 2.4, d: 2.2, opaque: true }], sound: 'metal', shade: 2.2 },
  // Árvores
  arvore: { name: 'árvore', ...tree, vary: greens([0x7faa50, 0x6b9a4c, 0x94ad55, 0x5f8e4c]), swap: 70, size: [0.54, 0.54, 6.4], tall: Infinity, shade: 1.1 },
  /** Copas altas e escuras que se tocam, com passagem livre por baixo. */
  arvoreAlta: { name: 'árvore alta', ...tree, vary: greens([0x4f7d3e, 0x456f38, 0x5a8843, 0x3f6635], 2.3), swap: 160, size: [1.2, 1.2, 14.7], tall: Infinity, shade: 1.1 },
  palmeira: {
    name: 'palmeira', model: m.palmeira, simple: m.palmeiraLonge, swap: 110, looks: 2, vary: (luck) => ({ tall: 0.86 + (luck % 5) * 0.072, turn: luck * 1.7 }),
    far: 480, size: [0.44, 0.44, 8.3], tall: Infinity, sound: 'madeira', shade: 0.9,
  },
  palmeiraImperial: {
    name: 'palmeira-imperial', model: m.palmeiraImperial, simple: m.palmeiraImperialLonge, swap: 110, vary: (luck) => ({ tall: 0.91 + (luck % 4) * 0.067, turn: luck * 1.7 }),
    far: 480, size: [0.6, 0.6, 11.1], tall: Infinity, sound: 'madeira', shade: 0.9,
  },
  // De um ponto a outro
  mureta: { name: 'mureta', model: m.mureta, far: 420, size: [4, 0.28, 0.3], tall: 0.3, sound: 'pedra', step: 4 },
  guardaCorpo: { name: 'guarda-corpo', model: m.guardaCorpo, far: 420, size: [2.2, 0.1, 1.24], tall: 1.16, sound: 'metal', step: 2.2 },
} satisfies Record<string, Objeto>

export type ObjetoId = keyof typeof OBJETOS
/** O catálogo como ele cresce: por nome qualquer. */
export const ficha = (id: string): Objeto | undefined => (OBJETOS as Record<string, Objeto>)[id]
