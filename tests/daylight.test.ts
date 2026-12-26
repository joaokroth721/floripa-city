import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { CYCLE, day, DayClock, daylight, FIXED, GOLDEN, hex, hourAt, keyAt, level, LIGHT, minuteAt, moonAt, night, read, sunAt, SUNSET, type V3 } from '../src/daylight.ts'
import { defaults } from '../src/settings.ts'

const near = (a: ArrayLike<number>, b: ArrayLike<number>, by = 1e-5) =>
  assert.ok(Array.from(a).every((v, i) => Math.abs(v - b[i]) < by), `${Array.from(a)} / ${Array.from(b)}`)
const shine = (c: V3) => c[0] * 0.21 + c[1] * 0.72 + c[2] * 0.07
const up = (hour: number) => Math.asin(sunAt(hour)[1]) * 180 / Math.PI

test('luz: a abertura é o fim de tarde de sempre, número por número', () => {
  const l = daylight(GOLDEN, 0)
  near(read('SHINE'), SUNSET); near(read('SUN'), SUNSET)
  near(read('HAZE'), hex(0xf3c9a0)); near(read('WARM'), hex(0xff9a4d)); near(read('ZENITH'), hex(0x5b93bd)); near(read('HALO'), hex(0xff9a4d))
  near(read('DISC'), [3.4, 2.5, 1.5]); near(read('CLOUD_DARK'), [0.52, 0.42, 0.47]); near(read('CLOUD_LIT'), [1.15, 0.80, 0.60])
  near(read('HILL'), [1, 1, 1]); near(read('HILL_WET'), [0, 0, 0]); near(read('SEA'), [1, 1, 1]); near(read('ROOM'), [1, 1, 1]); near([level('PANES')], [1])
  near(l.keyColor, hex(0xffdcab)); near(l.sky, hex(0xcfe3f2)); near(l.ground, hex(0xb58f70))
  near([l.keyPower, l.skyPower, level('WARMTH')], [2.6, 1.9, 0.75])
  const k = Math.hypot(95, 105, 60)
  near(l.key, [-95 / k, 105 / k, 60 / k])
  // Nada aceso ainda, fora uma ou outra janela ao longe.
  assert.deepEqual([level('LAMPS'), level('NEAR'), level('SHOPS'), level('FLOOD'), level('STARS')], [0, 0, 0, 0, 0])
  near([level('FAR')], [0.07])
})

test('luz: a chuva do fim de tarde também é a de sempre', () => {
  const l = daylight(GOLDEN, 1)
  near(read('HAZE'), hex(0x74808c)); near(read('ZENITH'), hex(0x3f4a57)); near(read('HALO'), [0, 0, 0])
  near(l.keyColor, hex(0x9fb0c4)); near(l.sky, hex(0xa9bbcf)); near([l.keyPower, l.skyPower, level('NEAR')], [0.6, 1.25, 0.55])
})

test('sol: arco de Florianópolis no verão', () => {
  assert.ok(up(12.22) > 84, 'quase a pino ao meio-dia')
  assert.ok(up(5) < 0 && up(5.6) > 0, 'nasce pouco depois das 5h20')
  assert.ok(up(19) > 0 && up(19.3) < 0, 'põe-se pouco depois das 19h')
  assert.ok(sunAt(6)[0] > 0.8 && sunAt(18)[0] < -0.8, 'nasce no leste e se põe no oeste')
  for (let h = 0; h < 24; h += 0.1) near([Math.hypot(...sunAt(h)), Math.hypot(...keyAt(h)), Math.hypot(...moonAt(h))], [1, 1, 1])
  for (let h = 0; h < 24; h += 0.1) assert.ok(keyAt(h)[1] > 0.55, 'a luz das sombras nunca fica rente ao chão')
})

test('luz: nada salta de uma hora para a outra', () => {
  for (const rain of [0, 1]) {
    let before = Array.from(day), powers = [0, 0], key: V3 = [0, 1, 0]
    for (let m = 0; m <= 24 * 60 + 1; m++) {
      const l = daylight(m / 60, rain), now = Array.from(day), dark = Math.max(l.keyPower, powers[0]) < 0.12
      // O astro que ilumina só troca (sol e lua) quando não ilumina quase nada.
      if (m) {
        now.forEach((v, i) => { if (i < 4 || i > 7) assert.ok(Math.abs(v - before[i]) < 0.2, `${m / 60}h, número ${i}: ${before[i]} para ${v}`) })
        if (!dark) assert.ok(Math.hypot(...l.key.map((v, i) => v - key[i])) < 0.02, `sombra saltou às ${m / 60}`)
        near([l.keyPower, l.skyPower], powers, 0.12)
      }
      before = now; powers = [l.keyPower, l.skyPower]; key = l.key
    }
  }
})

test('noite: escura no céu, acesa na cidade e ainda jogável', () => {
  daylight(GOLDEN, 0)
  const sunny = shine(read('HAZE'))
  for (const [hour, rain] of [[21.5, 0], [21.5, 1], [2, 0], [2, 1]]) {
    const l = daylight(hour, rain)
    assert.ok(night(hour) && shine(read('HAZE')) < sunny * 0.12, 'céu escuro')
    assert.equal(level('LAMPS'), 1)
    assert.ok(l.skyPower * shine(l.sky) > 0.25, `claridade mínima às ${hour}h, chuva ${rain}`)
  }
  daylight(21.5, 0)
  const evening = level('NEAR')
  daylight(2, 0)
  assert.ok(level('NEAR') < evening / 2, 'de madrugada quase todos dormem')
  daylight(13, 0)
  assert.deepEqual([level('LAMPS'), level('NEAR'), level('FLOOD')], [0, 0, 0])
})

