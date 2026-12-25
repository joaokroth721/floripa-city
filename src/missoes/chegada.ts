import type { Roteiro } from './roteiro.ts'

/** Ninguém na chegada: o endereço do Caio está vazio, e o Davi volta ao Mercado para procurar trabalho. */
export const CHEGADA: Roteiro = {
  id: 'chegada',
  espera: true,
  passos: [
    { id: 'audio', telefone: 'toca', objetivo: 'chegada.objetivo_audio', falas: 'chegada.audio' },
    { id: 'trajano', ate: { place: 'trajano', meet: 'porta', raio: 12 }, objetivo: 'chegada.objetivo_ir', aviso: 'chegada.chegou', salvo: 'salvo.procurando_caio' },
    { id: 'duda', com: 'duda', objetivo: 'chegada.objetivo_falar', falas: 'chegada.conversa', salvo: 'salvo.procurando_caio' },
    { id: 'ligar', telefone: 'chegada.ligar', objetivo: 'chegada.objetivo_ligar', falas: 'chegada.telefonema', salvo: 'salvo.procurando_caio' },
    { id: 'mercado', ate: { place: 'mercado', meet: 'vao', raio: 15 }, objetivo: 'chegada.objetivo_voltar', salvo: 'salvo.procurando_trabalho' },
  ],
  foraDaVez: {
    duda: { parada: 'chegada.duda_ocupada', durante: 'chegada.duda_ocupada' },
    nilo: { durante: 'chegada.nilo_ocupado' },
    zenaide: { durante: 'chegada.zenaide_na_renda' },
    didi: { durante: 'chegada.didi_no_domino' },
    marlene: { durante: 'chegada.marlene_pergunta' },
  },
}
