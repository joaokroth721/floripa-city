import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import test from 'node:test'
import { Bag, Wallet } from '../src/bag/bag.ts'
import { ITENS } from '../src/bag/itens.ts'
import { reward } from '../src/bag/missoes.ts'
import { TEXT } from '../src/bag/ui.ts'
import { ROTEIROS } from '../src/missoes/index.ts'
import { ENTREGAS } from '../src/missoes/entregas.ts'
import { Missions } from '../src/missoes/motor.ts'
import { PERSONAGENS, type PersonagemId } from '../src/missoes/personagens.ts'
import type { Roteiro } from '../src/missoes/roteiro.ts'
import { FICHAS } from '../src/places/index.ts'
import { missionPart } from '../src/save/parts.ts'
import { TEXTOS } from '../src/textos/gerado.ts'

/** Tudo o que impede um roteiro de funcionar, dizendo o arquivo e o passo. */
function conferir({ id, passos, relogio, foraDaVez, recorde, repetir }: Roteiro): string[] {
  const erros: string[] = [], arquivo = `src/missoes/${id}.ts`
  const erro = (onde: string, oque: string) => { erros.push(`${arquivo}, ${onde}: ${oque}`) }
  const texto = (onde: string, campo: string, chave: string | undefined, lista: boolean, valores: string[]) => {
    if (!chave) return erro(onde, `falta ${campo}`)
    if (!Object.hasOwn(TEXTOS, chave)) return erro(onde, `${campo} usa o texto "${chave}", que não existe em textos/`)
    const frase = TEXTOS[chave as keyof typeof TEXTOS]
    if (Array.isArray(frase) !== lista) erro(onde, `${campo} pede ${lista ? 'uma lista de falas' : 'uma frase só'}, e "${chave}" não é`)
    for (const [, valor] of JSON.stringify(frase).matchAll(/\{(\w+)\}/g)) if (!valores.includes(valor)) erro(onde, `"${chave}" pede {${valor}}, que ${campo} não tem nesta missão`)
  }
  const pessoa = (onde: string, quem: string) => {
    if (!Object.hasOwn(PERSONAGENS, quem)) return erro(onde, `"${quem}" não está em src/missoes/personagens.ts`)
    const { place, meet } = PERSONAGENS[quem as PersonagemId], ficha = FICHAS[place] as { spots?: object } | undefined
    if (!Object.hasOwn(ficha?.spots ?? {}, meet)) erro(onde, `"${quem}" fica em ${place}/${meet}, que não está em src/places/fichas.ts`)
  }
  const valores = ['lugar', ...relogio ? ['minutos', 'tempo'] : [], ...recorde ? ['melhor'] : []]

  if (!passos.length) erro('passos', 'não há nenhum')
  const tem = new Map<string, number>()
  passos.forEach((passo, i) => {
    const onde = `passo ${i + 1} ("${passo.id}")`
    if (!/^[a-z][a-z0-9-]*$/.test(passo.id ?? '')) erro(onde, 'o id pede letras minúsculas sem acento, números e traço')
    if (passos.findIndex((p) => p.id === passo.id) < i) erro(onde, 'outro passo já tem este id')
    pessoa(onde, passo.com)
    texto(onde, 'objetivo', passo.objetivo, false, ['lugar'])
    texto(onde, 'falas', passo.falas, true, valores)
    if (passo.salvo) texto(onde, 'salvo', passo.salvo, false, [])
    if (passo.corre && !relogio) erro(onde, 'corre sem haver relogio na missão')
    if (passo.corre && !i) erro(onde, 'o relógio não anda antes de a missão começar')
    if (passo.gorjeta && !relogio) erro(onde, 'gorjeta sem haver relogio na missão')
    if (passo.paga && !(Number.isInteger(passo.paga.valor) && passo.paga.valor > 0)) erro(onde, 'paga pede centavos inteiros, acima de zero')
    if (passo.paga && !Object.hasOwn(TEXT.reasons, passo.paga.motivo)) erro(onde, `o motivo "${passo.paga.motivo}" não está em src/bag/ui.ts`)
    for (const [campo, sinal] of [['entram', 1], ['saem', -1]] as const) for (const [item, n] of Object.entries(passo[campo] ?? {})) {
      if (!Object.hasOwn(ITENS, item)) { erro(onde, `${campo}: o item "${item}" não está em src/bag/itens.ts`); continue }
      if (!ITENS[item as keyof typeof ITENS].quest) erro(onde, `${campo}: "${item}" não é item de missão (quest)`)
      if (!(Number.isInteger(n) && n > 0)) erro(onde, `${campo}: a quantidade de "${item}" pede um número inteiro acima de zero`)
      tem.set(item, (tem.get(item) ?? 0) + sinal * n)
      if (tem.get(item)! < 0) erro(onde, `sai mais "${item}" do que entrou`)
    }
    // Quem não é da vez não pode ficar mudo.
    if (i) for (const quem of new Set(passos.map((p) => p.com))) if (quem !== passo.com && !foraDaVez[quem]?.durante) erro(onde, `falta foraDaVez.${quem}.durante: a pessoa não teria o que dizer`)
  })
  for (const [item, n] of tem) if (n > 0) erro(`passo ${passos.length} ("${passos.at(-1)!.id}")`, `a missão termina com ${n} "${item}" que ninguém recebeu`)
  for (const quem of new Set(passos.map((p) => p.com))) if (quem !== passos[0].com && !foraDaVez[quem]?.parada) erro(`foraDaVez.${quem}`, 'falta parada: a pessoa não teria o que dizer')
  for (const [quem, { parada, durante }] of Object.entries(foraDaVez)) {
    pessoa(`foraDaVez.${quem}`, quem)
    if (parada) texto(`foraDaVez.${quem}`, 'parada', parada, true, ['lugar'])
    if (durante) texto(`foraDaVez.${quem}`, 'durante', durante, true, valores)
  }
  if (relogio) {
    if (!(relogio.segundos > 0 && relogio.alerta < relogio.segundos)) erro('relogio', 'segundos pede mais que zero e mais que alerta')
    if (!passos.some((p) => p.corre)) erro('relogio', 'nenhum passo corre')
    texto('relogio', 'texto', relogio.texto, false, ['tempo'])
    texto('relogio', 'acabou', relogio.acabou, false, [])
  }
  if (recorde) texto('recorde', 'recorde', recorde, true, valores)
  if (recorde && !relogio) erro('recorde', 'não há relogio para medir o tempo')
  texto('repetir', 'repetir', repetir, false, ['lugar'])
  return erros
}

