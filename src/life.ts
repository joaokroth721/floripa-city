import * as THREE from 'three'
import net from './map/malha.json'
import { CarsView, type Drawn, PeopleView, Sight } from './actors.ts'
import type { Walls } from './collision.ts'
import { Crowd, type Mover, type Person } from './crowd.ts'
import { drive, exitSpot, type Parked, pushFromCars } from './drive.ts'
import { beside, type Edge } from './network.ts'
import { DetailedView, GENTE } from './pessoas/index.ts'
import { slope } from './relief.ts'
import { Traffic } from './traffic.ts'
import type { Point } from './types.ts'
import { Parking } from './vagas.ts'

/** Pedestres, trânsito e o carro de quem joga. */
export class Life {
  readonly group = new THREE.Group()
  readonly crowd: Crowd
  /** Pedestres detalhados, em teste: um de cada modelo, só na rua do começo do jogo. */
  readonly locals: Crowd
  readonly detailed: DetailedView
  private clock = 0
  readonly traffic: Traffic
  /** Carros parados que dá para dirigir, espalhados pela cidade. */
  readonly parking: Parking
  driving: Parked | null = null
  /** Quem joga sobre rodas: os pedestres saem da frente. Com a buzina, a velocidade daqui é maior e eles saem antes. */
  rolling: Mover | null = null
  private walls: Walls
  private people: PeopleView
  /** Quem anda e quem só atende atrás de um balcão. */
  private drawn: Person[]
  /** Listas fixas, para não montar outras a cada passo: todos os carros e quem o trânsito precisa respeitar. */
  readonly vehicles: Mover[]
  private me = { x: 0, y: 0, length: undefined as number | undefined }
  private afoot: { x: number; y: number }[]
  private cars: CarsView
  /** O que a câmera vê neste quadro. */
  readonly sight = new Sight()

  /** ready: a cidade em volta deste ponto já está montada; inside: caminhos e gente parada dentro dos lugares; street: linha da rua dos pedestres detalhados. */
  constructor(walls: Walls, start: Point, light: boolean, still: Drawn[], ready: (x: number, y: number) => boolean, inside: { paths: Edge[]; still: Pick<Person, 'x' | 'y' | 'heading' | 'look'>[] }, street: Point[]) {
    this.walls = walls
    this.crowd = new Crowd([...net.paths as Edge[], ...inside.paths], walls, light ? 38 : 70, ...start)
    this.locals = new Crowd(beside(net.paths as Edge[], street, 9), walls, GENTE.length, ...start)
    for (const p of this.locals.people) p.size = 0.97 + (p.size - 0.92) * 0.5
    this.detailed = new DetailedView(GENTE.length, light, (model, pace) => { this.locals.paces[model] = this.locals.people[model].pace = pace })
    this.traffic = new Traffic(net.roads as Edge[], light ? 16 : 26, ...start)
    this.vehicles = [...this.traffic.cars]
    this.afoot = [...this.crowd.people, ...this.locals.people, this.me]
    this.people = new PeopleView(this.drawn = [...this.crowd.people, ...inside.still.map((p) => ({ ...p, speed: 0, phase: 0, size: 0.92 + (p.look % 5) * 0.03 }) as Person)], !light)
    this.parking = new Parking(net.roads as Edge[], light, walls, ready, (car, entered) => {
      if (entered) {
        this.vehicles.push(car)
        this.cars.add(car)
      } else {
        this.vehicles.splice(this.vehicles.indexOf(car), 1)
        this.cars.remove(car)
      }
    })
    this.cars = new CarsView(this.traffic.cars, still, !light, this.parking.max)
    this.group.add(this.people.group, this.detailed.group, this.cars.group)
  }

  get parked() { return this.parking.cars }

  enter(car: Parked) {
    this.driving = this.parking.last = car
    car.moved = true
  }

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

  /** Um passo ao volante. hand: freio de mão; wet: chão molhado, de 0 a 1. Devolve a força da batida. */
  drive(dt: number, gas: number, wheel: number, hand = false, wet = 0): number {
    const car = this.driving!, [east, north] = slope(car.x, car.y)
    return drive(car, gas, wheel, dt, this.walls, this.vehicles.filter((c) => c !== car), east * Math.sin(car.heading) + north * Math.cos(car.heading), hand, wet)
  }

  /** Empurrão que impede quem está a pé de atravessar carros. */
  push(x: number, y: number): Point { return pushFromCars(x, y, 0.35, this.vehicles) }

  /** aloft: quem joga está em cima da ponte, fora do caminho dos carros. */
  update(dt: number, x: number, y: number, aloft = false) {
    // Dirigindo, quem joga ocupa o lugar do próprio carro.
    this.me.x = aloft ? Infinity : x
    this.me.y = y
    this.me.length = this.driving?.length
    this.traffic.update(dt, x, y, this.afoot, this.parked.filter((c) => c.moved && c !== this.driving))
    this.parking.update(dt, x, y, this.traffic.cars)
    const wheels = this.rolling ? [...this.traffic.cars, this.rolling] : this.traffic.cars
    this.clock += dt
    this.crowd.update(dt, x, y, wheels)
    this.locals.update(dt, x, y, wheels)
  }

  /** Só desenha; roda uma vez por quadro. */
  draw(camera: THREE.PerspectiveCamera) {
    this.sight.aim(camera)
    this.people.update(this.drawn, this.sight)
    this.detailed.update(this.locals.people, this.sight, this.clock)
    this.cars.update(this.sight)
  }
}
