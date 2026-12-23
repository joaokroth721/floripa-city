/** Opções de quem joga. As regras são puras; só load e save tocam no navegador. */
export type Quality = 'baixa' | 'media' | 'alta'
export interface Settings { volume: number; sensitivity: number; invertY: boolean; quality: Quality; minimap: boolean; fps: boolean }

const KEY = 'floripa-city:opcoes'
export const SENSITIVITY = { min: 0.3, max: 2.5 }

/** ratio limita os pixels por ponto da tela; shadow é o lado do mapa de sombras (0 = sem sombras). */
export const LEVELS: Record<Quality, { ratio: number; shadow: number }> = {
  baixa: { ratio: 1, shadow: 0 },
  media: { ratio: 1.5, shadow: 1024 },
  alta: { ratio: 2, shadow: 2048 },
}

export const defaults = (touch: boolean): Settings =>
  ({ volume: 0.7, sensitivity: 1, invertY: false, quality: touch ? 'media' : 'alta', minimap: true, fps: false })

/** Aceita só o que faz sentido; o resto volta ao padrão. */
export function parse(raw: string | null, touch: boolean): Settings {
  const out = defaults(touch)
  let saved: Partial<Record<keyof Settings, unknown>> | null = null
  try { saved = JSON.parse(raw ?? 'null') } catch { /* texto estragado */ }
  if (typeof saved !== 'object' || !saved) return out
  const { volume, sensitivity, quality } = saved
  if (typeof volume === 'number' && Number.isFinite(volume)) out.volume = Math.max(0, Math.min(1, volume))
  if (typeof sensitivity === 'number' && Number.isFinite(sensitivity))
    out.sensitivity = Math.max(SENSITIVITY.min, Math.min(SENSITIVITY.max, sensitivity))
  if (typeof quality === 'string' && Object.hasOwn(LEVELS, quality)) out.quality = quality as Quality
  for (const key of ['invertY', 'minimap', 'fps'] as const) {
    const value = saved[key]
    if (typeof value === 'boolean') out[key] = value
  }
  return out
}

// Em iframe restrito, só de ler localStorage o navegador já pode lançar erro.
export function load(touch: boolean): Settings {
  let raw: string | null = null
  try { raw = localStorage.getItem(KEY) } catch { /* vale o padrão */ }
  return parse(raw, touch)
}

export function save(settings: Settings) {
  try { localStorage.setItem(KEY, JSON.stringify(settings)) } catch { /* vale só até fechar a página */ }
}
