import * as THREE from 'three'
import { landTexture } from './drape.ts'
import { PAVING } from './textures.ts'

/**
 * Superfícies com GLSL próprio sobre o material simples do Three: reboco, vidro, petit-pavé, asfalto e folhas.
 * Quem cria um material dá a ele um destes nomes; os demais ficam como estão.
 */
const NAMES = ['calcada', 'pedra', 'lajota', 'asfalto', 'grama', 'fachada', 'reboco', 'folhas']
const FLOORS = ['calcada', 'pedra', 'lajota', 'asfalto', 'grama']

/** plain = material simples; dry = trabalhado; wet = trabalhado e molhado; mirror = molhado com reflexo da cena. */
export type Finish = 'plain' | 'dry' | 'wet' | 'mirror'

const NOISE = /* glsl */`
  float sfHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  // Ruído suave: valor em x, inclinação em yz.
  vec3 sfNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
    float a = sfHash(i), b = sfHash(i + vec2(1, 0)), c = sfHash(i + vec2(0, 1)), d = sfHash(i + vec2(1, 1));
    return vec3(mix(mix(a, b, u.x), mix(c, d, u.x), u.y), du * vec2(mix(b - a, d - c, u.y), mix(c - a, d - b, u.x)));
  }
  uniform vec3 uSkyLow, uSkyHigh;
  vec3 sfSky(vec3 r) { return mix(uSkyLow, uSkyHigh, smoothstep(0.0, 0.7, r.y)); }`


const SLAB = 'vec2 tilt = (sfNoise(vSpot.xz * 9.0).yz * 0.12 + sfNoise(vSpot.xz * 31.0).yz * 0.1) * near; float gloss = 0.35;'
/** Inclinação e brilho de cada piso. near: some de longe, para não cintilar. */
const FLOOR: Record<string, string> = {
  calcada: 'vec4 relief = texture2D(uRelief, vMapUv); vec2 tilt = (uTurn * (relief.xy * 2.0 - 1.0)) * near; float gloss = relief.z;',
  // Paralelepípedo e blocos: o claro e escuro do próprio desenho serve de altura.
  pedra: `float here = dot(sampledDiffuseColor.rgb, vec3(0.33)), texel = 1.5 / 512.0;
    vec2 lift = vec2(dot(texture2D(map, vMapUv + vec2(texel, 0.0)).rgb, vec3(0.33)), dot(texture2D(map, vMapUv + vec2(0.0, texel)).rgb, vec3(0.33))) - here;
    vec2 tilt = (uTurn * lift * 1.6 + sfNoise(vSpot.xz * 21.0).yz * 0.12) * near; float gloss = smoothstep(0.12, 0.3, here) * 0.7;`,
  lajota: SLAB,
  asfalto: 'vec2 tilt = sfNoise(vSpot.xz * 38.0).yz * 0.22 * near; float gloss = 0.3;',
  grama: 'vec3 tuft = sfNoise(vSpot.xz * 5.0); vec2 tilt = (tuft.yz * 0.2 + sfNoise(vSpot.xz * 23.0).yz * 0.25) * near; float gloss = 0.0; diffuseColor.rgb *= 0.86 + 0.28 * tuft.x;',
}
const FLOOR_NORMAL = `
  #ifdef WET
    // Poças onde o ruído largo é alto; o resto fica só molhado.
    float pool = POOLS * uWet * smoothstep(0.42, 0.66, sfNoise(vSpot.xz * 0.33).x * 0.7 + sfNoise(vSpot.xz * 1.1).x * 0.3);
    tilt *= mix(1.0, mix(0.55, 0.03, pool), uWet);
    // Pingos: um anel por célula, cada um no seu tempo.
    vec2 cell = floor(vSpot.xz * 2.2), at = fract(vSpot.xz * 2.2) - 0.5;
    float born = sfHash(cell), age = fract(uTime * 1.3 + born);
    at -= (vec2(sfHash(cell + 7.0), born) - 0.5) * 0.4;
    float ring = length(at), wave = sin((ring - age * 0.45) * 42.0) * smoothstep(0.09, 0.0, abs(ring - age * 0.45)) * (1.0 - age);
    tilt += at / max(ring, 0.02) * wave * 0.22 * pool * uRain * smoothstep(22.0, 4.0, vViewPosition.z);
    diffuseColor.rgb *= mix(1.0, mix(0.62, 0.42, pool), uWet);
  #endif
  // As pedras inclinam a partir do próprio terreno, que pode estar em ladeira.
  vec3 wn = normalize(inverseTransformDirection(normal, viewMatrix) + vec3(-tilt.x, 0.0, tilt.y));
  normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);`
