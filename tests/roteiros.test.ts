import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import test from 'node:test'
import { Bag, Wallet } from '../src/bag/bag.ts'
import { ITENS } from '../src/bag/itens.ts'
import { reward } from '../src/bag/missoes.ts'
import { TEXT } from '../src/bag/ui.ts'
import { ROTEIROS } from '../src/missoes/index.ts'
import { CHEGADA } from '../src/missoes/chegada.ts'
import { ENTREGAS } from '../src/missoes/entregas.ts'
import { Missions } from '../src/missoes/motor.ts'
import { BICHOS, COISAS, PERSONAGENS, type PersonagemId, QUEM } from '../src/missoes/personagens.ts'
import type { Relogio, Roteiro } from '../src/missoes/roteiro.ts'
import { PIRAO } from '../src/missoes/pirao.ts'
import { TAXI } from '../src/missoes/taxi.ts'
import { VALMOR } from '../src/missoes/valmor.ts'
import { FROTA } from '../src/frota.ts'
import { FICHAS, type Fichas } from '../src/places/index.ts'
import { missionPart } from '../src/save/parts.ts'
import type { Fala } from '../src/textos/compor.ts'
import { TEXTOS } from '../src/textos/gerado.ts'
import { fraseCom } from '../src/textos/index.ts'

/** Metros da coisa ou pessoa até um ponto de encontro. */
const gapTo = (com: keyof typeof QUEM, { place, meet }: { place: string; meet: string }) => {
  const { at: [x, y] } = (FICHAS as Fichas)[place].spots![meet], [a, b] = QUEM[com].at
  return Math.hypot(a - x, b - y)
}

