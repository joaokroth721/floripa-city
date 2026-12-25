import type { Motor } from './frota.ts'
import type { Out } from './roadsounds.ts'
import type { Sound } from './objetos/ficha.ts'

const GAIN = 3.2
/** Batida de cada material: corte do ruído, quanto ele dura e as notas que ficam soando. */
const HITS: Record<Sound, { cut: number; last: number; ring: number[] }> = {
  pedra: { cut: 240, last: 0.16, ring: [] },
  madeira: { cut: 420, last: 0.1, ring: [185, 310] },
  plastico: { cut: 700, last: 0.12, ring: [140] },
  metal: { cut: 900, last: 0.1, ring: [523, 1240, 2130] },
}

/** Som ambiente gerado na hora, sem arquivos: brisa, conversa no Mercado, pássaros e passos. */
export class Ambience {
  private context?: AudioContext
  private master?: GainNode
  private crowd?: GainNode
  private shower?: GainNode
  private crickets?: GainNode
  private noise?: AudioBuffer
  private motor?: { tone: OscillatorNode; amp: GainNode; muffle: BiquadFilterNode }
  private nextBird = 2
  private walked = 0
  private hit = 0
  private level = 0.7
  /** Últimos valores pedidos: repetir o mesmo a cada quadro só encheria a fila do áudio. */
  private last = { speed: NaN, crowd: NaN, rain: 0, night: 0 }
  private wanted = false

  /** Só pode ser chamado a partir de um clique; onde o navegador recusar, o jogo segue mudo. */
  start() {
    try {
      this.wanted = true
      if (!this.context) this.build()
      // Retomar demora: se a pausa veio nesse meio-tempo, ela vale.
      void this.context!.resume().then(() => { if (!this.wanted) this.pause() }, () => {})
    } catch { /* sem áudio */ }
  }

  /** Para ligar outros sons; null enquanto o áudio não estiver correndo. */
  get out(): Out | null { return this.context?.state === 'running' ? { context: this.context, to: this.master!, noise: this.noise! } : null }

  pause() {
    this.wanted = false
    void this.context?.suspend().catch(() => {})
  }

  /** De 0 a 1. */
  volume(level: number) {
    this.level = level
    if (this.context) this.master!.gain.setTargetAtTime(level * GAIN, this.context.currentTime, 0.1)
  }

  private build() {
    const c = this.context = new AudioContext()
    this.master = c.createGain()
    this.master.gain.value = 0
    this.master.connect(c.destination)
    this.master.gain.setTargetAtTime(this.level * GAIN, c.currentTime, 0.8)
    this.noise = c.createBuffer(1, c.sampleRate * 4, c.sampleRate)
    const data = this.noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1

    const tone = c.createOscillator(), muffle = c.createBiquadFilter(), amp = c.createGain()
    tone.type = 'sawtooth'
    muffle.type = 'lowpass'
    muffle.frequency.value = 340
    amp.gain.value = 0
    tone.connect(muffle).connect(amp).connect(this.master)
    tone.start()
    this.motor = { tone, amp, muffle }

    this.bed('lowpass', 420, 0.5, 0.10, 0.09, 0.05)
    this.shower = c.createGain()
    this.shower.gain.value = 0
    this.shower.connect(this.master)
    this.bed('highpass', 1800, 0.4, 0.05, 0.13, 0.012, this.shower)
    this.bed('bandpass', 700, 0.6, 0.07, 0.21, 0.02, this.shower)
    this.crickets = c.createGain()
    this.crickets.gain.value = 0
    this.crickets.connect(this.master)
    for (const [pitch, trill, rhythm, side, gain] of [[4150, 31, 2.1, -0.7, 0.011], [4480, 27, 1.55, 0.6, 0.009], [3820, 36, 2.6, 0.1, 0.006]]) this.cricket(pitch, trill, rhythm, side, gain)
    // Cigarras ao longe: um chiado fino que cresce e some.
    this.bed('bandpass', 5600, 9, 0.028, 0.06, 0.024, this.crickets)
    this.crowd = c.createGain()
    this.crowd.gain.value = 0
    this.crowd.connect(this.master)
    // Três faixas na região da voz, oscilando em ritmos diferentes, soam como conversa ao longe.
    this.bed('bandpass', 320, 2.5, 0.30, 2.3, 0.16, this.crowd)
    this.bed('bandpass', 640, 3, 0.20, 3.1, 0.13, this.crowd)
    this.bed('bandpass', 1250, 4, 0.10, 3.9, 0.07, this.crowd)
  }

