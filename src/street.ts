import * as THREE from 'three'
import { Body, type Room } from './bodies.ts'
import type { Thing as Solidity, Walls } from './collision.ts'
import type { Mover } from './crowd.ts'
import { pushFromCars } from './drive.ts'
import { type Lamp, paintMaterial } from './glow.ts'
import { keep, once } from './shared.ts'
import { Contact, contactMaterial, Solid } from './solid.ts'
import { lean } from './drape.ts'
import { height, slope } from './relief.ts'
import type { Bench } from './spots.ts'
import type { Point } from './types.ts'

/**
 * Mobiliário que se solta: tamanho (na direção da peça, profundidade, altura até onde bate),
 * velocidade que o carro precisa para arrancar, quanto o carro perde e raio da sombra no chão.
 * run: correndo, também se derruba a pé. seat: dá para sentar; altura do assento e para que lado da peça ele olha.
 */
interface Kind { size: [number, number, number]; tall: number; speed: number; slow: number; shade: number; run?: boolean; seat?: { high: number; front: 1 | -1 }
  /** Luminária: altura, quanto avança na direção da peça e alcance da luz no chão. */
  light?: { z: number; out: number; reach: number } }
const KINDS = {
  poste: { size: [0.34, 0.34, 3.7], tall: 3.7, speed: 7, slow: 0.62, shade: 0.5, light: { z: 3.45, out: 0, reach: 17 } },
  posteRua: { size: [0.3, 0.3, 7.6], tall: 7.6, speed: 9, slow: 0.5, shade: 0.45, light: { z: 7.3, out: 2, reach: 23 } },
  posteOrla: { size: [0.34, 0.34, 8], tall: 8, speed: 9, slow: 0.5, shade: 0.5, light: { z: 7.8, out: 0, reach: 22 } },
  banco: { size: [1.75, 0.6, 0.86], tall: 0.47, speed: 3, slow: 0.75, shade: 1.1, seat: { high: 0.47, front: -1 } },
  bancoOrla: { size: [1.8, 0.6, 0.95], tall: 0.5, speed: 3, slow: 0.75, shade: 1, seat: { high: 0.5, front: 1 } },
  vaso: { size: [1.1, 1.1, 0.85], tall: 1.2, speed: 4, slow: 0.55, shade: 0.95 },
  lixeira: { size: [0.5, 0.5, 0.92], tall: 0.92, speed: 1, slow: 0.95, shade: 0.5, run: true },
} satisfies Record<string, Kind>
export type KindName = keyof typeof KINDS

interface Group { kind: Kind; draw: (s: Solid) => void; at: [number, number, number][] }
interface Item { patch: Patch; kind: Kind; x: number; y: number; angle: number; solid: Solidity | null; body: Body | null; mesh: THREE.InstancedMesh; at: number; shadow: number }

const circle = (x: number, y: number, r: number): Point[] => Array.from({ length: 8 }, (_, i): Point => [x + Math.cos(i * Math.PI / 4) * r, y + Math.sin(i * Math.PI / 4) * r])

/** Mobiliário de um pedaço da cidade: primeiro se juntam as peças, depois build cria tudo de uma vez. */
export class Patch {
  /** Formas para as paredes: contorno e altura do topo. */
  readonly fixed: { ring: Point[]; top: number }[] = []
  readonly items: Item[] = []
  readonly group = new THREE.Group()
  private groups = new Map<string, Group>()
  shadows?: THREE.InstancedMesh
  /** Luminárias que não saem do lugar: terminais, trapiche, o vão do Mercado. */
  readonly lights: Lamp[] = []

  /** Luz presa a uma cobertura ou parede; z: altura sobre o chão. */
  light(x: number, y: number, z: number, reach: number, power = 1, hidden = false) { this.lights.push({ x, y, z: height(x, y) + z, reach, power, hidden }) }

  /** Tronco, coluna ou poste que não sai do lugar. */
  post(x: number, y: number, r: number, top = Infinity) { this.fixed.push({ ring: circle(x, y, r), top }) }