/** Tudo o que impede um roteiro de funcionar, dizendo o arquivo e o passo. */
function conferir({ id, depois, passos, relogio, foraDaVez, primeira, recorde, repetir, outraVez, extra, carro, bicho, acompanha, opcionais }: Roteiro): string[] {
  const erros: string[] = [], arquivo = `src/missoes/${id}.ts`
  const erro = (onde: string, oque: string) => { erros.push(`${arquivo}, ${onde}: ${oque}`) }
  const texto = (onde: string, campo: string, chave: string | undefined, lista: boolean, valores: string[]) => {
    if (!chave) return erro(onde, `falta ${campo}`)
    if (!Object.hasOwn(TEXTOS, chave)) return erro(onde, `${campo} usa o texto "${chave}", que não existe em textos/`)
    const frase = TEXTOS[chave as keyof typeof TEXTOS]
    if (Array.isArray(frase) !== lista) erro(onde, `${campo} pede ${lista ? 'uma lista de falas' : 'uma frase só'}, e "${chave}" não é`)
    for (const [, valor] of JSON.stringify(frase).matchAll(/\{(\w+)\}/g)) if (!valores.includes(valor)) erro(onde, `"${chave}" pede {${valor}}, que ${campo} não tem nesta missão`)
  }
  const ponto = (onde: string, place: string, meet: string) => {
    const ficha = (FICHAS as Fichas)[place]
    if (!Object.hasOwn(ficha?.spots ?? {}, meet)) erro(onde, `o ponto ${place}/${meet} não está em src/places/fichas.ts`)
  }
  const coisa = (quem: string | undefined) => !!quem && Object.hasOwn(COISAS, quem)
  const pessoa = (onde: string, quem: string) => {
    if (!Object.hasOwn(QUEM, quem)) return erro(onde, `"${quem}" não está em src/missoes/personagens.ts`)
    const { place, meet } = QUEM[quem as PersonagemId]
    ponto(onde, place, meet)
  }
  const corre = passos.some((p) => p.corrida)
  const valores = ['lugar', ...relogio ? ['minutos', 'tempo'] : corre ? ['tempo'] : [], ...recorde ? ['melhor'] : []]

  const prazo = (onde: string, { segundos, alerta, texto: chave, acabou }: Relogio) => {
    if (!(segundos > 0 && alerta < segundos)) erro(onde, 'segundos pede mais que zero e mais que alerta')
    texto(onde, 'texto', chave, false, ['tempo'])
    texto(onde, 'acabou', acabou, false, [])
  }

  if (!passos.length) erro('passos', 'não há nenhum')
  if (depois && ROTEIROS.findIndex((r) => r.id === depois) >= ROTEIROS.findIndex((r) => r.id === id)) erro('depois', `"${depois}" precisa vir antes desta missão em src/missoes/index.ts`)
  if (depois && !ROTEIROS.some((r) => r.id === depois)) erro('depois', `não existe a missão "${depois}"`)
  if (repetir && !passos[0]?.com) erro('repetir', 'o primeiro passo não tem com quem falar de novo')
  const tem = new Map<string, number>(), gente = [...new Set(passos.flatMap((p) => p.com ?? []))].filter((quem) => !coisa(quem) && quem !== bicho) as PersonagemId[]
  passos.forEach((passo, i) => {
    const onde = `passo ${i + 1} ("${passo.id}")`
    if (!/^[a-z][a-z0-9-]*$/.test(passo.id ?? '')) erro(onde, 'o id pede letras minúsculas sem acento, números e traço')
    if (passos.findIndex((p) => p.id === passo.id) < i) erro(onde, 'outro passo já tem este id')
    const { com, ate, telefone, cena } = passo
    if ([com, ate, telefone, cena].filter(Boolean).length !== 1) erro(onde, 'pede um destes, e só um: com, ate, telefone ou cena')
    if (com) pessoa(onde, com)
    if (ate) ponto(onde, ate.place, ate.meet)
    if (ate && !(ate.raio >= 3)) erro(onde, 'ate pede um raio de 3 metros ou mais')
    if (telefone && telefone !== 'toca') texto(onde, 'telefone', telefone, false, [])
    const { guia, silencio } = passo
    if (guia && !(ate && bicho && guia.length && !passo.carro)) erro(onde, 'guia pede ate, o bicho no roteiro, e o caminho; sem carro')
    if (passo.faz && !bicho) erro(onde, 'faz pede o bicho no roteiro')
    if (silencio !== undefined && !(com && silencio > 0 && silencio <= 60)) erro(onde, 'silencio pede com quem mexer, e de 1 a 60 segundos')
    for (const quem of passo.fora ?? []) pessoa(onde, quem)
    if (com && com === bicho && !passo.falas) erro(onde, 'falta falas')
    const { embarca, recomeca, batidas, escolha, paga, corrida } = passo
    if (ate && !passo.carro && !corrida ? passo.falas : passo.aviso) erro(onde, ate ? 'falas não aparecem em um passo de ate; use aviso' : 'aviso só aparece em um passo de ate')
    if (passo.aviso) texto(onde, 'aviso', passo.aviso, false, [])
    texto(onde, 'objetivo', passo.objetivo, false, telefone || cena ? [] : passo.grupo || passo.batidas?.limite ? ['lugar', 'conta', 'total'] : ['lugar'])
    const { grupo, apos, pega, larga, senta, mostra, procura } = passo
    if (grupo && !i) erro(onde, 'o primeiro passo não pode ser de um grupo')
    if (grupo && passos[i - 1]?.grupo !== grupo && passos.slice(0, i).some((p) => p.grupo === grupo)) erro(onde, `os passos do grupo "${grupo}" precisam vir seguidos`)
    if (grupo && (!com || passo.se || passo.relogio || passo.silencio)) erro(onde, 'um passo de grupo pede com, sem se, relogio nem silencio')
    if (apos && !(grupo && apos.every((a) => passos.slice(0, i).some((p) => p.id === a && p.grupo === grupo)))) erro(onde, 'apos pede passos anteriores do mesmo grupo')
    if (grupo && passo.recomeca && !apos?.includes(passo.recomeca)) erro(onde, 'em um grupo, recomeca pede um passo que este espera')
    if (typeof pega === 'string' ? coisa(com) || !coisa(pega) || !COISAS[pega].modelo : pega && !coisa(com)) erro(onde, 'pega pede a coisa, ou a pessoa e o id do que ela entrega')
    if (larga === true && coisa(com)) erro(onde, 'larga: true pede uma pessoa')
    if (passo.botao) texto(onde, 'botao', passo.botao, false, [])
    if (passo.refaz) texto(onde, 'refaz', passo.refaz, true, [])
    if (passo.refaz && !passos.some((p) => p.recomeca === passo.id)) erro(onde, 'refaz: nenhum passo volta a este')
    if (passo.acha && !(coisa(com) && COISAS[com as keyof typeof COISAS].modelo)) erro(onde, 'acha pede uma coisa com desenho')
    if (procura) ponto(onde, procura.place, procura.meet)
    if (procura && !(passo.acha && procura.raio >= gapTo(com!, procura))) erro(onde, 'procura pede acha, e um raio em que a coisa caiba')
    if (passo.abre && !(coisa(com) && COISAS[com as keyof typeof COISAS].aberto)) erro(onde, 'abre pede uma coisa com o desenho de aberta')
    if (senta && (coisa(com) || !COISAS[senta]?.modelo)) erro(onde, 'senta pede uma pessoa e um banco com desenho')
    if (mostra && !(passo.falas && (ITENS[mostra] as { figure?: string }).figure)) erro(onde, 'mostra pede falas e um item com figura')
    if ((!ate || passo.carro || corrida) && !(coisa(com) && !passo.falas)) texto(onde, 'falas', passo.falas, true, telefone || cena ? valores.slice(1) : valores)
    if (cena) {
      const { voo, legenda, title } = cena, fim = voo.at(-1)?.t ?? 0
      if (!i) erro(onde, 'o primeiro passo não pode ser uma cena')
      if (!voo.length || voo.some((k, n) => !(k.t > (voo[n - 1]?.t ?? 0)))) erro(onde, 'voo pede pontos com tempos crescentes, depois de zero')
      if (!(legenda < title.from && title.from < title.to && title.to <= fim)) erro(onde, 'na cena vêm a legenda, o título e o fim, nesta ordem')
      texto(onde, 'title', title.texto, false, [])
      texto(onde, 'title', title.linha, false, [])
    }
    if (passo.opcionais && !opcionais) erro(onde, 'opcionais sem haver conversas opcionais na missão')
    if (corrida) {
      const { contra, caminho, folga, ritmo } = corrida, fim = caminho.at(-1)!, chegada = ate && (FICHAS as Fichas)[ate.place]?.spots?.[ate.meet]?.at
      pessoa(onde, contra)
      if (!ate || passo.carro) erro(onde, 'corrida pede ate, e não vai de carro')
      if (!i || i < passos.length - 1) erro(onde, 'corrida é o último passo, depois de uma conversa: quem perde refaz só ela')
      if (caminho.length < 2 || !chegada || Math.hypot(fim[0] - chegada[0], fim[1] - chegada[1]) > 0.5) erro(onde, 'o caminho da corrida acaba no ponto de ate')
      if (Math.hypot(caminho[0][0] - PERSONAGENS[contra].at[0], caminho[0][1] - PERSONAGENS[contra].at[1]) > folga) erro(onde, 'o adversário espera no começo do caminho')
      if (!(folga > 0 && ritmo.every((v) => v > 0))) erro(onde, 'corrida pede folga e ritmo acima de zero')
      for (const campo of ['contagem', 'tempo'] as const) texto(onde, campo, corrida[campo], false, ['tempo'])
      for (const campo of ['ja', 'queimou', 'so_a_pe', 'denovo'] as const) texto(onde, campo, corrida[campo], false, [])
      for (const campo of ['largada', 'perdeu'] as const) texto(onde, campo, corrida[campo], true, [])
    }
    if (passo.carro && !(ate && carro)) erro(onde, 'carro pede ate, e o tipo do carro no roteiro')
    if (embarca && !passo.carro) erro(onde, 'embarca só vale em um passo com carro')
    if (batidas && !passo.carro && !(larga && batidas.limite)) erro(onde, 'batidas sem carro pedem limite e algo nas mãos')
    if (passo.carro && !i) erro(onde, 'o primeiro passo não pode pedir carro: ele só vem com a missão andando')
    for (const quem of embarca ?? []) pessoa(onde, quem)
    const volta = passos.findIndex((p) => p.id === recomeca)
    if (recomeca && !(volta > 0 && volta < i)) erro(onde, `recomeca: "${recomeca}" não é um passo anterior, depois do primeiro`)
    if (recomeca && passos.slice(volta, i).some((p) => p.paga || p.entram || p.saem || p.escolha)) erro(onde, 'recomeca repetiria um pagamento, um item ou uma escolha')
    if (passo.relogio) prazo(`${onde}, relogio`, passo.relogio)
    if (passo.relogio && relogio) erro(onde, 'relogio do passo e da missão não se misturam')
    if (passo.relogio && !recomeca) erro(onde, 'relogio do passo pede recomeca')
    if (batidas) texto(onde, 'batidas', batidas.falas, true, valores)
    if (batidas?.limite) texto(onde, 'limite', batidas.limite.aviso, false, [])
    if (batidas?.limite && !(batidas.limite.vezes > 0 && recomeca)) erro(onde, 'limite pede vezes acima de zero e recomeca')
    if (paga?.porBatida && !(batidas && Number.isInteger(paga.porBatida.menos) && paga.porBatida.menos > 0 && paga.porBatida.minimo > 0 && paga.porBatida.minimo <= paga.valor)) erro(onde, 'porBatida pede batidas no passo, e centavos inteiros entre zero e o valor')
    if (escolha) {
      const { opcoes } = escolha
      if ((ate && !passo.carro) || cena) erro(onde, 'escolha pede uma conversa, um telefonema ou um passo com carro')
      if ([...ROTEIROS.filter((r) => r.id !== id).flatMap((r) => r.passos), ...passos].filter((p) => p.escolha?.id === escolha.id).length > 1) erro(onde, `outra escolha já tem o id "${escolha.id}"`)
      if (opcoes.length < 2 || opcoes.length > 3 || new Set(opcoes.map((o) => o.id)).size < opcoes.length) erro(onde, 'escolha pede duas ou três opções, com ids diferentes')
      for (const o of opcoes) {
        texto(onde, `opção ${o.id}`, o.texto, false, [])
        if (o.falas) texto(onde, `opção ${o.id}`, o.falas, true, [])
        if (!o.custa) continue
        texto(onde, `opção ${o.id}, falta`, o.custa.falta, false, [])
        if (!(Number.isInteger(o.custa.valor) && o.custa.valor > 0 && Object.hasOwn(TEXT.reasons, o.custa.motivo))) erro(onde, `opção ${o.id}: custa pede centavos inteiros, acima de zero, e um motivo de src/bag/ui.ts`)
      }
      if (opcoes.every((o) => o.custa)) erro(onde, 'uma das opções tem de servir a quem está sem dinheiro')
    }
    const { se } = passo
    if (se && !passos.slice(0, i).some((p) => p.escolha?.id === se.escolha && p.escolha.opcoes.some((o) => o.id === se.opcao))) erro(onde, `se: nenhum passo anterior tem a escolha "${se.escolha}" com a opção "${se.opcao}"`)
    if (se && i === passos.length - 1) erro(onde, 'o último passo não pode ter se: a missão ficaria sem fim')
    if (se && (passo.entram || passo.saem)) erro(onde, 'entram e saem não valem em um passo com se: a mochila conta todos os passos')
    if (passo.pega === true && !(coisa(com) && COISAS[com as keyof typeof COISAS].modelo)) erro(onde, 'pega pede uma coisa com desenho')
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
    if (i) for (const quem of gente) if (quem !== passo.com && quem !== corrida?.contra && !foraDaVez[quem]?.durante) erro(onde, `falta foraDaVez.${quem}.durante: a pessoa não teria o que dizer`)
  })
  // As mãos, em cada caminho possível: uma coisa de cada vez, e nenhuma no fim.
  for (const opcao of [null, ...passos.flatMap((p) => p.escolha?.opcoes.map((o) => o.id) ?? [])]) {
    let cheia = false
    for (const [i, p] of passos.entries()) {
      if (p.se && p.se.opcao !== opcao) continue
      if (p.pega ? cheia : p.larga && !cheia) erro(`passo ${i + 1} ("${p.id}")`, p.pega ? 'pega outra coisa com as mãos ocupadas' : 'larga sem ter pegado nada')
      cheia = p.pega ? true : p.larga ? false : cheia
    }
    if (cheia) erro('passos', 'a missão termina com as mãos ocupadas')
  }
  for (const [item, n] of tem) if (n > 0 && !(ITENS[item as keyof typeof ITENS] as { keep?: boolean }).keep) erro(`passo ${passos.length} ("${passos.at(-1)!.id}")`, `a missão termina com ${n} "${item}" que ninguém recebeu`)
  for (const quem of gente) if (quem !== passos[0].com && !foraDaVez[quem]?.parada) erro(`foraDaVez.${quem}`, 'falta parada: a pessoa não teria o que dizer')
  for (const [quem, { parada, durante, depois: feita }] of Object.entries(foraDaVez)) {
    pessoa(`foraDaVez.${quem}`, quem)
    if (parada) texto(`foraDaVez.${quem}`, 'parada', parada, true, ['lugar'])
    if (durante) texto(`foraDaVez.${quem}`, 'durante', durante, true, valores)
    if (feita) texto(`foraDaVez.${quem}`, 'depois', feita, true, [])
  }
  if (acompanha && !bicho) erro('acompanha', 'pede o bicho no roteiro')
  if (relogio) {
    prazo('relogio', relogio)
    if (!passos.some((p) => p.corre)) erro('relogio', 'nenhum passo corre')
  }
  if (carro) {
    for (const tipo of [carro.tipo].flat()) if (!Object.hasOwn(FROTA, tipo)) erro('carro', `"${tipo}" não está em src/frota.ts`)
    if (carro.vaga) ponto('carro', carro.vaga.place, carro.vaga.meet)
    for (const campo of ['objetivo', 'chamar', 'aviso'] as const) texto('carro', campo, carro[campo], false, [])
  }
  for (const [quem, falas] of Object.entries(opcionais ?? {})) {
    pessoa(`opcionais.${quem}`, quem)
    texto('opcionais', quem, falas, true, valores)
  }
  if (opcionais && !passos.some((p) => p.opcionais)) erro('opcionais', 'nenhum passo deixa que aconteçam')
  if (primeira) texto('primeira', 'primeira', primeira, true, valores)
  if (recorde) texto('recorde', 'recorde', recorde, true, valores)
  if (recorde && !relogio && !corre) erro('recorde', 'não há relogio nem corrida para medir o tempo')
  if (outraVez) texto('outraVez', 'outraVez', outraVez, true, valores)
  if (outraVez && !repetir) erro('outraVez', 'a missão não se repete')
  if (repetir === true ? !extra : extra) erro('repetir', 'true é das extras, que não têm objetivo depois de terminar')
  if (repetir && repetir !== true) texto('repetir', 'repetir', repetir, false, ['lugar'])
  return erros
}

