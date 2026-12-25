/**
 * Prepara os pedestres detalhados: src/pessoas/<id>.bin e <id>.webp, a partir da biblioteca Microsoft Rocketbox (MIT).
 *
 * Uso: npm run pessoas            (precisa de Python com Pillow; baixa para data/raw/rocketbox o que faltar)
 *
 * Quem joga, o Davi, junta o corpo de um modelo com a cabeça de outro (DAVI, mais abaixo).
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
  lia: ['Adults/Female_Adult_01', 'f001', 'f_walk_cool_01'],
  nina: ['Adults/Female_Adult_13', 'f019', 'f_walk_neutral'],
  ruth: ['Professions/Business_Female_02', 'f015', 'f_walk_stroll_01'],
  oto: ['Adults/Male_Adult_05', 'm009', 'm_walk_stroll_01'],
  rui: ['Adults/Male_Adult_04', 'm006', 'm_walk_cool_01'],
}
/** Davi Antunes, quem joga: camisa xadrez, jeans e botas de quem veio da serra, com um rosto de 24 anos. */
const DAVI = { body: ['Professions/Delivery_Male_01', 'm112'], head: ['Adults/Male_Adult_06', 'm011'] }
/** Triângulos de cada versão: de perto, a meia distância e de longe. O Davi está sempre perto: a segunda é a da sombra. */
const LEVELS = [3400, 1100, 320], LEVELS_DAVI = [6400, 1600]
/** Quadros por segundo guardados; entre eles a placa de vídeo interpola. */
const RATE = { walk: 20, idle: 6, run: 30, sit: 4, talk: 8, wave: 9 }
/** Movimentos longos de que se guarda só um pedaço que emenda no próprio começo: menor e maior duração, em segundos. */
const PIECE = { sit: [3, 5], talk: [4, 6] }
/** Ossos que se mexem no jogo. Os outros (dedos, rosto) ficam parados em relação ao osso de que saem. */
const side = (names) => ['L', 'R'].flatMap((s) => names.map((n) => `Bip01_${s}_${n}`))
const BONES = [...['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head'].map((n) => `Bip01_${n}`), ...side(['Clavicle', 'UpperArm', 'Forearm', 'Hand', 'Thigh', 'Calf', 'Foot', 'Toe0'])]
/** Onde cada textura entra na folha de 768 x 512: posição e lado. */
const SHEET = { size: [768, 512], body: [0, 0, 512], head: [512, 0, 256], opacity: [512, 256, 256] }
const SHEET_DAVI = { size: [1536, 1024], body: [0, 0, 1024], head: [1024, 0, 512] }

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
const clip = async (name) => (await fbx(`Animations/all_animations_max_motextr_${/_(walk|run)_/.test(name) ? 'xy' : 'static'}/${name}.max.fbx`)).animations[0]

/** De centímetros, olhando para +z, para metros, olhando para -z, como no jogo. */
const TO_GAME = new THREE.Matrix4().makeRotationY(Math.PI).scale(new THREE.Vector3(0.01, 0.01, 0.01))

/** stand: altura do quadril em pé na biblioteca. Deixa a pessoa em um instante do movimento, sem sair do lugar, e devolve a matriz de cada osso a partir da pose original. */
function poser(root, mesh, stand) {
  const hips = root.getObjectByName('Bip01'), high = hips.position.y, { bones, boneInverses } = mesh.skeleton
  const back = TO_GAME.clone().invert(), bind = mesh.bindMatrix
  const now = () => {
    root.updateMatrixWorld(true)
    return bones.map((bone, i) => TO_GAME.clone().multiply(bone.matrixWorld).multiply(boneInverses[i]).multiply(bind).multiply(back))
  }
  const at = (motion, time) => {
    for (const track of motion.tracks) {
      const [name, what] = track.name.split('.'), bone = root.getObjectByName(name)
      // Só rotações: o comprimento dos ossos é o de cada pessoa.
      if (bone && what === 'quaternion') bone.quaternion.fromArray(track.createInterpolant().evaluate(time)).normalize()
      if (name !== 'Bip01' || what !== 'position') continue
      const v = track.values, spot = track.createInterpolant().evaluate(time), part = time / motion.duration, n = v.length - 3
      const line = (k) => v[k] + (v[n + k] - v[k]) * part, scale = high / stand
      hips.position.set((spot[0] - line(0)) * scale, spot[1] * scale, (spot[2] - line(2)) * scale)
    }
    return now()
  }
  return Object.assign(at, { now })
}

