import * as THREE from 'three'
import { day, LIGHT } from './daylight.ts'
import { shared } from './surfaces.ts'

/** Riscos de chuva em volta da câmera. A placa de vídeo move as gotas: nada de JavaScript por gota. */
export function createRain(drops: number) {
  const fall = { value: 0 }, floor = { value: 0 }
  const spots: number[] = [], ends: number[] = []
  for (let i = 0; i < drops; i++) {
    const p = [Math.random(), Math.random(), Math.random()]
    spots.push(...p, ...p); ends.push(0, 1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(spots, 3))
  g.setAttribute('aEnd', new THREE.Float32BufferAttribute(ends, 1))
  // A placa de vídeo move as gotas sozinha: nada de JavaScript por gota.
  const rain = new THREE.LineSegments(g, new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uFall: fall, uFloor: floor, uDay: { value: day } }, transparent: true, depthWrite: false,
    vertexShader: `uniform float uTime, uFall, uFloor; attribute float aEnd; varying float vA;
      void main() {
        vec3 box = vec3(22.0, 13.0, 22.0), p = position * box;
        p.y -= uTime * (11.0 + position.x * 4.0);
        vec3 low = cameraPosition - box * vec3(0.5, 0.45, 0.5);
        p = low + mod(p - low, box);
        p += vec3(0.06, 0.5, 0.0) * aEnd;
        vA = 0.26 * uFall * aEnd * smoothstep(0.0, 0.4, p.y - uFloor);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `${LIGHT} varying float vA; void main() { gl_FragColor = vec4(L_VEIL, vA); }`,
  }))
  rain.frustumCulled = false
  rain.visible = false
  rain.renderOrder = 20
  return { mesh: rain, /** floor: o chão mais baixo em volta da câmera. */
    set(level: number, low: number) { floor.value = low; fall.value = level; rain.visible = level > 0.01 } }
}
