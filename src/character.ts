import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/** Uma peça colorida; várias se juntam em uma malha só para economizar desenhos. */
function piece(g: THREE.BufferGeometry, color: number, x: number, y: number, z = 0, sx = 1, sy = 1, sz = 1): THREE.BufferGeometry {
  const c = new THREE.Color(color)
  g.scale(sx, sy, sz).translate(x, y, z)
  g.setAttribute('color', new THREE.Float32BufferAttribute(
    Array.from({ length: g.getAttribute('position').count }, () => [c.r, c.g, c.b]).flat(), 3))
  return g
}
const ball = (r: number) => new THREE.SphereGeometry(r, 12, 9)
const tube = (top: number, bottom: number, h: number) => new THREE.CylinderGeometry(top, bottom, h, 10)
const pill = (r: number, h: number) => new THREE.CapsuleGeometry(r, h, 3, 9)

const SKIN = 0xb98561, SHIRT = 0xf4f1ea, STRIPE = 0xd8432f, SHORTS = 0x1f5673, HAIR = 0x2c1d18, SHOE = 0xf2f2f2, SOLE = 0x3a3a3f, BAG = 0x3f6b54

/** Personagem de frente para -z, com pés em y = 0. Pernas e braços: esquerda, direita. */
export function createCharacter(): { body: THREE.Group; limbs: THREE.Object3D[] } {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true }), body = new THREE.Group()
  const mesh = (parts: THREE.BufferGeometry[]) => {
    const m = new THREE.Mesh(mergeGeometries(parts), material)
    m.castShadow = m.receiveShadow = true
    return m
  }
  body.add(mesh([
    // Tronco mais largo nos ombros e achatado de frente para trás.
    piece(tube(0.215, 0.17, 0.44), SHIRT, 0, 1.2, 0, 1, 1, 0.66),
    piece(ball(0.215), SHIRT, 0, 1.41, 0, 1, 0.42, 0.66),
    piece(tube(0.207, 0.197, 0.075), STRIPE, 0, 1.27, 0, 1.03, 1, 0.7),
    piece(tube(0.19, 0.181, 0.075), STRIPE, 0, 1.12, 0, 1.03, 1, 0.7),
    piece(tube(0.178, 0.19, 0.17), SHORTS, 0, 0.93, 0, 1, 1, 0.74),
    piece(tube(0.055, 0.065, 0.12), SKIN, 0, 1.5),
    // Cabeça, orelhas, nariz, olhos, cabelo e boné.
    piece(ball(0.125), SKIN, 0, 1.65, 0, 0.92, 1.12, 1),
    piece(ball(0.03), SKIN, -0.117, 1.64, 0.01, 0.6, 1, 0.8), piece(ball(0.03), SKIN, 0.117, 1.64, 0.01, 0.6, 1, 0.8),
    piece(ball(0.02), SKIN, 0, 1.625, -0.127),
    piece(ball(0.015), HAIR, -0.045, 1.655, -0.116), piece(ball(0.015), HAIR, 0.045, 1.655, -0.116),
    piece(ball(0.128), HAIR, 0, 1.662, 0.018, 0.95, 1.02, 0.96),
    piece(new THREE.SphereGeometry(0.136, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), STRIPE, 0, 1.69, 0.004, 0.95, 0.85, 1.02),
    piece(tube(0.1, 0.1, 0.018), STRIPE, 0, 1.695, -0.13, 1, 1, 0.95),
    // Mochila.
    piece(pill(0.125, 0.16), BAG, 0, 1.24, 0.19, 1, 1, 0.6),
    piece(pill(0.085, 0.05), 0x2f5140, 0, 1.17, 0.265, 1, 1, 0.45),
    piece(new THREE.BoxGeometry(0.035, 0.36, 0.3), 0x2f5140, -0.12, 1.27, 0.005), piece(new THREE.BoxGeometry(0.035, 0.36, 0.3), 0x2f5140, 0.12, 1.27, 0.005),
  ]))
  const joint = (x: number, y: number, parts: THREE.BufferGeometry[]) => {
    const g = new THREE.Group()
    g.position.set(x, y, 0)
    g.add(mesh(parts))
    body.add(g)
    return g
  }
  const leg = () => [
    piece(tube(0.092, 0.1, 0.4), SHORTS, 0, -0.18), piece(pill(0.062, 0.3), SKIN, 0, -0.52),
    piece(tube(0.056, 0.05, 0.1), SHIRT, 0, -0.77),
    piece(pill(0.056, 0.13).rotateX(Math.PI / 2), SHOE, 0, -0.835, -0.045, 0.95, 0.95, 1),
    piece(new THREE.BoxGeometry(0.105, 0.028, 0.25), SOLE, 0, -0.886, -0.045),
  ]
  const arm = (side: number) => [
    piece(pill(0.066, 0.17), SHIRT, side * 0.01, -0.1), piece(tube(0.07, 0.072, 0.03), STRIPE, side * 0.012, -0.22),
    piece(pill(0.043, 0.36), SKIN, side * 0.015, -0.38), piece(ball(0.052), SKIN, side * 0.015, -0.63, -0.01, 0.75, 1.2, 1),
  ]
  const limbs = [joint(-0.095, 0.9, leg()), joint(0.095, 0.9, leg()), joint(-0.245, 1.42, arm(-1)), joint(0.245, 1.42, arm(1))]
  limbs[2].rotation.z = -0.09
  limbs[3].rotation.z = 0.09
  return { body, limbs }
}
