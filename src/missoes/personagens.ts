import type { Modelo } from '../pessoas/elenco.ts'
import { type PlaceId, type Spot, spot, type SpotName } from '../places/index.ts'
import { texto } from '../textos/index.ts'

/** who: o corpo, entre os de src/pessoas; place e meet: id do lugar e ponto de encontro; a posição e o rumo vêm da ficha. */
interface Ficha extends Spot { name: string; who: Modelo; place: PlaceId; meet: string }
export interface Personagem extends Ficha { id: PersonagemId }

/** Alguém que espera em um ponto de encontro de um lugar. */
const waits = <K extends PlaceId>(name: string, who: Modelo, place: K, meet: SpotName<K>): Ficha =>
  ({ name, who, place, meet, ...spot(place, meet) })

/** Quem tem nome e conversa. Todos são fictícios. A chave é o id, que não muda mais; a mesma pessoa pode estar em várias missões. */
const FICHAS = {
  duda: waits(texto('chegada.nome_duda'), 'lia', 'trajano', 'porta'),
  nilo: waits(texto('entregas.nome_nilo'), 'oto', 'mercado', 'vao'),
  zenaide: waits(texto('entregas.nome_zenaide'), 'ruth', 'alfandega', 'largo'),
  didi: waits(texto('entregas.nome_didi'), 'ivo', 'figueira', 'banco'),
  marlene: waits(texto('entregas.nome_marlene'), 'nina', 'catedral', 'frente'),
  tainha: waits(texto('taxi.nome_tainha'), 'jorge', 'pontotaxi', 'calcada'),
  rute: waits(texto('taxi.nome_rute'), 'elisa', 'tolentino', 'parada'),
  ademar: waits(texto('taxi.nome_ademar'), 'helio', 'ouropreto', 'parada'),
  turista: waits(texto('taxi.nome_turista'), 'fabio', 'beiramar', 'parada'),
  turista2: waits(texto('taxi.nome_turista'), 'ana', 'beiramar', 'parada2'),
  // A Duda junto ao carro: as duas nunca estão na rua ao mesmo tempo.
  duda2: waits(texto('chegada.nome_duda'), 'lia', 'pontotaxi', 'carona'),
}
export type PersonagemId = keyof typeof FICHAS
export const PERSONAGENS = Object.fromEntries(Object.entries(FICHAS).map(([id, ficha]) => [id, { id, ...ficha }])) as Record<PersonagemId, Personagem>
