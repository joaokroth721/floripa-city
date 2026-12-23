import * as THREE from 'three'

type Arrays = { name: string; size: number; from: ArrayLike<number>; to: number[] }

/** Repete os vértices de a em b? Serve para achar as faces em leque que Solid escreve soltas. */
function same(list: Arrays[], a: number, b: number) {
  for (const { size, from } of list) for (let k = 0; k < size; k++) if (from[a * size + k] !== from[b * size + k]) return false
  return true
}

/**
 * Divide uma geometria em blocos quadrados no chão, para a placa de vídeo só receber o que está à vista.
 * Vértices repetidos de cada polígono viram índices: um terço a menos de contas por vértice.
 */
export function split(geometry: THREE.BufferGeometry, size: number): THREE.BufferGeometry[] {
  const index = geometry.index?.array, names = Object.keys(geometry.attributes)
  const source: Arrays[] = names.map((name) => {
    const a = geometry.getAttribute(name)
    return { name, size: a.itemSize, from: a.array, to: [] }
  })
  const p = geometry.getAttribute('position').array, corners = index?.length ?? p.length / 3
  const cells = new Map<number, number[]>()
  // Vértice que representa cada canto.
  const id = new Uint32Array(corners)
  for (let i = 0; i < corners; i++) id[i] = index ? index[i] : i
  for (let i = 0; i < corners; i += 3) {
    if (!index && i) {
      if (same(source, i, id[i - 3])) id[i] = id[i - 3]
      if (same(source, i + 1, id[i - 1])) id[i + 1] = id[i - 1]
    }
    const mid = (k: number) => Math.floor((p[id[i] * 3 + k] + p[id[i + 1] * 3 + k] + p[id[i + 2] * 3 + k]) / 3 / size)
    const key = mid(0) * 65536 + mid(2), cell = cells.get(key)
    if (cell) cell.push(i)
    else cells.set(key, [i])
  }
  const place = new Int32Array(index ? p.length / 3 : corners)
  return [...cells.values()].map((triangles) => {
    place.fill(-1)
    const order: number[] = []
    let count = 0
    for (const s of source) s.to = []
    for (const t of triangles) for (let k = t; k < t + 3; k++) {
      const v = id[k]
      if (place[v] < 0) {
        place[v] = count++
        for (const s of source) for (let j = 0; j < s.size; j++) s.to.push(s.from[v * s.size + j])
      }
      order.push(place[v])
    }
    const g = new THREE.BufferGeometry()
    for (const s of source) g.setAttribute(s.name, new THREE.Float32BufferAttribute(s.to, s.size))
    g.setIndex(order)
    g.computeBoundingSphere()
    return g
  })
}

/** Troca a malha por blocos com o mesmo material; far: distância em que o bloco some (0 = nunca). */
export function chunks(mesh: THREE.Mesh, size: number, far = 0): THREE.Group {
  const group = new THREE.Group()
  for (const g of split(mesh.geometry, size)) {
    const part = new THREE.Mesh(g, mesh.material)
    part.castShadow = mesh.castShadow
    part.receiveShadow = mesh.receiveShadow
    part.renderOrder = mesh.renderOrder
    part.position.copy(mesh.position)
    part.updateMatrix()
    part.matrixAutoUpdate = false
    part.userData.far = far
    group.add(part)
  }
  mesh.geometry.dispose()
  return group
}

/** Esconde os blocos pequenos demais para se notar de longe. */
export function fade(groups: THREE.Group[], eye: THREE.Vector3, reach: number) {
  for (const { children } of groups) for (const part of children) {
    const { center, radius } = (part as THREE.Mesh).geometry.boundingSphere!
    part.visible = center.distanceTo(eye) - radius < part.userData.far * reach
  }
}

/** Camada que só a luz do sol enxerga: malhas simples que existem para projetar sombra. */
export const SHADOW = 1

/** Junta várias malhas em blocos de sombra: só posição, sem cor nem textura. */
export function casters(meshes: THREE.Mesh[], size: number): THREE.Group {
  const total = meshes.reduce((n, m) => n + m.geometry.getAttribute('position').array.length, 0)
  const all = new Float32Array(total), group = new THREE.Group()
  let at = 0
  for (const { geometry } of meshes) {
    const from = geometry.getAttribute('position').array
    all.set(from, at)
    at += from.length
  }
  const joined = new THREE.BufferGeometry()
  joined.setAttribute('position', new THREE.BufferAttribute(all, 3))
  const material = new THREE.MeshBasicMaterial()
  for (const g of split(joined, size)) {
    const part = new THREE.Mesh(g, material)
    part.layers.set(SHADOW)
    part.castShadow = true
    part.matrixAutoUpdate = false
    group.add(part)
  }
  return group
}