const FLOOR_LIGHT = `
  vec3 away = normalize(vSpot - cameraPosition), bounce = reflect(away, wn);
  float edge = pow(1.0 - max(dot(-away, wn), 0.0), 5.0);
  vec3 halfway = normalize(directLight.direction + geometryViewDir);
  vec3 shine = sfSky(bounce) * edge * 0.28 * gloss + directLight.color * pow(max(dot(normal, halfway), 0.0), 38.0) * 0.22 * gloss;
  #ifdef WET
    #ifdef MIRROR
      // O espelho é o plano do chão de quem joga; onde a rua se afasta dele, a poça volta a mostrar só o céu.
      float plane = (uMirrorPlane.w - dot(uMirrorPlane.xz, vSpot.xz)) / uMirrorPlane.y;
      vec4 m = uMirrorAt * vec4(vSpot.x, plane, vSpot.z, 1.0);
      vec3 seen = texture2D(uMirror, m.xy / m.w + (wn.xz - uMirrorPlane.xz) * vec2(0.35, 0.6) * mix(0.35, 1.0, pool)).rgb;
      seen = mix(seen, sfSky(bounce) * 0.7, smoothstep(0.25, 1.4, abs(vSpot.y - plane)));
    #else
      vec3 seen = sfSky(bounce) * 0.7;
    #endif
    shine = mix(shine, seen * mix(0.10, 0.30, pool) * (1.0 + 2.2 * edge) * SHINE, uWet);
  #endif
  totalEmissiveRadiance += shine;`

const WALL = `
  vec3 wn = inverseTransformDirection(normal, viewMatrix);
  vec2 flatAt = abs(wn.y) > 0.6 ? vSpot.xz : vec2(vSpot.x * wn.z - vSpot.z * wn.x, vSpot.y);
  float near = smoothstep(38.0, 4.0, vViewPosition.z);
  vec3 coarse = sfNoise(flatAt * 1.7), fine = sfNoise(flatAt * vec2(13.0, 17.0)), grit = sfNoise(flatAt * 47.0);
  float plaster = PLASTER;
  #ifdef WET
    diffuseColor.rgb *= 1.0 - 0.38 * uWet * smoothstep(0.6, 0.9, wn.y);
  #endif
  // Reboco: ondulação da colher, grão fino, escorrido de chuva e umidade no rodapé.
  float streak = sfNoise(vec2(flatAt.x * 3.1, flatAt.y * 0.22)).x * sfNoise(vec2(flatAt.x * 9.0, flatAt.y * 0.4)).x;
  float damp = smoothstep(1.5, 0.0, vSpot.y - vLow + coarse.x * 0.9);
  diffuseColor.rgb *= mix(vec3(1.0), (0.92 + 0.12 * coarse.x + 0.08 * (fine.x - 0.5) + 0.08 * (grit.x - 0.5) * near) * mix(vec3(1.0), vec3(0.74, 0.70, 0.66), clamp(streak * 0.5, 0.0, 1.0)) * mix(vec3(1.0), vec3(0.68, 0.68, 0.62), damp * 0.7), plaster);
  vec2 rough = (coarse.yz * 0.05 + fine.yz * 0.07 + grit.yz * 0.06 * near) * plaster;
  RELIEF
  vec3 side = normalize(abs(wn.y) > 0.6 ? vec3(1, 0, 0) : vec3(wn.z, 0.0, -wn.x)), up = cross(wn, side);
  wn = normalize(wn - side * rough.x - up * rough.y);
  normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);`

