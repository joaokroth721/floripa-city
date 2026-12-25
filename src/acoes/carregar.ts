import * as THREE from 'three'
import { desenho, type ModeloCoisa, tamanho } from '../coisas.ts'
import type { Thing } from '../collision.ts'
import type { Coisa } from '../missoes/personagens.ts'
import { ground } from '../relief.ts'
import type { Point } from '../types.ts'
import type { Maker } from './index.ts'

/** Onde a coisa fica nos braços: altura do fundo dela e distância até o meio do corpo. */
const HOLD = { up: 0.92, out: 0.4 }

/** As coisas das missões, no lugar delas ou nas mãos. Com as mãos ocupadas só se anda, e só se faz o que a missão espera. */
export const carrying: Maker = ({ player, mission, walls, scene }, { machine, interactions }) => {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true }), shapes = new Map<ModeloCoisa, THREE.BufferGeometry>()
  // O que nenhuma missão carrega, como um armário, fica sempre no seu lugar.
  const fixed = mission.contacts.filter((c): c is Coisa => 'modelo' in c && !!c.modelo && !mission.loads.some(([what]) => what === c)).map((c): [Coisa, Coisa] => [c, c])
  const views = [...mission.loads, ...fixed].map(([what]) => {
    const modelo = what.modelo!
    if (!shapes.has(modelo)) shapes.set(modelo, desenho(modelo))
    const mesh = new THREE.Mesh(shapes.get(modelo), material)
    mesh.castShadow = mesh.receiveShadow = true
    mesh.name = what.id
    scene.add(mesh)
    return { mesh, where: undefined as Coisa | null | undefined, bodies: new Map<Coisa, Thing>() }
  })

  const place = () => [...mission.loads, ...fixed].forEach(([what, where], i) => {
    const view = views[i], { mesh, bodies } = view
    if (where === view.where) return
    view.where = where
    for (const [at, body] of bodies) body.on = at === where
    if (!where) {
      player.body.add(mesh)
      mesh.position.set(0, HOLD.up, -HOLD.out)
      mesh.rotation.y = 0
      return
    }
    const { at: [x, y], facing, alto = 0 } = where, [w, d, h] = tamanho(what.modelo!)
    scene.add(mesh)
    mesh.position.set(x, ground(x, y) + 0.09 + alto, -y)
    mesh.rotation.y = -facing
    if (bodies.has(where)) return
    const sin = Math.sin(facing), cos = Math.cos(facing)
    bodies.set(where, walls.thing([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]): Point => [x + (cos * a * w + sin * b * d) / 2, y + (cos * b * d - sin * a * w) / 2]), alto + h))
  })
  const sync = () => {
    place()
    const { hands } = mission
    player.pose = hands ? 'carregando' : null
    if (hands ? machine.is('a pé') : machine.is('carregando')) machine.change(hands ? 'carregando' : 'a pé')
  }
  mission.listen(sync)

  return {
    states: [{
      name: 'carregando', to: ['a pé'],
      controls: true, visible: true, afoot: true, girth: 0.5,
      buttons: { run: null, jump: null },
      camera: () => ({ eye: 1.55, full: 5.2 }),
      step: (dt, intent) => machine.get('a pé')!.step(dt, { ...intent, run: false, jump: false }),
      offers: () => interactions.around(player, true),
    }],
    update: sync,
  }
}
