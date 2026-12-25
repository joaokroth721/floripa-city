import type { Bay } from './facades.ts'
import zones from './map/kits.json' with { type: 'json' }
import { type Fix, type Point, within } from './types.ts'

/**
 * Kits de fachada: as regras de sorteio que dão cara própria a cada bairro. Valem para prédio sem levantamento por foto;
 * tools/fachadas.toml e tools/correcoes.toml passam por cima. Onde cada kit vale está em tools/regioes.toml.
 * docs/PLANO.md explica como criar outro. Sem Three.js.
 */

type Pair = [Bay, Bay]
export interface Style {
  /** Pares de vãos do térreo, sorteados por prédio. */
  ground: Pair[]
  /** Andares de cima: vão comum e o que aparece a cada period colunas. */
  upper: Pair; period: number
  roof: NonNullable<Fix['telhado']>; marquise?: boolean
  /** Laterais de prédio comprido: parede cega ou janela pequena. Sem isto, iguais à frente. */
  side?: Pair
}
const SHOPS: Pair[] = [['aco', 'vitrine'], ['portaReta', 'aco'], ['enrolar', 'aco'], ['lojaModerna', 'aco']]
/** Casario do núcleo antigo, até quatro andares. */
const COLONIAL: Style[] = [
  { ground: [['portaArco', 'portaArco'], ['aco', 'portaArco']], upper: ['guilhotina', 'guilhotina'], roof: 'telha', period: 2 },
  { ground: [['portaReta', 'aco'], ['vitrine', 'portaReta']], upper: ['veneziana', 'veneziana'], roof: 'telha', period: 2 },
]
export const ECLECTIC: Style[] = [
  { ground: SHOPS, upper: ['moldura', 'moldura'], roof: 'platibanda', period: 2 },
  { ground: SHOPS, upper: ['arco', 'sacada'], roof: 'platibanda', period: 3 },
  { ground: [['portaArco', 'vitrine'], ['aco', 'portaArco']], upper: ['moldura', 'sacada'], roof: 'platibanda', period: 3 },
]
const DECO: Style = { ground: SHOPS, upper: ['deco', 'deco'], roof: 'platibanda', period: 2, marquise: true }
/** Comércio baixo de laje, em todo o Centro: marquise sobre a calçada e janela larga em cima. */
const PLAIN: Style[] = [
  { ground: SHOPS, upper: ['esquadria', 'esquadria'], roof: 'laje', period: 2, marquise: true },
  { ground: [['lojaModerna', 'aco'], ['lojaModerna', 'lojaModerna']], upper: ['aluminio', 'persiana'], roof: 'laje', period: 2, marquise: true },
  { ground: [['garagem', 'portaria'], ['lojaModerna', 'garagem']], upper: ['persiana', 'aluminio'], roof: 'laje', period: 3 },
  { ground: [['portaria', 'lojaModerna']], upper: ['faixa', 'faixa'], roof: 'laje', period: 2 },
]
/** Escritórios altos do núcleo. */
const OFFICE: Style[] = [
  { ground: [['lojaModerna', 'aco'], ['aco', 'vitrine']], upper: ['esquadria', 'esquadria'], roof: 'laje', period: 2, marquise: true },
  { ground: [['lojaModerna', 'aco']], upper: ['aluminio', 'persiana'], roof: 'laje', period: 3, marquise: true },
  { ground: [['lojaModerna', 'portaria']], upper: ['brise', 'brise'], roof: 'laje', period: 2, marquise: true },
  { ground: [['lojaModerna', 'vitrine']], upper: ['faixa', 'faixa'], roof: 'laje', period: 2, marquise: true },
  { ground: [['portaria', 'lojaModerna']], upper: ['varanda', 'aluminio'], roof: 'laje', period: 2, marquise: true },
]
/** Edifícios de apartamentos das quadras em volta. */
const HOMES: Style[] = [
  { ground: [['portaria', 'garagem']], upper: ['varanda', 'janelinha'], roof: 'laje', period: 2 },
  { ground: [['garagem', 'portaria']], upper: ['varandaVidro', 'aluminio'], roof: 'laje', period: 3 },
  { ground: [['portaria', 'lojaModerna']], upper: ['varanda', 'aluminio'], roof: 'laje', period: 3 },
  { ground: [['portaria', 'garagem']], upper: ['aluminio', 'janelinha'], roof: 'laje', period: 3 },
  { ground: [['portaria', 'portaria']], upper: ['cortina', 'cortina'], roof: 'laje', period: 2 },
  { ground: [['lojaModerna', 'portaria']], upper: ['persiana', 'varanda'], roof: 'laje', period: 3 },
]
const flat = (upper: Pair, period: number, ground: Pair[], more: Partial<Style> = {}): Style => ({ ground, upper, period, roof: 'laje', ...more })
const ENTRY: Pair[] = [['portaria', 'garagem'], ['portaria', 'liso'], ['garagem', 'portaria']]
const FRONT: Pair[] = [['lojaModerna', 'aco'], ['lojaModerna', 'vitrine'], ['garagem', 'lojaModerna']]
const BLIND: Partial<Style> = { side: ['liso', 'janelinha'] }, KITCHEN: Partial<Style> = { side: ['aluminio', 'liso'] }
/** Tenente Silveira e Rio Branco: concreto, vidro em faixa, brises e agências. */
const CONCRETE: Style[] = [flat(['faixa', 'faixa'], 2, FRONT, { marquise: true }), flat(['brise', 'brise'], 2, FRONT, { marquise: true }),
  flat(['esquadria', 'esquadria'], 2, FRONT, { marquise: true }), flat(['faixa', 'brise'], 4, [['garagem', 'lojaModerna'], ['lojaModerna', 'lojaModerna']])]