/** Vidro, madeira e reboco usam a máscara da textura das fachadas como mapa de altura. */
const BAY_RELIEF = `
  vec3 qx = dFdx(vSpot), qy = dFdy(vSpot); vec2 sx = dFdx(vBay), sy = dFdy(vBay);
  float layer = mix(vLook.x, vLook.y, other), step1 = 0.006;
  float hx = texture(uBays, vec3(vBay.x + step1, -vBay.y, layer)).a - texture(uBays, vec3(vBay.x - step1, -vBay.y, layer)).a;
  float hy = texture(uBays, vec3(vBay.x, -vBay.y - step1, layer)).a - texture(uBays, vec3(vBay.x, -vBay.y + step1, layer)).a;
  float turn = sign(sx.x * sy.y - sx.y * sy.x);
  vec3 along = normalize((qx * sy.y - qy * sx.y) * turn);
  wn = normalize(wn - (along * hx + vec3(0, 1, 0) * hy) * 0.9 * near);`
const BAY_LIGHT = `
  vec3 away = normalize(vSpot - cameraPosition), mirrored = reflect(away, wn);
  float edge = pow(1.0 - max(dot(-away, wn), 0.0), 4.0);
  totalEmissiveRadiance += glass * sfSky(mirrored) * (0.05 + 0.6 * edge);
  totalEmissiveRadiance += glass * directLight.color * pow(max(dot(normal, normalize(directLight.direction + geometryViewDir)), 0.0), 120.0) * 0.9;
  #ifdef WET
    // Fim de tarde chuvoso: parte das janelas está acesa.
    float lit = step(0.45, sfHash(vec2(column, floor(vBay.y)) + floor(vOut.xz * 9.0) + vLook.z));
    totalEmissiveRadiance += glass * lit * uRain * vec3(1.5, 0.82, 0.34) * (0.55 + 0.45 * sfNoise(flatAt * 1.3).x);
  #endif`

const LEAVES = `
  vec3 mottled = sfNoise(vSpot.xy * 11.0 + vSpot.z * 7.0), small = sfNoise(vSpot.zy * 23.0 + vSpot.x * 5.0);
  float facing = abs(dot(normal, normalize(vViewPosition)));
  // Recorta a borda da copa, que deixa de parecer uma bola lisa.
  if (small.x * 0.6 + mottled.x * 0.5 < 0.62 - facing * 1.15) discard;
  diffuseColor.rgb *= 0.55 + 0.6 * mottled.x + 0.35 * small.x;
  normal = normalize(normal + vec3(mottled.yz * 0.35 + small.yz * 0.25, 0.0));`
const LEAVES_LIGHT = 'totalEmissiveRadiance += diffuseColor.rgb * directLight.color * vec3(0.9, 1.0, 0.4) * 0.09 * pow(max(dot(-directLight.direction, geometryViewDir) * 0.5 + 0.5, 0.0), 2.0);'


/** Valores comuns a todas as superfícies, atualizados uma vez por quadro. */
export const shared = {
  uTime: { value: 0 }, uWet: { value: 0 }, uRain: { value: 0 },
  uMirror: { value: null as THREE.Texture | null }, uMirrorAt: { value: new THREE.Matrix4() },
  /** Plano do espelho: normal e distância. */
  uMirrorPlane: { value: new THREE.Vector4(0, 1, 0, 0) },
  uLand: { value: null as THREE.Texture | null }, uLandAt: { value: new THREE.Vector4() },
  uSkyLow: { value: new THREE.Color() }, uSkyHigh: { value: new THREE.Color() },
}

{
  const { map, frame } = landTexture()
  shared.uLand.value = map
  shared.uLandAt.value = frame
}
/** GLSL: altura do terreno em um ponto da cena. */
export const LAND = `uniform sampler2D uLand; uniform vec4 uLandAt;
  float land(vec2 p) { return texture2D(uLand, (vec2(p.x, -p.y) - uLandAt.xy) * uLandAt.zw).r; }`

