import * as THREE from 'three'
import { day, LIGHT, put } from './daylight.ts'

/**
 * As luzes da cidade à noite, sem nenhuma luz de verdade além da lua. Um mapa visto de cima guarda, a cada 1,5 m,
 * quanta luz de poste chega ali, a altura da luminária e para que lado ela está. Todo material do jogo lê esse mapa:
 * chão, parede, gente, carro e árvore acendem juntos, com uma leitura de textura, e de dia nem isso.
 */

/** Uma luminária: posição no mapa, altura absoluta e alcance no chão, em metros. */
export interface Lamp { x: number; y: number; z: number; reach: number; power?: number; /** Claridade sem lâmpada à vista, como a das vitrines. */ hidden?: boolean }

/** Lado do mapa em pontos e em metros. Ele dá a volta nas bordas: andar não obriga a mover o que já está pintado. */
const SIDE = 512, SPAN = 768, CELL = SPAN / SIDE
/** Alturas guardadas em um byte: de -8 a 94 m, de 40 em 40 cm. */
const LOW = -8, HIGH = 0.4
/** Deslocamento até a luminária, em um byte: até 24 m para cada lado. */
const FAR = 24

const pixels = new Uint8Array(SIDE * SIDE * 4)
export const lampMap = new THREE.DataTexture(pixels, SIDE, SIDE)
lampMap.wrapS = lampMap.wrapT = THREE.RepeatWrapping
lampMap.magFilter = lampMap.minFilter = THREE.LinearFilter
lampMap.needsUpdate = true
// O Three.js copia os valores de fábrica de cada material; este mapa tem de ser o mesmo em todos.
lampMap.clone = () => lampMap

/** GLSL: leitura do mapa, com nada além da borda. */
export const LAMPS = /* glsl */`${LIGHT}
#ifndef LAMPS
#define LAMPS
uniform sampler2D uLamps;
vec4 lampAt(vec2 p) {
  vec2 d = abs(p - L_FIELD.xy);
  return max(d.x, d.y) < L_FIELD.z ? texture2D(uLamps, p / ${SPAN}.0) : vec4(0.0);
}
#endif
`

const CITY = /* glsl */`${LAMPS}
  // Para que lado está o poste mais perto e quanta luz vem dele: o chão molhado usa para o brilho.
  vec3 cityWay = vec3(0.0, 1.0, 0.0); float cityPower = 0.0;
  vec3 cityLight(vec3 p, vec3 n) {
    vec4 t = lampAt(p.xz);
    float up = t.g * ${(255 * HIGH).toFixed(1)} + ${LOW.toFixed(1)} - p.y;
    cityPower = t.r * t.r * 1.6 * smoothstep(-2.6, 0.2, up) * smoothstep(15.0, 9.0, up);
    cityWay = normalize(vec3((t.b - 0.502) * ${FAR * 2}.0, max(up, 0.6), (t.a - 0.502) * ${FAR * 2}.0));
    vec3 c = L_LAMP * cityPower * (0.22 + 0.78 * max(dot(n, cityWay), 0.0));
    if (L_CAR_ON > 0.0) {
      // Farol do carro de quem joga: um leque à frente, que também acende paredes e gente.
      vec3 v = p - L_CAR;
      float ahead = dot(v, L_CAR_WAY), side = length(v.xz - L_CAR_WAY.xz * ahead), wide = 0.9 + max(ahead, 0.0) * 0.34;
      float cone = smoothstep(wide, wide * 0.35, side) * smoothstep(0.0, 3.0, ahead) * smoothstep(42.0, 8.0, ahead) * smoothstep(3.2 + ahead * 0.06, 0.8, v.y);
      c += L_BEAM * cone * L_CAR_ON * 1.7 * (0.35 + 0.65 * max(dot(n, -normalize(v)), 0.0));
    }
    return c;
  }`

/** Põe a luz da hora e a dos postes em todos os materiais do Three.js. Chamar antes de criar qualquer um. */
export function lightEverything() {
  for (const name of ['lambert', 'basic', 'sprite', 'points'] as const)
    Object.assign(THREE.ShaderLib[name].uniforms, { uDay: { value: day }, uLamps: { value: lampMap } })
  const chunk = THREE.ShaderChunk
  chunk.lights_lambert_pars_fragment += `\n#ifdef USE_FOG\n${CITY}\n#endif`
  chunk.lights_fragment_end += `
  #ifdef USE_FOG
    if (L_LAMPS > 0.0) reflectedLight.directDiffuse += diffuseColor.rgb * cityLight(cameraPosition + vFogRay, inverseTransformDirection(normal, viewMatrix)) * L_LAMPS;
  #endif`
}

