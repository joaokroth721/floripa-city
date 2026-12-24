import type * as THREE from 'three'
import { ficha } from './objetos/catalogo.ts'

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
 * Os tetos. A folga sobre o quadrado mais pesado de hoje é de uns 20% no PC e 15% no celular: cabe acabar de enfeitar um
 * quadrado cheio, mas dobrar as árvores ou os prédios de um lugar já avisa. Mais do que isso, os dez a catorze quadrados
 * em volta de quem joga passariam, juntos, do que um aparelho intermediário desenha com calma.
 *
 * O maior de cada medida em dezembro de 2026 (PC / celular): triângulos 132 mil / 78 mil e vértices 379 mil / 218 mil em -5_3,
 * o Parque da Luz, quase tudo árvore; em -2_1, na Conselheiro Mafra, 57 / 58 desenhos, 2.598 KB, montagem 67 mil e etapa 25 mil,
 * quase tudo prédio.
 */
export const LIMITS: Record<Device, Weight> = {
  // Tudo completo, o pior que se pode ver.
  pc: { triangulos: 160000, vertices: 455000, desenhos: 70, memoria: 3150, montagem: 80000, etapa: 30500 },
  // Como se vê do meio do quadrado, com o alcance curto em que o aparelho costuma ficar.
  celular: { triangulos: 90000, vertices: 250000, desenhos: 67, memoria: 3000, montagem: 77000, etapa: 29000 },
}
/** Alcance dos enfeites em que cada aparelho é medido; null: tudo completo. */
export const SEEN: Record<Device, number | null> = { pc: null, celular: 0.7 }

const NAMES: Record<Measure, [string, string]> = {
  triangulos: ['triângulos', ''], vertices: ['vértices', ''], desenhos: ['desenhos', ''], memoria: ['memória', ' KB'], montagem: ['trabalho de montagem', ''], etapa: ['trabalho em uma etapa só', ''],
}
export const none = (): Weight => ({ triangulos: 0, vertices: 0, desenhos: 0, memoria: 0, montagem: 0, etapa: 0 })
export const number = (n: number) => n >= 10000 ? `${Math.round(n / 1000).toLocaleString('pt-BR')} mil` : Math.round(n).toLocaleString('pt-BR')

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
