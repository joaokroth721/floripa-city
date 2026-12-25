import * as THREE from 'three'
import { day, LIGHT } from './daylight.ts'
import { LAMPS, lampMap } from './glow.ts'
import opening from './map/abertura.json'

export const SEA = -1.6

/** Cor do ar no horizonte, mais quente do lado do sol. É a mesma no céu, no mar e na neblina. */
const hazeColor = /* glsl */`${LIGHT}
  vec3 hazeColor(vec3 d) {
    float toward = max(dot(normalize(vec3(d.x, 0.0, d.z) + 1e-5), normalize(vec3(L_SUN.x, 0.0, L_SUN.z))), 0.0);
    return mix(L_HAZE, L_WARM, pow(toward, 5.0) * L_WARMTH);
  }`
const skyColor = /* glsl */`${hazeColor}
  vec3 skyColor(vec3 d) {
    vec3 c = mix(hazeColor(d), L_ZENITH, smoothstep(0.0, 0.62, max(d.y, 0.0)));
    float near = max(dot(d, L_SHINE), 0.0);
    return c + L_HALO * (pow(near, 90.0) * 0.55 + pow(near, 900.0) * 0.9);
  }`

/** A neblina do Three.js tem uma cor só; esta usa a cor do céu atrás de cada ponto, sem faixa no horizonte. */
export function matchFogToSky() {
  const chunk = THREE.ShaderChunk
  chunk.fog_pars_vertex = '#ifdef USE_FOG\nvarying float vFogDepth; varying vec3 vFogRay;\n#endif'
  chunk.fog_vertex = '#ifdef USE_FOG\nvFogDepth = -mvPosition.z; vFogRay = mvPosition.xyz * mat3(viewMatrix);\n#endif'
  chunk.fog_pars_fragment = `#ifdef USE_FOG
    uniform vec3 fogColor; uniform float fogNear, fogFar; varying float vFogDepth; varying vec3 vFogRay;
    ${hazeColor}
  #endif`
  chunk.fog_fragment = `#ifdef USE_FOG
    float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
    vec3 air = hazeColor(vFogRay);
    #ifdef TONE_MAPPING
      air = toneMapping(air);
    #endif
    gl_FragColor.rgb = mix(gl_FragColor.rgb, linearToOutputTexel(vec4(air, 1.0)).rgb, fogFactor);
  #endif`
}