/** Joga a missão do começo ao fim: fala com quem o objetivo manda, vai aonde ele manda, no carro pedido, atende o telefone, assiste às cenas e responde, sempre com a opção de número tal. */
function jogar(missions: Missions, { id, passos }: Roteiro, resposta = 0) {
  const run = missions.runs.find((r) => r.roteiro.id === id)!, dito: Fala[][] = []
  for (const [i, passo] of passos.entries()) {
    if (passo.se && missions.escolhas[passo.se.escolha] !== passo.se.opcao) continue
    missions.aboard = !!passo.carro
    if (passo.silencio) {
      assert.deepEqual([missions.objective, missions.target, missions.strict], ['', null, true])
      missions.update(1)
      missions.update(passo.silencio)
    }
    assert.ok(missions.objective, `src/missoes/${id}.ts, passo ${i + 1} ("${passo.id}"): sem objetivo na tela`)
    const alvo = passo.procura ? (FICHAS as Fichas)[passo.procura.place].spots![passo.procura.meet] : passo.com ? QUEM[passo.com] : passo.ate ? (FICHAS as Fichas)[passo.ate.place].spots![passo.ate.meet] : null
    assert.equal(missions.target, passo.guia ? BICHOS.pirao : alvo, `src/missoes/${id}.ts, passo ${i + 1} ("${passo.id}"): o mapa aponta para outro lugar`)
    if (passo.guia) {
      assert.equal(missions.reach(...alvo!.at), null, 'o bicho ainda não chegou')
      missions.led = true
      Object.assign(BICHOS.pirao, { at: [...alvo!.at] })
    }
    if (passo.carro && passo.escolha) {
      missions.radio.length = 0
      missions.reply(resposta % passo.escolha.opcoes.length)
    }
    if (passo.ate && !passo.corrida) {
      assert.equal(missions.reach(alvo!.at[0] + passo.ate.raio + 0.1, alvo!.at[1]), null)
      assert.equal(run.step, i, 'ainda não chegou')
      assert.equal(missions.reach(alvo!.at[0] + passo.ate.raio - 0.1, alvo!.at[1]), passo.aviso ? fraseCom(passo.aviso, {}) : null)
      if (passo.carro) dito.push(missions.radio.splice(0))
    } else if (passo.cena) {
      assert.equal(missions.scene, passo.cena)
      missions.cue()
      dito.push([...missions.radio])
      missions.seen()
    } else if (passo.corrida) {
      missions.finish(100)
      dito.push(missions.radio.splice(0))
    } else if (passo.falas) dito.push(passo.com ? missions.talk(QUEM[passo.com]) : missions.call())
    else assert.deepEqual(missions.talk(QUEM[passo.com!]), [])
    if (passo.escolha && !passo.carro) dito.push(missions.answer(resposta % passo.escolha.opcoes.length))
  }
  assert.equal(run.state, 'feita', `src/missoes/${id}.ts: a missão não termina`)
  return dito
}