/** Uma pessoa pronta para medir: malha, ossos e texturas. */
async function open([folder, prefix]) {
  const root = await fbx(`Avatars/${folder}/Export/${folder.split('/')[1]}.fbx`)
  let mesh
  root.traverse((o) => { if (o.isSkinnedMesh) mesh = o })
  root.updateMatrixWorld(true)
  const { bones } = mesh.skeleton, texture = (kind) => raw(`Avatars/${folder}/Textures/${prefix}_${kind}_color.tga`)
  return { root, mesh, bones, texture, kinds: [mesh.material].flat().map((m) => m.name.split('_').pop()) }
}
const mix = (weights, list) => {
  const m = new THREE.Matrix4().set(...Array(16).fill(0))
  for (const [bone, w] of weights) list[bone].elements.forEach((e, k) => { m.elements[k] += e * w })
  return m
}

/** Vértices e triângulos da pessoa. head: de quem vem a cabeça, se for de outro modelo, encaixada osso por osso. */
function shape(own, sheet, calm, near, index, head) {
  const seen = new Map(), order = [], verts = [], p = new THREE.Vector3(), n = new THREE.Vector3()
  for (const from of head ? [own, head] : [own]) {
    const { position, normal, uv, skinIndex, skinWeight } = from.mesh.geometry.attributes
    const same = from.bones.map((b) => own.bones.findIndex((o) => o.name === b.name))
    const fit = from === own ? null : from.bones.map((_, i) => own.mesh.skeleton.boneInverses[same[i]].clone().invert().multiply(from.mesh.skeleton.boneInverses[i]))
    for (const { start, count, materialIndex } of from.mesh.geometry.groups) {
      const kind = from.kinds[materialIndex]
      // Do outro modelo vem só a cabeça; sem as mechas soltas, o cabelo fica curto.
      if (!sheet[kind] || (head && kind !== (from === own ? 'body' : 'head'))) continue
      for (let i = start; i < start + count; i++) {
        const all = [0, 1, 2, 3].map((k) => [skinIndex.getComponent(i, k), skinWeight.getComponent(i, k)]).filter(([, w]) => w > 0), whole = all.reduce((s, [, w]) => s + w, 0)
        const pull = all.map(([b, w]) => [same[b], w / whole]), merged = new Map()
        for (const [b, w] of pull) merged.set(near[b], (merged.get(near[b]) ?? 0) + w)
        // Três ossos por vértice bastam.
        const top = [...merged].sort((a, b) => b[1] - a[1]).slice(0, 3), sum = top.reduce((s, [, w]) => s + w, 0), few = top.map(([b, w]) => [b, w / sum])
        const move = mix(few.map(([b, w]) => [index[b], w]), calm).invert().multiply(mix(pull, calm)).multiply(TO_GAME)
        if (fit) move.multiply(mix(all.map(([b, w]) => [b, w / whole]), fit))
        p.fromBufferAttribute(position, i).applyMatrix4(move)
        n.fromBufferAttribute(normal, i).transformDirection(move)
        const [x, y, size] = sheet[kind], [W, H] = sheet.size
        const u = Math.min(1, Math.max(0, uv.getX(i))), t = Math.min(1, Math.max(0, uv.getY(i)))
        const vert = [p.x, p.y, p.z, n.x, n.y, n.z, (x + u * size) / W, 1 - (y + (1 - t) * size) / H, ...[0, 1, 2].flatMap((k) => few[k] ?? [0, 0])]
        const key = vert.map((e, k) => e.toFixed(k < 3 ? 4 : 2 + Number(k > 5))).join()
        if (!seen.has(key)) {
          seen.set(key, verts.length)
          verts.push(vert)
        }
        order.push(seen.get(key))
      }
    }
  }
  return { order, verts }
}

