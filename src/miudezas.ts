import * as THREE from 'three'
import { chunks } from './chunks.ts'

/**
 * Peças miúdas de um modelo somem antes das grandes: cada uma é desenhada até a distância em que ocuparia uns 4 pontos
 * numa tela de 1080 linhas. Tamanho em metros (a diagonal da peça) e até onde se vê; o que passa do último nunca some.
 */
const TIERS: [number, number][] = [[0.35, 75], [0.9, 170], [Infinity, 0]]
/** Daqui para baixo a peça não projeta sombra: caberia em poucos pontos do mapa de sombras. */
const CASTS = 0.9

/** Reparte uma malha feita com Kit (userData.parts diz os vértices de cada peça) em blocos, pelo tamanho das peças. */
export function tiered(mesh: THREE.Mesh, cell: number): THREE.Group {
  const { geometry, material } = mesh, sizes = geometry.userData.parts as number[], names = Object.keys(geometry.attributes)
  const group = new THREE.Group(), box = new THREE.Box3(), size = new THREE.Vector3()
  const from = names.map((n) => geometry.getAttribute(n)), position = geometry.getAttribute('position').array as Float32Array
  const picked: [number, number][][] = TIERS.map(() => [])
  let at = 0
  for (const count of sizes) {
    const reach = box.setFromArray(position.subarray(at * 3, (at + count) * 3)).getSize(size).length()
    picked[TIERS.findIndex(([most]) => reach < most)].push([at, at + count])
    at += count
  }
  picked.forEach((ranges, i) => {
    if (!ranges.length) return
    const total = ranges.reduce((n, [a, b]) => n + b - a, 0), g = new THREE.BufferGeometry()
    names.forEach((name, k) => {
      const { itemSize, array } = from[k], out = new Float32Array(total * itemSize)
      let to = 0
      for (const [a, b] of ranges) {
        out.set((array as Float32Array).subarray(a * itemSize, b * itemSize), to)
        to += (b - a) * itemSize
      }
      g.setAttribute(name, new THREE.BufferAttribute(out, itemSize))
    })
    const part = new THREE.Mesh(g, material)
    part.castShadow = mesh.castShadow && TIERS[i][0] > CASTS
    part.receiveShadow = mesh.receiveShadow
    part.renderOrder = mesh.renderOrder
    const blocks = chunks(part, cell, TIERS[i][1])
    for (const b of blocks.children) Object.assign(b.userData, mesh.userData, { far: TIERS[i][1] })
    group.add(...blocks.children)
  })
  group.position.copy(mesh.position)
  group.quaternion.copy(mesh.quaternion)
  group.scale.copy(mesh.scale)
  Object.assign(group.userData, mesh.userData)
  for (const child of [...mesh.children]) group.add(child)
  return group
}

/** Mostra os blocos de um modelo conforme a distância, já no espaço dele. far: até onde (0 = sempre); from: a partir de onde. */
export function reveal(parts: THREE.Mesh[], eye: THREE.Vector3, reach: number) {
  for (const part of parts) {
    const { far, from } = part.userData as { far?: number; from?: number }, { center, radius } = part.geometry.boundingSphere!
    const d = center.distanceTo(eye) - radius
    part.visible = (!far || d < far * reach) && (!from || d >= from * reach)
  }
}