  private bed(type: BiquadFilterType, frequency: number, q: number, gain: number, rate: number, depth: number, out: AudioNode = this.master!) {
    const c = this.context!, source = c.createBufferSource(), filter = c.createBiquadFilter(), amp = c.createGain()
    source.buffer = this.noise!
    source.loop = true
    filter.type = type
    filter.frequency.value = frequency
    filter.Q.value = q
    amp.gain.value = gain
    const wave = c.createOscillator(), amount = c.createGain()
    wave.frequency.value = rate
    amount.gain.value = depth
    wave.connect(amount).connect(amp.gain)
    source.connect(filter).connect(amp).connect(out)
    source.start(0, Math.random() * 3)
    wave.start()
  }

  /** speed em m/s, ou null fora do carro; top: máxima dele; gas: quanto o pé aperta, de 0 a 1. */
  engine(speed: number | null, motor: Motor = { idle: 38, rev: 46, gears: 3, loud: 0.045, muffle: 340 }, top = 15, gas = 0) {
    if (this.context?.state !== 'running') return
    const want = speed === null ? -1 : speed + motor.idle * 100 + gas * 0.2
    if (Math.abs(want - this.last.speed) < 0.05) return
    this.last.speed = want
    const now = this.context.currentTime, v = speed ?? 0
    this.motor!.amp.gain.setTargetAtTime(speed === null ? 0 : motor.loud * (0.85 + gas * 0.3) + v * 0.0016, now, 0.12)
    if (speed === null) return
    // O giro cai a cada troca de marcha.
    const gear = top / motor.gears
    this.motor!.muffle.frequency.setTargetAtTime(motor.muffle * (1 + gas * 0.25), now, 0.1)
    this.motor!.tone.frequency.setTargetAtTime(motor.idle + ((v % gear) / gear) * motor.rev + (v / top) * motor.idle * 0.7, now, 0.09)
  }

  /** Batida de alguma coisa no chão ou no carro; force em m/s. */
  knock(force: number, sound: Sound = 'pedra') {
    if (this.context?.state !== 'running' || force < 0.7 || this.context.currentTime - this.hit < 0.08) return
    const c = this.context, now = this.hit = c.currentTime, source = c.createBufferSource(), filter = c.createBiquadFilter(), amp = c.createGain()
    const { cut, last, ring } = HITS[sound]
    source.buffer = this.noise!
    filter.type = 'lowpass'
    filter.frequency.value = cut + force * 120
    amp.gain.setValueAtTime(Math.min(0.6, force * 0.07), now)
    amp.gain.exponentialRampToValueAtTime(0.001, now + last)
    source.connect(filter).connect(amp).connect(this.master!)
    source.start(0, Math.random() * 3, last + 0.02)
    ring.forEach((note, i) => {
      const tone = c.createOscillator(), fall = c.createGain(), end = now + (sound === 'metal' ? 0.5 : 0.14) / (i + 1)
      tone.frequency.value = note * (0.94 + Math.random() * 0.12)
      fall.gain.setValueAtTime(Math.min(0.09, force * 0.012) / (i + 1), now)
      fall.gain.exponentialRampToValueAtTime(0.0005, end)
      tone.connect(fall).connect(this.master!)
      tone.start(now)
      tone.stop(end)
    })
  }

  /** Toque de celular: duas notas, duas vezes. Se o áudio ainda estiver abrindo, soa assim que abrir. */
  ring() {
    if (!this.context) return
    const c = this.context
    for (const [i, note] of [988, 1319, 988, 1319].entries()) {
      const at = c.currentTime + 0.05 + i * 0.12 + (i > 1 ? 0.16 : 0), tone = c.createOscillator(), amp = c.createGain()
      tone.type = 'triangle'
      tone.frequency.value = note
      amp.gain.setValueAtTime(0.05, at)
      amp.gain.exponentialRampToValueAtTime(0.0005, at + 0.16)
      tone.connect(amp).connect(this.master!)
      tone.start(at)
      tone.stop(at + 0.17)
    }
  }

