import assert from 'node:assert/strict'
import test from 'node:test'
import { Carga, type Index, pause } from '../src/carga.ts'
import { limit, pace } from '../src/espera.ts'

/** Rede e relógio de mentira: cada resposta sai de answers, por arquivo, na ordem. */
function net(files: Record<string, string>, answers: Record<string, (string | number | null)[]> = {}) {
  let now = 0
  const timers: { at: number; f: () => void }[] = [], asked: string[] = [], hung: string[] = []
  const index: Index = { files: Object.fromEntries(Object.entries(files).map(([k, v]) => [k, [`${k}.json`, v.length]])), bounds: {}, cuts: [], first: [] }
  const carga = new Carga(index, {
    now: () => now,
    later: (f, ms) => { timers.push({ at: now + ms, f }) },
    fetch: (async (path: string, { signal }: RequestInit) => {
      const name = path.replace('.json', ''), next = answers[name]?.length ? answers[name].shift()! : files[name]
      asked.push(name)
      if (next === null) {
        hung.push(name)
        await new Promise((_, no) => signal!.addEventListener('abort', () => no(new Error('desistiu'))))
      }
      return typeof next === 'number' ? new Response('', { status: next }) : new Response(next)
    }) as unknown as typeof fetch,
  })
  const settle = () => new Promise((done) => setTimeout(done, 5))
  /** Passa o tempo, disparando o que estava marcado. */
  const pass = async (ms: number) => {
    for (const end = now + ms; now < end;) {
      now = Math.min(end, now + 500)
      for (const t of timers.filter((t) => t.at <= now)) { timers.splice(timers.indexOf(t), 1); t.f() }
      await settle()
    }
  }
  return { carga, asked, pass, settle, hung }
}

test('baixa o mais urgente primeiro, poucos por vez, e nada duas vezes', async () => {
  const names = Array.from({ length: 12 }, (_, i) => `q${i}`), { carga, asked, settle } = net(Object.fromEntries(names.map((n) => [n, `"${n}"`])))
  carga.wish('cidade', names.map((name, i) => ({ name, rank: 12 - i })))
  assert.deepEqual(asked, ['q11', 'q10', 'q9', 'q8', 'q7', 'q6'])
  await settle(); await settle()
  assert.equal(asked.length, 12)
  carga.wish('mapa', [{ name: 'q3', rank: 0 }])
  assert.equal(asked.length, 12)
  assert.equal(carga.read('q3'), '"q3"')
})

test('tenta de novo com espera crescente, e recusa resposta cortada ou trocada por uma página', async () => {
  const { carga, asked, pass, settle } = net({ rua: '{"a":1}' }, { rua: [503, '{"a"', '<!DOCTYPE html>'] })
  let done = false
  void carga.ready('rua').then(() => { done = true })
  await settle()
  assert.equal(asked.length, 1)
  assert.ok(!carga.has('rua') && carga.trouble().tries === 1)
  await pass(1500)
  assert.equal(asked.length, 2)
  await pass(12000)
  assert.ok(done && asked.length === 4 && carga.read('rua') === '{"a":1}')
  assert.equal(carga.trouble().tries, 0)
  const waits = [0, 1, 2, 3, 9].map((n) => pause(n, 0.5))
  assert.deepEqual(waits, [700, 1400, 2800, 5600, 20000])
})

test('um pedido parado é abandonado e refeito', async () => {
  const { carga, asked, pass, hung } = net({ rua: '[]' }, { rua: [null] })
  void carga.ready('rua')
  await pass(10000)
  assert.deepEqual([asked.length, hung.length, carga.has('rua')], [1, 1, false])
  await pass(10000)
  assert.ok(carga.has('rua') && asked.length === 2)
})

test('sabe quando o arquivo deixou de existir, e volta atrás se ele aparecer', async () => {
  const { carga, pass, settle } = net({ rua: '[]' }, { rua: [404, 404, 404] })
  carga.wish('cidade', [{ name: 'rua', rank: 0 }])
  await settle()
  assert.ok(!carga.trouble().gone, 'uma falha só ainda não diz nada')
  await pass(4000)
  assert.ok(carga.trouble().gone)
  await pass(9000)
  assert.ok(!carga.trouble().gone && carga.has('rua'))
})

test('a memória dos textos tem teto, e o do começo nunca sai', async () => {
  const names = Array.from({ length: 150 }, (_, i) => `q${i}`), { carga, pass } = net(Object.fromEntries(names.map((n) => [n, '[]'])))
  carga.put('q0', '[0]')
  carga.wish('cidade', names.map((name, i) => ({ name, rank: i })))
  await pass(500); await pass(500)
  assert.ok(carga.info().guardados < 100)
  assert.equal(carga.read('q0'), '[0]')
  assert.ok(carga.has('q149') && !carga.has('q1'))
})

test('quem chega perto do que falta desacelera aos poucos e para antes', () => {
  assert.equal(pace(40), 1)
  assert.equal(pace(1.5), 0)
  for (let g = 1; g < 20; g += 0.5) assert.ok(pace(g) <= pace(g + 0.5) && pace(g + 0.5) - pace(g) < 0.1)
  let gap = 60, speed = 15, hardest = 0
  for (let t = 0; t < 60; t += 0.05) {
    const next = Math.min(speed, limit(gap))
    hardest = Math.max(hardest, (speed - next) / 0.05)
    speed = next
    gap -= speed * 0.05
  }
  assert.ok(gap > 4.9 && hardest < 13, `parou a ${gap} m, freada de ${hardest} m/s²`)
})