/** Cor de vértice de uma lâmpada, para paintMaterial. */
export const BULB = new THREE.Color(0xfff3dc).multiplyScalar(1.25)

/** Brilho de noite de uma peça pintada: cor de vértice acima de 1 é lâmpada. Poste caído apaga. */
export function paintMaterial(): THREE.Material {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, name: 'pintura' })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `varying float vUpright;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vUpright = smoothstep(0.75, 0.9, instanceMatrix[1].y);
      #else
        vUpright = 1.0;
      #endif`)
    shader.fragmentShader = `varying float vUpright;\n${shader.fragmentShader}`.replace('#include <emissivemap_fragment>',
      'totalEmissiveRadiance += L_LAMP * step(1.05, vColor.r) * vUpright * L_LAMPS * 2.6;')
  }
  return material
}

/** Faz um material Basic, que brilharia sempre igual, seguir a hora: light é a conta em GLSL que o multiplica. */
export function follows<T extends THREE.Material>(material: T, light: string): T {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = `${LIGHT}${shader.fragmentShader}`.replace('#include <opaque_fragment>', `outgoingLight *= ${light};\n#include <opaque_fragment>`)
  }
  material.customProgramCacheKey = () => `segue ${light}`
  return material
}

/** Silhueta escura sem luz própria, como as gaivotas do voo. */
export const shadowy = (color: number) => follows(new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }), 'L_GLOOM')

/** Lâmpada vista de longe: a cor de sempre de dia, mais forte à noite. */
export const bulbs = (color: THREE.ColorRepresentation = 0xffffff, vertexColors = false) =>
  follows(new THREE.MeshBasicMaterial({ color, vertexColors, name: 'lâmpada' }), '(1.0 + L_LAMPS)')

/** Janela clara vista de dentro: tem a luz que houver lá fora. */
export const daylit = () => follows(new THREE.MeshBasicMaterial({ vertexColors: true }), 'max(L_PANES, 0.05)')

