import type { Out } from '../roadsounds.ts'

/** Dois latidos curtos. loud: de 0 a 1, conforme a distância; pan: de -1, à esquerda, a 1. */
export function latido({ context: c, to, noise }: Out, loud: number, pan: number) {
  const side = c.createStereoPanner()
  side.pan.value = pan
  side.connect(to)
  for (const [i, pitch] of [430, 390].entries()) {
    const at = c.currentTime + 0.01 + i * 0.24, end = at + 0.15, tone = c.createOscillator(), throat = c.createBiquadFilter(), amp = c.createGain(), breath = c.createBufferSource()
    tone.type = 'sawtooth'
    tone.frequency.setValueAtTime(pitch * 0.8, at)
    tone.frequency.linearRampToValueAtTime(pitch, at + 0.03)
    tone.frequency.exponentialRampToValueAtTime(pitch * 0.45, end)
    breath.buffer = noise
    throat.type = 'bandpass'
    throat.frequency.setValueAtTime(1100, at)
    throat.frequency.exponentialRampToValueAtTime(520, end)
    throat.Q.value = 1.1
    amp.gain.setValueAtTime(0.0005, at)
    amp.gain.linearRampToValueAtTime(0.3 * loud, at + 0.018)
    amp.gain.exponentialRampToValueAtTime(0.0005, end)
    tone.connect(throat)
    breath.connect(throat).connect(amp).connect(side)
    tone.start(at)
    tone.stop(end)
    breath.start(at, i, 0.15)
  }
}

/** Um choro fino e baixo. */
export function choro({ context: c, to }: Out, loud: number, pan: number) {
  const at = c.currentTime + 0.01, tone = c.createOscillator(), amp = c.createGain(), side = c.createStereoPanner()
  side.pan.value = pan
  tone.type = 'triangle'
  tone.frequency.setValueAtTime(720, at)
  tone.frequency.linearRampToValueAtTime(980, at + 0.25)
  tone.frequency.linearRampToValueAtTime(610, at + 0.75)
  amp.gain.setValueAtTime(0.0005, at)
  amp.gain.linearRampToValueAtTime(0.045 * loud, at + 0.2)
  amp.gain.exponentialRampToValueAtTime(0.0005, at + 0.78)
  tone.connect(amp).connect(side).connect(to)
  tone.start(at)
  tone.stop(at + 0.8)
}