  /** Caixa que não sai do lugar; w segue dir. */
  block(x: number, y: number, dir: Point, w: number, d: number, top = Infinity) {
    this.fixed.push({ top, ring: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]): Point =>
      [x + (dir[0] * w * i - dir[1] * d * j) / 2, y + (dir[1] * w * i + dir[0] * d * j) / 2]) })
  }

  /** Peça que se solta. draw desenha em volta da origem, virada para o leste; look separa variações do desenho. */
  stand(name: KindName, x: number, y: number, dir: Point, draw: (s: Solid) => void, look = 0) {
    const key = name + look, group: Group = this.groups.get(key) ?? { kind: KINDS[name], draw, at: [] }
    group.at.push([x, y, Math.atan2(dir[1], dir[0])])
    this.groups.set(key, group)
  }

  /** Cria as malhas e entrega as formas às paredes. */
  build(walls: Walls) {
    const material = once('pintura', paintMaterial)
    for (const { ring, top } of this.fixed) walls.thing(ring, top)
    for (const { kind, draw, at } of this.groups.values()) {
      const solid = new Solid()
      draw(solid)
      const mesh = new THREE.InstancedMesh(solid.geometry(), material, at.length)
      mesh.castShadow = mesh.receiveShadow = true
      this.group.add(mesh)
      at.forEach(([x, y, angle], i) => this.items.push({ patch: this, kind, x, y, angle, solid: null, body: null, mesh, at: i, shadow: this.items.length }))
    }
    if (!this.items.length) return
    this.shadows = new THREE.InstancedMesh(once('sombra de peça', () => { const spot = new Contact(); spot.spot(0, 0, 1, 0.5); return keep(spot.geometry()) }), once('contato', contactMaterial), this.items.length)
    this.shadows.renderOrder = 1
    this.shadows.frustumCulled = false
    this.group.add(this.shadows)
    for (const item of this.items) {
      const { x, y, angle, kind } = item, dir: Point = [Math.cos(angle), Math.sin(angle)], [w, d] = kind.size
      const ring = w > d ? [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]): Point => [x + (dir[0] * w * i - dir[1] * d * j) / 2, y + (dir[1] * w * i + dir[0] * d * j) / 2]) : circle(x, y, w / 2)
      item.solid = walls.thing(ring, kind.tall)
      this.home(item)
    }
    for (const mesh of this.group.children as THREE.InstancedMesh[]) mesh.computeBoundingSphere()
  }

  /** Põe a peça de volta no lugar. */
  home(item: Item) {
    const m = new THREE.Matrix4(), { x, y, angle, kind } = item
    item.body = null
    item.solid!.on = true
    item.mesh.setMatrixAt(item.at, lean(m.makeRotationY(angle), ...slope(x, y)).setPosition(x, height(x, y), -y))
    item.mesh.instanceMatrix.needsUpdate = true
    this.shadows!.setMatrixAt(item.shadow, lean(m.makeScale(kind.shade, 1, kind.shade), ...slope(x, y)).setPosition(x, height(x, y), -y))
    this.shadows!.instanceMatrix.needsUpdate = true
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
  /** Avisa onde alguma peça acaba de tombar. */
  struck: (x: number, y: number) => void = () => {}
  private all: Item[] | null = null

  /** Peças de todos os pedaços presentes. */
  get present(): Item[] { return this.all ??= this.patches.flatMap((p) => p.items) }

  /** Luminárias dos pedaços presentes; as derrubadas ficam de fora. */
  lamps(): Lamp[] {
    const out = this.patches.flatMap((p) => p.lights)
    for (const { kind: { light }, body, x, y, angle } of this.present) if (light && !body)
      out.push({ x: x + Math.cos(angle) * light.out, y: y + Math.sin(angle) * light.out, z: height(x, y) + light.z, reach: light.reach })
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
    this.all = null
  }

  close(patch: Patch) {
    this.patches = this.patches.filter((p) => p !== patch)
    this.loose = this.loose.filter((item) => item.patch !== patch)
    this.all = null
  }

  /** De longe a neblina já esconde as peças pequenas. */
  view(eye: THREE.Vector3, reach: number) {
    for (const patch of this.patches) for (const mesh of patch.group.children as THREE.InstancedMesh[]) {
      if (mesh === patch.shadows) continue
      if (!mesh.boundingSphere) mesh.computeBoundingSphere()
      const { center, radius } = mesh.boundingSphere!
      mesh.visible = center.distanceTo(eye) - radius < 260 * reach
    }
  }

  /** Solta a peça com um golpe na direção (dx, dy), na altura do para-choque. */
  private release(item: Item, dx: number, dy: number, speed: number) {
    const { kind, x, y, angle } = item, body = item.body = new Body(x, y, this.room.ground(x, y), angle, kind.size)
    item.solid!.on = false
    // Alto demais para sair voando inteiro: o golpe embaixo faz o poste cair sobre o carro.
    const force = speed * (kind.size[2] > 2 ? 0.45 : 0.85)
    body.push([dx * force, dy * force, speed * 0.16], [-dx * kind.size[0] / 2, -dy * kind.size[1] / 2, Math.min(0.45 - kind.size[2] / 2, kind.size[2] * 0.12)])
    this.loose.push(item)
    this.struck(x, y)
    item.patch.shadows!.setMatrixAt(item.shadow, new THREE.Matrix4().makeScale(0, 0, 0))
    item.patch.shadows!.instanceMatrix.needsUpdate = true
  }

  /** Antes de o carro andar: arranca o que ele vai acertar com força. Devolve a força da batida. */
  strike(car: Mover, dt: number): number {
    const speed = Math.abs(car.speed), way = Math.sign(car.speed), sin = Math.sin(car.heading), cos = Math.cos(car.heading)
    let hit = 0
    // De cima de um viaduto não se arranca o poste que está embaixo.
    if (car.tilt !== undefined && car.z - height(car.x, car.y) > 1) return 0
    for (const item of this.present) {
      if (item.body || speed < item.kind.speed) continue
      const dx = item.x - car.x, dy = item.y - car.y
      if (Math.abs(dx) + Math.abs(dy) > car.length + 3) continue
      const ahead = (dx * sin + dy * cos) * way, side = dx * cos - dy * sin, half = Math.max(item.kind.size[0], item.kind.size[1]) / 2
      if (ahead < 0 || ahead > car.length / 2 + 0.15 + half + speed * dt || Math.abs(side) > (car.width ?? 1.8) / 2 + 0.05 + half) continue
      // De raspão, sai também para o lado.
      const out = Math.max(-1, Math.min(1, side / 1.2)) * 0.6, l = Math.hypot(1, out)
      this.release(item, (sin * way + cos * out) / l, (cos * way - sin * out) / l, speed)
      // O pesado quase não sente.
      car.speed *= item.kind.slow ** (1 / (car.mass ?? 1))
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
    for (const { body, mesh, at, kind } of this.loose) {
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
      loud = Math.max(loud, b.bump)
      // O desenho nasce com a base em zero; o corpo gira em volta do centro.
      const base = b.turn([0, 0, -kind.size[2] / 2])
      mesh.setMatrixAt(at, place(b.p[0] + base[0], b.p[1] + base[1], b.p[2] + base[2], b.q))
      mesh.instanceMatrix.needsUpdate = true
      mesh.boundingSphere = null // recalculada só para a malha que mudou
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