/** Torres da Beira-Mar: sacada de ponta a ponta na frente, laterais quase cegas. */
const LONG: Style[] = [flat(['varanda', 'varanda'], 2, ENTRY, BLIND), flat(['varandaVidro', 'varandaVidro'], 2, ENTRY, KITCHEN)]
const MODULES: Style[] = [flat(['varandaVidro', 'aluminio'], 3, ENTRY, BLIND), flat(['varanda', 'persiana'], 3, ENTRY, KITCHEN)]
const GLASS: Style[] = [flat(['cortina', 'cortina'], 2, [['portaria', 'lojaModerna']]), flat(['cortina', 'cortina'], 2, [['portaria', 'portaria']], { side: ['liso', 'aluminio'] })]
/** Apartamentos da Bocaiúva, Almirante Lamego e Esteves Júnior: poucas lojas, muita empena. */
const FLATS: Style[] = [flat(['aluminio', 'persiana'], 2, ENTRY, BLIND), flat(['persiana', 'janelinha'], 3, ENTRY, BLIND), flat(['varanda', 'aluminio'], 3, ENTRY, BLIND)]
/** Casas e sobrados de moradia, de telha, sem loja. */
const HOUSES: Style[] = [
  { ground: [['portaReta', 'garagem'], ['aluminio', 'portaReta']], upper: ['aluminio', 'aluminio'], roof: 'telha', period: 2 },
  { ground: [['portaReta', 'veneziana']], upper: ['veneziana', 'veneziana'], roof: 'telha', period: 2 },
  { ground: [['guilhotina', 'portaReta']], upper: ['guilhotina', 'guilhotina'], roof: 'telha', period: 2 },
  { ground: [['garagem', 'portaReta']], upper: ['persiana', 'aluminio'], roof: 'telha', period: 3 },
]

// Tons levantados nas fotos de rua do Centro (tools/fachadas.toml): no casario antigo há cor forte; no resto mandam branco, creme e cinza.
const OLD = [0xefece4, 0xe6cf8e, 0xe2ded3, 0xe9b07c, 0xe4e3dd, 0xd9b45c, 0xece6da, 0xc6dbe2, 0xe6d3a0, 0xaeb0b2, 0xeceae4, 0xe6b3a3, 0xddd2bd, 0xa9cdb4, 0xe2cc9c, 0xf0cf7e]
const LOW = [0xefece4, 0xe9dfbf, 0xb9b3a6, 0xf0eee8, 0xe8d5ac, 0xdcdde0, 0xece9e0, 0xe3bb96, 0xa9a59c, 0xece6d8, 0xe6c78c, 0xdccba4, 0xefece4, 0xd99a80, 0xe2ded3, 0x8b96a0]
const TALL = [0xefece4, 0xd3cdc2, 0xeadfc6, 0xdfe4ea, 0xc9b89a, 0xe8e4d8, 0xd9d8d3, 0xeceae4, 0xd8c6a0, 0xdfd4c3, 0xb9a78e, 0xeeece6, 0xd9c6ae, 0xa8957e, 0xeceae4, 0xd3a684]
const GREYS = [0xd3cdc2, 0xefece4, 0xb4b3af, 0xe0d3ba, 0xf3f0e9, 0xc4c0b8, 0xe2c4a4, 0x9fa2a4, 0xeae3d2, 0xc3d0d6, 0xd9d8d3]
const LIGHT = [0xf7f5ef, 0xf1ece0, 0xf4f3f0, 0xe6ebeb, 0xf3e7d0, 0xfaf8f4, 0xdcd4c6, 0xeef1f0, 0xf5efe0]
const WARM = [0xf8f2e4, 0xf0dcb8, 0xf7f4ee, 0xecc8a2, 0xe6e8e4, 0xf5e6c4, 0xebd0c2, 0xfaf7f1, 0xd9e0d2, 0xead4a8, 0xf3ede0]

