import { VALORES } from '../bag/valores.ts'
import type { Roteiro } from './roteiro.ts'

const paga = { valor: VALORES.entrega, motivo: 'entrega' }

/** Entregas do Seu Nilo: três clientes, com o gelo derretendo, e a volta ao Mercado. */
export const ENTREGAS: Roteiro = {
  id: 'entregas',
  depois: 'chegada',
  relogio: { segundos: 240, alerta: 45, texto: 'entregas.relogio', acabou: 'entregas.derreteu' },
  passos: [
    { id: 'pedido', com: 'nilo', objetivo: 'entregas.objetivo_falar', falas: 'entregas.pedido', entram: { tainha: 3 } },
    { id: 'zenaide', com: 'zenaide', objetivo: 'entregas.objetivo_entregar', falas: 'entregas.entrega_zenaide', corre: true, saem: { tainha: 1 }, paga, salvo: 'salvo.entregando' },
    { id: 'didi', com: 'didi', objetivo: 'entregas.objetivo_entregar', falas: 'entregas.entrega_didi', corre: true, saem: { tainha: 1 }, paga, salvo: 'salvo.entregando' },
    { id: 'marlene', com: 'marlene', objetivo: 'entregas.objetivo_entregar', falas: 'entregas.entrega_marlene', corre: true, saem: { tainha: 1 }, paga, salvo: 'salvo.entregando' },
    { id: 'volta', com: 'nilo', objetivo: 'entregas.objetivo_voltar', falas: 'entregas.fim', gorjeta: true, salvo: 'salvo.voltando' },
  ],
  foraDaVez: {
    nilo: { durante: 'entregas.sem_enrolar' },
    zenaide: { parada: 'entregas.cliente_espera', durante: 'entregas.cliente_atendida' },
    didi: { parada: 'entregas.cliente_espera', durante: 'entregas.cliente_atendido' },
    marlene: { parada: 'entregas.cliente_espera', durante: 'entregas.cliente_atendida' },
  },
  primeira: 'entregas.fim_primeira',
  recorde: 'entregas.fim_recorde',
  repetir: 'entregas.objetivo_livre',
}