/** Dobra um membro de dois ossos até o alvo, em metros do jogo; bend: para que lado aponta o joelho ou o cotovelo. */
function reach(root, [upper, lower, end], target, bend) {
  const at = (name) => new THREE.Vector3().setFromMatrixPosition(root.getObjectByName(name).matrixWorld).applyMatrix4(TO_GAME)
  const home = TO_GAME.clone().invert(), a = at(upper), one = a.distanceTo(at(lower)), two = at(lower).distanceTo(at(end))
  const way = target.clone().sub(a), far = Math.min(way.length(), (one + two) * 0.999)
  way.normalize()
  const along = (one ** 2 - two ** 2 + far ** 2) / (2 * far), out = bend.clone().addScaledVector(way, -bend.dot(way)).normalize()
  const joint = a.clone().addScaledVector(way, along).addScaledVector(out, Math.sqrt(Math.max(0, one ** 2 - along ** 2)))
  for (const [bone, tip, goal] of [[upper, lower, joint], [lower, end, a.clone().addScaledVector(way, far)]]) {
    const b = root.getObjectByName(bone), from = at(tip).sub(at(bone)).transformDirection(home), to = goal.clone().sub(at(bone)).transformDirection(home)
    turn(root, b, new THREE.Quaternion().setFromUnitVectors(from, to))
  }
}
/** Gira um osso no espaço de fora, sem mexer no lugar dele. */
function turn(root, bone, by) {
  const up = bone.parent.getWorldQuaternion(new THREE.Quaternion())
  bone.quaternion.premultiply(up.clone().invert().multiply(by).multiply(up))
  root.updateMatrixWorld(true)
}

/** Uma volta dos pedais, com as medidas de src/bikes.ts: a origem é a da bicicleta, no chão embaixo do selim. */
function riding(own, at, idle, total) {
  const { root } = own, hips = root.getObjectByName('Bip01'), feet = ['L', 'R'].map((s) => `Bip01_${s}_Foot`)
  const lean = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.3), chin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.22)
  return Array.from({ length: total + 1 }, (_, i) => {
    at(idle, 0)
    const flat = feet.map((f) => root.getObjectByName(f).getWorldQuaternion(new THREE.Quaternion()))
    hips.position.set(0, 104, -7)
    root.updateMatrixWorld(true)
    turn(root, root.getObjectByName('Bip01_Spine'), lean)
    turn(root, root.getObjectByName('Bip01_Neck'), chin)
    for (const [k, s] of ['L', 'R'].entries()) {
      const out = s === 'L' ? -1 : 1, round = ((i % total) / total) * Math.PI * 2 + k * Math.PI
      // O tornozelo fica acima e atrás do pedal, que apoia a frente do pé.
      reach(root, [`Bip01_${s}_Thigh`, `Bip01_${s}_Calf`, feet[k]], new THREE.Vector3(out * 0.115, 0.29 + 0.17 * Math.cos(round) + 0.125, -0.14 - 0.17 * Math.sin(round) + 0.1), new THREE.Vector3(out * 0.16, 0.2, -1))
      const foot = root.getObjectByName(feet[k]), now = foot.getWorldQuaternion(new THREE.Quaternion())
      turn(root, foot, flat[k].clone().multiply(now.invert()))
      reach(root, [`Bip01_${s}_UpperArm`, `Bip01_${s}_Forearm`, `Bip01_${s}_Hand`], new THREE.Vector3(out * 0.27, 1.07, -0.31), new THREE.Vector3(out * 0.6, -1, 0.3))
    }
    return at.now()
  })
}

