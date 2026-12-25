// Prova de que levar os textos para textos/*.toml não mudou nenhuma frase: compara com o jogo de antes, tirado do git.
// Uso: node tests/textos-migracao.mjs [commit de antes]
// Fica fora do npm test de propósito: daqui para a frente as frases podem mudar.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { gerar, preencher } from '../tools/textos/gerar.ts'
import { varrer } from '../tools/textos/varrer.ts'

const raiz = fileURLToPath(new URL('..', import.meta.url)), antes = process.argv[2] ?? '6f5bcfd'
const grupos = gerar(raiz), velha = mkdtempSync(join(tmpdir(), 'textos-'))
try {
  const tar = join(velha, 'antes.tar')
  execFileSync('git', ['archive', '-o', tar, antes, 'index.html', 'src', 'package.json'], { cwd: raiz })
  execFileSync('tar', ['xf', tar, '-C', velha])
  symlinkSync(join(raiz, 'node_modules'), join(velha, 'node_modules'))
  const par = async (caminho) => [await import(pathToFileURL(join(velha, caminho)).href), await import(pathToFileURL(join(raiz, caminho)).href)]
  const igual = (nome, a, b) => { assert.deepEqual(b, a, nome); console.log(`igual: ${nome}`) }

  // 1. A página inteira, letra por letra: painéis, dicas, botões, créditos, leitor de tela.
  igual('index.html', readFileSync(join(velha, 'index.html'), 'utf8'), preencher(readFileSync(join(raiz, 'index.html'), 'utf8'), grupos))

  // 2. O que o código diz, rodando o de antes e o de agora do mesmo jeito.
  const tudo = (objeto) => Object.fromEntries(Object.entries(objeto).map(([k, v]) => [k, typeof v === 'function' ? [v(1, 8), v(2, 8), v('x', 'y')] : v]))
  for (const [caminho, quais] of [['src/speech.ts', ['LINES']], ['src/frota.ts', ['FROTA']], ['src/bag/itens.ts', ['ITENS']], ['src/bag/ui.ts', ['TEXT']], ['src/save/ui.ts', ['TEXT']], ['src/editor/painel.ts', ['COLORS', 'BAY_NAMES', 'PART_NAMES']]]) {
    const [a, b] = await par(caminho)
    for (const nome of quais) {
      const limpa = (o) => { const t = Array.isArray(o) ? o : tudo(o); if (t.openWith) t.openWith.pop(); delete t.states; return t } // a mochila só conta números; os estados foram para os roteiros
      igual(`${caminho}, ${nome}`, limpa(a[nome]), limpa(b[nome]))
    }
  }
  const missao = (m, TIME) => {
    const [NILO, ...CLIENTS] = m.contacts, dito = m.contacts.map((c) => c.name)
    const nota = (quem) => { if (quem) dito.push(m.talk(quem)); dito.push(m.objective) }
    for (const tempo of [100, 200, 50]) {
      for (const c of CLIENTS) nota(c)
      nota(NILO)
      for (const c of CLIENTS) { nota(NILO); nota(CLIENTS.find((o) => o !== c)); m.update(tempo / 3); nota(c) }
      nota(NILO)
    }
    m.talk(NILO)
    m.update(TIME + 1)
    nota()
    return dito
  }
  const { Mission, TIME } = await import(pathToFileURL(join(velha, 'src/mission.ts')).href)
  const { Missions } = await import('../src/missoes/motor.ts'), { ENTREGAS } = await import('../src/missoes/entregas.ts')
  igual('missão, do começo ao fim, com e sem recorde', missao(new Mission(), TIME), missao(new Missions([ENTREGAS]), TIME))
  igual('números do medidor', ...(await par('src/peso.ts')).map(({ number }) => [0, 999, 9999, 10000, 1234567].map(number)))

  // 3. Todo texto que havia no código continua igual em textos/. Os que eram montados aos pedaços viraram frases inteiras, conferidas uma a uma.
  const { texto } = await import('../src/textos/index.ts'), T = (chave, valores) => texto(chave, valores)
  const inteiras = [
    [['Abrir mochila, {} {}'], [['Abrir mochila, 1 item', T('acessibilidade.abrir_mochila_com', { itens: 1 })], ['Abrir mochila, 3 itens', T('acessibilidade.abrir_mochila_com', { itens: 3 })]]],
    [['Ponte Hercílio Luz'], [['Ponte Hercílio Luz', (await import('../src/places/index.ts')).FICHAS.ponte.short]]],
    [['correção do rascunho anterior já está no mapa ou perdeu o alvo, e saiu', 'correções do rascunho anterior já estão no mapa ou perderam o alvo, e saíram', '{} da lista.'], [
      ['1 correção do rascunho anterior já está no mapa ou perdeu o alvo, e saiu da lista.', T('editor.sairam', { correcoes: 1 })], ['2 correções do rascunho anterior já estão no mapa ou perderam o alvo, e saíram da lista.', T('editor.sairam', { correcoes: 2 })]]],
    [['Do dado aberto, com altura {}.'], [['Do dado aberto, com altura informada.', T('editor.altura_informada')], ['Do dado aberto, com altura estimada.', T('editor.altura_estimada')]]],
    [['nova peça', 'mudar de lugar'], [['Poste: nova peça', T('editor.peca_nova', { peca: 'Poste' })], ['Poste: remover', T('editor.peca_removida', { peca: 'Poste' })], ['Poste: girar', T('editor.peca_girada', { peca: 'Poste' })], ['Poste: mudar de lugar', T('editor.peca_movida', { peca: 'Poste' })]]],
    [['correção', 'correções', 'Copiar {}', 'Rascunho: {}'], [['Copiar 0 correções', T('editor.copiar_lido', { correcoes: 0 })], ['Copiar 1 correção', T('editor.copiar_lido', { correcoes: 1 })], ['Copiar 2 correções', T('editor.copiar_lido', { correcoes: 2 })],
      ['Rascunho: 1 correção', T('editor.rascunho', { correcoes: 1 })], ['Rascunho: 5 correções', T('editor.rascunho', { correcoes: 5 })]]],
    [['prédio', 'Remover prédio'], [['prédio', T('editor.predio').toLowerCase()], ['Remover prédio', T('editor.remover_peca', { peca: 'prédio' })]]],
    [['Toque', 'Clique', '{} no chão, no lugar certo.'], [['Toque no chão, no lugar certo.', T('editor.toque_no_chao')], ['Clique no chão, no lugar certo.', T('editor.clique_no_chao')]]],
    [['{}, {} vão'], [['Térreo, primeiro vão', T('editor.primeiro_vao', { parte: 'Térreo' })], ['Térreo, segundo vão', T('editor.segundo_vao', { parte: 'Térreo' })]]],
    [['Peça acrescentada por você.', 'Peça do mapa.'], [['Da orla. Peça acrescentada por você.', T('editor.peca_sua', { tipo: 'Da orla' })], ['Da orla. Peça do mapa.', T('editor.peca_do_mapa', { tipo: 'Da orla' })]]],
    [['correção copiada', 'correções copiadas', '{}. Cole no fim do arquivo tools/correcoes.toml, ou mande o texto para quem cuida do mapa.'], [['1 correção copiada', T('editor.copiado', { correcoes: 1 }).split('.')[0]],
      ['4 correções copiadas. Cole no fim do arquivo tools/correcoes.toml, ou mande o texto para quem cuida do mapa.', T('editor.copiado', { correcoes: 4 })]]],
    // Já conferidas com a missão, logo acima.
    [[' É o teu melhor tempo.', ' O teu melhor é {}.', 'Tudo entregue em {}, e o gelo nem derreteu!{}'], []],
  ]
  for (const [, pares] of inteiras) for (const [a, b] of pares) assert.equal(b, a)
  const nu = (s) => s.replace(/\\(['"])/g, '$1').replace(/\{\w*\}/g, '{}')
  const agora = new Set(grupos.flatMap((g) => g.textos).flatMap((t) => [t.valor].flat()).flatMap((f) => typeof f === 'string' ? [f] : [f.um, f.outros]).map(nu))
  const havia = varrer(velha).filter((s) => s.arquivo !== 'index.html').map((s) => nu(s.texto)), sumiram = [...new Set(havia.filter((s) => !agora.has(s)))]
  igual(`${new Set(havia).size} textos que estavam no código (${sumiram.length} eram pedaços de frase)`, inteiras.flatMap(([a]) => a).sort(), sumiram.sort())
} finally { rmSync(velha, { recursive: true, force: true }) }
