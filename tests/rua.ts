import * as THREE from 'three'
import { Walls } from '../src/collision.ts'
import { landmark } from '../src/landmarks.ts'
import { putObjects } from '../src/objetos/ruas.ts'
import { locate } from '../src/places/index.ts'
import { createProps } from '../src/props.ts'
import { createSeafront } from '../src/seafront.ts'
import { Street } from '../src/street.ts'
import type { MapData } from '../src/types.ts'
import { createYards, parkedWalls } from '../src/yards.ts'

/** Tudo o que barra quem anda na cidade inteira, sem tela: paredes, marcos e o que há na calçada. */
export function city(map: MapData) {
  // Sem página, os letreiros não são desenhados; a página de mentira de jogo.ts não sabe desenhar.
  const page = Object.getOwnPropertyDescriptor(globalThis, 'document')
  delete (globalThis as { document?: unknown }).document
  const street = new Street(), scene = new THREE.Scene()
  for (const place of locate(map)) landmark(place, street)
  putObjects(map, street)
  createProps(map, street)
  createSeafront(map, scene, street)
  // Os pátios vêm em etapas.
  for (const _ of createYards(map, scene, street)) { /* até o fim */ }
  const walls = new Walls([...parkedWalls(map), ...map.buildings.flatMap((b) => b.c ?? [b.p])])
  street.settle(walls, () => 0.09)
  if (page) Object.defineProperty(globalThis, 'document', page)
  return { street, walls }
}
