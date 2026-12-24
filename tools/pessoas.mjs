/**
 * Prepara os pedestres detalhados: src/pessoas/<id>.bin e <id>.webp, a partir da biblioteca Microsoft Rocketbox (MIT).
 *
 * Uso: npm run pessoas            (precisa de Python com Pillow; baixa para data/raw/rocketbox o que faltar)
 *
 * Pessoa nova: uma linha em PEOPLE e um nome em GENTE (src/pessoas/index.ts). O formato do .bin é lido por src/pessoas/ler.ts.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// O leitor de FBX só precisa disto do navegador, para as texturas que aqui não interessam.
globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {} }) }
const THREE = await import('three')
const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js')
const { MeshoptSimplifier } = await import('meshoptimizer')

const RAW = fileURLToPath(new URL('../data/raw/rocketbox/', import.meta.url)), OUT = fileURLToPath(new URL('../src/pessoas/', import.meta.url))
// Versão fixa, para o mesmo comando dar sempre os mesmos arquivos.
const SITE = 'https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/'

/** id: pasta de origem, prefixo das texturas e jeito de andar. */
const PEOPLE = {
  ana: ['Adults/Female_Adult_17', 'f006', 'f_walk_neutral'],
  bia: ['Adults/Female_Adult_08', 'f008', 'f_walk_cool_01'],
  carla: ['Adults/Female_Adult_03', 'f003', 'f_walk_stroll_01'],
  dora: ['Adults/Female_Party_02', 'f022', 'f_walk_neutral'],
  elisa: ['Professions/Business_Female_01', 'f014', 'f_walk_fast_01'],
  fabio: ['Adults/Male_Adult_01', 'm002', 'm_walk_cool_01'],
  gil: ['Adults/Male_Adult_11', 'm001', 'm_walk_neutral'],
  helio: ['Adults/Male_Adult_12', 'm007', 'm_walk_cool_01'],
  ivo: ['Adults/Male_Adult_14', 'm012', 'm_walk_stroll_01'],
  jorge: ['Professions/Wood_Male_01', 'm110', 'm_walk_neutral'],
}
/** Triângulos de cada versão: de perto, a meia distância e de longe. */
const LEVELS = [3400, 1100, 320]
/** Quadros por segundo guardados; entre eles a placa de vídeo interpola. */
const RATE = { walk: 20, idle: 8 }
/** Ossos que se mexem no jogo. Os outros (dedos, rosto) ficam parados em relação ao osso de que saem. */
const side = (names) => ['L', 'R'].flatMap((s) => names.map((n) => `Bip01_${s}_${n}`))
const BONES = [...['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head'].map((n) => `Bip01_${n}`), ...side(['Clavicle', 'UpperArm', 'Forearm', 'Hand', 'Thigh', 'Calf', 'Foot', 'Toe0'])]
/** Onde cada textura entra na folha de 768 x 512: posição e lado. */
const SHEET = { size: [768, 512], body: [0, 0, 512], head: [512, 0, 256], opacity: [512, 256, 256] }

async function raw(path) {
  const file = RAW + path.split('/').pop()
  if (!existsSync(file)) {
    const got = await fetch(SITE + path)
    if (!got.ok) throw new Error(`${got.status} em ${SITE + path}`)
    writeFileSync(file, Buffer.from(await got.arrayBuffer()))
  }
  return file
}
async function fbx(path) {
  const b = readFileSync(await raw(path))
  return new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '')
}
const clip = async (name) => (await fbx(`Animations/all_animations_max_motextr_${name.includes('_walk_') ? 'xy' : 'static'}/${name}.max.fbx`)).animations[0]

/** De centímetros, olhando para +z, para metros, olhando para -z, como no jogo. */
const TO_GAME = new THREE.Matrix4().makeRotationY(Math.PI).scale(new THREE.Vector3(0.01, 0.01, 0.01))

