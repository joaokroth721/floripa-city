import { VALORES } from '../bag/valores.ts'
import type { Roteiro } from './roteiro.ts'

const salvo = 'salvo.no_valmor', trabalha = { escolha: 'valmor', opcao: 'trabalhar' }

/** O nome errado: um caixote para buscar, e o Davi descobre que o irmão deixou uma dívida. */
export const VALMOR: Roteiro = {
  id: 'valmor',
  depois: 'taxi',
  passos: [
    { id: 'pedido', com: 'nilo', objetivo: 'valmor.objetivo_nilo', falas: 'valmor.pedido' },
    {
      id: 'valmor', com: 'valmor', objetivo: 'valmor.objetivo_valmor', falas: 'valmor.conversa', salvo,
      escolha: { id: 'valmor', opcoes: [
        { id: 'pagar', texto: 'valmor.resposta_pagar', falas: 'valmor.pagou', custa: { valor: VALORES.divida, motivo: 'divida', falta: 'valmor.falta' } },
        { id: 'trabalhar', texto: 'valmor.resposta_trabalhar', falas: 'valmor.trabalha' },
        { id: 'problema-dele', texto: 'valmor.resposta_problema', falas: 'valmor.recusou' },
      ] },
    },

    { id: 'pega-1', se: trabalha, com: 'caixote1', pega: true, objetivo: 'valmor.objetivo_pegar', falas: 'valmor.primeiro', salvo },
    { id: 'leva-1', se: trabalha, com: 'pilha1', larga: 'pilha1', objetivo: 'valmor.objetivo_levar', salvo },
    { id: 'pega-2', se: trabalha, com: 'caixote2', pega: true, objetivo: 'valmor.objetivo_pegar', falas: 'valmor.segundo', salvo },
    { id: 'leva-2', se: trabalha, com: 'pilha2', larga: 'pilha2', objetivo: 'valmor.objetivo_levar', salvo },
    { id: 'pega-3', se: trabalha, com: 'caixote3', pega: true, objetivo: 'valmor.objetivo_ultimo', salvo },
    { id: 'leva-3', se: trabalha, com: 'pilha3', larga: 'pilha3', objetivo: 'valmor.objetivo_levar', salvo },
    { id: 'quites', se: trabalha, com: 'valmor', objetivo: 'valmor.objetivo_quites', falas: 'valmor.quites', salvo },

    { id: 'encomenda', com: 'encomenda', pega: true, objetivo: 'valmor.objetivo_encomenda', salvo },
    { id: 'volta', com: 'nilo', larga: 'entregue', objetivo: 'valmor.objetivo_voltar', falas: 'valmor.fim', salvo },
  ],
  foraDaVez: {
    nilo: { durante: 'valmor.nilo_espera' },
    valmor: { parada: 'valmor.valmor_seco', durante: 'valmor.valmor_ocupado' },
  },
}