test('relógio: 24 minutos por dia, com pôr do sol comprido para quem começa', () => {
  assert.equal(defaults().time, 'passa')
  const c = new DayClock(), run = (minutes: number) => { for (let t = 0; t < minutes * 60; t += 0.05) c.update(0.05) }
  assert.equal(c.hour, GOLDEN)
  run(4)
  assert.ok(c.hour < 18.7, 'a primeira entrega cabe no fim de tarde')
  run(5)
  assert.ok(night(c.hour))
  run(CYCLE - 9)
  assert.ok(Math.abs(c.hour - GOLDEN) < 0.05, `${c.hour}`)
  for (let m = 0; m < CYCLE; m += 0.13) near([minuteAt(hourAt(m))], [m], 1e-6)
  for (let m = 0; m < CYCLE; m += 0.1) assert.ok((hourAt(m + 0.1) - hourAt(m) + 24) % 24 > 0, 'nunca para nem volta')
})

test('relógio: hora fixa chega em poucos segundos, pelo caminho mais curto, e fica', () => {
  for (const mode of ['tarde', 'dia', 'noite'] as const) {
    const c = new DayClock()
    c.mode = mode
    let last = c.hour, seconds = 0
    while (c.hour !== FIXED[mode] && seconds < 30) {
      c.update(0.05)
      assert.ok(Math.abs(c.hour - last) < 0.1, 'o céu corre, não salta')
      last = c.hour
      seconds += 0.05
    }
    assert.ok(seconds < 9, `${mode}: ${seconds} s`)
    c.update(100)
    assert.equal(c.hour, FIXED[mode])
    c.begin()
    assert.equal(c.hour, GOLDEN, 'a abertura volta sempre ao fim de tarde')
    c.settle()
    assert.equal(c.hour, FIXED[mode])
  }
})

// ---- A regra dos materiais novos (docs/PLANO.md, "Luz") ----

const sources = (dir: URL): [string, string][] => readdirSync(dir, { withFileTypes: true }).flatMap((f): [string, string][] =>
  f.isDirectory() ? f.name === 'map' ? [] : sources(new URL(`${f.name}/`, dir)) : f.name.endsWith('.ts') ? [[f.name, readFileSync(new URL(f.name, dir), 'utf8')]] : [])
const files = sources(new URL('../src/', import.meta.url)).filter(([name]) => name !== 'daylight.ts')

/** Linhas de shader em que uma cor escrita à mão entra em luz, céu ou neblina. tom(...), que só multiplica, pode. */
function fixed(text: string): string[] {
  const color = /vec3\(\s*\d*\.\d+\s*,\s*\d*\.\d+\s*,\s*\d*\.\d+\s*\)/, flat = /vec3\(\s*(\d*\.\d+)\s*(?:,\s*\1\s*,\s*\1\s*)?\)/g
  return text.split('\n').filter((line) => /(totalEmissiveRadiance|outgoingLight|directDiffuse|indirectDiffuse|gl_FragColor|\b(sky|skyColor|sun|moon|haze|air|fog|lit|above|glow|halo|cloud|tint|shine)\b)[^;]*=/i.test(line)
    && color.test(line.replace(flat, '')))
}

test('regra: nenhum shader tem cor de céu, sol, neblina ou janela escrita à mão', () => {
  for (const [name, text] of files) assert.deepEqual(fixed(text), [], name)
  // O teste acusa mesmo: exemplos do que havia antes.
  for (const bad of ['vec3 sky = mix(vec3(0.85, 0.55, 0.36), vec3(0.20, 0.40, 0.60), t);', 'totalEmissiveRadiance += glass * vec3(1.0, 0.62, 0.27);', 'gl_FragColor = vec4(0.75, 0.82, 0.92, vA) * vec4(vec3(0.75, 0.82, 0.92), 1.0);'])
    assert.equal(fixed(bad).length, 1, bad)
  for (const good of ['vec3 sky = mix(L_GLASS_LOW * tom(1.1, 1.2, 1.0), L_GLASS_HIGH, t);', 'totalEmissiveRadiance += glass * L_WINDOW;']) assert.deepEqual(fixed(good), [])
})

test('regra: luz da cena e material que ignora a luz só onde já se sabe por quê', () => {
  // Material Basic brilha igual de dia e à noite. Quem entra aqui é sombra, marcador do jogo ou lâmpada, ou passa por follows().
  const basic: Record<string, number> = { 'actors.ts': 2, 'carregar.ts': 1, 'cathedral.ts': 2, 'chunks.ts': 1, 'glow.ts': 3, 'market.ts': 1, 'marks.ts': 1, 'mira.ts': 2, 'overpass.ts': 1, 'solid.ts': 1, 'world.ts': 2 }
  const lamps: Record<string, number> = { 'world.ts': 2 }
  const count = (text: string, what: RegExp) => text.match(what)?.length ?? 0
  for (const [name, text] of files) {
    assert.equal(count(text, /new THREE\.MeshBasicMaterial\(/g), basic[name] ?? 0, `${name}: MeshBasicMaterial`)
    assert.equal(count(text, /new THREE\.(Directional|Hemisphere|Ambient|Point|Spot|RectArea)Light\(/g), lamps[name] ?? 0, `${name}: luzes`)
    // Shader próprio tem de ler a luz da hora; effects.ts só trata a imagem pronta.
    if (name !== 'effects.ts') assert.ok(count(text, /new THREE\.ShaderMaterial\(/g) <= count(text, /uDay/g), `${name}: ShaderMaterial sem uDay`)
  }
})

test('shader: todo L_ usado existe', () => {
  const known = new Set(LIGHT.match(/L_[A-Z_]+/g))
  for (const [name, text] of files) for (const use of text.match(/\bL_[A-Z_]+/g) ?? []) assert.ok(known.has(use), `${name}: ${use}`)
})
