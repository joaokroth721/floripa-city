import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { FICHAS } from '../src/places/index.ts'
import { compor } from '../src/textos/compor.ts'
import { CARREGANDO, TEXTOS } from '../src/textos/gerado.ts'
import { decimal, falas, texto } from '../src/textos/index.ts'
import { carregar, codigo, folha, preencher } from '../tools/textos/gerar.ts'
import { ler } from '../tools/textos/ler.ts'
import { EXCECOES, fontes, soltosNoCodigo, soltosNoHtml, usadas, varrer } from '../tools/textos/varrer.ts'

const raiz = fileURLToPath(new URL('..', import.meta.url)), grupos = carregar(raiz), todos = grupos.filter((g) => !g.reserva).flatMap((g) => g.textos)

test('todo texto existe e é usado', () => {
  const citadas = usadas(raiz), assuntos = new Set(grupos.map((g) => g.grupo)), chaves = new Set(todos.map((t) => t.chave))
  assert.deepEqual([...chaves].filter((c) => !citadas.has(c)), [], 'sobrando em textos/: apague, ou use pela chave inteira')
  assert.deepEqual([...citadas].filter((c) => assuntos.has(c.split('.')[0]) && !chaves.has(c)), [], 'faltando em textos/')
  assert.deepEqual([...Object.keys(CARREGANDO), ...Object.keys(TEXTOS)].sort(), [...chaves].sort(), 'src/textos/gerado.ts está velho: rode npm run textos')
})

test('nenhum texto visível escrito direto no código', () => {
  const soltos = varrer(raiz).map((s) => `${s.arquivo}, linha ${s.linha}: "${s.texto}"`)
  assert.deepEqual(soltos, [], 'leve para textos/ (README, "Textos"); se não for texto do jogo, explique em EXCECOES, em tools/textos/varrer.ts')
  for (const e of EXCECOES) assert.ok(e.motivo)
})

test('o index.html fica completo antes de o jogo carregar', () => {
  const html = fontes(raiz).find((f) => f.arquivo === 'index.html')!.src, pronto = preencher(html, grupos)
  assert.ok(!pronto.includes('{{'))
  assert.match(pronto, /<h1>Floripa City<\/h1>/)
  assert.match(pronto, /<a href="https:\/\/www\.openstreetmap\.org\/copyright" target="_blank" rel="noopener">/)
  assert.throws(() => preencher('<p>\n{{menu.nada}}</p>', grupos), /index\.html, linha 2: não existe o texto "menu\.nada"/)
  assert.throws(() => preencher('{{jogo.marcador}}', grupos), /recebe valores/)
  const { textos } = ler('# x\na = "1 < 2 & “três” [x](https://a.b)"', 't', 't')
  const um = [{ arquivo: '', grupo: '', titulo: [], textos }]
  assert.equal(preencher('<i title="{{t.a}}">{{t.a}}</i>', um),
    '<i title="1 &lt; 2 &amp; “três” [x](https://a.b)">1 &lt; 2 &amp; “três” <a href="https://a.b" target="_blank" rel="noopener">x</a></i>')
})

test('a tela de carregamento e o jogo não levam os mesmos textos', () => {
  const fonte = (nome: string) => fontes(raiz).find((f) => f.arquivo === nome)!.src
  assert.deepEqual(Object.keys(CARREGANDO).filter((c) => c in TEXTOS), [])
  assert.match(fonte('src/partida.ts'), /from '\.\/textos\/carregando\.ts'/)
  assert.doesNotMatch(fonte('src/partida.ts') + fonte('src/carga.ts'), /textos\/(index|gerado)\.ts/)
})

test('conversa entre várias pessoas e arquivo de reserva', () => {
  const fonte = '# x\npeixe = [\n  { quem = "Freguesa", fala = "Tá fresco?" },\n  { quem = "Peixeiro", fala = "Dijahoje ele me respondeu." },\n]\n'
  const { erros, textos } = ler(fonte, 't', 't')
  assert.deepEqual(erros, [])
  assert.deepEqual(textos[0].valor, [{ quem: 'Freguesa', fala: 'Tá fresco?' }, { quem: 'Peixeiro', fala: 'Dijahoje ele me respondeu.' }])
  const banco = [{ arquivo: 'textos/1-t.toml', grupo: 't', titulo: ['Banco'], textos, reserva: true }]
  assert.ok(!codigo(banco).includes('Freguesa'), 'a reserva não pesa na página')
  assert.ok(folha(banco, {}).includes('**Freguesa:** Tá fresco?'))
  assert.match(ler('# x\na = ["Oi", { quem = "A", fala = "Oi" }]', 't', 't').erros[0], /linha 2: nesta conversa, algumas falas têm quem/)
  assert.match(ler('# x\na = { quem = "A", fala = "Oi" }', 't', 't').erros[0], /só servem dentro de uma lista/)
})

test('valores, plural e decimais', () => {
  assert.equal(texto('jogo.marcador', { metros: 12 }), 'Marcador a 12 m')
  assert.equal(falas('entregas.pedido', { minutos: 4 })[2], 'O gelo aguenta 4 minutos. A pé dá tempo, mas não dá para passear!')
  assert.match(falas('entregas.pedido', { minutos: 1 })[2], /aguenta 1 minuto\. /)
  const moedas = { conta: 'n', um: '{n} moeda', outros: '{n} moedas' }
  assert.deepEqual([0, 1, 2, 1000000].map((n) => compor(moedas, { n })), ['0 moedas', '1 moeda', '2 moedas', '1000000 moedas'])
  assert.equal(compor({ ...moedas, nenhum: 'Sem moedas' }, { n: 0 }), 'Sem moedas')
  assert.equal(decimal(1, 1), '1,0')
  // Quem consome a lista não estraga a próxima conversa.
  falas('entregas.entrega_didi').shift()
  assert.equal(falas('entregas.entrega_didi').length, 2)
})

