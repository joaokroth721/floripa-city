import * as THREE from 'three'
import { Body, type Room } from './bodies.ts'
import { hash } from './buildings.ts'
import type { Thing as Solidity, Walls } from './collision.ts'
import type { Mover } from './crowd.ts'
import { lean } from './drape.ts'
import { pushFromCars } from './drive.ts'
import { type Lamp, paintMaterial } from './glow.ts'
import { ficha, type ObjetoId } from './objetos/catalogo.ts'
import type { Finish, Objeto, Shape, Sound } from './objetos/ficha.ts'
import { lettering, letteringBytes } from './objetos/letreiro.ts'
import { painted } from './objetos/modelos.ts'
import { height, slope } from './relief.ts'
import { keep, once } from './shared.ts'
import { Contact, contactMaterial, span } from './solid.ts'
import type { Bench } from './spots.ts'
import type { Point } from './types.ts'

/** Uma peça na rua. m: onde está desenhada; rest: o lugar dela; solid: o corpo de quem pode tombar; names: o que está escrito nela. */
export interface Item {
  patch: Patch; id: string; kind: Objeto; x: number; y: number; angle: number
  m: THREE.Matrix4; rest: THREE.Matrix4; tint: number; names?: string[]; lot: Lot; solid: Solidity | null; body: Body | null; shadow: number
}

const circle = (x: number, y: number, r: number): Point[] => Array.from({ length: 8 }, (_, i): Point => [x + Math.cos(i * Math.PI / 4) * r, y + Math.sin(i * Math.PI / 4) * r])
const oblong = (x: number, y: number, dir: Point, w: number, d: number): Point[] => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]): Point =>
  [x + (dir[0] * w * i - dir[1] * d * j) / 2, y + (dir[1] * w * i + dir[0] * d * j) / 2])

/** Corpos de um objeto posto em (x, y), virado para dir. */
export function bodiesOf({ bodies, size: [w, d], tall }: Objeto, x: number, y: number, dir: Point): { ring: Point[]; top: number; opaque: boolean }[] {
  const all: Shape[] = bodies ?? [w > d ? { w, d, top: tall } : { r: w / 2, top: tall }]
  return all.map(({ at: [i, j] = [0, 0], r, w = 1, d = 1, top = Infinity, opaque = false }) => {
    const cx = x + dir[0] * i - dir[1] * j, cy = y + dir[1] * i + dir[0] * j
    return { ring: r ? circle(cx, cy, r) : oblong(cx, cy, dir, w, d), top, opaque }
  })
}

const material: Record<Exclude<Finish, 'letreiro'>, () => THREE.Material> = {
  pintura: () => once('pintura', paintMaterial),
  casca: () => once('casca', () => new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })),
  folhas: () => once('folhas', () => new THREE.MeshLambertMaterial({ vertexColors: true, name: 'folhas' })),
}
/** As formas de um objeto, feitas uma vez para a cidade toda. */
const shapes = (id: string, { model, simple }: Objeto, look: number, plain: boolean) => once(`objeto ${id} ${look} ${plain}`, () => {
  const from = plain ? simple! : model
  return Object.entries(typeof from === 'function' ? { pintura: painted(from) } : from)
    .map(([finish, make]) => ({ finish: finish as Finish, geometry: keep(make(look)) }))
})

/**
 * As peças iguais de um pedaço da cidade: um desenho para as de perto, outro para a versão simples das de longe.
 * O que muda com a distância é só quantas entram em cada um.
 */
class Lot {
  items: Item[] = []
  /** Alguma peça se mexeu, ou o lote ainda não foi arrumado. */
  stale = true
  private near: THREE.InstancedMesh[] = []
  private away: THREE.InstancedMesh[] = []
  private readonly sphere = new THREE.Sphere()
  private radius = 0

  readonly id: string
  readonly kind: Objeto
  private look: number

  constructor(id: string, kind: Objeto, look: number) {
    this.id = id
    this.kind = kind
    this.look = look
  }