/** Mapa de relevo do petit-pavé, com as mesmas pedras de pavingTile: inclinação em xy e brilho em z. */
function paveRelief(size: number): THREE.DataTexture {
  const n = PAVING, cell = size / n
  let seed = 7
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const shift = Array.from({ length: n * n }, () => [(next() - 0.5) * 0.36, (next() - 0.5) * 0.36])
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const c = canvas.getContext('2d', { willReadFrequently: true })!
  c.fillStyle = '#000'; c.fillRect(0, 0, size, size)
  const corner = (i: number, j: number) => { const s = shift[(j % n) * n + (i % n)]; return [(i + s[0]) * cell, (j + s[1]) * cell] }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const q = [corner(i, j), corner(i + 1, j), corner(i + 1, j + 1), corner(i, j + 1)]
    const mx = (q[0][0] + q[2][0]) / 2, my = (q[0][1] + q[2][1]) / 2, a = next() * 6.28, g = c.createLinearGradient(mx - Math.cos(a) * cell, my - Math.sin(a) * cell, mx + Math.cos(a) * cell, my + Math.sin(a) * cell)
    g.addColorStop(0, '#888'); g.addColorStop(1, '#fff')
    c.fillStyle = g
    c.beginPath()
    q.forEach(([x, y], k) => c[k ? 'lineTo' : 'moveTo'](mx + (x - mx) * 0.86, my + (y - my) * 0.86))
    c.fill()
  }
  const px = c.getImageData(0, 0, size, size).data, wrap = (v: number) => (v + size) % size
  // Linha 0 da textura é a de baixo do desenho.
  const h = (x: number, y: number) => px[((size - 1 - wrap(y)) * size + wrap(x)) * 4] / 255
  const soft = (x: number, y: number) => (h(x, y) * 2 + h(x + 1, y) + h(x - 1, y) + h(x, y + 1) + h(x, y - 1)) / 6
  const out = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const k = (y * size + x) * 4, to = (v: number) => Math.max(0, Math.min(255, 127.5 + v * 127.5))
    out[k] = to((soft(x + 1, y) - soft(x - 1, y)) * 2.0)
    out[k + 1] = to((soft(x, y + 1) - soft(x, y - 1)) * 2.0)
    out[k + 2] = Math.min(255, h(x, y) * 300)
    out[k + 3] = 255
  }
  const t = new THREE.DataTexture(out, size, size)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 8
  t.needsUpdate = true
  return t
}