/** Monumento iluminado de baixo para cima. base: altura do pé, em metros; tall: até onde a luz sobe. */
export function floodlit(material: THREE.Material, base: number, tall: number, power = 1): THREE.Material {
  const old = material.onBeforeCompile
  material.userData.flood = true
  material.onBeforeCompile = (shader, renderer) => {
    old.call(material, shader, renderer)
    shader.uniforms.uFlood = { value: new THREE.Vector3(base, tall, power) }
    shader.fragmentShader = `uniform vec3 uFlood;\n${shader.fragmentShader}`.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      if (L_FLOOD > 0.0) {
        // Refletores no pé: mais forte embaixo e nas paredes, quase nada no que olha para cima.
        float up = (cameraPosition.y + vFogRay.y - uFlood.x) / uFlood.y, facing = 1.0 - 0.8 * max(inverseTransformDirection(normal, viewMatrix).y, 0.0);
        totalEmissiveRadiance += diffuseColor.rgb * L_LAMP * uFlood.z * L_FLOOD * facing * mix(0.85, 0.22, clamp(up, 0.0, 1.0));
      }`)
  }
  const key = material.customProgramCacheKey
  material.customProgramCacheKey = () => `${key.call(material)} refletor`
  return material
}

const MOST = 1400
/** Bolinha de luz em volta de cada luminária: dá a vista da cidade acesa ao longe, em uma ordem de desenho. */
function halos() {
  const g = new THREE.BufferGeometry(), at = new THREE.BufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage)
  g.setAttribute('aLamp', at)
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MOST * 3), 3))
  g.setDrawRange(0, 0)
  const points = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { uDay: { value: day }, uTall: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `${LIGHT} uniform float uTall; attribute vec4 aLamp; varying float vGlow;
      void main() {
        vec4 seen = viewMatrix * vec4(aLamp.xyz, 1.0);
        float away = -seen.z;
        gl_Position = projectionMatrix * seen;
        // À frente da própria lâmpada, senão o vidro do globo esconde metade.
        gl_Position.z -= 0.5 * gl_Position.w / max(away, 1.0) * 0.02;
        gl_PointSize = clamp(uTall * projectionMatrix[1][1] * 0.5 * aLamp.w / max(away, 0.5), 2.5, uTall * 0.3);
        vGlow = L_LAMPS * mix(0.5, 0.95, smoothstep(20.0, 160.0, away)) * smoothstep(2600.0, 500.0, away) * smoothstep(0.6, 4.0, away);
      }`,
    fragmentShader: `${LIGHT} varying float vGlow;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0, soft = max(1.0 - r, 0.0);
        gl_FragColor = vec4(L_LAMP * (soft * soft * 0.55 + pow(soft, 8.0) * 1.4) * vGlow, 1.0);
        #include <colorspace_fragment>
      }`,
  }))
  points.frustumCulled = false
  points.visible = false
  points.renderOrder = 15
  return { points, at }
}

/** Pinta o mapa de luz em volta de quem joga e mantém os halos. */
export class CityLights {
  private halo = halos()
  readonly mesh = this.halo.points
  private center = [NaN, NaN]
  private count = -1
  private from: unknown
  /** Quantas luminárias entraram na última pintura e quanto ela demorou. */
  info = { lamps: 0, ms: 0 }

  /** fixed: luminárias que nunca saem; list: as dos quadrados, uma lista nova a cada mudança; broken: quantas foram derrubadas. */
  update(x: number, y: number, fixed: Lamp[], list: () => Lamp[], from: unknown, broken: number) {
    if (from === this.from && broken === this.count && Math.hypot(x - this.center[0], y - this.center[1]) < 60) return
    this.from = from
    this.count = broken
    this.center = [x, y]
    const begin = performance.now()
    this.paint(x, y, [...fixed, ...list()])
    this.info.ms = performance.now() - begin
  }

  private paint(cx: number, cy: number, lamps: Lamp[]) {
    const half = SPAN / 2 - FAR, { at } = this.halo
    const sum = this.sum, mask = SIDE - 1
    sum.fill(0)
    let n = 0
    for (const { x, y, z, reach, power = 1, hidden } of lamps) {
      if (!hidden && n < MOST) at.setXYZW(n++, x, z, -y, Math.min(2.6, reach * 0.14))
      if (Math.abs(x - cx) > half || Math.abs(y - cy) > half) continue
      const r = Math.min(reach, FAR), i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL), j0 = Math.floor((-y - r) / CELL), j1 = Math.floor((-y + r) / CELL)
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const dx = x - (i + 0.5) * CELL, dz = -y - (j + 0.5) * CELL, near = 1 - (dx * dx + dz * dz) / (r * r)
        if (near <= 0) continue
        const w = near * near * power, k = ((j & mask) * SIDE + (i & mask)) * 4
        sum[k] += w; sum[k + 1] += w * z; sum[k + 2] += w * dx; sum[k + 3] += w * dz
      }
    }
    for (let k = 0; k < sum.length; k += 4) {
      const w = sum[k]
      if (!w) { pixels[k] = 0; continue }
      // Raiz: o escuro das bordas ganha mais passos do byte. O shader eleva ao quadrado.
      pixels[k] = Math.min(255, Math.sqrt(w) * 170)
      pixels[k + 1] = Math.max(0, Math.min(255, (sum[k + 1] / w - LOW) / HIGH))
      pixels[k + 2] = 128 + (sum[k + 2] / w / FAR) * 127
      pixels[k + 3] = 128 + (sum[k + 3] / w / FAR) * 127
    }
    lampMap.needsUpdate = true
    at.needsUpdate = true
    this.mesh.geometry.setDrawRange(0, n)
    this.info.lamps = lamps.length
    put('FIELD', cx, -cy, SPAN / 2 - 2)
  }
  private sum = new Float32Array(SIDE * SIDE * 4)

  /** lit: quanto os postes estão acesos; tall: altura da tela em pontos. */
  show(lit: number, tall: number) {
    this.mesh.visible = lit > 0
    ;(this.mesh.material as THREE.ShaderMaterial).uniforms.uTall.value = tall
  }
}