  build(group: THREE.Group, letters: THREE.Material | null) {
    const { id, kind, look, items, sphere } = this
    const make = (plain: boolean) => shapes(id, kind, look, plain).map(({ finish, geometry }) => {
      const written = finish === 'letreiro', shape = written ? geometry.clone() : geometry
      if (written) {
        delete shape.userData.shared
        shape.setAttribute('aName', new THREE.InstancedBufferAttribute(new Float32Array(items.length * 2), 2))
      }
      const mesh = new THREE.InstancedMesh(shape, written ? letters! : material[finish as 'pintura'](), items.length)
      if (finish === 'folhas') mesh.setColorAt(0, new THREE.Color())
      mesh.castShadow = !plain && !written
      mesh.receiveShadow = true
      mesh.boundingSphere = sphere
      mesh.userData.object = id
      group.add(mesh)
      return mesh
    })
    this.near = make(false)
    if (kind.simple) this.away = make(true)
    const [w, d, h] = kind.size, spot = new THREE.Vector3()
    const box = new THREE.Box3().setFromPoints(items.map(({ m }) => spot.setFromMatrixPosition(m).clone()))
    box.getBoundingSphere(sphere)
    // Cobre a peça inteira, com folga para copas e braços; as de linha podem ter um vão esticado.
    sphere.radius += Math.hypot(w, d, h) * 1.3 + (kind.step === 0 ? 30 : 4)
    this.radius = sphere.radius
    this.arrange(null, 1)
  }

  /** Peça solta pode ir longe do lugar dela. */
  loosen() { this.sphere.radius = this.radius + 30 }

  /** Reparte as peças entre perto e longe de quem vê; sem ninguém vendo, todas ficam completas. */
  arrange(eye: THREE.Vector3 | null, reach: number) {
    const { kind, near, away, items, sphere } = this
    this.stale = false
    const swap = away.length ? (kind.swap ?? Infinity) * reach : Infinity, far = (kind.far ?? Infinity) * reach
    let n = 0, k = 0
    if (!eye || sphere.center.distanceTo(eye) - sphere.radius < far) for (const item of items) {
      const e = item.m.elements, d = eye ? Math.hypot(e[12] - eye.x, e[13] - eye.y, e[14] - eye.z) : 0
      if (d < swap) put(near, n++, item)
      else if (d < far) put(away, k++, item)
    }
    show(near, n)
    show(away, k)
  }
}
const tint = new THREE.Color()
function put(meshes: THREE.InstancedMesh[], n: number, item: Item) {
  for (const mesh of meshes) {
    mesh.setMatrixAt(n, item.m)
    if (mesh.instanceColor) mesh.setColorAt(n, tint.set(item.tint))
    const names = mesh.geometry.getAttribute('aName') as THREE.InstancedBufferAttribute | undefined
    names?.setXY(n, ...item.patch.rows(item.names))
  }
}
function show(meshes: THREE.InstancedMesh[], n: number) {
  for (const mesh of meshes) {
    mesh.count = n
    mesh.visible = n > 0
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    const names = mesh.geometry.getAttribute('aName')
    if (names) names.needsUpdate = true
  }
}

/** Mobiliário de um pedaço da cidade: primeiro se juntam as peças, depois build cria tudo de uma vez. */
export class Patch {
  /** Formas para as paredes: contorno e altura do topo. opaque: tapa também a câmera. */
  readonly fixed: { ring: Point[]; top: number; opaque?: boolean }[] = []
  /** Tudo o que veio do catálogo e, em items, só o que pode tombar. */
  readonly things: Item[] = []
  readonly items: Item[] = []
  readonly group = new THREE.Group()
  readonly lots = new Map<string, Lot>()
  shadows?: THREE.InstancedMesh
  /** Luminárias que não são de nenhum objeto: terminais, trapiche, o vão do Mercado. */
  readonly lights: Lamp[] = []
  /** Nomes escritos nas placas deste pedaço. */
  readonly names: string[] = []
  private letters: THREE.MeshLambertMaterial | null = null

  /** Luz presa a uma cobertura ou parede; z: altura sobre o chão. */
  light(x: number, y: number, z: number, reach: number, power = 1, hidden = false) { this.lights.push({ x, y, z: height(x, y) + z, reach, power, hidden }) }

  /** Tronco, coluna ou poste que não sai do lugar, desenhado por outra parte do jogo. */
  post(x: number, y: number, r: number, top = Infinity) { this.fixed.push({ ring: circle(x, y, r), top }) }

  /** Caixa que não sai do lugar, desenhada por outra parte do jogo; w segue dir. */
  block(x: number, y: number, dir: Point, w: number, d: number, top = Infinity) { this.fixed.push({ ring: oblong(x, y, dir, w, d), top }) }

