import * as THREE from 'three'
import net from './map/malha.json'
import { CarsView, type Drawn, Sight } from './actors.ts'
import { GOLDEN } from './daylight.ts'
import type { Walls } from './collision.ts'
import { Crowd, type Mover, type Scene } from './crowd.ts'
import { drive, exitSpot, type Parked, pushFromCars } from './drive.ts'
import { Bubbles } from './bubbles.ts'
import type { Edge } from './network.ts'
import type { Place } from './places/index.ts'
import { cast, type Figure } from './pessoas/elenco.ts'
import { PeopleView } from './pessoas/index.ts'
import { height, slope } from './relief.ts'
import type { Source } from './spots.ts'
import { corner, SIZE } from './tiles.ts'
import { Traffic } from './traffic.ts'
import type { Point } from './types.ts'
import { Parking } from './vagas.ts'

/** Pedestres, trânsito e o carro de quem joga. */
export class Life {
  readonly group = new THREE.Group()
  readonly crowd: Crowd
  readonly traffic: Traffic
  /** Carros parados que dá para dirigir, espalhados pela cidade. */
  readonly parking: Parking
  driving: Parked | null = null
  /** Quem joga sobre rodas: os pedestres saem da frente. Com a buzina, a velocidade daqui é maior e eles saem antes. */
  rolling: Mover | null = null
  /** Quem joga está sentado em um banco. */
  seated = false
  /** Hora do dia, de 0 a 24, e força da chuva, postas por main.ts a cada passo: mudam o que as pessoas fazem e quantas há na rua. */
  hour = GOLDEN
  rain = 0
  private scene: Scene = {}
  /** Tudo o que anda ou está parado sobre rodas, visto por quem está a pé. */
  private wheels: Mover[] = []
  private bubbles = new Bubbles()
  private walls: Walls
  /** Quem anda pela rua e quem não sai do lugar. */
  readonly people: PeopleView
  /** Gente parada nos lugares, como quem é das missões. */
  readonly still: Figure[]
  /** Listas fixas, para não montar outras a cada passo: todos os carros e quem o trânsito precisa respeitar. */
  readonly vehicles: Mover[]
  private me = { x: 0, y: 0, z: 0, length: undefined as number | undefined }
  private afoot: { x: number; y: number; z: number }[]
  private cars: CarsView
  /** O que a câmera vê neste quadro. */
  readonly sight = new Sight()

  /** ready: a cidade em volta deste ponto já está montada; inside: os lugares, com os caminhos e a gente parada de dentro deles. */
  constructor(walls: Walls, start: Point, light: boolean, still: Drawn[], ready: (x: number, y: number) => boolean,
    inside: { places?: Place[]; paths: Edge[]; still: Figure[] } = { paths: [], still: [] }) {
    this.walls = walls
    this.crowd = new Crowd(net.paths as Edge[], walls, light ? 38 : 70, ...start, { roads: net.roads as Edge[], places: inside.places, indoor: inside.paths })
    this.traffic = new Traffic(net.roads as Edge[], light ? 16 : 26, ...start)
    this.vehicles = [...this.traffic.cars]
    this.afoot = [...this.crowd.people, this.me]
    this.still = inside.still
    this.people = new PeopleView([...cast(this.crowd.people), ...inside.still], light)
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
    this.group.add(this.people.group, this.cars.group)
  }

  /** Mais alguém na rua, por quem os carros freiam. */
  join(walker: { x: number; y: number; z: number }) { this.afoot.push(walker) }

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
    return drive(car, gas, wheel, dt, this.walls, this.vehicles.filter((c) => c !== car), car.tilt ?? east * Math.sin(car.heading) + north * Math.cos(car.heading), hand, wet)
  }

  /** Empurrão que impede quem está a pé de atravessar carros. */
  push(x: number, y: number, z?: number): Point { return pushFromCars(x, y, 0.35, this.vehicles, z) }

  /** z: altura do piso de quem joga; os carros só respeitam quem está no nível deles. */
  update(dt: number, x: number, y: number, z = height(x, y)) {
    // Dirigindo, quem joga ocupa o lugar do próprio carro.
    this.me.x = x
    this.me.y = y
    this.me.z = z
    this.me.length = this.driving?.length
    this.traffic.update(dt, x, y, this.afoot, this.parked.filter((c) => c.moved && c !== this.driving))
    this.parking.update(dt, x, y, this.traffic.cars)
    const { scene, wheels, rolling, driving } = this
    // O próprio carro entra uma vez só, com o aviso da buzina.
    wheels.length = 0
    for (const v of this.vehicles) if (v !== driving) wheels.push(v)
    const mine = rolling ?? driving
    if (mine) wheels.push(mine)
    scene.hour = this.hour
    scene.rain = this.rain
    scene.mine = mine
    scene.absent = !!mine
    scene.seated = this.seated
    this.crowd.update(dt, x, y, wheels, scene, z)
  }

  /** Um quadrado da cidade entrou (com os bancos dele) ou, com null, saiu: dali vêm os lugares de sentar, esperar e comprar. */
  settle(key: string, source: Source | null) {
    if (!source) return this.crowd.forget(key)
    const [west, south] = corner(key)
    this.crowd.feed(key, source, (x, y) => x >= west && x < west + SIZE && y >= south && y < south + SIZE)
  }

  /** Só desenha; roda uma vez por quadro. dt: segundos desde o anterior. */
  draw(camera: THREE.PerspectiveCamera, dt = 0) {
    this.sight.aim(camera)
    this.people.update(dt, this.sight)
    this.cars.update(this.sight, this.driving)
    this.bubbles.update(this.crowd.voices, camera)
  }
}