/** Em que parte do movimento, de 0 a 1, o pé esquerdo está mais à frente. Alinha andar e correr. */
function leading(own, at, motion) {
  let best = 0, far = Infinity
  for (let i = 0; i < 60; i++) {
    at(motion, (i / 60) * motion.duration)
    const { z } = new THREE.Vector3().setFromMatrixPosition(own.root.getObjectByName('Bip01_L_Foot').matrixWorld).applyMatrix4(TO_GAME)
    if (z < far) [far, best] = [z, i / 60]
  }
  return best
}

/** O pedaço de um movimento longo que melhor emenda no próprio começo: início e duração. lively: prefere onde os braços se mexem mais. */
function piece({ tracks, duration }, [least, most], lively) {
  const turns = tracks.filter((t) => t.name.endsWith('.quaternion') && BONES.includes(t.name.split('.')[0])).map((t) => t.createInterpolant()), step = 0.1
  const poses = Array.from({ length: Math.floor(duration / step) }, (_, i) => turns.map((t) => [...t.evaluate(i * step)]))
  const arms = tracks.filter((t) => t.name.endsWith('.quaternion') && BONES.includes(t.name.split('.')[0])).flatMap((t, k) => /Arm|Forearm/.test(t.name) ? [k] : [])
  let best = Infinity, found = [0, most]
  for (let a = 0; a < poses.length; a++) for (let b = a + Math.round(least / step); b <= Math.min(poses.length - 1, a + Math.round(most / step)); b++) {
    // Conta a pose e também para onde ela vai.
    let off = 0
    for (const d of b + 1 < poses.length ? [0, 1] : [0]) poses[a + d].forEach((q, k) => { off += 1 - Math.abs(q.reduce((sum, v, j) => sum + v * poses[b + d][k][j], 0)) })
    if (lively) {
      let busy = 0
      for (let i = a; i < b; i++) for (const k of arms) busy += 1 - Math.abs(poses[i][k].reduce((sum, v, j) => sum + v * poses[a][k][j], 0))
      off = (off + 0.01) / (busy / (b - a))
    }
    if (off < best) [best, found] = [off, [a * step, (b - a) * step]]
  }
  return found
}