/** Ruído em nuvem que emenda nas bordas. */
function cloudTexture(size: number): THREE.DataTexture {
  const data = new Uint8Array(size * size)
  const sum = new Float32Array(size * size)
  let seed = 41
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  let total = 0
  for (let n = 4, power = 1; n <= size / 4; n *= 2, power *= 0.52) {
    const grid = Array.from({ length: n * n }, next), step = n / size
    total += power
    for (let y = 0; y < size; y++) {
      const v = y * step, j = Math.floor(v), g = v - j, t = g * g * (3 - 2 * g), a = j * n, b = ((j + 1) % n) * n
      for (let x = 0; x < size; x++) {
        const u = x * step, i = Math.floor(u), f = u - i, s = f * f * (3 - 2 * f), k = (i + 1) % n
        const low = grid[a + i] + (grid[a + k] - grid[a + i]) * s, high = grid[b + i] + (grid[b + k] - grid[b + i]) * s
        sum[y * size + x] += (low + (high - low) * t) * power
      }
    }
  }
  for (let i = 0; i < data.length; i++) data[i] = (sum[i] / total) * 255
  const texture = new THREE.DataTexture(data, size, size, THREE.RedFormat)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

const clouds = /* glsl */`
  uniform sampler2D uCloud; uniform float uTime;
  float puff(vec2 p) { return texture2D(uCloud, p).r * 0.68 + texture2D(uCloud, p * 3.1 + 0.37).r * 0.32; }
  vec2 cloudAt(vec3 d) { return d.xz / (max(d.y, 0.0) + 0.14) * vec2(0.13, 0.17) + vec2(uTime * 0.0006, 0.31); }`

/** Estrelas em células na direção do olhar, e a lua cheia com as manchas dela. */
const NIGHT = /* glsl */`
  float dot3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
  vec3 stars(vec3 d) {
    vec3 a = abs(d), p = d / max(a.x, max(a.y, a.z)) * 62.0, cell = floor(p + 0.5);
    float luck = dot3(cell), size = fract(luck * 91.7);
    if (luck < 0.96) return vec3(0.0);
    vec3 at = normalize(cell + (vec3(dot3(cell + 3.0), dot3(cell + 5.0), dot3(cell + 9.0)) - 0.5) * 0.6);
    float spot = smoothstep(0.0016 + 0.0014 * size, 0.0004, length(d - at)), beat = 0.8 + 0.2 * sin(uTime * 1.7 + luck * 900.0);
    return mix(tom(1.0, 0.86, 0.7), tom(0.75, 0.87, 1.0), size) * spot * beat * (0.22 + 0.9 * size * size);
  }
  float moon(vec3 d) {
    vec2 at = vec2(dot(d, normalize(vec3(-L_SHINE.z, 0.0, L_SHINE.x))), d.y - L_SHINE.y) * 14.0;
    return 0.62 + 0.62 * smoothstep(0.36, 0.60, texture2D(uCloud, at * 0.35 + 0.21).r * 0.7 + texture2D(uCloud, at * 1.1).r * 0.3);
  }`

/** Encosta a malha no fundo da cena: desenhada por último, só custa onde nada a cobre. */
const behind = (depth: number) => `gl_Position.z = gl_Position.w * ${depth};`

export interface Sky { backdrop: THREE.Group; sea: THREE.Mesh; update(camera: THREE.Vector3, time: number, near: number, far: number): void }

export function createSky(light: boolean): Sky {
  const cloud = { value: cloudTexture(light ? 256 : 512) }, uTime = { value: 0 }, uDay = { value: day }
  const group = new THREE.Group()
  const dome = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 20), new THREE.ShaderMaterial({
    uniforms: { uCloud: cloud, uTime, uDay }, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w; }',
    fragmentShader: `${skyColor} ${clouds} ${NIGHT} varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 c = skyColor(d);
        float near = max(dot(d, L_SHINE), 0.0);
        if (L_STARS > 0.0 && d.y > 0.0) c += stars(d) * L_STARS * smoothstep(0.02, 0.3, d.y);
        if (L_MOON < 0.5) c = mix(c, L_DISC, smoothstep(0.99955, 0.99975, near) * (1.0 - L_RAIN));
        else c = mix(c, L_DISC * moon(d), smoothstep(0.99936, 0.99944, near) * (1.0 - L_RAIN));
        // Nuvens: borda iluminada do lado do sol ou da lua, miolo na sombra. Com chuva o céu fecha.
        vec2 p = cloudAt(d);
        float n = puff(p), body = smoothstep(mix(0.50, 0.22, L_RAIN), mix(0.68, 0.62, L_RAIN), n);
        float edge = clamp(0.45 + (n - puff(p + L_SHINE.xz * 0.028)) * 5.0, 0.0, 1.0);
        vec3 tint = mix(L_CLOUD_DARK, L_CLOUD_LIT, edge) + L_CLOUD_RIM * pow(near, 7.0) * (0.35 + edge);
        c = mix(c, tint, body * 0.82 * smoothstep(0.015, 0.17, d.y));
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
    // Curva entre as amostras: as cristas deixam de ser retas de 1,5 grau.
    const fine = 4, count = layer.length * fine
    const at = (i: number) => layer[(i + layer.length) % layer.length]
    for (let i = 0; i < count; i++) {
      const k = Math.floor(i / fine), t = (i % fine) / fine, [p, q, r, s] = [at(k - 1), at(k), at(k + 1), at(k + 2)]
      const slope = q + 0.5 * t * (r - p + t * (2 * p - 5 * q + 4 * r - s + t * (3 * (q - r) + s - p)))
      const rough = 1 + 0.035 * Math.sin(i * 1.7) * Math.sin(i * 0.61 + order)
      const a = (i / count) * Math.PI * 2, x = Math.sin(a) * 380, z = -Math.cos(a) * 380
      position.push(x, -12, z, x, Math.max(0, slope) * rough * 380, z)
      const n = i * 2, m = ((i + 1) % count) * 2
      index.push(n, n + 1, m, m, n + 1, m + 1)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
    g.setIndex(index)
    const ring = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { uDay },
      side: THREE.DoubleSide,
      vertexShader: `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); ${behind(order ? 0.99998 : 0.99999)} }`,
      // O ar esconde o pé dos morros; a crista fica azulada.
      fragmentShader: `${hazeColor} varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          vec3 hill = ${order ? 'tom(0.17, 0.21, 0.22)' : 'tom(0.36, 0.36, 0.40)'} * L_HILL + L_HILL_WET;
          gl_FragColor = vec4(mix(hazeColor(d), hill, ${order ? '0.62' : '0.5'} * smoothstep(-0.03, 0.07, d.y) + 0.12), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }))
    ring.renderOrder = 8 - order
    group.add(ring)
  })
  group.traverse((o) => { o.frustumCulled = false })

  const uniforms = { uCloud: cloud, uTime, uDay, uNear: { value: 1 }, uFar: { value: 2 }, uLamps: { value: lampMap } }
  const water = sea(uniforms)
  return {
    backdrop: group, sea: water,
    update(camera, time, near, far) {
      group.position.copy(camera)
      // O disco do mar tem 9 km de raio: acompanha a câmera, para haver água também na Lagoa.
      water.position.x = camera.x
      water.position.z = camera.z
      uTime.value = time
      uniforms.uNear.value = near
      uniforms.uFar.value = far
    },
  }
}

