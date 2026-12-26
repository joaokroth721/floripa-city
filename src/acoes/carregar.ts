import * as THREE from 'three'
import { desenho, type ModeloCoisa, tamanho } from '../coisas.ts'
import type { Thing } from '../collision.ts'
import type { Coisa } from '../missoes/personagens.ts'
import { ground } from '../relief.ts'
import type { Point } from '../types.ts'
import type { Buttons } from '../input.ts'
import type { Maker } from './index.ts'

/** Onde a coisa fica nos braços: altura do fundo dela e distância até o meio do corpo. */
const HOLD = { up: 0.92, out: 0.4 }

/** Correndo, em m/s: a carga frágil não aguenta. */
const RUSH = 4
/** De mãos ocupadas não se corre nem se pula; com carga frágil dá, e é aí que ela entorta. */
const FULL: Buttons = { run: null, jump: null }
/** Quanto a carga entorta a cada descuido, em radianos. */
const TILT = 0.13

/** Roda clara no chão, em volta do que se procura: some para a borda. */
function halo() {
  const shape = new THREE.CircleGeometry(0.42, 24).rotateX(-Math.PI / 2), count = shape.getAttribute('position').count
  shape.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: count }, (_, i) => i ? [0, 0, 0] : [1, 0.86, 0.45]).flat(), 3))
  return new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }))
}

/** As coisas das missões, no lugar delas, no chão para achar ou nas mãos. Com as mãos ocupadas só se anda, e só se faz o que a missão espera. */
export const carrying: Maker = ({ player, input, life, mission, walls, scene, toast }, { machine, interactions }) => {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true }), shapes = new Map<ModeloCoisa, THREE.BufferGeometry>()
  // O que nenhuma missão carrega, como um armário, fica sempre no seu lugar.
  const lost = new Set(mission.runs.flatMap((r) => r.roteiro.passos.flatMap((p) => p.acha ? [p.com] : [])))
  const fixed = mission.contacts.filter((c): c is Coisa => 'modelo' in c && !!c.modelo && !mission.loads.some(([what]) => what === c))
  const all = () => [...mission.loads, ...fixed.map((c) => [c, lost.has(c.id) && !mission.finds.includes(c) ? undefined : c] as const)], glow: THREE.Mesh<THREE.BufferGeometry, THREE.Material>[] = []
  let clock = 0
  const shape = (modelo: ModeloCoisa) => {
    if (!shapes.has(modelo)) shapes.set(modelo, desenho(modelo))
    return shapes.get(modelo)!
  }
  const views = all().map(([what]) => {
    const mesh = new THREE.Mesh(shape(what.modelo!), material)
    mesh.castShadow = mesh.receiveShadow = true
    mesh.visible = false
    mesh.name = what.id
    if (lost.has(what.id)) {
      glow.push(halo())
      mesh.add(glow.at(-1)!)
      glow.at(-1)!.position.y = 0.02
    }
    scene.add(mesh)
    return { mesh, where: undefined as Coisa | null | undefined, bodies: new Map<Coisa, Thing>() }
  })

  const place = () => all().forEach(([what, where], i) => {
    const view = views[i], { mesh, bodies } = view
    if (what.aberto) mesh.geometry = shape(mission.opened(what) ? what.aberto : what.modelo!)
    if (where === null) mesh.rotation.z = TILT * (mission.slips ?? 0)
    if (where === view.where) return
    view.where = where
    mesh.visible = where !== undefined
    for (const [at, body] of bodies) body.on = at === where
    if (where === undefined) return
    if (!where) {
      player.body.add(mesh)
      mesh.position.set(0, HOLD.up, -HOLD.out)
      mesh.rotation.y = 0
      return
    }
    const { at: [x, y], facing, alto = 0 } = where, [w, d, h] = tamanho(what.modelo!)
    scene.add(mesh)
    mesh.position.set(x, ground(x, y) + 0.09 + alto, -y)
    mesh.rotation.set(0, -facing, 0)
    if (bodies.has(where) || lost.has(what.id)) return
    const sin = Math.sin(facing), cos = Math.cos(facing)
    bodies.set(where, walls.thing([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]): Point => [x + (cos * a * w + sin * b * d) / 2, y + (cos * b * d - sin * a * w) / 2]), alto + h))
  })
  const sync = () => {
    place()
    const { hands } = mission
    player.pose = hands ? 'carregando' : null
    if (hands && mission.slips !== null && machine.is('a pé')) input.walk()
    if (hands ? machine.is('a pé') : machine.is('carregando')) machine.change(hands ? 'carregando' : 'a pé')
  }
  mission.listen(sync)

  return {
    states: [{
      name: 'carregando', to: ['a pé'],
      controls: true, visible: true, afoot: true, girth: 0.5,
      get buttons(): Buttons { return mission.slips === null ? FULL : machine.get('a pé')!.buttons },
      camera: () => ({ eye: 1.55, full: 5.2 }),
      step(dt, intent) {
        const fragile = mission.slips !== null
        machine.get('a pé')!.step(dt, fragile ? intent : { ...intent, run: false, jump: false })
        if (!fragile || !(player.speed > RUSH || intent.jump || (player.speed > 1 && life.crowd.bumped(player.heading)))) return
        const spoiled = mission.slip()
        if (spoiled) toast(spoiled, 6)
      },
      offers: () => interactions.around(player, true),
    }],
    update(dt) {
      sync()
      clock += dt
      for (const { material } of glow) material.opacity = 0.7 + 0.25 * Math.sin(clock * 2.4)
    },
  }
}
