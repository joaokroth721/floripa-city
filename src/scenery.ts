import * as THREE from 'three'
import opening from './map/abertura.json'
import { createSky } from './atmosphere.ts'
import { concreteBridge, hercilioLuz } from './bridge.ts'
import type { Lamp } from './glow.ts'
import { createHarbor } from './harbor.ts'
import { createOutskirts } from './outskirts.ts'
import type { Point } from './types.ts'

export interface Scenery {
  /** Partes que só a abertura precisa; em celular somem depois dela. */
  distant: THREE.Group
  /** Luminárias das pontes. */
  lamps: Lamp[]
  /** moving: há voo ou menu, e vale a pena mover barcos, aves e carros das pontes. */
  update(camera: THREE.Vector3, time: number, near: number, far: number, moving: boolean): void
  /** Liga as sombras da cidade distante, só durante o voo. */
  cast(on: boolean): void
  /** Devolve a memória de vídeo das partes distantes; se voltarem a aparecer, são enviadas de novo. */
  release(): void
}

/** ready avisa quando algo entrou em cena depois da criação. */
export function createScenery(scene: THREE.Scene, area: Point[], light: boolean, ready: () => void): Scenery {
  const sky = createSky(light), harbor = createHarbor(light), distant = new THREE.Group()
  const solid = new THREE.Group()
  let casting = false
  const spot = new THREE.Vector3()
  const cast = (on: boolean) => {
    casting = on
    solid.traverse((o) => { if (o instanceof THREE.InstancedMesh && !o.userData.flat) o.castShadow = on })
  }
  const city = createOutskirts(area, light, () => { cast(casting); ready() })
  solid.add(city, hercilioLuz(opening.bridge as Point[], opening.bend as Point[]), ...opening.decks.map((d) => concreteBridge(d as Point[])))
  distant.add(sky.sea, solid, harbor.group)
  scene.add(sky.backdrop, distant)
  harbor.update(0)
  const lamps: Lamp[] = []
  solid.traverse((o) => { if (o.userData.lamps) lamps.push(...o.userData.lamps) })
  return {
    distant, lamps,
    update(camera, time, near, far, moving) {
      sky.update(camera, time, near, far)
      harbor.group.visible = moving
      if (moving) harbor.update(time)
      // No jogo, o que a neblina já cobriu por inteiro não vai para a placa de vídeo.
      if (distant.visible) solid.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return
        if (!(o instanceof THREE.InstancedMesh) && !o.geometry.boundingSphere) o.geometry.computeBoundingSphere()
        const { center, radius } = (o as THREE.InstancedMesh).boundingSphere ?? o.geometry.boundingSphere!, { crown } = o.userData
        const away = spot.copy(center).applyMatrix4(o.matrixWorld).distanceTo(camera) - radius
        // Copa distante é um borrão na neblina: some antes dos prédios e, fora do voo, basta uma bola de folhas.
        o.visible = moving || away < far * (crown ? 0.62 : 1)
        if (crown) o.geometry = moving || away < 120 ? crown.full : away < 500 ? crown.single : crown.least
      })
    },
    cast(on) { if (on !== casting) cast(on) },
    release() {
      distant.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return
        o.geometry.dispose()
        o.material.map?.dispose()
        if (o instanceof THREE.InstancedMesh) o.dispose()
      })
    },
  }
}
