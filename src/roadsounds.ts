/** Onde ligar um som; null enquanto o áudio não estiver correndo. */
export interface Out { context: AudioContext; to: AudioNode; noise: AudioBuffer }

/** Sons de quem anda sobre rodas: buzina, campainha, pneu cantando e catraca. */
export class RoadSounds {
  private horns: { notes: OscillatorNode[]; amp: GainNode; pitch: number } | null = null
  private squeal: { amp: GainNode; level: number } | null = null
  private rung = 0
  private out: () => Out | null

  constructor(out: () => Out | null) { this.out = out }

  /** Buzina enquanto on; pitch em Hz: grave no ônibus, aguda no carro pequeno. */
  horn(on: boolean, pitch = 420) {
    if (on && this.horns?.pitch === pitch) return
    if (this.horns) {
      const { notes, amp } = this.horns, now = amp.context.currentTime
      amp.gain.setTargetAtTime(0, now, 0.03)
      for (const n of notes) n.stop(now + 0.25)
      this.horns = null
    }
    const out = on ? this.out() : null
    if (!out) return
    const { context: c, to } = out, amp = c.createGain(), soft = c.createBiquadFilter()
    soft.type = 'lowpass'
    soft.frequency.value = 1500
    amp.gain.setTargetAtTime(0.075, c.currentTime, 0.015)
    soft.connect(amp).connect(to)
    const notes = [pitch, pitch * 1.26].map((hz) => {
      const n = c.createOscillator()
      n.type = 'sawtooth'
      n.frequency.value = hz
      n.connect(soft)
      n.start()
      return n
    })
    this.horns = { notes, amp, pitch }
  }

  /** Campainha de bicicleta: dois toques. */
  bell() {
    const out = this.out()
    if (!out || out.context.currentTime - this.rung < 0.5) return
    const { context: c, to } = out, now = this.rung = c.currentTime
    for (const at of [now, now + 0.13]) for (const [hz, loud] of [[2350, 0.05], [3530, 0.022]]) {
      const n = c.createOscillator(), amp = c.createGain()
      n.frequency.value = hz
      amp.gain.setValueAtTime(loud, at)
      amp.gain.exponentialRampToValueAtTime(0.0004, at + 0.7)
      n.connect(amp).connect(to)
      n.start(at)
      n.stop(at + 0.72)
    }
  }

  /** Pneu arrastando, de 0 a 1; no molhado só chia. */
  skid(level: number, wet = 0) {
    const want = Math.round(level * 10) / 10
    if (want === (this.squeal?.level ?? 0)) return
    if (!this.squeal) {
      const out = this.out()
      if (!out) return
      const { context: c, to, noise } = out
      const source = c.createBufferSource(), band = c.createBiquadFilter(), amp = c.createGain()
      source.buffer = noise
      source.loop = true
      band.type = 'bandpass'
      band.frequency.value = 1150
      band.Q.value = 5
      amp.gain.value = 0
      source.connect(band).connect(amp).connect(to)
      source.start()
      this.squeal = { amp, level: 0 }
    }
    this.squeal.level = want
    this.squeal.amp.gain.setTargetAtTime(want * 0.3 * (1 - wet * 0.6), this.squeal.amp.context.currentTime, 0.05)
  }

  /** Um clique da catraca. */
  tick() {
    const out = this.out()
    if (!out) return
    const { context: c, to, noise } = out, source = c.createBufferSource(), band = c.createBiquadFilter(), amp = c.createGain()
    source.buffer = noise
    band.type = 'bandpass'
    band.frequency.value = 3600
    amp.gain.setValueAtTime(0.035, c.currentTime)
    amp.gain.exponentialRampToValueAtTime(0.0005, c.currentTime + 0.018)
    source.connect(band).connect(amp).connect(to)
    source.start(0, Math.random() * 3, 0.02)
  }

  /** Silêncio ao trocar de estado. */
  hush() {
    this.horn(false)
    this.skid(0)
  }
}
