import * as THREE from 'three'
import type { Part } from './longe.ts'

/** Duração da troca, em segundos. */
const TIME = 0.4
const clock = { value: 0 }

/**
 * Faz o material sumir ou aparecer em pontilhado. Continua opaco: não pede ordem de desenho nem mistura de cores.
 * Só as malhas em troca usam este material; o resto da cidade não paga por ele.
 */
export function dissolving(material: THREE.Material): THREE.Material {
  const before = material.onBeforeCompile, name = `${material.customProgramCacheKey()} ${material.name} em troca`
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer)
    shader.uniforms.uTroca = clock
    // aTroca: instante em que começou; negativo para quem some.
    shader.vertexShader = `attribute float aTroca; uniform float uTroca; flat varying float vTroca;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vTroca = clamp((uTroca - abs(aTroca)) / ${TIME.toFixed(2)}, 0.0, 1.0) * sign(aTroca);`)
    // Quem some deixa exatamente os pontos que quem aparece ocupa.
    shader.fragmentShader = `flat varying float vTroca;\n${shader.fragmentShader}`.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      float ponto = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
      if (vTroca >= 0.0 ? ponto >= vTroca : ponto < -vTroca) discard;`)
  }
  material.customProgramCacheKey = () => name
  return material
}

interface Change { tile: string; until: number; meshes: THREE.InstancedMesh[]; done?: () => void }

/** As malhas em troca: cópias soltas, que duram só o tempo do efeito. */
export class Dissolve {
  readonly group = new THREE.Group()
  private list: Change[] = []
  private now = 0

  constructor(private shapes: THREE.BufferGeometry[], private materials: THREE.Material[]) {}

  get busy() { return this.list.length }

  start(tile: string, parts: (Part | null)[], show: boolean, cast: boolean, done?: () => void) {
    const from = Math.max(0.001, this.now), meshes = parts.flatMap((part, kind) => {
      if (!part) return []
      const shape = this.shapes[kind].clone()
      shape.setAttribute('aTroca', new THREE.InstancedBufferAttribute(new Float32Array(part.n).fill(show ? from : -from), 1))
      if (part.look) shape.setAttribute('aLook', new THREE.InstancedBufferAttribute(part.look, 4))
      const mesh = new THREE.InstancedMesh(shape, this.materials[kind], part.n)
      mesh.instanceMatrix = new THREE.InstancedBufferAttribute(part.at, 16)
      mesh.instanceColor = new THREE.InstancedBufferAttribute(part.tint, 3)
      mesh.receiveShadow = true
      mesh.castShadow = cast
      mesh.computeBoundingSphere()
      return [mesh]
    })
    if (meshes.length) this.group.add(...meshes)
    this.list.push({ tile, until: from + TIME, meshes, done })
  }

  /** Encerra na hora a troca de um quadrado, porque outra vai começar. */
  finish(tile: string) { this.list = this.list.filter((change) => change.tile !== tile || this.end(change)) }

  update(ms: number) {
    this.now = clock.value = ms / 1000
    if (this.list.length) this.list = this.list.filter((change) => this.now < change.until || this.end(change))
  }

  private end({ meshes, done }: Change) {
    for (const mesh of meshes) {
      this.group.remove(mesh)
      mesh.geometry.dispose()
      mesh.dispose()
    }
    done?.()
    return false
  }
}
