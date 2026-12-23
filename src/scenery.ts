import * as THREE from 'three'
import opening from './map/abertura.json'
import groundUrl from './map/solo.webp'
import { chunks } from './chunks.ts'
import { concreteBridge, hercilioLuz } from './bridge.ts'
import { windowTile } from './textures.ts'
import type { Point } from './types.ts'

export const HAZE = 0xf3c9a0
/** Direção do sol poente, a oeste-sudoeste, como no verão. */
export const SUNSET = new THREE.Vector3(-0.845, 0.16, 0.51).normalize()
const SEA = -1.6
/** Lado dos blocos de prédios distantes, em metros. */
const BLOCK = 900

const skyColor = /* glsl */`
  uniform vec3 uHaze, uHigh, uGlow, uSun;
  vec3 skyColor(vec3 d) {
    float h = max(d.y, 0.0);
    float toward = max(dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(uSun.x, 0.0, uSun.z))), 0.0);
    vec3 low = mix(uHaze, uGlow, pow(toward, 5.0) * 0.75);
    vec3 c = mix(low, uHigh, smoothstep(0.0, 0.62, h));
    return c + uGlow * pow(max(dot(d, uSun), 0.0), 90.0) * 0.8;
  }`
/** Cores do céu, comuns à cúpula e ao mar: a chuva muda as duas de uma vez. */
const sky = {
  uHaze: { value: new THREE.Color(HAZE) }, uHigh: { value: new THREE.Color(0x5b93bd) },
  uGlow: { value: new THREE.Color(0xff9a4d) }, uSun: { value: SUNSET },
}
const uClear = { value: 1 }
const TONES = ([['uHaze', HAZE, 0x74808c], ['uHigh', 0x5b93bd, 0x3f4a57], ['uGlow', 0xff9a4d, 0x5c6068]] as const)
  .map(([name, fine, wet]) => ({ to: sky[name].value, fine: new THREE.Color(fine), wet: new THREE.Color(wet) }))
const HILLS = [[0xc3a797, 0x6d7780], [0x8f8a86, 0x59626b]].map((pair) => pair.map((c) => new THREE.Color(c)))

/** Encosta a malha no fundo da cena: desenhada por último, só custa onde nada a cobre. */
const behind = (depth: number) => `gl_Position.z = gl_Position.w * ${depth};`

/** Céu e morros do horizonte acompanham a câmera e são desenhados depois de tudo. */
function backdrop() {
  const group = new THREE.Group(), hills: THREE.MeshBasicMaterial[] = []
  const dome = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 20), new THREE.ShaderMaterial({
    uniforms: { ...sky, uClear }, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w; }',
    fragmentShader: `${skyColor} uniform float uClear; varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 c = skyColor(d);
        c = mix(c, vec3(3.2, 2.5, 1.6), smoothstep(0.9993, 0.9998, dot(d, uSun)) * uClear);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }))
  dome.renderOrder = 9
  group.add(dome)
  const layers = opening.horizon
  ;[layers[1], layers[0]].forEach((layer, order) => {
    const position: number[] = [], index: number[] = []
    layer.forEach((slope, i) => {
      const a = (i / layer.length) * Math.PI * 2
      const x = Math.sin(a) * 380, z = -Math.cos(a) * 380
      position.push(x, -12, z, x, slope * 380, z)
      const n = i * 2, m = ((i + 1) % layer.length) * 2
      index.push(n, n + 1, m, m, n + 1, m + 1)
    })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
    g.setIndex(index)
    const material = new THREE.MeshBasicMaterial({ color: order ? 0x8f8a86 : 0xc3a797, side: THREE.DoubleSide, fog: false })
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\n${behind(order ? 0.99998 : 0.99999)}`)
    }
    material.customProgramCacheKey = () => `morro${order}`
    hills.push(material)
    const ring = new THREE.Mesh(g, material)
    ring.renderOrder = 8 - order
    group.add(ring)
  })
  group.traverse((o) => { o.frustumCulled = false })
  return { back: group, hills }
}

function sea(): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(9000, 48).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: { ...sky, uTime: { value: 0 }, uNear: { value: 1 }, uFar: { value: 2 } },
    vertexShader: 'varying vec3 vPos; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vPos = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `${skyColor}
      uniform float uTime, uNear, uFar; varying vec3 vPos;
      float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
      // Inclinação de um ruído suave: ondas sem repetição visível.
      vec2 slope(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
        float a = hash(i), b = hash(i + vec2(1, 0)), c = hash(i + vec2(0, 1)), d = hash(i + vec2(1, 1));
        return du * vec2(mix(b - a, d - c, u.y), mix(c - a, d - b, u.x));
      }
      // Cada escala anda em uma direção.
      vec2 swell(vec2 p, float angle, float size, float speed) {
        mat2 m = mat2(cos(angle), sin(angle), -sin(angle), cos(angle));
        vec2 g = slope(m * p / size + vec2(uTime * speed, uTime * speed * 0.3));
        return g * m;
      }
      void main() {
        vec3 view = vPos - cameraPosition;
        float dist = length(view);
        vec3 d = view / dist;
        vec2 p = vPos.xz;
        // Ondas menores somem com a distância, senão cintilam.
        vec2 s = swell(p, 0.4, 19.0, 0.10) * 0.05 * smoothstep(3000.0, 500.0, dist)
          + swell(p, 1.3, 7.0, 0.22) * 0.09 * smoothstep(1100.0, 150.0, dist)
          + swell(p, 2.1, 2.7, 0.45) * 0.13 * smoothstep(420.0, 40.0, dist)
          + swell(p, 0.9, 1.0, 0.8) * 0.14 * smoothstep(130.0, 10.0, dist);
        vec3 n = normalize(vec3(-s.x, 1.0, -s.y));
        vec3 r = reflect(d, n);
        r.y = abs(r.y);
        float f = 0.06 + 0.94 * pow(1.0 - max(dot(-d, n), 0.0), 4.0);
        vec3 c = mix(vec3(0.02, 0.10, 0.13), skyColor(r), clamp(f, 0.0, 0.85));
        c += vec3(1.0, 0.62, 0.3) * pow(max(dot(r, uSun), 0.0), 260.0) * 2.2;
        c = mix(c, skyColor(normalize(vec3(d.x, 0.0, d.z))), smoothstep(uNear, uFar, dist));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }))
  mesh.position.y = SEA
  mesh.renderOrder = 6
  return mesh
}