test('erros de digitação saem em português, com a linha', () => {
  const casos: [string, RegExp][] = [
    ['a = "Oi', /linha 3: faltou fechar as aspas/],
    ['a = Oi', /linha 3: o texto precisa ficar entre aspas/],
    ['a = “Oi”', /linha 3: o texto começa com “/],
    ['a "Oi"', /linha 3: faltou o sinal de = depois de "a"/],
    ['ação = "Oi"', /linha 3: "ação" não serve como chave/],
    ['a = "Disse "oi" e saiu"', /linha 3: há aspas no meio do texto/],
    ['a = "Oi" b', /linha 3: sobrou "b"/],
    ['a = ""', /linha 3: o texto está vazio/],
    ['a = " Oi"', /linha 3: há espaço sobrando/],
    ['a = [\n  "Oi"\n  "Tchau",\n]', /linha 4: faltou a vírgula no fim desta fala/],
    ['a = [\n  "Oi",\nb = "Tchau"', /linha 3: faltou fechar a lista de falas/],
    ['a = []', /linha 3: a lista de falas está vazia/],
    ['a = "Oi"\na = "Tchau"', /linha 4: a chave "a" já existe na linha 3/],
    ['a = [\n  "Oi",\n  "A {metro} m",\n]', /linha 5: \{metro\} não é um valor deste texto; os que existem são \{metros\}/],
    ['a = "A {metros m"', /linha 3: há uma chave \{ ou \} solta/],
    ['a = { um = "1 metro" }', /linha 3: a frase que muda com a quantidade precisa/],
    ['a = { um = "1 metro", muitos = "x" }', /linha 3: "muitos" não existe aqui/],
    ['[secao]', /linha 3: aqui não se usam \[títulos\]/],
    ['\na = "Oi"', /linha 4: falta um comentário/],
  ]
  for (const [fonte, esperado] of casos) {
    const { erros } = ler(`# Onde aparece\n# {metros}: distância\n${fonte}\n`, 'textos/1-x.toml', 'x')
    assert.match(erros[0] ?? '(sem erro)', esperado, fonte)
    assert.match(erros[0], /^textos\/1-x\.toml, linha/)
  }
  // Um erro não esconde os outros, nem os textos bons.
  const { erros, textos } = ler('# x\na = Oi\nb = "ok"\nc = "ops\nd = ["1", "2"] # nota\r\n', 't', 't')
  assert.equal(erros.length, 2)
  assert.deepEqual(textos.map((t) => t.valor), ['ok', ['1', '2']])
})

test('o código gerado e a folha de revisão têm todos os textos', () => {
  const gerado = codigo(grupos), pagina = folha(grupos, FICHAS)
  for (const t of todos) {
    assert.ok(gerado.includes(JSON.stringify(t.valor)), t.chave)
    for (const f of [t.valor].flat()) assert.ok(pagina.includes(typeof f === 'string' ? f : 'quem' in f ? f.fala : f.outros), t.chave)
  }
  assert.ok(pagina.includes('**Dona Zenaide:**') && pagina.includes('Velha Figueira'))
})

test('a varredura acha texto solto e deixa passar o que não é', () => {
  const acha = (src: string) => soltosNoCodigo(src, 'x.ts').map((s) => s.texto)
  assert.deepEqual(acha("hud.toast('Pare o carro.', 2)"), ['Pare o carro.'])
  assert.deepEqual(acha("e.textContent = 'ok'"), ['ok'])
  assert.deepEqual(acha("e.setAttribute('aria-label', 'mapa')"), ['mapa'])
  assert.deepEqual(acha("const a = c ? 'Descer' : ''"), ['Descer'])
  assert.deepEqual(acha("const a = ['Rápido', 'correr'], b = ['PADARIA'], c = { text: 'sair' }"), ['Rápido', 'PADARIA', 'sair'])
  assert.deepEqual(acha('write("x", `Faltam ${n > 1 ? `${n} dias` : "um dia"}`)'), ['{} dias', 'um dia', 'Faltam {}'])
  assert.deepEqual(acha("box.innerHTML = '<button class=\"x\">sair</button>'"), ["<button class=\"x\">sair</button>"])
  assert.deepEqual(acha("if (stage === 'playing' && e.code === 'KeyE') throw new Error('Não achei o prédio')"), [])
  assert.deepEqual(acha("// 'Olá, mundo'\n/* 'Olá' */ byId('talk-who').textContent = texto('jogo.descer')"), [])
  assert.deepEqual(acha("const re = /['\"]/g, s = 'mercado'"), [])
  assert.equal(soltosNoCodigo("\n\nconst a = 'São José'", 'x.ts')[0].linha, 3)
  assert.deepEqual(soltosNoHtml('<b>{{a.b}}</b><p\n title="Oi">\nTchau</p><i>+</i>', 'x').map((s) => [s.texto, s.linha]), [['Tchau', 3], ['Oi', 2]])
})

test('o Mercado tem um nome para cada banca', () => {
  assert.equal(falas('letreiros.bancas').length, 12, 'a cor e a mercadoria de cada banca seguem a ordem, em src/market.ts')
})
