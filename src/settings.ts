import type { Hours } from './daylight.ts'
import type { Level } from './quality.ts'
import type { Sky } from './weather.ts'

/** Opções de quem joga. As regras são puras; só load e save tocam no navegador. */
/** auto: o jogo mede o ritmo dos quadros e escolhe sozinho. */
export type Quality = 'auto' | 'baixa' | 'media' | 'alta'
export interface Settings { volume: number; sensitivity: number; invertY: boolean; quality: Quality; weather: Sky; time: Hours; minimap: boolean; fps: boolean }

const KEY = 'floripa-city:opcoes'
export const SENSITIVITY = { min: 0.3, max: 2.5 }

export const LEVELS: Record<Exclude<Quality, 'auto'>, Level> = {
  baixa: { ratio: 1, shadow: 0, every: 1, reach: 0.7, fine: false, mirror: false, screen: false },
  media: { ratio: 1.5, shadow: 1024, every: 1, reach: 1, fine: true, mirror: true, screen: false },
  alta: { ratio: 2, shadow: 2048, every: 1, reach: 1, fine: true, mirror: true, screen: true },
}

export const defaults = (): Settings =>
  ({ volume: 0.7, sensitivity: 1, invertY: false, quality: 'auto', weather: 'variavel', time: 'passa', minimap: true, fps: false })

/** Aceita só o que faz sentido; o resto volta ao padrão. */
export function parse(raw: string | null): Settings {
  const out = defaults()
  let saved: Partial<Record<keyof Settings, unknown>> | null = null
  try { saved = JSON.parse(raw ?? 'null') } catch { /* texto estragado */ }
  if (typeof saved !== 'object' || !saved) return out
  const { volume, sensitivity, quality, weather, time } = saved
  if (typeof volume === 'number' && Number.isFinite(volume)) out.volume = Math.max(0, Math.min(1, volume))
  if (typeof sensitivity === 'number' && Number.isFinite(sensitivity))
    out.sensitivity = Math.max(SENSITIVITY.min, Math.min(SENSITIVITY.max, sensitivity))
  if (typeof quality === 'string' && (quality === 'auto' || Object.hasOwn(LEVELS, quality))) out.quality = quality as Quality
  if (weather === 'variavel' || weather === 'sol' || weather === 'chuva') out.weather = weather
  if (time === 'passa' || time === 'tarde' || time === 'dia' || time === 'noite') out.time = time
  for (const key of ['invertY', 'minimap', 'fps'] as const) {
    const value = saved[key]
    if (typeof value === 'boolean') out[key] = value
  }
  return out
}

// Em iframe restrito, só de ler localStorage o navegador já pode lançar erro.
export function load(): Settings {
  let raw: string | null = null
  try { raw = localStorage.getItem(KEY) } catch { /* vale o padrão */ }
  return parse(raw)
}

export function save(settings: Settings) {
  try { localStorage.setItem(KEY, JSON.stringify(settings)) } catch { /* vale só até fechar a página */ }
}