function finish(base: THREE.MeshLambertMaterial, how: Finish, relief: () => THREE.Texture): THREE.Material {
  const m = base.clone(), kind = base.name, old = base.onBeforeCompile
  const floor = FLOORS.includes(kind), bay = kind === 'fachada', leaf = kind === 'folhas'
  m.onBeforeCompile = (shader, renderer) => {
    old.call(m, shader, renderer)
    Object.assign(shader.uniforms, shared)
    if (kind === 'calcada' || kind === 'pedra') {
      base.map!.updateMatrix()
      const e = base.map!.matrix.elements, size = Math.hypot(e[0], e[1])
      // Transposta: leva a inclinação da textura girada de volta para o mapa.
      shader.uniforms.uTurn = { value: new THREE.Matrix2().set(e[0] / size, e[1] / size, e[3] / size, e[4] / size) }
      if (kind === 'calcada') shader.uniforms.uRelief = { value: relief() }
    }
    const sway = leaf ? `
      vec4 root = modelMatrix * LEAF_ROOT * vec4(0.0, 0.0, 0.0, 1.0);
      transformed.xz += (vec2(sin(uTime * 1.3 + root.x), cos(uTime * 1.1 + root.z)) * 0.05 + vec2(sin(uTime * 3.7 + position.y * 4.0 + root.x), sin(uTime * 4.3 + position.x * 4.0)) * 0.025) * max(position.y - 2.5, 0.0);` : ''
    shader.vertexShader = `varying vec3 vSpot; varying float vLow; uniform float uTime;
      ${floor || leaf || bay ? '' : LAND}
      #ifdef USE_INSTANCING
        #define LEAF_ROOT instanceMatrix
      #else
        #define LEAF_ROOT mat4(1.0)
      #endif
      ${shader.vertexShader}`.replace('#include <project_vertex>', `${sway}
      vSpot = (modelMatrix * LEAF_ROOT * vec4(transformed, 1.0)).xyz;
      vLow = ${floor || leaf ? '0.0' : 'land(vSpot.xz)'};
      #include <project_vertex>`)
    const surface = floor ? `float near = smoothstep(42.0, 5.0, vViewPosition.z); ${FLOOR[kind]} ${FLOOR_NORMAL}`
      : leaf ? LEAVES
      : WALL.replace('PLASTER', bay ? 'clamp(bay.a * 2.0 - 1.0, 0.0, 1.0)' : '1.0').replace('RELIEF', bay ? BAY_RELIEF : '')
    const light = floor ? FLOOR_LIGHT : leaf ? LEAVES_LIGHT : bay ? BAY_LIGHT : ''
    const grass = kind === 'grama'
    shader.fragmentShader = `${how === 'dry' ? '' : '#define WET\n'}${how === 'mirror' ? '#define MIRROR\n' : ''}
      #define POOLS ${grass ? '0.0' : '1.0'}
      #define SHINE ${grass ? '0.15' : '1.0'}
      varying vec3 vSpot; varying float vLow; uniform vec4 uMirrorPlane; uniform float uTime, uWet, uRain; uniform sampler2D uMirror, uRelief; uniform mat4 uMirrorAt; uniform mat2 uTurn;
      ${NOISE}\n${shader.fragmentShader}`
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${surface}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${light}`)
  }
  m.customProgramCacheKey = () => `${kind}-${how}`
  m.userData.finished = true
  return m
}

/** Troca o acabamento de toda a cena; cada variação só é criada quando usada pela primeira vez. */
export class Surfaces {
  /** Pisos que refletem: ficam fora do próprio reflexo. */
  floors: THREE.Mesh[] = []
  current: Finish = 'plain'
  private meshes: { mesh: THREE.Mesh; base: THREE.MeshLambertMaterial }[] = []
  private made = new Map<string, THREE.Material>()
  private relief?: THREE.Texture
  private size: number

  constructor(scene: THREE.Scene, light: boolean) {
    this.size = light ? 512 : 1024
    this.adopt(scene)
  }

  /** Passa a cuidar do acabamento do que entrou em cena. */
  adopt(root: THREE.Object3D) {
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      const base = o.material as THREE.MeshLambertMaterial
      if (!NAMES.includes(base.name) || base.userData.finished) return
      this.meshes.push({ mesh: o, base })
      if (FLOORS.includes(base.name)) this.floors.push(o)
      if (this.current !== 'plain') o.material = this.get(base, this.current)
    })
  }

  /** Esquece o que saiu de cena. */
  forget(root: THREE.Object3D) {
    const gone = new Set<THREE.Object3D>()
    root.traverse((o) => { gone.add(o) })
    this.meshes = this.meshes.filter(({ mesh }) => !gone.has(mesh))
    this.floors = this.floors.filter((mesh) => !gone.has(mesh))
  }

  set(how: Finish) {
    if (how === this.current) return
    this.current = how
    for (const { mesh, base } of this.meshes) mesh.material = how === 'plain' ? base : this.get(base, how)
  }

  private get(base: THREE.MeshLambertMaterial, how: Finish): THREE.Material {
    // Só o piso reflete a cena: o resto usa o molhado comum.
    const use = how === 'mirror' && !FLOORS.includes(base.name) ? 'wet' : how, key = base.uuid + use
    let m = this.made.get(key)
    if (!m) this.made.set(key, m = finish(base, use, () => this.relief ??= paveRelief(this.size)))
    return m
  }
}