  /** Força da chuva, de 0 a 1. */
  rain(level: number) {
    if (this.context?.state !== 'running' || Math.abs(level - this.last.rain) < 0.02) return
    this.last.rain = level
    this.shower!.gain.setTargetAtTime(level, this.context.currentTime, 0.4)
  }

  /** Um grilo: tom agudo que treme depressa e canta em pulsos. */
  private cricket(pitch: number, trill: number, rhythm: number, side: number, gain: number) {
    const c = this.context!, tone = c.createOscillator(), shake = c.createGain(), song = c.createGain(), pan = c.createStereoPanner(), level = c.createGain()
    tone.frequency.value = pitch
    level.gain.value = gain
    pan.pan.value = side
    // Ondas quadradas de 0 a 1: o tremor das asas dentro do pulso do canto.
    for (const [out, rate] of [[shake, trill], [song, rhythm]] as const) {
      const wave = c.createOscillator(), soft = c.createBiquadFilter(), half = c.createGain()
      wave.type = 'square'
      wave.frequency.value = rate
      soft.type = 'lowpass'
      soft.frequency.value = 90
      half.gain.value = 0.5
      out.gain.value = 0.5
      wave.connect(soft).connect(half).connect(out.gain)
      wave.start(c.currentTime + Math.random() * 0.4)
    }
    tone.connect(shake).connect(song).connect(level).connect(pan).connect(this.crickets!)
    tone.start()
  }

  /** Quanto é noite, de 0 a 1: os grilos entram e os pássaros se calam. A chuva abafa os dois. */
  night(level: number) {
    if (this.context?.state !== 'running') return
    const want = level * (1 - this.last.rain * 0.85)
    if (Math.abs(want - this.last.night) < 0.02) return
    this.last.night = want
    this.crickets!.gain.setTargetAtTime(want, this.context.currentTime, 1.2)
  }

  private bird() {
    const c = this.context!, pan = c.createStereoPanner()
    pan.pan.value = Math.random() * 1.6 - 0.8
    pan.connect(this.master!)
    const base = 2300 + Math.random() * 1400, notes = 2 + Math.floor(Math.random() * 3)
    for (let i = 0; i < notes; i++) {
      const at = c.currentTime + i * 0.17, tone = c.createOscillator(), amp = c.createGain()
      tone.frequency.setValueAtTime(base, at)
      tone.frequency.exponentialRampToValueAtTime(base * (i === notes - 1 ? 0.72 : 1.25), at + 0.11)
      amp.gain.setValueAtTime(0, at)
      amp.gain.linearRampToValueAtTime(0.035, at + 0.02)
      amp.gain.exponentialRampToValueAtTime(0.0005, at + 0.14)
      tone.connect(amp).connect(pan)
      tone.start(at)
      tone.stop(at + 0.16)
    }
  }

  private step(running: boolean) {
    const c = this.context!, source = c.createBufferSource(), filter = c.createBiquadFilter(), amp = c.createGain()
    source.buffer = this.noise!
    filter.type = 'bandpass'
    filter.frequency.value = 480 + Math.random() * 260
    amp.gain.setValueAtTime(running ? 0.22 : 0.13, c.currentTime)
    amp.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.09)
    source.connect(filter).connect(amp).connect(this.master!)
    source.start(0, Math.random() * 3, 0.1)
  }

  /** moved = metros andados no quadro; market = distância até o Mercado. */
  update(dt: number, moved: number, grounded: boolean, running: boolean, market: number) {
    if (this.context?.state !== 'running') return
    const near = Math.max(0, 1 - market / 75) ** 1.5 * 0.8
    if (!(Math.abs(near - this.last.crowd) < 0.004)) {
      this.last.crowd = near
      this.crowd!.gain.setTargetAtTime(near, this.context.currentTime, 0.4)
    }
    if ((this.nextBird -= dt) < 0) {
      this.nextBird = 3 + Math.random() * 8
      if (this.last.rain < 0.3 && this.last.night < 0.25) this.bird() // na chuva e à noite os pássaros se calam
    }
    this.walked += grounded ? moved : 0
    if (this.walked > (running ? 1.5 : 0.92)) {
      this.walked = 0
      this.step(running)
    }
  }
}
