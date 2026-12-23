import * as THREE from 'three'
import opening from './map/abertura.json'

export const HAZE = 0xf3c9a0
/** Direção do sol poente, a oeste-sudoeste, como no verão. */
export const SUNSET = new THREE.Vector3(-0.845, 0.16, 0.51).normalize()
export const SEA = -1.6

const glsl = (v: THREE.Vector3 | THREE.Color) => `vec3(${v.toArray().map((n) => n.toFixed(5))})`
const flatSun = new THREE.Vector3(SUNSET.x, 0, SUNSET.z).normalize()

/** Cor do ar no horizonte, mais quente do lado do sol. É a mesma no céu, no mar e na neblina. */
const hazeColor = /* glsl */`
  vec3 hazeColor(vec3 d, float rain) {
    float toward = max(dot(normalize(vec3(d.x, 0.0, d.z) + 1e-5), ${glsl(flatSun)}), 0.0);
    vec3 fine = mix(${glsl(new THREE.Color(HAZE))}, ${glsl(new THREE.Color(0xff9a4d))}, pow(toward, 5.0) * 0.75);
    return mix(fine, ${glsl(new THREE.Color(0x74808c))}, rain);
  }`
const skyColor = /* glsl */`${hazeColor}
  uniform float uRain;
  const vec3 SUN = ${glsl(SUNSET)};
  vec3 skyColor(vec3 d) {
    vec3 c = mix(hazeColor(d, uRain), mix(${glsl(new THREE.Color(0x5b93bd))}, ${glsl(new THREE.Color(0x3f4a57))}, uRain), smoothstep(0.0, 0.62, max(d.y, 0.0)));
    float near = max(dot(d, SUN), 0.0);
    return c + ${glsl(new THREE.Color(0xff9a4d))} * (pow(near, 90.0) * 0.55 + pow(near, 900.0) * 0.9) * (1.0 - uRain);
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
    // fogColor traz a força da chuva; direto na tela ela chega convertida para sRGB.
    float rain = fogColor.r;
    #ifdef TONE_MAPPING
      rain = pow(rain, 2.2);
    #endif
    vec3 air = hazeColor(vFogRay, rain);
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

/** Encosta a malha no fundo da cena: desenhada por último, só custa onde nada a cobre. */
const behind = (depth: number) => `gl_Position.z = gl_Position.w * ${depth};`

export interface Sky { backdrop: THREE.Group; sea: THREE.Mesh; update(camera: THREE.Vector3, time: number, near: number, far: number, rain: number): void }

export function createSky(light: boolean): Sky {
  const cloud = { value: cloudTexture(light ? 256 : 512) }, uTime = { value: 0 }, uRain = { value: 0 }
  const group = new THREE.Group()
  const dome = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 20), new THREE.ShaderMaterial({
    uniforms: { uCloud: cloud, uTime, uRain }, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w; }',
    fragmentShader: `${skyColor} ${clouds} varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 c = skyColor(d);
        float near = max(dot(d, SUN), 0.0);
        c = mix(c, vec3(3.4, 2.5, 1.5), smoothstep(0.99955, 0.99975, near) * (1.0 - uRain));
        // Nuvens de fim de tarde: borda dourada do lado do sol, miolo arroxeado.
        vec2 p = cloudAt(d);
        float n = puff(p), body = smoothstep(mix(0.50, 0.22, uRain), mix(0.68, 0.62, uRain), n);
        float edge = clamp(0.45 + (n - puff(p + SUN.xz * 0.028)) * 5.0, 0.0, 1.0);
        vec3 tint = mix(vec3(0.52, 0.42, 0.47), vec3(1.15, 0.80, 0.60), edge) + vec3(1.0, 0.45, 0.16) * pow(near, 7.0) * (0.35 + edge) * 0.7;
        // Com chuva o céu fecha: nuvens cinza, sem dourado.
        tint = mix(tint, mix(vec3(0.075, 0.09, 0.11), vec3(0.20, 0.23, 0.26), edge), uRain);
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
      uniforms: { uRain },
      side: THREE.DoubleSide,
      vertexShader: `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); ${behind(order ? 0.99998 : 0.99999)} }`,
      // O ar esconde o pé dos morros; a crista fica azulada.
      fragmentShader: `${hazeColor} uniform float uRain; varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          vec3 hill = ${order ? 'vec3(0.17, 0.21, 0.22)' : 'vec3(0.36, 0.36, 0.40)'};
          gl_FragColor = vec4(mix(hazeColor(d, uRain), mix(hill, vec3(0.10, 0.12, 0.14), uRain), ${order ? '0.62' : '0.5'} * smoothstep(-0.03, 0.07, d.y) + 0.12), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }))
    ring.renderOrder = 8 - order
    group.add(ring)
  })
  group.traverse((o) => { o.frustumCulled = false })

  const uniforms = { uCloud: cloud, uTime, uRain, uNear: { value: 1 }, uFar: { value: 2 } }
  const water = sea(uniforms)
  return {
    backdrop: group, sea: water,
    update(camera, time, near, far, rain) {
      group.position.copy(camera)
      uTime.value = time
      uRain.value = rain
      uniforms.uNear.value = near
      uniforms.uFar.value = far
    },
  }
}

function sea(uniforms: Record<string, THREE.IUniform>): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(9000, 48).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms,
    vertexShader: 'varying vec3 vPos; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vPos = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `${skyColor} ${clouds}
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
        vec3 deep = vec3(0.018, 0.085, 0.095) + vec3(0.02, 0.07, 0.055) * clamp(0.5 - dot(s, SUN.xz) * 3.0, 0.0, 1.0);
        vec3 above = skyColor(r);
        above = mix(above, mix(vec3(0.80, 0.58, 0.50), vec3(0.12, 0.14, 0.16), uRain), smoothstep(0.50, 0.68, texture2D(uCloud, cloudAt(r)).r) * 0.45 * smoothstep(0.02, 0.2, r.y));
        vec3 c = mix(deep, above, clamp(f, 0.0, 0.88));
        // Longe, a trilha do sol se abre porque as ondas pequenas já não aparecem.
        c += vec3(1.0, 0.58, 0.26) * pow(max(dot(r, SUN), 0.0), mix(420.0, 130.0, smoothstep(80.0, 900.0, dist))) * 2.4 * (1.0 - uRain);
        c = mix(c, hazeColor(d, uRain), smoothstep(uNear, uFar, dist));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }))
  mesh.position.y = SEA
  mesh.renderOrder = 6
  return mesh
}
