import * as THREE from 'three'
import net from './map/malha.json'
import { CarsView, type Drawn, PeopleView, Sight } from './actors.ts'
import type { Walls } from './collision.ts'
import { Crowd, type Mover, type Person } from './crowd.ts'
import { drive, exitSpot, type Parked, parkedCars, pushFromCars } from './drive.ts'
import type { Edge } from './network.ts'
import { slope } from './relief.ts'
import { Traffic } from './traffic.ts'
import type { Point } from './types.ts'

/** Pedestres, trânsito e o carro de quem joga. */
export class Life {
  readonly group = new THREE.Group()
  readonly crowd: Crowd
  readonly traffic: Traffic
  readonly parked: Parked[]
  driving: Parked | null = null
  private walls: Walls
  private people: PeopleView
  /** Quem anda e quem só atende atrás de um balcão. */
  private drawn: Person[]
  /** Listas fixas, para não montar outras a cada passo: todos os carros e quem o trânsito precisa respeitar. */
  readonly vehicles: Mover[]
  private me = { x: 0, y: 0 }
  private afoot: { x: number; y: number }[]
  private cars: CarsView
  /** O que a câmera vê neste quadro. */
  readonly sight = new Sight()

  constructor(walls: Walls, start: Point, light: boolean, still: Drawn[] = [], parking = walls, inside: { paths: Edge[]; still: Pick<Person, 'x' | 'y' | 'heading' | 'look'>[] } = { paths: [], still: [] }) {
    this.walls = walls
    this.crowd = new Crowd([...net.paths as Edge[], ...inside.paths], walls, light ? 38 : 70, ...start)
    this.traffic = new Traffic(net.roads as Edge[], light ? 16 : 26, ...start)
    this.parked = parkedCars(net.roads as Edge[], parking, start, light ? 10 : 16)
    this.vehicles = [...this.traffic.cars, ...this.parked]
    this.afoot = [...this.crowd.people, this.me]
    this.people = new PeopleView(this.drawn = [...this.crowd.people, ...inside.still.map((p) => ({ ...p, speed: 0, phase: 0, size: 0.92 + (p.look % 5) * 0.03 }) as Person)], !light)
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
    this.crowd.update(dt, x, y, this.driving ? [...this.traffic.cars, this.driving] : this.traffic.cars)
  }

  /** Só desenha; roda uma vez por quadro. */
  draw(camera: THREE.PerspectiveCamera) {
    this.sight.aim(camera)
    this.people.update(this.drawn, this.sight)
    this.cars.update(this.sight)
  }
}