/** Deixa a pessoa em um instante do movimento, sem sair do lugar, e devolve a matriz de cada osso a partir da pose original. */
function poser(root, mesh) {
  const hips = root.getObjectByName('Bip01'), high = hips.position.y, { bones, boneInverses } = mesh.skeleton
  const back = TO_GAME.clone().invert(), bind = mesh.bindMatrix
  return (motion, time) => {
    for (const track of motion.tracks) {
      const [name, what] = track.name.split('.'), bone = root.getObjectByName(name)
      // Só rotações: o comprimento dos ossos é o de cada pessoa.
      if (bone && what === 'quaternion') bone.quaternion.fromArray(track.createInterpolant().evaluate(time)).normalize()
      if (name !== 'Bip01' || what !== 'position') continue
      const v = track.values, now = track.createInterpolant().evaluate(time), part = time / motion.duration, n = v.length - 3
      const line = (k) => v[k] + (v[n + k] - v[k]) * part, scale = high / v[1]
      hips.position.set((now[0] - line(0)) * scale, now[1] * scale, (now[2] - line(2)) * scale)
    }
    root.updateMatrixWorld(true)
    return bones.map((bone, i) => TO_GAME.clone().multiply(bone.matrixWorld).multiply(boneInverses[i]).multiply(bind).multiply(back))
  }
}