async function build(id, { source, head, sheet, want, clips, paint = '' }) {
  const own = await open(source), other = head && await open(head), { bones } = own, idle = await clip(clips.idle), at = poser(own.root, own.mesh, idle.tracks.find((t) => t.name === 'Bip01.position').values[1])
  const near = bones.map((bone) => {
    let b = bone
    while (b && !BONES.includes(b.name)) b = b.parent
    return b ? BONES.indexOf(b.name) : 0
  })
  const index = BONES.map((name) => bones.findIndex((b) => b.name === name))
  if (index.includes(-1)) throw new Error(`${id}: falta ${BONES[index.indexOf(-1)]}`)
  // Mãos relaxadas do próprio movimento, em vez dos dedos esticados da pose original.
  const { order, verts } = shape(own, sheet, at(idle, 0), near, index, other)

  // As versões leves aproveitam os vértices da de perto.
  const spots = new Float32Array(verts.flatMap((e) => e.slice(0, 3))), traits = new Float32Array(verts.flatMap((e) => e.slice(3, 8)))
  let list = new Uint32Array(order)
  const levels = want.map((count) => {
    ;[list] = MeshoptSimplifier.simplifyWithAttributes(list, spots, 3, traits, 5, [0.3, 0.3, 0.3, 0.6, 0.6], null, count * 3, 0.2, [])
    if (list.length > count * 3 * 1.2) [list] = MeshoptSimplifier.simplifySloppy(list, spots, 3, null, count * 3, 0.2)
    return list
  })
  const place = new Map(), kept = []
  for (const i of levels.flatMap((l) => [...l])) if (!place.has(i)) {
    place.set(i, kept.length)
    kept.push(verts[i])
  }

  // Tudo em inteiros de 16 bits, e depois os de 8. Posições: 1/8192 de metro.
  const fine = (x) => {
    const k = Math.round(x * 8192)
    if (Math.abs(k) > 32767) throw new Error(`${id}: ${x} não cabe`)
    return k
  }
  const motion = [], about = {}
  for (const [name, file] of Object.entries(clips)) {
    let frames, seconds = 0, stride = 0
    if (name === 'ride') frames = riding(own, at, idle, 24)
    else {
      const m = await clip(file), travel = m.tracks.find((t) => t.name === 'Bip01.position').values
      const [begin, long] = PIECE[name] ? piece(m, PIECE[name], name === 'talk') : [0, m.duration]
      seconds = long
      stride = (travel.at(-1) - travel[2]) / 100
      const total = Math.round(seconds * RATE[name]), first = clips.run && stride > 0.5 ? leading(own, at, m) : 0
      // O último quadro repete o primeiro, para a volta emendar.
      frames = Array.from({ length: total + 1 }, (_, i) => at(m, (begin + ((i % total) / total) * seconds + first * m.duration) % m.duration))
    }
    about[name] = { from: motion.length, frames: frames.length, seconds: +seconds.toFixed(3), stride: +stride.toFixed(3) }
    // Cada osso só gira e se desloca: quatro números para o giro e três para o lugar.
    const spot = new THREE.Vector3(), spin = new THREE.Quaternion(), size = new THREE.Vector3()
    motion.push(...frames.map((m) => index.flatMap((b) => {
      m[b].decompose(spot, spin, size)
      return [...spin.toArray().map((v) => Math.round(v * 32767)), ...spot.toArray().map(fine)]
    })))
  }
  const title = { vertices: kept.length, levels: levels.map((l) => l.length), bones: BONES.length, frames: motion.length, clips: about }
  const parts = [
    new Int16Array(kept.flatMap((e) => e.slice(0, 3).map(fine))), new Uint16Array(kept.flatMap((e) => e.slice(6, 8).map((c) => Math.round(c * 65535)))),
    new Int16Array(motion.flat()), new Uint16Array(levels.flatMap((l) => [...l].map((i) => place.get(i)))),
    new Int8Array(kept.flatMap((e) => e.slice(3, 6).map((c) => Math.round(c * 127)))), new Uint8Array(kept.flatMap((e) => [e[8], e[10], e[12]])),
    new Uint8Array(kept.flatMap((e) => [e[9], e[11], e[13]].map((w) => Math.round(w * 255)))),
  ]
  const text = Buffer.from(JSON.stringify(title)), start = Buffer.alloc(4 + Math.ceil(text.length / 4) * 4, 32)
  start.writeUInt32LE(start.length - 4)
  text.copy(start, 4)
  const file = Buffer.concat([start, ...parts.map((a) => Buffer.from(a.buffer))])
  writeFileSync(`${OUT}${id}.bin`, file)

  const images = []
  for (const kind of new Set((other ?? own).kinds)) if (sheet[kind]) images.push([await (other && kind !== 'body' ? other : own).texture(kind), ...sheet[kind]])
  const face = await (other ?? own).texture('head'), beard = other && await own.texture('head')
  const done = spawnSync('python3', ['-c', `
import json, sys
from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter
size, images, out, face, beard = json.loads(sys.argv[1])
tone = Image.open(face).convert("YCbCr").resize((384, 384)).crop((172, 146, 212, 152)).resize((1, 1), Image.BOX).getpixel((0, 0))
sheet = Image.new("RGBA", size, (40, 30, 26, 255))
for path, x, y, side in images:
    im = Image.open(path).convert("RGBA").resize((side, side), Image.LANCZOS)
${(paint || CLOTH).replace(/^/gm, '    ')}
    sheet.paste(im, (x, y))
sheet.save(out, quality=${head ? 80 : 74}, method=6)
`, JSON.stringify([sheet.size, images, `${OUT}${id}.webp`, face, beard ?? null])], { stdio: ['ignore', 'inherit', 'inherit'] })
  if (done.status) throw new Error(`${id}: a textura falhou`)
  console.log(id.padEnd(6), `${levels.map((l) => l.length / 3).join(' / ')} triângulos, ${kept.length} vértices,`, Math.round(file.length / 1024), '+', Math.round(readFileSync(`${OUT}${id}.webp`).length / 1024), 'KB')
}

