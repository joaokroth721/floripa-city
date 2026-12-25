import { VALORES } from '../bag/valores.ts'
import type { Roteiro } from './roteiro.ts'

const paga = { valor: VALORES.corrida, motivo: 'corrida', porBatida: { menos: VALORES.batida, minimo: VALORES.corridaMinima } }
const salvo = 'salvo.no_turno'

/** Turno do Tainha: três corridas de táxi em troca de um sofá, e a primeira noite do Davi na ilha. */
export const TAXI: Roteiro = {
  id: 'taxi',
  depois: 'entregas',
  carro: { tipo: 'taxi', objetivo: 'taxi.objetivo_carro', chamar: 'taxi.chamar', aviso: 'taxi.outro_carro' },
  passos: [
    { id: 'tainha', com: 'tainha', objetivo: 'taxi.objetivo_falar', falas: 'taxi.pedido' },

    { id: 'rute', ate: { place: 'tolentino', meet: 'rua', raio: 9 }, carro: 'para', embarca: ['rute'], objetivo: 'taxi.objetivo_rute', falas: 'taxi.rute_entra', salvo },
    {
      id: 'instituto', ate: { place: 'instituto', meet: 'rua', raio: 14 }, carro: 'para', recomeca: 'rute', objetivo: 'taxi.objetivo_instituto', falas: 'taxi.rute_chega', salvo,
      // Medido no jogo: 3 min com a rua vazia e de 4 min 20 s a 5 min para quem fica atrás do trânsito. Ultrapassando, sobra perto de um quarto.
      relogio: { segundos: 290, alerta: 40, texto: 'taxi.relogio', acabou: 'taxi.atrasou' }, batidas: { falas: 'taxi.batidas' }, paga,
    },

    { id: 'ademar', ate: { place: 'ouropreto', meet: 'rua', raio: 9 }, carro: 'para', embarca: ['ademar'], objetivo: 'taxi.objetivo_ademar', falas: 'taxi.ademar_entra', salvo },
    {
      id: 'beira-mar', ate: { place: 'beiramar', meet: 'rua', raio: 12 }, carro: 'para', recomeca: 'ademar', objetivo: 'taxi.objetivo_beira_mar', falas: 'taxi.ademar_chega', salvo,
      batidas: { falas: 'taxi.batidas_vaso', limite: { vezes: 3, aviso: 'taxi.vaso_quebrou' } }, paga,
    },

    { id: 'turistas', ate: { place: 'beiramar', meet: 'rua2', raio: 9 }, carro: 'para', embarca: ['turista', 'turista2'], objetivo: 'taxi.objetivo_turistas', falas: 'taxi.turistas_entram', salvo },
    // A ponte fica para outro lado: o casal muda de ideia poucas quadras depois, venha o carro por onde vier.
    { id: 'mercado', ate: { place: 'mercado', meet: 'vao', raio: 1060 }, carro: 'passa', recomeca: 'turistas', objetivo: 'taxi.objetivo_mercado', falas: 'taxi.turistas_mudam', batidas: { falas: 'taxi.batidas' }, salvo },
    { id: 'ponte', ate: { place: 'ponte', meet: 'cabeceira', raio: 9 }, carro: 'para', recomeca: 'turistas', objetivo: 'taxi.objetivo_ponte', falas: 'taxi.turistas_chegam', batidas: { falas: 'taxi.batidas' }, paga, salvo },

    { id: 'volta', com: 'tainha', objetivo: 'taxi.objetivo_voltar', falas: 'taxi.fim', salvo },
    {
      id: 'lurdes', telefone: 'toca', escurece: true, objetivo: 'taxi.objetivo_atender', falas: 'taxi.lurdes', salvo: 'salvo.no_sofa',
      escolha: { id: 'lurdes-1', opcoes: [
        { id: 'mentira', texto: 'taxi.resposta_mentira', falas: 'taxi.lurdes_mentira' },
        { id: 'atraso', texto: 'taxi.resposta_atraso', falas: 'taxi.lurdes_atraso' },
        { id: 'verdade', texto: 'taxi.resposta_verdade', falas: 'taxi.lurdes_verdade' },
      ] },
    },
    { id: 'sono', telefone: 'toca', escurece: true, objetivo: 'taxi.objetivo_dormir', falas: 'taxi.sono', salvo: 'salvo.no_sofa' },
  ],
  foraDaVez: {
    tainha: { parada: 'taxi.tainha_parado', durante: 'taxi.tainha_espera' },
    nilo: { durante: 'taxi.nilo_ocupado' },
  },
}