/** Joga a missão do começo ao fim, falando com quem o objetivo manda. */
function jogar(missions: Missions, { id, passos }: Roteiro) {
  const run = missions.runs.find((r) => r.roteiro.id === id)!, dito: string[][] = []
  for (const [i, passo] of passos.entries()) {
    assert.ok(missions.objective, `src/missoes/${id}.ts, passo ${i + 1} ("${passo.id}"): sem objetivo na tela`)
    assert.equal(missions.target, PERSONAGENS[passo.com], `src/missoes/${id}.ts, passo ${i + 1} ("${passo.id}"): o mapa aponta para outra pessoa`)
    dito.push(missions.talk(missions.target).lines)
  }
  assert.equal(run.state, 'feita', `src/missoes/${id}.ts: a missão não termina`)
  return dito
}

test('todos os roteiros têm as referências certas e dá para terminar cada um', () => {
  assert.deepEqual(ROTEIROS.flatMap(conferir), [])
  for (const roteiro of ROTEIROS) for (const falas of jogar(new Missions([roteiro]), roteiro)) assert.ok(falas.length && falas.every((f) => f && !/[{}]|undefined|NaN/.test(f)), falas.join(' / '))
})

test('todo roteiro da pasta está no jogo, em um arquivo com o nome do id', async () => {
  const pasta = new URL('../src/missoes/', import.meta.url), achados: string[] = []
  for (const nome of readdirSync(pasta)) {
    if (nome === 'index.ts') continue
    for (const valor of Object.values(await import(new URL(nome, pasta).href)) as Roteiro[]) {
      if (!Array.isArray(valor?.passos)) continue
      assert.equal(nome, `${valor.id}.ts`, `src/missoes/${nome}: o id é "${valor.id}"`)
      assert.ok(ROTEIROS.includes(valor), `src/missoes/${nome}: falta em ROTEIROS, em src/missoes/index.ts`)
      achados.push(valor.id)
    }
  }
  assert.deepEqual(achados.sort(), ROTEIROS.map((r) => r.id).sort())
})