test('todos os roteiros têm as referências certas e dá para terminar cada um', () => {
  assert.deepEqual(ROTEIROS.flatMap(conferir), [])
  for (const roteiro of ROTEIROS) for (const resposta of [0, 1, 2]) for (const falas of jogar(new Missions([roteiro]), roteiro, resposta)) assert.ok(falas.length && falas.every(({ quem, fala }) => quem && fala && fala.length <= 140 && !/[{}]|undefined|NaN/.test(fala)), JSON.stringify(falas))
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

test('passo com dois jeitos, ou nenhum, e ponto que não existe são recusados', () => {
  const com = (n: number, troca: object) => conferir({ ...CHEGADA, passos: CHEGADA.passos.map((p, i) => i === n ? { ...p, ...troca } : p) } as Roteiro)
  const onde = (n: number, id: string) => `src/missoes/chegada.ts, passo ${n} ("${id}"): `
  assert.deepEqual(com(0, { ate: { place: 'mercado', meet: 'vao', raio: 9 } })[0], `${onde(1, 'audio')}pede um destes, e só um: com, ate, telefone ou cena`)
  assert.deepEqual(com(0, { telefone: undefined })[0], `${onde(1, 'audio')}pede um destes, e só um: com, ate, telefone ou cena`)
  assert.deepEqual(com(1, { ate: { place: 'trajano', meet: 'janela', raio: 9 } }), [`${onde(2, 'trajano')}o ponto trajano/janela não está em src/places/fichas.ts`])
  assert.deepEqual(com(1, { falas: 'chegada.audio' }), [`${onde(2, 'trajano')}falas não aparecem em um passo de ate; use aviso`])
  assert.deepEqual(com(3, { objetivo: 'chegada.objetivo_ir' }), [`${onde(4, 'ligar')}"chegada.objetivo_ir" pede {lugar}, que objetivo não tem nesta missão`])
  assert.deepEqual(conferir({ ...CHEGADA, repetir: 'entregas.objetivo_livre' }), ['src/missoes/chegada.ts, repetir: o primeiro passo não tem com quem falar de novo'])
  assert.ok(conferir({ ...ENTREGAS, depois: 'entregas' }).includes('src/missoes/entregas.ts, depois: "entregas" precisa vir antes desta missão em src/missoes/index.ts'))
})

test('a chegada acontece uma vez, abre as entregas, e antes dela ninguém entrega o trabalho', () => {
  const m = new Missions([CHEGADA, ENTREGAS]), { duda, nilo, zenaide, didi, marlene } = PERSONAGENS
  assert.deepEqual([m.phone, m.target, m.objective], ['toca', null, 'Ouça o áudio do Caio'])
  assert.deepEqual(m.call().map((f) => f.quem), ['Caio (áudio)'])
  assert.equal(m.phone, undefined)
  const pedido = m.runs[1]
  for (const quem of [nilo, zenaide, didi, marlene, duda]) {
    const falas = m.talk(quem)
    assert.ok(falas.length === 1 && falas[0].quem === quem.name && !/peixe|entrega|ajudante/i.test(falas[0].fala), JSON.stringify(falas))
    assert.deepEqual([pedido.state, m.now.step], ['livre', 1])
  }
  m.reach(...m.target!.at)
  assert.deepEqual(m.talk(duda).map((f) => f.quem), ['Duda', 'Davi', 'Duda', 'Duda'])
  assert.deepEqual([m.phone, m.target], ['chegada.ligar', null])
  assert.deepEqual(m.call().map((f) => f.quem), ['Telefone', 'Davi'])
  m.reach(...m.target!.at)
  assert.deepEqual([m.runs[0].state, m.target], ['feita', nilo])
  assert.equal(m.talk(duda).length, 1)
  // Na primeira vez, o apelido; nas outras, as falas de sempre. Voltar ao começo não repete a chegada.
  const volta = () => { for (const quem of [nilo, zenaide, didi, marlene]) m.talk(quem); return m.talk(nilo).map((f) => f.fala).join(' ') }
  assert.match(volta(), /Vais ser o Serrano\. .* Fala com o Tainha, no ponto de táxi\. Ele tem um sofá e nenhum juízo\.$/)
  assert.match(m.objective, /^Passeio livre/)
  assert.match(volta(), /mais rápido, é só falar comigo/)
  m.talk(nilo)
  m.update(9999)
  assert.match(m.objective, /^Passeio livre/, 'falhar uma repetição não desfaz a missão')
  m.cancel()
  assert.equal(m.phone, undefined)
  assert.doesNotMatch(volta(), /Serrano/)
})

test('carro, prazo, batidas e escolha com erro também são acusados', () => {
  const com = (id: string, troca: object) => conferir({ ...TAXI, passos: TAXI.passos.map((p) => p.id === id ? { ...p, ...troca } : p) } as Roteiro).map((e) => e.replace(/^.*?\): /, ''))
  assert.deepEqual(com('instituto', { recomeca: 'ademar' }), ['recomeca: "ademar" não é um passo anterior, depois do primeiro'])
  assert.deepEqual(com('instituto', { recomeca: undefined }), ['relogio do passo pede recomeca'])
  assert.deepEqual(com('ponte', { recomeca: 'instituto' }), ['recomeca repetiria um pagamento, um item ou uma escolha'])
  assert.deepEqual(com('rute', { embarca: ['ninguem'] }), ['"ninguem" não está em src/missoes/personagens.ts'])
  assert.deepEqual(com('lurdes', { escolha: { id: 'lurdes-1', opcoes: TAXI.passos.find((p) => p.escolha)!.escolha!.opcoes.slice(0, 1) } }), ['escolha pede duas ou três opções, com ids diferentes'])
  assert.ok(conferir({ ...TAXI, carro: undefined }).some((e) => e.endsWith('carro pede ate, e o tipo do carro no roteiro')))
})

test('bicho sem caminho, sem roteiro ou silêncio sem fim também são acusados', () => {
  const com = (id: string, troca: object) => conferir({ ...PIRAO, passos: PIRAO.passos.map((p) => p.id === id ? { ...p, ...troca } : p) } as Roteiro).map((e) => e.replace(/^.*?\): /, ''))
  assert.deepEqual(com('largo', { guia: [] }), ['guia pede ate, o bicho no roteiro, e o caminho; sem carro'])
  assert.deepEqual(com('carinho', { silencio: 600 }), ['silencio pede com quem mexer, e de 1 a 60 segundos'])
  assert.deepEqual(com('carinho', { falas: undefined }).at(-1), 'falta falas')
  const passo = (id: string, troca: object) => conferir({ ...VALMOR, passos: VALMOR.passos.map((p) => p.id === id ? { ...p, ...troca } : p) } as Roteiro).map((e) => e.replace(/^.*?\): /, ''))
  assert.deepEqual(passo('leva-1', { larga: undefined }), ['pega outra coisa com as mãos ocupadas'])
  assert.deepEqual(passo('pega-1', { se: { escolha: 'valmor', opcao: 'fugir' } }), ['se: nenhum passo anterior tem a escolha "valmor" com a opção "fugir"', 'larga sem ter pegado nada'])
  assert.ok(passo('volta', { larga: undefined }).some((e) => e.endsWith('a missão termina com as mãos ocupadas')))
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