  /** Põe um objeto do catálogo com a frente virada para dir. names: o que vai escrito nele. */
  stand(id: ObjetoId | (string & {}), x: number, y: number, dir: Point = [1, 0], names?: string[]) {
    const luck = hash([x, y]), { kind, lot } = this.lot(id, luck), { wide = 1, tall = 1, turn = 0, tint = 0xffffff } = kind.vary?.(luck) ?? {}
    const angle = Math.atan2(dir[1], dir[0]), m = new THREE.Matrix4().makeRotationY(angle + turn)
    m.scale(new THREE.Vector3(wide, tall, wide))
    lean(m, ...slope(x, y)).setPosition(x, height(x, y), -y)
    this.add(lot, x, y, angle, m, tint, names)
    if (kind.speed === undefined) this.fixed.push(...bodiesOf(kind, x, y, dir))
  }

  /** Põe um objeto de linha (mureta, grade, fio) de a até b, acompanhando o terreno. */
  line(id: ObjetoId | (string & {}), a: Point, b: Point) {
    const { kind, lot } = this.lot(id, hash(a)), length = span(a, b), { step, size, tall } = kind
    if (length < 0.05) return
    const n = step ? Math.max(1, Math.round(length / step)) : 1, unit = step || 1, dir: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length]
    const at = (k: number): Point => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]
    for (let k = 0; k < n; k++) {
      const p = at(k), q = at(k + 1), x = (p[0] + q[0]) / 2, y = (p[1] + q[1]) / 2, z0 = height(...p), z1 = height(...q)
      const angle = Math.atan2(dir[1], dir[0]), m = new THREE.Matrix4().makeRotationY(angle).scale(new THREE.Vector3(length / n / unit, 1, 1))
      m.elements[1] = (z1 - z0) / unit
      this.add(lot, x, y, angle, m.setPosition(x, (z0 + z1) / 2, -y), 0xffffff)
    }
    if (!kind.bodies) this.fixed.push({ ring: oblong((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, dir, length + 0.1, size[1]), top: tall })
  }

  private lot(id: string, luck: number): { kind: Objeto; lot: Lot } {
    const kind = ficha(id)
    if (!kind) throw new Error(`Não há objeto "${id}" em src/objetos/catalogo.ts`)
    const look = kind.pick?.(luck) ?? luck % (kind.looks ?? 1), key = `${id} ${look}`
    let lot = this.lots.get(key)
    if (!lot) this.lots.set(key, lot = new Lot(id, kind, look))
    return { kind, lot }
  }

  private add(lot: Lot, x: number, y: number, angle: number, m: THREE.Matrix4, tint: number, names?: string[]) {
    const { id, kind } = lot, item: Item = { patch: this, id, kind, x, y, angle, m, rest: m.clone(), tint, names, lot, solid: null, body: null, shadow: -1 }
    for (const name of names ?? []) if (!this.names.includes(name)) this.names.push(name)
    lot.items.push(item)
    this.things.push(item)
    if (kind.speed !== undefined) this.items.push(item)
  }

  /** Linhas dos nomes de uma peça na textura. */
  rows(names: string[] = []): [number, number] {
    const [a, b] = names.map((n) => this.names.indexOf(n))
    return [a ?? 0, b ?? a ?? 0]
  }

  /** Cria as malhas e entrega as formas às paredes. */
  build(walls: Walls) {
    for (const { ring, top, opaque } of this.fixed) if (opaque) walls.solid([[ring]]); else walls.thing(ring, top)
    if (this.names.length) this.letters = lettering(this.names)
    for (const lot of this.lots.values()) lot.build(this.group, this.letters)
    for (const item of this.items) {
      const [{ ring, top }] = bodiesOf(item.kind, item.x, item.y, [Math.cos(item.angle), Math.sin(item.angle)])
      item.solid = walls.thing(ring, top)
    }
    const shaded = this.things.filter((item) => item.kind.shade)
    if (!shaded.length) return
    this.shadows = new THREE.InstancedMesh(once('sombra de peça', () => { const spot = new Contact(); spot.spot(0, 0, 1, 0.5); return keep(spot.geometry()) }), once('contato', contactMaterial), shaded.length)
    this.shadows.renderOrder = 1
    this.shadows.userData.object = 'sombras'
    shaded.forEach((item, i) => { item.shadow = i; this.shade(item) })
    this.shadows.computeBoundingSphere()
    this.group.add(this.shadows)
  }

  /** Reparte as peças entre a versão completa, a simples e nenhuma, para quem vê de eye. all: também os lotes em que nada mudou. */
  arrange(eye: THREE.Vector3, reach: number, all = true) {
    for (const lot of this.lots.values()) if (all || lot.stale) lot.arrange(eye, reach)
  }

  /** Desenha a sombra no chão, ou tira a de quem tombou. */
  shade({ x, y, kind: { shade = 0 }, body, shadow }: Item) {
    if (shadow < 0) return
    const m = new THREE.Matrix4()
    this.shadows!.setMatrixAt(shadow, body ? m.makeScale(0, 0, 0) : lean(m.makeScale(shade, 1, shade), ...slope(x, y)).setPosition(x, height(x, y), -y))
    this.shadows!.instanceMatrix.needsUpdate = true
  }

  /** Põe a peça de volta no lugar. */
  home(item: Item) {
    item.body = null
    item.solid!.on = true
    item.m.copy(item.rest)
    item.lot.stale = true
    this.shade(item)
  }

  /** Memória da textura das placas, em bytes. */
  get lettersBytes() { return letteringBytes(this.names.length) }

  /** Devolve a textura dos nomes; as malhas saem com o grupo. */
  dispose() {
    this.letters?.map?.dispose()
    this.letters?.dispose()
  }
}

