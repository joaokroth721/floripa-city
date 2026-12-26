import type * as THREE from 'three'
import { ficha } from './objetos/catalogo.ts'
import { texto } from './textos/index.ts'

/**
 * Quanto pesa um quadrado da cidade, e o teto de cada medida. Só se conta trabalho, nunca tempo: o resultado é o mesmo em
 * qualquer máquina. Quem confere todos os quadrados é tests/peso.e2e.mjs.
 */
export interface Weight {
  /** O que a placa de vídeo recebe com o quadrado inteiro à vista, sem contar a passada das sombras. */
  triangulos: number
  vertices: number
  desenhos: number
  /** Geometria, posições das peças e letreiros próprios do quadrado, em KB. O que a cidade toda divide não entra. */
  memoria: number
  /** Trabalho do processador para montar: vértices escritos, peças postas e paredes. */
  montagem: number
  /** O mesmo na etapa mais pesada: é ela que faz um quadro atrasar. */
  etapa: number
}
export type Measure = keyof Weight
export type Device = 'pc' | 'celular'
/** O peso de cada parte: prédios, piso, pátios e, um por um, os objetos do catálogo. */
export interface Report { key: string; total: Weight; parts: Record<string, Weight> }

/**
 * Os tetos. A folga sobre o quadrado mais pesado de hoje é de uns 18%: cabe acabar de enfeitar um quadrado cheio, mas dobrar as
 * árvores ou os relevos dos prédios de um lugar já avisa.
 *
 * O maior de cada medida em dezembro de 2026 (PC / celular): triângulos 146 mil / 76 mil e vértices 405 mil / 210 mil em -5_3, o
 * Parque da Luz, quase tudo árvore; desenhos 115 (1_1) / 68 (-2_1); memória 8.074 KB (0_0) / 2.955 KB (-2_1); montagem 209 mil
 * (1_1) / 70 mil (-2_1) e etapa 104 mil (-4_4) / 15 mil (-2_0), quase tudo prédio. No PC todo prédio tem relevo; no celular, só os
 * do começo do percurso: é daí que vem a diferença.
 */
export const LIMITS: Record<Device, Weight> = {
  // Tudo completo, o pior que se pode ver.
  pc: { triangulos: 175000, vertices: 485000, desenhos: 136, memoria: 9500, montagem: 246000, etapa: 122000 },
  // Como se vê do meio do quadrado, com o alcance curto em que o aparelho costuma ficar.
  celular: { triangulos: 89000, vertices: 247000, desenhos: 80, memoria: 3500, montagem: 82000, etapa: 17500 },
}
/** Alcance dos enfeites em que cada aparelho é medido; null: tudo completo. */
export const SEEN: Record<Device, number | null> = { pc: null, celular: 0.7 }

/**
 * Tetos do que se desenha de uma vez à noite, que pesa um pouco mais que o dia, com as sombras e sem gente nem carros, em lugares conhecidos: x, y, rumo em graus e, por aparelho,
 * triângulos e desenhos. São os pontos mais cheios da cidade; a folga é de uns 12%. A Beira-Mar subiu quando a cidade passou a seguir
 * até a Trindade (antes, dali só se via mata), e continua bem abaixo do vão do Mercado, que é o que manda no aparelho.
 */
export const SCENES: Record<string, { at: [number, number, number]; pc: [number, number]; celular: [number, number] }> = {
  'rua do Mercado': { at: [-262, 330, 121], pc: [575000, 500], celular: [405000, 360] },
  'vão do Mercado': { at: [-294, 311, 121], pc: [595000, 570], celular: [435000, 420] },
  'dentro do Mercado': { at: [-299.3, 291.7, 121], pc: [480000, 440], celular: [415000, 390] },
  'dentro da Catedral': { at: [62.7, 383.4, 24], pc: [490000, 330], celular: [320000, 230] },
  'Praça XV': { at: [30, 270, 200], pc: [465000, 390], celular: [285000, 240] },
  'Felipe Schmidt': { at: [-150, 349, 304], pc: [420000, 340], celular: [300000, 250] },
  'Beira-Mar': { at: [-400, 1436, 65], pc: [385000, 340], celular: [250000, 285] },
}

