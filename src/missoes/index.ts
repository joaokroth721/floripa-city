import { CABECA } from './cabeca.ts'
import { CARONA } from './carona.ts'
import { CHAVE } from './chave.ts'
import { CHEGADA } from './chegada.ts'
import { ENTREGAS } from './entregas.ts'
import { TAXI } from './taxi.ts'
import { PIRAO } from './pirao.ts'
import { VALMOR } from './valmor.ts'
import type { Roteiro } from './roteiro.ts'

/** As missões do jogo. A primeira ainda não feita é a que o objetivo mostra. Missão nova: um arquivo nesta pasta e uma linha aqui. */
export const ROTEIROS: Roteiro[] = [CHEGADA, ENTREGAS, TAXI, VALMOR, PIRAO, CHAVE, CARONA, CABECA]