/** Bancos entre as peças, para quem quiser sentar; um banco derrubado deixa de servir. */
export const benches = (items: Item[]): Bench[] => items.flatMap((item): Bench[] => {
  const { kind: { seat, size }, x, y, angle } = item
  return seat ? [{ x, y, facing: seat.front > 0 ? -angle : Math.PI - angle, width: size[0], tall: seat.high, on: () => !item.body }] : []
})

/** Tudo o que há na rua além de prédios: o que só segura e o que tomba quando leva uma batida. O próprio Street guarda as peças que não saem de cena. */
export class Street extends Patch {
  private patches: Patch[] = [this]
  private loose: Item[] = []
  private room!: Room
  private seen = new THREE.Vector3(NaN, 0, 0)
  private reach = 1
  /** Material da última peça que bateu em alguma coisa, para o som. */
  sound: Sound = 'pedra'
  /** Avisa onde alguma peça acaba de tombar. */
  struck: (x: number, y: number) => void = () => {}
  private all: Item[] | null = null

  /** Peças de todos os pedaços presentes. */
  get present(): Item[] { return this.all ??= this.patches.flatMap((p) => p.items) }

  /** Luminárias dos pedaços presentes: as presas e as dos objetos que estão de pé; as derrubadas ficam de fora. */
  lamps(): Lamp[] {
    const out = this.patches.flatMap((p) => p.lights)
    for (const patch of this.patches) for (const { kind: { light }, body, x, y, angle } of patch.things) if (light && !body)
      out.push({ x: x + Math.cos(angle) * light.out, y: y + Math.sin(angle) * light.out, z: height(x, y) + light.z, reach: light.reach, power: light.power })
    return out
  }
  /** Quantas peças estão soltas: muda quando um poste cai. */
  get fallen() { return this.loose.length }

  /** ground: altura do chão, para o que cai. */
  settle(walls: Walls, ground: Room['ground']) {
    this.room = { ground, clear: (x, y, r) => walls.move(x, y, 0, 0, r, 9) }
    this.build(walls)
    this.all = null
  }

  open(patch: Patch) {
    this.patches.push(patch)
    for (const lot of patch.lots.values()) lot.stale = true
    this.all = null
  }

  close(patch: Patch) {
    this.patches = this.patches.filter((p) => p !== patch)
    this.loose = this.loose.filter((item) => item.patch !== patch)
    this.all = null
  }

  /** Escolhe o que aparece completo, simples ou nem aparece. Só refaz a conta quando a câmera sai do lugar ou uma peça se mexe. */
  view(eye: THREE.Vector3, reach: number) {
    const moved = !(this.seen.distanceTo(eye) < 3) || reach !== this.reach
    if (moved) {
      this.seen.copy(eye)
      this.reach = reach
    }
    for (const patch of this.patches) patch.arrange(this.seen, reach, moved)
  }

  /** Solta a peça com um golpe na direção (dx, dy), na altura do para-choque. */
  private release(item: Item, dx: number, dy: number, speed: number) {
    const { kind, x, y, angle } = item, body = item.body = new Body(x, y, this.room.ground(x, y), angle, kind.size)
    item.solid!.on = false
    // Alto demais para sair voando inteiro: o golpe embaixo faz o poste cair sobre o carro.
    const force = speed * (kind.size[2] > 2 ? 0.45 : 0.85)
    body.push([dx * force, dy * force, speed * 0.16], [-dx * kind.size[0] / 2, -dy * kind.size[1] / 2, Math.min(0.45 - kind.size[2] / 2, kind.size[2] * 0.12)])
    this.sound = kind.sound ?? 'pedra'
    this.loose.push(item)
    item.lot.loosen()
    this.struck(x, y)
    item.patch.shade(item)
  }