const NAMES: Record<Measure, [string, string]> = {
  triangulos: ['triângulos', ''], vertices: ['vértices', ''], desenhos: ['desenhos', ''], memoria: ['memória', ' KB'], montagem: ['trabalho de montagem', ''], etapa: ['trabalho em uma etapa só', ''],
}
export const none = (): Weight => ({ triangulos: 0, vertices: 0, desenhos: 0, memoria: 0, montagem: 0, etapa: 0 })
export const number = (n: number) => n >= 10000 ? texto('medidor.milhares', { n: Math.round(n / 1000).toLocaleString('pt-BR') }) : Math.round(n).toLocaleString('pt-BR')

/** Nome da parte a que uma malha pertence. */
function partOf(mesh: THREE.Object3D): string {
  const { object, part } = mesh.userData as { object?: string; part?: string }
  return object ? ficha(object)?.name ?? object : part ?? 'outros'
}

/** Soma tudo o que há em um grupo. As peças valem tantas vezes quantas estão desenhadas agora. */
export function weigh(key: string, group: THREE.Object3D, texture = 0): Report {
  const report: Report = { key, total: none(), parts: {} }
  const add = (name: string, weight: Partial<Weight>) => {
    for (const into of [report.total, report.parts[name] ??= none()])
      for (const k of Object.keys(weight) as Measure[]) into[k] += weight[k]!
  }
  group.traverse((o) => {
    const { geometry, isInstancedMesh } = o as THREE.InstancedMesh
    if (!geometry) return
    const mesh = o as THREE.InstancedMesh, times = !o.visible ? 0 : isInstancedMesh ? mesh.count : 1, own = !geometry.userData.shared
    const points = geometry.getAttribute('position')?.count ?? 0, corners = geometry.index?.count ?? points
    const slots = isInstancedMesh ? mesh.instanceMatrix.count : 0
    let bytes = slots * (64 + (mesh.instanceColor ? 12 : 0))
    if (own) for (const a of [...Object.values(geometry.attributes), geometry.index]) if (a) bytes += a.array.byteLength
    add(partOf(o), {
      triangulos: (corners / 3) * times, vertices: points * times, desenhos: times ? 1 : 0, memoria: bytes / 1024, montagem: (own ? points : 0) + slots,
    })
  })
  if (texture) add('letreiros', { memoria: texture / 1024 })
  return report
}

/** As partes que mais pesam em uma medida, com a fatia de cada uma. */
export function heaviest({ total, parts }: Report, measure: Measure, most = 4): string {
  return Object.entries(parts).filter(([, w]) => w[measure] > 0).sort(([, a], [, b]) => b[measure] - a[measure]).slice(0, most)
    .map(([name, w]) => `${name} ${Math.round((100 * w[measure]) / total[measure])}%`).join(', ')
}

/** Uma frase por teto passado; nenhuma, se o quadrado cabe em todos. */
export function complaints(report: Report, device: Device, limits = LIMITS[device]): string[] {
  return (Object.keys(limits) as Measure[]).filter((m) => report.total[m] > limits[m]).map((m) => {
    const [name, unit] = NAMES[m], over = Math.round((report.total[m] / limits[m] - 1) * 100)
    const why = m === 'etapa' ? '' : ` O que mais pesa: ${heaviest(report, m)}.`
    return `Quadrado ${report.key}, ${device === 'pc' ? 'no PC' : 'no celular'}: ${name} acima do teto, ${number(report.total[m])}${unit} para ${number(limits[m])}${unit} (${over || 'menos de 1'}% a mais).${why}`
  })
}
