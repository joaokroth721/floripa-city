import * as THREE from 'three'
import net from './map/malha.json'
import { CarsView, type Drawn, PeopleView, Sight } from './actors.ts'
import type { Walls } from './collision.ts'
import { Crowd, type Mover, type Scene } from './crowd.ts'
import { drive, exitSpot, type Parked, parkedCars, pushFromCars } from './drive.ts'
import { Bubbles } from './bubbles.ts'
import type { Edge } from './network.ts'
import type { Place } from './places/index.ts'
import { slope } from './relief.ts'
import { DUSK } from './routines.ts'
import type { Source } from './spots.ts'
import { corner, SIZE } from './tiles.ts'
import { Traffic } from './traffic.ts'
import type { Point } from './types.ts'

/** Pedestres, trânsito e o carro de quem joga. */
export class Life {
  readonly group = new THREE.Group()
  readonly crowd: Crowd
  readonly traffic: Traffic
  readonly parked: Parked[]
  driving: Parked | null = null
  /** Hora do dia, de 0 a 24, e força da chuva: mudam o que as pessoas fazem e quantas há na rua. */
  hour = DUSK
  rain = 0
  private scene: Scene = {}
  private bubbles = new Bubbles()
  private walls: Walls
  private people: PeopleView
  /** Listas fixas, para não montar outras a cada passo: todos os carros e quem o trânsito precisa respeitar. */
  readonly vehicles: Mover[]
  private me = { x: 0, y: 0 }
  private afoot: { x: number; y: number }[]
  private cars: CarsView
  /** O que a câmera vê neste quadro. */
  readonly sight = new Sight()

  constructor(walls: Walls, start: Point, light: boolean, still: Drawn[] = [], parking = walls, places: Place[] = []) {
    this.walls = walls
    this.crowd = new Crowd(net.paths as Edge[], walls, light ? 38 : 70, ...start, { roads: net.roads as Edge[], places })
    this.traffic = new Traffic(net.roads as Edge[], light ? 16 : 26, ...start)
    this.parked = parkedCars(net.roads as Edge[], parking, start, light ? 10 : 16)
    this.vehicles = [...this.traffic.cars, ...this.parked]
    this.afoot = [...this.crowd.people, this.me]
    this.people = new PeopleView(this.crowd.people, !light)
    this.cars = new CarsView([...this.traffic.cars, ...this.parked], still, !light)
    this.group.add(this.people.group, this.cars.group)
  }

  /** Carro estacionado ao alcance da mão. */
  nearby(x: number, y: number): Parked | null {
    let best = 3.2, found: Parked | null = null
    for (const c of this.parked) {
      const d = Math.hypot(c.x - x, c.y - y)
      if (d < best) [best, found] = [d, c]
    }
    return found
  }

  enter(x: number, y: number) { return (this.driving = this.nearby(x, y)) }

  /** Desce do carro; devolve onde a pessoa fica, ou null se não couber ou ainda estiver rápido. */
  leave(): Point | null {
    const car = this.driving
    if (!car || Math.abs(car.speed) > 3) return null
    const spot = exitSpot(car, this.walls)
    if (spot) {
      car.speed = 0
      this.driving = null
    }
    return spot
  }

  drive(dt: number, gas: number, wheel: number) {
    const car = this.driving!, [east, north] = slope(car.x, car.y)
    drive(car, gas, wheel, dt, this.walls, [...this.traffic.cars, ...this.parked.filter((c) => c !== car)], east * Math.sin(car.heading) + north * Math.cos(car.heading))
    return car
  }

  /** Empurrão que impede quem está a pé de atravessar carros. */
  push(x: number, y: number): Point { return pushFromCars(x, y, 0.35, this.vehicles) }

  /** aloft: quem joga está em cima da ponte, fora do caminho dos carros. */
  update(dt: number, x: number, y: number, aloft = false) {
    // Dirigindo, quem joga ocupa o lugar do próprio carro.
    this.me.x = aloft ? Infinity : x
    this.me.y = y
    this.traffic.update(dt, x, y, this.afoot)
    const { scene } = this
    scene.hour = this.hour
    scene.rain = this.rain
    scene.mine = this.driving
    scene.absent = aloft || !!this.driving
    this.crowd.update(dt, x, y, this.vehicles, scene)
  }

  /** Um quadrado da cidade entrou (com os bancos dele) ou, com null, saiu: dali vêm os lugares de sentar, esperar e comprar. */
  settle(key: string, source: Source | null) {
    if (!source) return this.crowd.forget(key)
    const [west, south] = corner(key)
    this.crowd.feed(key, source, (x, y) => x >= west && x < west + SIZE && y >= south && y < south + SIZE)
  }

  /** Só desenha; roda uma vez por quadro. */
  draw(camera: THREE.PerspectiveCamera) {
    this.sight.aim(camera)
    this.people.update(this.crowd.people, this.sight)
    this.cars.update(this.sight)
    this.bubbles.update(this.crowd.voices, camera)
  }
}