  /** Antes de o carro andar: arranca o que ele vai acertar com força. Devolve a força da batida. */
  strike(car: Mover, dt: number): number {
    const speed = Math.abs(car.speed), way = Math.sign(car.speed), sin = Math.sin(car.heading), cos = Math.cos(car.heading)
    let hit = 0
    // De cima de um viaduto não se arranca o poste que está embaixo.
    if (car.tilt !== undefined && car.z - height(car.x, car.y) > 1) return 0
    for (const item of this.present) {
      if (item.body || speed < item.kind.speed!) continue
      const dx = item.x - car.x, dy = item.y - car.y
      if (Math.abs(dx) + Math.abs(dy) > car.length + 3) continue
      const ahead = (dx * sin + dy * cos) * way, side = dx * cos - dy * sin, half = Math.max(item.kind.size[0], item.kind.size[1]) / 2
      if (ahead < 0 || ahead > car.length / 2 + 0.15 + half + speed * dt || Math.abs(side) > (car.width ?? 1.8) / 2 + 0.05 + half) continue
      // De raspão, sai também para o lado.
      const out = Math.max(-1, Math.min(1, side / 1.2)) * 0.6, l = Math.hypot(1, out)
      this.release(item, (sin * way + cos * out) / l, (cos * way - sin * out) / l, speed)
      // O pesado quase não sente.
      car.speed *= (item.kind.slow ?? 1) ** (1 / (car.mass ?? 1))
      hit = Math.max(hit, speed)
    }
    return hit
  }

  /** Quem corre derruba as lixeiras. */
  bump(x: number, y: number, heading: number, speed: number): boolean {
    if (speed < 4) return false
    let hit = false
    for (const item of this.present) {
      if (item.body || !item.kind.run) continue
      const dx = item.x - x, dy = item.y - y, d = Math.hypot(dx, dy)
      if (d > 0.75 || dx * Math.sin(heading) + dy * Math.cos(heading) <= 0) continue
      this.release(item, dx / d, dy / d, speed * 0.55)
      hit = true
    }
    return hit
  }

  /** Move o que está solto; me: quem joga, a pé (null no carro). Devolve a batida mais forte no chão. */
  update(dt: number, me: Point | null, cars: Mover[]): number {
    let loud = 0
    for (const { body, m, lot, kind } of this.loose) {
      const b = body!, [x, y] = b.p
      if (me) {
        const dx = x - me[0], dy = y - me[1], d = Math.hypot(dx, dy) || 1, into = 0.35 + b.r + 0.1 - d
        if (into > 0) b.push([(dx / d) * Math.min(0.5, into * 3), (dy / d) * Math.min(0.5, into * 3), 0], [0, 0, -0.05])
      }
      for (const car of cars) {
        if (Math.abs(car.x - x) + Math.abs(car.y - y) > 8 || b.p[2] - this.room.ground(x, y) > 1.6) continue
        const [px, py] = pushFromCars(x, y, b.r, [car]), out = Math.hypot(px, py)
        if (out < 1e-4) continue
        const nx = px / out, ny = py / out, vx = Math.sin(car.heading) * car.speed, vy = Math.cos(car.heading) * car.speed
        const close = (vx - b.v[0]) * nx + (vy - b.v[1]) * ny
        b.p[0] += px
        b.p[1] += py
        if (close > 0) b.push([nx * close * 1.1, ny * close * 1.1, close * 0.12], [0, 0, -0.1])
      }
      if (b.asleep) continue
      b.step(dt, this.room)
      if (b.bump > loud) {
        loud = b.bump
        this.sound = kind.sound ?? 'pedra'
      }
      // O desenho nasce com a base em zero; o corpo gira em volta do centro.
      const base = b.turn([0, 0, -kind.size[2] / 2])
      m.copy(place(b.p[0] + base[0], b.p[1] + base[1], b.p[2] + base[2], b.q))
      lot.stale = true
    }
    return loud
  }

  reset() {
    for (const item of this.loose) item.patch.home(item)
    this.loose = []
  }
}

const spare = { m: new THREE.Matrix4(), p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3(1, 1, 1) }
/** Do mapa (norte = y, altura = z) para a cena (altura = y, norte = -z). */
const place = (x: number, y: number, z: number, q: number[]) =>
  spare.m.compose(spare.p.set(x, z, -y), spare.q.set(q[0], q[2], -q[1], q[3]), spare.s)