test('erro em um roteiro aparece em português, com o arquivo e o passo', () => {
  const [pedido, zenaide, ...resto] = ENTREGAS.passos
  const com = (troca: object, base = zenaide) => conferir({ ...ENTREGAS, passos: [pedido, { ...base, ...troca }, ...resto] } as Roteiro)
  const onde = 'src/missoes/entregas.ts, passo 2 ("zenaide"): '
  assert.deepEqual(com({ com: 'ninguem' }).slice(0, 1), [`${onde}"ninguem" não está em src/missoes/personagens.ts`])
  assert.deepEqual(com({ objetivo: undefined }), [`${onde}falta objetivo`])
  assert.deepEqual(com({ falas: 'entregas.sumiu' }), [`${onde}falas usa o texto "entregas.sumiu", que não existe em textos/`])
  assert.deepEqual(com({ objetivo: 'entregas.relogio' }), [`${onde}"entregas.relogio" pede {tempo}, que objetivo não tem nesta missão`])
  assert.deepEqual(com({ saem: { caju: 1 } }), [`${onde}saem: o item "caju" não está em src/bag/itens.ts`, 'src/missoes/entregas.ts, passo 5 ("volta"): a missão termina com 1 "tainha" que ninguém recebeu'])
  assert.deepEqual(com({ saem: { tainha: 4 } })[0], `${onde}sai mais "tainha" do que entrou`)
  assert.deepEqual(com({ id: 'pedido' }), ['src/missoes/entregas.ts, passo 2 ("pedido"): outro passo já tem este id'])
  assert.ok(conferir({ ...ENTREGAS, relogio: undefined }).includes(`${onde}corre sem haver relogio na missão`))
  assert.ok(conferir({ ...ENTREGAS, foraDaVez: {} }).includes(`${onde}falta foraDaVez.nilo.durante: a pessoa não teria o que dizer`))
})

/** Outra missão, só de teste: sem relógio nem recorde, com gente que já está na entrega. */
const RECADO: Roteiro = {
  id: 'recado',
  passos: [
    { id: 'convite', com: 'didi', objetivo: 'entregas.objetivo_falar', falas: 'entregas.entrega_didi', entram: { tainha: 1 } },
    { id: 'resposta', com: 'marlene', objetivo: 'entregas.objetivo_entregar', falas: 'entregas.entrega_marlene', saem: { tainha: 1 }, paga: { valor: 5_00, motivo: 'entrega' }, salvo: 'salvo.entregando' },
  ],
  foraDaVez: { didi: { durante: 'entregas.cliente_atendido' }, marlene: { parada: 'entregas.cliente_espera' } },
  repetir: 'entregas.objetivo_livre',
}

test('uma missão nova é só um roteiro: o motor, a mochila e o jogo salvo já a entendem', () => {
  assert.deepEqual(conferir(RECADO), [])
  const { nilo, zenaide, didi, marlene } = PERSONAGENS
  const jogo = (roteiros = [ENTREGAS, RECADO]) => {
    const missions = new Missions(roteiros), bag = new Bag(), wallet = new Wallet()
    reward(missions, bag, wallet)
    return { missions, bag, wallet, part: missionPart(missions) }
  }
  const { missions, bag, wallet, part } = jogo()
  assert.deepEqual(missions.contacts, [nilo, zenaide, didi, marlene], 'cada pessoa aparece uma vez só')
  assert.equal(missions.target, nilo, 'a primeira por fazer é a que aparece na tela')
  // Didi começa a dele antes da entrega; enquanto ela anda, Nilo não tem o que dizer e a entrega não começa.
  missions.talk(didi)
  assert.deepEqual([missions.now.roteiro.id, missions.target, bag.count('tainha'), missions.countdown.text], ['recado', marlene, 1, ''])
  assert.deepEqual([missions.speaks(nilo), missions.speaks(zenaide), missions.speaks(didi)], [false, true, true])
  assert.equal(missions.update(9999), null, 'sem relógio não falha')

  // No meio dela, o jogo vai e volta; em uma versão que não a conhece, fica guardada como veio.
  const salvo = JSON.parse(JSON.stringify(part.write())), outro = jogo(), antigo = jogo([ENTREGAS])
  assert.deepEqual(salvo.andamento, { entregas: { estado: 'livre' }, recado: { estado: 'andando', passo: 'resposta' } })
  outro.part.apply(outro.part.check(salvo))
  assert.equal(outro.missions.target, marlene)
  antigo.part.apply(antigo.part.check(salvo))
  assert.equal(antigo.missions.target, nilo)
  assert.deepEqual(antigo.part.write(), salvo)

  missions.talk(marlene)
  assert.deepEqual([missions.runs.map((r) => r.state), bag.count('tainha'), wallet.balance], [['livre', 'feita'], 0, 500])
  jogar(missions, ENTREGAS)
  assert.deepEqual(missions.runs.map((r) => r.state), ['feita', 'feita'])
  missions.talk(didi)
  assert.equal(missions.now.roteiro.id, 'recado', 'dá para repetir')
})