async function build(id, [folder, prefix, walkName]) {
  const root = await fbx(`Avatars/${folder}/Export/${folder.split('/')[1]}.fbx`)
  let mesh
  root.traverse((o) => { if (o.isSkinnedMesh) mesh = o })
  root.updateMatrixWorld(true)
  const { bones } = mesh.skeleton, at = poser(root, mesh)
  const walk = await clip(walkName), idle = await clip(`${walkName[0]}_idle_look_around_01`)
  const near = bones.map((bone) => {
    let b = bone
    while (!BONES.includes(b.name)) b = b.parent
    return BONES.indexOf(b.name)
  })
  const index = BONES.map((name) => bones.findIndex((b) => b.name === name))
  if (index.includes(-1)) throw new Error(`${id}: falta ${BONES[index.indexOf(-1)]}`)
  // Mãos relaxadas do próprio movimento, em vez dos dedos esticados da pose original.
  const calm = at(idle, 0), g = mesh.geometry, { position, normal, uv, skinIndex, skinWeight } = g.attributes
  const materials = [mesh.material].flat().map((m) => m.name.split('_').pop())
  const seen = new Map(), order = [], verts = []
  const p = new THREE.Vector3(), q = new THREE.Vector3(), v = new THREE.Vector3(), n = new THREE.Vector3()
  const blend = (weights, list) => {
    const m = new THREE.Matrix4().set(...Array(16).fill(0))
    for (const [bone, w] of weights) list[bone].elements.forEach((e, k) => { m.elements[k] += e * w })
    return m
  }
  for (const { start, count, materialIndex } of g.groups) for (let i = start; i < start + count; i++) {
    const all = [0, 1, 2, 3].map((k) => [skinIndex.getComponent(i, k), skinWeight.getComponent(i, k)]).filter(([, w]) => w > 0)
    const merged = new Map()
    for (const [b, w] of all) merged.set(near[b], (merged.get(near[b]) ?? 0) + w)
    // Três ossos por vértice bastam.
    const top = [...merged].sort((a, b) => b[1] - a[1]).slice(0, 3), sum = top.reduce((s, [, w]) => s + w, 0), whole = all.reduce((s, [, w]) => s + w, 0)
    const own = top.map(([b, w]) => [b, w / sum]), fix = blend(own.map(([b, w]) => [index[b], w]), calm).invert().multiply(blend(all.map(([b, w]) => [b, w / whole]), calm))
    p.fromBufferAttribute(position, i).applyMatrix4(TO_GAME).applyMatrix4(fix)
    n.fromBufferAttribute(normal, i).transformDirection(TO_GAME).transformDirection(fix)
    const [x, y, size] = SHEET[materials[materialIndex]], [W, H] = SHEET.size
    const u = Math.min(1, Math.max(0, uv.getX(i))), t = Math.min(1, Math.max(0, uv.getY(i)))
    const vert = [p.x, p.y, p.z, n.x, n.y, n.z, (x + u * size) / W, 1 - (y + (1 - t) * size) / H, ...[0, 1, 2].flatMap((k) => own[k] ?? [0, 0])]
    const key = vert.map((e, k) => e.toFixed(k < 3 ? 4 : 2 + Number(k > 5))).join()
    if (!seen.has(key)) {
      seen.set(key, verts.length)
      verts.push(vert)
    }
    order.push(seen.get(key))
  }

  // As versões leves aproveitam os vértices da de perto.
  const spots = new Float32Array(verts.flatMap((e) => e.slice(0, 3))), traits = new Float32Array(verts.flatMap((e) => e.slice(3, 8)))
  let list = new Uint32Array(order), error = 0
  const levels = LEVELS.map((want) => {
    ;[list, error] = MeshoptSimplifier.simplifyWithAttributes(list, spots, 3, traits, 5, [0.3, 0.3, 0.3, 0.6, 0.6], null, want * 3, 0.2, [])
    if (list.length > want * 3 * 1.2) [list, error] = MeshoptSimplifier.simplifySloppy(list, spots, 3, null, want * 3, 0.2)
    return list
  })
  const place = new Map(), kept = []
  for (const i of levels.flatMap((l) => [...l])) if (!place.has(i)) {
    place.set(i, kept.length)
    kept.push(verts[i])
  }

  const frames = (motion, rate) => {
    const total = Math.round(motion.duration * rate)
    // O último quadro repete o primeiro, para a volta emendar.
    return Array.from({ length: total + 1 }, (_, i) => {
      const m = at(motion, (i % total) / total * motion.duration)
      return index.flatMap((b) => { const e = m[b].elements; return [0, 1, 2].flatMap((r) => [e[r], e[r + 4], e[r + 8], e[r + 12]]) })
    })
  }
  const steps = frames(walk, RATE.walk), rest = frames(idle, RATE.idle)
  const travel = walk.tracks.find((t) => t.name === 'Bip01.position').values, scale = root.getObjectByName('Bip01') ? 0.01 : 1
  const head = {
    vertices: kept.length, levels: levels.map((l) => l.length), bones: BONES.length, walk: steps.length, idle: rest.length,
    stride: +((travel.at(-1) - travel[2]) * scale).toFixed(3), pace: +(((travel.at(-1) - travel[2]) * scale) / walk.duration).toFixed(3), look: +idle.duration.toFixed(3),
  }
  // Tudo em inteiros de 16 bits, e depois os de 8. Posições e matrizes: 1/8192 de metro.
  const fine = (x) => {
    const k = Math.round(x * 8192)
    if (Math.abs(k) > 32767) throw new Error(`${id}: ${x} não cabe`)
    return k
  }
  const parts = [
    new Int16Array(kept.flatMap((e) => e.slice(0, 3).map(fine))), new Uint16Array(kept.flatMap((e) => e.slice(6, 8).map((c) => Math.round(c * 65535)))),
    new Int16Array([...steps, ...rest].flat().map(fine)), new Uint16Array(levels.flatMap((l) => [...l].map((i) => place.get(i)))),
    new Int8Array(kept.flatMap((e) => e.slice(3, 6).map((c) => Math.round(c * 127)))), new Uint8Array(kept.flatMap((e) => [e[8], e[10], e[12]])),
    new Uint8Array(kept.flatMap((e) => [e[9], e[11], e[13]].map((w) => Math.round(w * 255)))),
  ]
  const text = Buffer.from(JSON.stringify(head)), title = Buffer.alloc(4 + Math.ceil(text.length / 4) * 4, 32)
  title.writeUInt32LE(title.length - 4)
  text.copy(title, 4)
  const file = Buffer.concat([title, ...parts.map((a) => Buffer.from(a.buffer))])
  writeFileSync(`${OUT}${id}.bin`, file)

  const images = []
  for (const kind of new Set(materials)) images.push([await raw(`Avatars/${folder}/Textures/${prefix}_${kind}_color.tga`), ...SHEET[kind]])
  const done = spawnSync('python3', ['-c', `
import json, sys
from PIL import Image
size, images, out = json.loads(sys.argv[1])
sheet = Image.new("RGBA", size, (40, 30, 26, 255))
for path, x, y, side in images:
    sheet.paste(Image.open(path).convert("RGBA").resize((side, side), Image.LANCZOS), (x, y))
sheet.save(out, quality=74, method=6)
`, JSON.stringify([SHEET.size, images, `${OUT}${id}.webp`])], { stdio: ['ignore', 'inherit', 'inherit'] })
  if (done.status) throw new Error(`${id}: a textura falhou`)
  console.log(id.padEnd(6), `${levels.map((l) => l.length / 3).join(' / ')} triângulos, ${kept.length} vértices, ${head.pace} m/s,`, Math.round(file.length / 1024), '+', Math.round(readFileSync(`${OUT}${id}.webp`).length / 1024), 'KB')
}

mkdirSync(RAW, { recursive: true })
await MeshoptSimplifier.ready
for (const [id, person] of Object.entries(PEOPLE)) await build(id, person)
writeFileSync(`${OUT}LICENSE.txt`, readFileSync(await raw('../LICENSE.md')))