/** Marca a pele das mãos e braços com transparência 0,8: o que ficou em 1 é roupa, e o jogo muda a cor dela de pessoa para pessoa. */
const CLOTH = `
if "body_color" in path:
    near = [c.point(lambda v, t=t, d=d: 255 if abs(v - t) < d else 0) for c, t, d in zip(im.convert("RGB").convert("YCbCr").split(), tone, (75, 13, 13))]
    skin = ImageChops.multiply(ImageChops.multiply(near[0], near[1]), near[2]).filter(ImageFilter.MedianFilter(5))
    # Mancha solta em calça marrom não é pele: só vale onde há bastante junto.
    core = skin.filter(ImageFilter.BoxBlur(12)).point(lambda v: 255 if v > 158 else 0).filter(ImageFilter.MaxFilter(21))
    skin = ImageChops.multiply(skin, core)
    im.putalpha(skin.point(lambda v: 204 if v > 127 else 255))
`

/** Rosto do Davi: sem o cordão do modelo, pele de quem trabalha no sol e a barba por fazer. */
const FACE = `
if "head_color" in path:
    k = side / 384
    skin = im.crop((0, round(206 * k), side, round(226 * k))).resize((side, round(56 * k)), Image.BICUBIC)
    hide = Image.new("L", skin.size, 0)
    ImageDraw.Draw(hide).rectangle((round(46 * k), round(6 * k), round(318 * k), skin.size[1]), fill=255)
    im.paste(skin, (0, round(222 * k)), hide.filter(ImageFilter.GaussianBlur(3 * k)))
    rough = Image.open(beard).convert("RGBA").resize((side, side), Image.LANCZOS)
    where = Image.new("L", (side, side), 0)
    ImageDraw.Draw(where).polygon([(round(a * k), round(b * k)) for a, b in ((118, 138), (165, 142), (192, 136), (219, 142), (266, 138), (258, 176), (228, 204), (192, 210), (156, 204), (126, 176))], fill=62)
    im = Image.composite(rough, im, where.filter(ImageFilter.GaussianBlur(7 * k)))
    r, g, b, a = im.split()
    im = Image.merge("RGBA", (r.point(lambda v: v * 0.95), g.point(lambda v: v * 0.88), b.point(lambda v: v * 0.82), a))
elif "body_color" in path:
    im = ImageEnhance.Color(im).enhance(0.8)
`

mkdirSync(RAW, { recursive: true })
await MeshoptSimplifier.ready
// Só alguns: npm run pessoas -- davi ana
const only = process.argv.slice(2), wanted = (id) => !only.length || only.includes(id)
for (const [id, [folder, prefix, walk]] of Object.entries(PEOPLE)) if (wanted(id))
  await build(id, { source: [folder, prefix], sheet: SHEET, want: LEVELS, clips: {
    walk, idle: `${walk[0]}_idle_look_around_01`, sit: `${walk[0]}_sit_chair_breathe_01`, talk: `${walk[0]}_gestic_talk_neutral_01`, wave: `${walk[0]}_wave_01`,
  } })
if (wanted('davi')) await build('davi', {
  source: DAVI.body, head: DAVI.head, sheet: SHEET_DAVI, want: LEVELS_DAVI, paint: FACE,
  clips: { walk: 'm_walk_neutral', idle: 'm_idle_breathe_01', run: 'm_run_fast_01', sit: 'm_sit_chair_breathe_01', ride: '' },
})
writeFileSync(`${OUT}LICENSE.txt`, readFileSync(await raw('../LICENSE.md')))