/** Estilos e chance de cada família, em partes de 20. */
type Draw = [chance: number, family: Style[]][]
export interface Kit {
  name: string
  /** Até quatro andares, e acima disso. */
  low: Draw; tall: Draw
  colors: { low: number[]; tall: number[] }
  /** Parte dos prédios baixos de laje com esquina curva, entre duas ruas, em partes de 12. */
  round?: number
  /** Cobertura recuada no alto das torres, no lugar da casa de máquinas: parte do lado do prédio, de 0 a 1. */
  crown?: number
}

/** A ordem é a do número gravado em src/map/kits.json: kit novo entra no FIM, e o nome também em KITS, de tools/regioes.py. */
export const KITS: Kit[] = [
  { // Do Mercado e da Felipe Schmidt à Catedral: sobrados coloridos, molduras e lojas.
    name: 'centro-antigo', low: [[5, COLONIAL], [6, ECLECTIC], [3, [DECO]], [6, PLAIN]], tall: [[20, OFFICE]], colors: { low: OLD, tall: TALL },
  },
  { // Quadras comuns do Centro. Vale onde nenhum outro foi pedido.
    name: 'geral', low: [[2, COLONIAL], [2, ECLECTIC], [2, [DECO]], [14, PLAIN]], tall: [[15, HOMES], [5, OFFICE]], colors: { low: LOW, tall: TALL },
  },
  {
    name: 'centro-moderno', low: [[2, COLONIAL], [2, [DECO]], [10, CONCRETE], [6, PLAIN]], tall: [[9, CONCRETE], [5, OFFICE], [3, FLATS], [3, GLASS]],
    colors: { low: GREYS, tall: GREYS }, round: 4,
  },
  {
    name: 'orla', low: [[6, GLASS], [6, CONCRETE], [8, FLATS]], tall: [[1, GLASS], [10, LONG], [1, FLATS], [8, MODULES]], colors: { low: LIGHT, tall: LIGHT },
    round: 3, crown: 0.6,
  },
  {
    name: 'residencial', low: [[5, HOUSES], [10, FLATS], [2, COLONIAL], [3, PLAIN]], tall: [[9, FLATS], [8, MODULES], [3, LONG]], colors: { low: WARM, tall: WARM },
    crown: 0.45,
  },
]
export const COMMON = 1

/** Kit de um ponto do mapa: vale o primeiro contorno que o contém. */
export function kitAt([x, y]: Point): number {
  for (const { kit, rings } of zones as unknown as { kit: number; rings: Point[][] }[])
    if (rings.reduce((odd, ring) => odd !== within(ring, x, y), false)) return kit
  return COMMON
}

/** Núcleo antigo, para o que falta nos prédios levantados por foto: do Mercado e da Felipe Schmidt à Catedral e à Praça XV. */
export const historic = ([x, y]: Point) => Math.hypot(x + 70, y - 330) < 306

/** Família sorteada; luck vai de 0 a 19. */
export function family(draw: Draw, luck: number): Style[] {
  for (const [chance, styles] of draw) if ((luck -= chance) < 0) return styles
  return draw[0][1]
}

/** Prédio bem mais comprido que largo tem frente e lateral; nos outros, os quatro lados são frente. */
export const LONGER = 1.25
/** Que paredes são frente: as que correm no sentido do comprimento. */
export function fronts(ring: Point[]): boolean[] {
  const edges = ring.map((a, i): Point => { const b = ring[(i + 1) % ring.length]; return [b[0] - a[0], b[1] - a[1]] })
  const long = edges.reduce((m, e) => Math.hypot(...e) > Math.hypot(...m) ? e : m), l = Math.hypot(...long) || 1, [ux, uy] = [long[0] / l, long[1] / l]
  const reach = (x: number, y: number) => { const at = ring.map((p) => p[0] * x + p[1] * y); return Math.max(...at) - Math.min(...at) }
  const [w, d] = [reach(ux, uy), reach(-uy, ux)]
  if (Math.max(w, d) < Math.min(w, d) * LONGER) return ring.map(() => true)
  return edges.map(([x, y]) => (Math.abs(x * ux + y * uy) > 0.7 * Math.hypot(x, y)) === w > d)
}