function land(): THREE.Object3D {
  const [x0, y0, x1, y1] = opening.region
  const cols = Math.round((x1 - x0) / opening.cell) + 1, rows = Math.round((y1 - y0) / opening.cell) + 1
  const position: number[] = [], uv: number[] = [], index: number[] = []
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    position.push(x0 + i * opening.cell, opening.terrain[j * cols + i], -(y0 + j * opening.cell))
    uv.push(i / (cols - 1), j / (rows - 1))
    if (i < cols - 1 && j < rows - 1) {
      const n = j * cols + i
      index.push(n, n + 1, n + cols, n + cols, n + 1, n + cols + 1)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  g.computeVertexNormals()
  const map = new THREE.TextureLoader().load(groundUrl)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map, alphaTest: 0.5 }))
  mesh.renderOrder = 5
  mesh.position.y = -0.3 // logo abaixo do chão detalhado da área jogável
  return chunks(mesh, 1100)
}

function skyline(): THREE.Group {
  const data = opening.boxes, count = data.length / 7
  const material = new THREE.MeshLambertMaterial({ map: windowTile() })
  // Repete a janela conforme o tamanho de cada prédio; o telhado fica liso.
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      vec3 size = vec3(length(instanceMatrix[0]), length(instanceMatrix[1]), length(instanceMatrix[2]));
      float run = abs(normal.x) > 0.5 ? size.z : size.x;
      vMapUv = abs(normal.y) > 0.5 ? vec2(0.1, 0.5) : uv * max(vec2(1.0), floor(vec2(run, size.y) / 3.2 + 0.5));`)
  }
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
  // A face de baixo (a quarta das seis) nunca aparece.
  const sides = box.index!.array
  box.setIndex([...sides.slice(0, 18), ...sides.slice(24)])
  const cells = new Map<string, number[]>()
  for (let i = 0; i < count; i++) {
    const key = `${Math.floor(data[i * 7] / BLOCK)},${Math.floor(data[i * 7 + 1] / BLOCK)}`, cell = cells.get(key)
    if (cell) cell.push(i)
    else cells.set(key, [i])
  }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color(), all = new THREE.Group()
  const palette = [0xe8e2d8, 0xd6d0c6, 0xcdbfa9, 0xdcd9d6, 0xbfc7cb, 0xe5d5bd, 0xe0c0a0]
  for (const list of cells.values()) {
    const mesh = new THREE.InstancedMesh(box, material, list.length)
    list.forEach((i, k) => {
      const [x, y, w, d, angle, h, z] = data.slice(i * 7, i * 7 + 7)
      q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, (angle * Math.PI) / 180)
      m.compose(new THREE.Vector3(x, z - 3, -y), q, new THREE.Vector3(w, h + 3, d))
      mesh.setMatrixAt(k, m)
      mesh.setColorAt(k, c.set(h < 10 && i % 3 ? 0xc48a6a : palette[i % palette.length]))
    })
    mesh.computeBoundingSphere()
    all.add(mesh)
  }
  return all
}

export interface Scenery {
  /** Partes que só a abertura precisa; em celular somem depois dela. */
  distant: THREE.Group
  update(camera: THREE.Vector3, time: number, near: number, far: number, rain: number): void
  /** Cor atual do horizonte, que a neblina acompanha. */
  haze: THREE.Color
  /** Devolve a memória de vídeo das partes distantes; se voltarem a aparecer, são enviadas de novo. */
  release(): void
}

export function createScenery(scene: THREE.Scene): Scenery {
  const { back, hills } = backdrop(), water = sea(), distant = new THREE.Group()
  distant.add(water, land(), skyline(), hercilioLuz(opening.bridge as Point[]),
    ...opening.decks.map((d) => concreteBridge(d as Point[])))
  scene.add(back, distant)
  return {
    distant, haze: sky.uHaze.value,
    update(camera, time, near, far, rain) {
      for (const { to, fine, wet } of TONES) to.copy(fine).lerp(wet, rain)
      hills.forEach((m, i) => m.color.copy(HILLS[i][0]).lerp(HILLS[i][1], rain))
      uClear.value = 1 - rain
      back.position.copy(camera)
      const u = water.material.uniforms
      u.uTime.value = time
      u.uNear.value = near
      u.uFar.value = far
    },
    release() {
      distant.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return
        o.geometry.dispose()
        o.material.map?.dispose()
        if (o instanceof THREE.InstancedMesh) o.dispose()
      })
    },
  }
}
