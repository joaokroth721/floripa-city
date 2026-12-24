import type { Activity } from './routines.ts'

/** Situações em que alguém pode soltar uma frase: o que está fazendo ou o que acabou de acontecer. */
export type Moment = Activity | 'carro' | 'buzina' | 'esbarrao' | 'tombo' | 'laranjas' | 'chuva'

/**
 * Só textos: tudo o que os pedestres dizem. Para criar uma fala, acrescente uma frase curta (até uns 60 caracteres)
 * na situação certa. Sem palavrão, marca, política ou piada com o jeito de ninguém.
 */
export const LINES: Record<Moment, string[]> = {
  carro: ['Ô, meu querido, olha a rua!', 'Ai, meu coração!', 'Calçada é de gente, istepô!', 'Tá com pressa? Saísse mais cedo!', 'Quase que eu viro tainha na telha!'],
  buzina: ['Já vai, já vai!', 'Buzina não abre caminho, não!', 'Que susto, homem de Deus!'],
  esbarrao: ['Ô, calma, que o pirão não foge!', 'Opa! Machucou?', 'Vai tirar o pai da forca?', 'Segue, segue toda a vida... mas olha pra frente!'],
  tombo: ['Mas que barulheira foi essa?', 'Isso aí tava em pé agorinha...', 'Eu não vi nada, hein.', 'Olha a arte que o moço fez!'],
  laranjas: ['Lá se foi o suco!', 'Corre, que tem laranja fugindo!', 'Chuta não, que é fruta boa!'],
  chuva: ['Ih, a roupa no varal!', 'Eu sabia: o vento sul não mente.', 'Corre que lá vem água!', 'Sombrinha? Ficou em casa, né.'],
  trabalho: ['Se o ônibus ajudar, hoje chego na hora.', 'Só mais essa e depois praia.'],
  passeio: ['Que tarde mais linda, né?', 'Vou ali e já volto, toda a vida.'],
  vitrine: ['Bonito... mas olha esse preço!', 'Só tô olhando, moça.', 'Esse aí eu levava, se fosse de graça.'],
  banco: ['Daqui só saio pro café.', 'Banco bom é o que tem sombra.'],
  onibus: ['Esse ônibus vem de Laguna, só pode.', 'Passou dois juntos, agora nenhum.', 'Se eu for embora, ele aparece.'],
  conversa: ['E aí eu disse: mas é claro, né!', 'Não me digas! Foi mesmo?', 'Tás tolo? Domingo tem berbigão!', 'Mofas com a pomba na balaia!', 'Dizque o mar amanhã tá liso.'],
  descanso: ['Se este banco falasse...', 'Um minutinho só. Ou dez.', 'Sombra e água fresca, falta só a água.'],
  compras: ['Essa tainha tá fresquinha?', 'Faz um precinho, querido?', 'Me vê meio quilo, bem servido.'],
  foto: ['Mais pra esquerda... aí! Não, volta.', 'Diz "berbigão"!', 'Fechou o olho de novo, ó.'],
  venda: ['Olha a renda, feita à mão!', 'Pode olhar, que olhar não paga!', 'Leva dois e ganha um sorriso!'],
  visita: ['Psiu... fala baixinho.', 'Que coisa mais linda esse teto!', 'Vim só agradecer e já vou.'],
  abrigo: ['Isso é só uma nuvem, já passa.', 'Aqui cabe mais um, chega pra cá.', 'Quem mandou lavar o carro?'],
}
