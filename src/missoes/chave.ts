import type { Roteiro } from './roteiro.ts'

const salvo = 'salvo.nos_favores', grupo = 'favores', procura = { place: 'figueira', meet: 'volta', raio: 34 } as const
const pedra = { grupo, acha: true, procura, objetivo: 'chave.objetivo_pedras', entram: { domino: 1 }, salvo } as const

/** A chave da Marlene: três favores em qualquer ordem, uma pergunta, e o armário que o Caio deixou trancado. */
export const CHAVE: Roteiro = {
  id: 'chave',
  depois: 'pirao',
  passos: [
    { id: 'pedido', com: 'marlene', objetivo: 'chave.objetivo_marlene', falas: 'chave.pedido' },

    { id: 'bolo', grupo, com: 'tenda', pega: 'bolo', objetivo: 'chave.objetivo_bolo', falas: 'chave.bolo', refaz: 'chave.outro_bolo', salvo },
    {
      id: 'igreja', grupo, apos: ['bolo'], com: 'igreja', larga: true, recomeca: 'bolo', objetivo: 'chave.objetivo_igreja', falas: 'chave.igreja', salvo,
      batidas: { falas: 'chave.descuidos', limite: { vezes: 3, aviso: 'chave.bolo_perdido' } },
    },
    { id: 'didi', grupo, com: 'didi', objetivo: 'chave.objetivo_didi', falas: 'chave.didi', salvo },
    { id: 'pedra-1', com: 'pedra1', ...pedra, apos: ['didi'] },
    { id: 'pedra-2', com: 'pedra2', ...pedra, apos: ['didi'] },
    { id: 'pedra-3', com: 'pedra3', ...pedra, apos: ['didi'] },
    { id: 'pedras', grupo, apos: ['pedra-1', 'pedra-2', 'pedra-3'], com: 'didi', objetivo: 'chave.objetivo_devolver', falas: 'chave.pedras', saem: { domino: 3 }, salvo },
    { id: 'conversa', grupo, com: 'marlene', botao: 'chave.sentar', senta: 'banco', objetivo: 'chave.objetivo_conversa', falas: 'chave.conversa', salvo },

    {
      id: 'pergunta', com: 'marlene', objetivo: 'chave.objetivo_voltar', falas: 'chave.pergunta', entram: { chave: 1 }, salvo,
      // Nenhuma resposta é errada. O Caio se lembra dela no capítulo 7.
      escolha: { id: 'marlene-1', opcoes: [
        { id: 'ouvir', texto: 'chave.resposta_ouvir', falas: 'chave.entrega' },
        { id: 'ir-embora', texto: 'chave.resposta_ir', falas: 'chave.entrega' },
        { id: 'nao-sei', texto: 'chave.resposta_nao_sei', falas: 'chave.entrega' },
      ] },
    },
    { id: 'armario', com: 'armario', abre: true, mostra: 'foto', objetivo: 'chave.objetivo_armario', falas: 'chave.armario', saem: { chave: 1 }, entram: { foto: 1, guia: 1, recibo: 1 }, salvo: 'salvo.com_a_chave' },
  ],
  foraDaVez: {
    marlene: { durante: 'chave.marlene_espera', depois: 'chave.marlene_davi' },
    tenda: { parada: 'chave.tenda_parada', durante: 'chave.tenda_parada' },
    igreja: { parada: 'chave.igreja_parada', durante: 'chave.igreja_parada' },
    didi: { parada: 'entregas.cliente_espera', durante: 'chave.didi_espera' },
    armario: { depois: 'chave.armario_vazio' },
  },
}
