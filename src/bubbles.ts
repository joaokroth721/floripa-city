import * as THREE from 'three'
import type { Voice } from './crowd.ts'
import { ground } from './relief.ts'

/** Balões das falas dos pedestres: poucos elementos fixos, que seguem a cabeça de quem fala. */
export class Bubbles {
  private boxes: HTMLElement[] = []
  private at = new THREE.Vector3()

  update(voices: Voice[], camera: THREE.PerspectiveCamera) {
    voices.forEach((voice, i) => {
      const box = this.boxes[i], { who } = voice
      if (!who || voice.left <= 0) {
        if (box && !box.hidden) box.hidden = true
        return
      }
      const { at } = this
      at.set(who.x, ground(who.x, who.y) + (who.seat ? 1.6 : 2.05), -who.y)
      const away = at.distanceTo(camera.position)
      at.project(camera)
      const seen = away < 22 && at.z < 1 && Math.abs(at.x) < 0.95 && at.y > -0.9 && at.y < 0.95, e = box ?? this.make(i)
      if (e.hidden === seen) e.hidden = !seen
      if (!seen) return
      if (e.textContent !== voice.text) e.textContent = voice.text
      e.style.transform = `translate(${((at.x + 1) / 2 * innerWidth).toFixed(1)}px, ${((1 - at.y) / 2 * innerHeight).toFixed(1)}px) translate(-50%, -100%)`
    })
  }

  private make(i: number) {
    const box = this.boxes[i] = document.createElement('p')
    box.className = 'bubble'
    box.hidden = true
    document.getElementById('hud')!.prepend(box)
    return box
  }
}
