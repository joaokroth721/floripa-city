import type { Modelo } from '../pessoas/elenco.ts'
import type { ModeloCoisa } from '../coisas.ts'
import { type PlaceId, type Spot, spot, type SpotName } from '../places/index.ts'
import { texto } from '../textos/index.ts'

/** place e meet: id do lugar e ponto de encontro; a posição e o rumo vêm da ficha. botao: o que se faz ali; sem ele, se conversa. */
interface Encontro extends Spot { name: string; place: PlaceId; meet: string; botao?: string }
/** who: o corpo, entre os de src/pessoas. */
interface Ficha extends Encontro { who: Modelo }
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
  valmor: waits(texto('valmor.nome_valmor'), 'gil', 'mercado', 'valmor'),
}
export type PersonagemId = keyof typeof FICHAS
export const PERSONAGENS = Object.fromEntries(Object.entries(FICHAS).map(([id, ficha]) => [id, { id, ...ficha }])) as Record<PersonagemId, Personagem>

/** Uma coisa em que se mexe: porta, armário, caixote. modelo: o desenho dela, em src/coisas.ts; sem ele, ela já faz parte da cidade. alto: metros acima do chão. */
interface FichaCoisa extends Encontro { botao: string; modelo?: ModeloCoisa; alto?: number }
export interface Coisa extends FichaCoisa { id: CoisaId }

const thing = <K extends PlaceId>(name: string, botao: string, place: K, meet: SpotName<K>, modelo?: ModeloCoisa, alto = 0): FichaCoisa =>
  ({ name, botao, modelo, alto, place, meet, ...spot(place, meet) })
const caixote = (meet: SpotName<'mercado'>, alto = 0) => thing(texto('valmor.nome_caixote'), texto('valmor.pegar'), 'mercado', meet, 'caixote', alto)
const pilha = (meet: SpotName<'mercado'>, alto = 0) => thing(texto('valmor.nome_caixote'), texto('valmor.largar'), 'mercado', meet, undefined, alto)

/** Com as coisas a missão lida como com as pessoas: têm a vez delas e o que se lê ao mexer. A chave é o id, que não muda mais. */
const COISA = {
  caixote1: caixote('caixote1', 0.38), caixote2: caixote('caixote1'), caixote3: caixote('caixote3'),
  pilha1: pilha('pilha1'), pilha2: pilha('pilha2'), pilha3: pilha('pilha1', 0.38),
  encomenda: caixote('encomenda'), entregue: pilha('entregue'),
}
export type CoisaId = keyof typeof COISA
export const COISAS = Object.fromEntries(Object.entries(COISA).map(([id, ficha]) => [id, { id, ...ficha }])) as Record<CoisaId, Coisa>

export type Quem = Personagem | Coisa
export type QuemId = Quem['id']
/** Tudo com que uma missão pode pedir que se fale ou se mexa. */
export const QUEM = { ...PERSONAGENS, ...COISAS } as Record<QuemId, Quem>
