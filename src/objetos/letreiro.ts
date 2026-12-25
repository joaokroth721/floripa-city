import * as THREE from 'three'

const WIDE = 320, TALL = 48

/** Nomes escritos em branco sobre azul, um por linha, e o material que escolhe a linha de cada peça pelo atributo aName. */
export function lettering(names: string[]): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true })
  // Nos testes não há tela onde escrever.
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = WIDE
    canvas.height = TALL * names.length
    const c = canvas.getContext('2d')!
    c.fillStyle = '#1f4f9a'
    c.fillRect(0, 0, WIDE, canvas.height)
    c.fillStyle = '#fff'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = 'bold 31px "Trebuchet MS", "Segoe UI", system-ui, sans-serif'
    // De baixo para cima, como a textura conta as linhas.
    names.forEach((name, i) => c.fillText(name, WIDE / 2, TALL * (names.length - i - 0.48), WIDE - 24))
    material.map = new THREE.CanvasTexture(canvas)
    material.map.colorSpace = THREE.SRGBColorSpace
    material.map.anisotropy = 4
  }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRows = { value: names.length }
    shader.vertexShader = `attribute vec2 aName; uniform float uRows;\n${shader.vertexShader}`.replace('#include <uv_vertex>', `#include <uv_vertex>
      #ifdef USE_MAP
        float second = step(1.5, uv.x);
        vMapUv = vec2(uv.x - 2.0 * second, (mix(aName.x, aName.y, second) + uv.y) / uRows);
      #endif`)
  }
  return material
}

/** Memória da textura dos nomes, em bytes, com as versões reduzidas. */
export const letteringBytes = (rows: number) => (WIDE * TALL * rows * 4 * 4) / 3