/** À noite, a orla e a ponte se refletem na baía: o raio refletido procura as luzes, em vez de desenhar a cena de novo. */
const onWater = (() => {
  const [[x0, y0], [x1, y1]] = opening.bridge, long = Math.hypot(x1 - x0, y1 - y0), way = [(x1 - x0) / long, -(y1 - y0) / long]
  const f = (...v: number[]) => v.map((n) => n.toFixed(4)).join(', ')
  return /* glsl */`
  vec3 cityOnWater(vec3 p, vec3 r) {
    vec3 c = vec3(0.0);
    // Postes da orla: o mapa de luz lido onde o raio passa pela altura das luminárias.
    vec2 at = p.xz + r.xz / max(r.y, 0.015) * 9.0;
    float post = lampAt(at).r;
    c += L_LAMP * post * post * post * 1.6;
    // Ponte Hercílio Luz: o plano dela, em pé sobre a água.
    vec2 from = vec2(${f(x0, -y0)}), way = vec2(${f(way[0], way[1])}), side = vec2(-way.y, way.x);
    float t = dot(from - p.xz, side) / (abs(dot(r.xz, side)) < 1e-4 ? 1e-4 : dot(r.xz, side));
    float along = dot(p.xz + r.xz * t - from, way), high = p.y + r.y * t;
    if (t > 0.0 && along > 0.0 && along < ${f(long)}) {
      float beat = pow(0.5 + 0.5 * cos((along - 12.0) * 0.2244), 6.0), sag = (along - 392.0) / 170.0;
      float chain = abs(sag) < 1.0 ? 39.0 + 35.0 * sag * sag : max(0.0, 74.0 - (abs(sag) - 1.0) * 60.0);
      c += L_LAMP * (exp(-pow((high - 35.0) / 2.6, 2.0)) * (0.12 + beat) * 1.7
        + (step(26.0, high) * step(high, chain) * 0.10 + exp(-pow((high - chain) / 3.0, 2.0)) * 0.16) * L_FLOOD);
    }
    return c;
  }`
})()

function sea(uniforms: Record<string, THREE.IUniform>): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(9000, 48).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms,
    vertexShader: 'varying vec3 vPos; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vPos = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `${skyColor} ${clouds} ${LAMPS} ${onWater}
      uniform float uNear, uFar; varying vec3 vPos;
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
        // Rajadas de vento: trechos lisos e trechos encrespados.
        float gust = texture2D(uCloud, p * 0.0011 + uTime * 0.002).r;
        float rough = mix(0.55, 1.35, smoothstep(0.35, 0.65, gust));
        // Ondas menores somem com a distância, senão cintilam.
        vec2 s = swell(p, 0.4, 19.0, 0.10) * 0.045 * smoothstep(3000.0, 500.0, dist)
          + swell(p, 1.3, 7.0, 0.22) * 0.07 * smoothstep(1100.0, 150.0, dist)
          + swell(p, 2.1, 2.7, 0.45) * 0.11 * smoothstep(420.0, 40.0, dist);
        if (dist < 160.0) s += swell(p, 0.9, 1.0, 0.8) * 0.12 * smoothstep(160.0, 14.0, dist)
          + swell(p, 2.7, 0.37, 1.3) * 0.12 * smoothstep(60.0, 5.0, dist);
        s *= rough;
        vec3 n = normalize(vec3(-s.x, 1.0, -s.y));
        vec3 r = reflect(d, n);
        r.y = abs(r.y);
        float f = 0.04 + 0.96 * pow(1.0 - max(dot(-d, n), 0.0), 5.0);
        // Água verde da baía, mais clara onde a onda se inclina para o sol.
        vec3 deep = tom(0.018, 0.085, 0.095) + tom(0.02, 0.07, 0.055) * clamp(0.5 - dot(s, L_SHINE.xz) * 3.0, 0.0, 1.0);
        deep *= L_SEA;
        vec3 above = skyColor(r);
        above = mix(above, mix(L_CLOUD_DARK, L_CLOUD_LIT, 0.5) * tom(0.958, 0.951, 0.935), smoothstep(0.50, 0.68, texture2D(uCloud, cloudAt(r)).r) * 0.45 * smoothstep(0.02, 0.2, r.y));
        vec3 c = mix(deep, above, clamp(f, 0.0, 0.88));
        // Longe, a trilha do sol se abre porque as ondas pequenas já não aparecem.
        c += L_GLITTER * pow(max(dot(r, L_SHINE), 0.0), mix(420.0, 130.0, smoothstep(80.0, 900.0, dist)));
        if (L_LAMPS > 0.0) c += cityOnWater(vPos, r) * (0.12 + f) * L_LAMPS * smoothstep(6.0, 60.0, dist);
        c = mix(c, hazeColor(d), smoothstep(uNear, uFar, dist));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }))
  mesh.position.y = SEA
  mesh.renderOrder = 6
  return mesh
}
