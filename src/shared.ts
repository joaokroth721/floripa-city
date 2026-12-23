import type * as THREE from 'three'

const made = new Map<string, unknown>()
/** Material, textura ou forma que toda a cidade divide: criado na primeira vez e nunca descartado com um quadrado. */
export function once<T>(name: string, make: () => T): T {
  if (!made.has(name)) made.set(name, make())
  return made.get(name) as T
}

/** Forma dividida entre quadrados. */
export const keep = (geometry: THREE.BufferGeometry) => {
  geometry.userData.shared = true
  return geometry
}
