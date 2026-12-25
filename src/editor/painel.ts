import { texto } from '../textos/index.ts'

/** Peças da tela do editor. Nada aqui conhece o mapa. */
type Child = Node | string | null | false | undefined
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (/^on/.test(k)) e.addEventListener(k.slice(2), v as EventListener)
    else if (k in e && !/^aria/.test(k)) (e as unknown as Record<string, unknown>)[k] = v
    else if (v !== undefined && v !== false) e.setAttribute(k, String(v))
  }
  e.append(...children.filter((c): c is Node | string => !!c))
  return e
}

export const button = (text: string, act: () => void, more: Record<string, unknown> = {}) => el('button', { type: 'button', onclick: act, 'data-foco': text, ...more }, text)

const pt = (v: number) => String(Math.round(v * 100) / 100).replace('.', ',')

/** Número com botões de menos e mais. */
export function stepper(name: string, value: number, unit: string, step: number, min: number, max: number, set: (v: number) => void) {
  const fit = (v: number) => Math.min(max, Math.max(min, Math.round(v * 10) / 10))
  const input = el('input', { type: 'text', inputMode: step < 1 ? 'decimal' : 'numeric', value: pt(value), 'aria-label': unit ? texto('editor.campo_em', { campo: name, unidade: unit }) : name, 'data-foco': name })
  input.addEventListener('change', () => {
    const v = Number(input.value.replace(',', '.'))
    if (!input.value.trim() || !Number.isFinite(v)) input.value = pt(value)
    else set(fit(step < 1 ? v : Math.round(v)))
  })
  const go = (sign: number) => () => { const v = fit(value + sign * step); if (v !== value) set(v) }
  return el('div', { className: 'linha' }, el('span', {}, name),
    el('div', { className: 'passo' }, button('−', go(-1), { 'aria-label': texto('editor.campo_menos', { campo: name }), 'data-foco': `${name}-` }), input, button('+', go(1), { 'aria-label': texto('editor.campo_mais', { campo: name }), 'data-foco': `${name}+` })))
}

export function select(name: string, value: string, options: [string, string][], set: (v: string) => void, label = name) {
  const s = el('select', { 'aria-label': label, 'data-foco': label }, ...options.map(([v, text]) => el('option', { value: v, selected: v === value }, text)))
  s.addEventListener('change', () => set(s.value))
  return s
}

/** Sim ou não. */
export const check = (name: string, checked: boolean, set: (on: boolean) => void) =>
  el('label', { className: 'linha' }, name, el('input', { type: 'checkbox', checked, 'data-foco': name, onchange: (e: Event) => set((e.target as HTMLInputElement).checked) }))

/** Uma opção entre poucas, como nas opções do jogo. */
export function choice(name: string, value: string, options: [string, string][], set: (v: string) => void) {
  return el('fieldset', {}, el('legend', {}, name), el('div', { className: 'choice even' }, ...options.map(([v, text]) =>
    el('label', {}, el('input', { type: 'radio', name: `ed-${name}`, value: v, checked: v === value, 'data-foco': name + v, onchange: () => set(v) }), el('span', {}, text)))))
}

export const COLORS: [string, string][] = [
  ['#f4f1e8', texto('editor.cor_branco')], ['#f2e8d3', texto('editor.cor_creme')], ['#f0d79c', texto('editor.cor_amarelo_claro')], ['#e9cf8a', texto('editor.cor_amarelo')], ['#e6b78e', texto('editor.cor_pessego')], ['#e3b3aa', texto('editor.cor_rosa')], ['#c98573', texto('editor.cor_terracota')],
  ['#a8c6bb', texto('editor.cor_verde_agua')], ['#8fb08a', texto('editor.cor_verde')], ['#a9bfe0', texto('editor.cor_azul_claro')], ['#6f8fb8', texto('editor.cor_azul')], ['#d3c6b0', texto('editor.cor_areia')], ['#d8d6cf', texto('editor.cor_cinza_claro')], ['#9a9c9c', texto('editor.cor_cinza')],
]
export function colors(value: string, set: (v: string) => void) {
  const picker = el('input', { type: 'color', value, 'aria-label': texto('editor.outra_cor'), 'data-foco': 'outra-cor' })
  picker.addEventListener('change', () => set(picker.value))
  return el('fieldset', {}, el('legend', {}, texto('editor.cor')), el('div', { className: 'cores' },
    ...COLORS.map(([c, name]) => button('', () => set(c), { 'aria-label': name, title: name, 'aria-pressed': String(c === value), style: `background:${c}`, 'data-foco': name })),
    el('label', { className: 'outra' }, picker, texto('editor.outra'))))
}

export const BAY_NAMES: Record<string, string> = {
  liso: texto('editor.vao_liso'), portaArco: texto('editor.vao_portaarco'), portaReta: texto('editor.vao_portareta'), enrolar: texto('editor.vao_enrolar'), vitrine: texto('editor.vao_vitrine'), lojaModerna: texto('editor.vao_lojamoderna'),
  guilhotina: texto('editor.vao_guilhotina'), veneziana: texto('editor.vao_veneziana'), arco: texto('editor.vao_arco'), sacada: texto('editor.vao_sacada'), deco: texto('editor.vao_deco'),
  aluminio: texto('editor.vao_aluminio'), persiana: texto('editor.vao_persiana'), faixa: texto('editor.vao_faixa'),
  moldura: texto('editor.vao_moldura'), esquadria: texto('editor.vao_esquadria'), janelinha: texto('editor.vao_janelinha'), varanda: texto('editor.vao_varanda'), varandaVidro: texto('editor.vao_varandavidro'), cortina: texto('editor.vao_cortina'),
  brise: texto('editor.vao_brise'), aco: texto('editor.vao_aco'), portaria: texto('editor.vao_portaria'), garagem: texto('editor.vao_garagem'),
}
export const PART_NAMES: Record<string, string> = {
  curva: texto('editor.detalhe_curva'), pilotis: texto('editor.detalhe_pilotis'), balanco: texto('editor.detalhe_balanco'), arcos: texto('editor.detalhe_arcos'), cunhais: texto('editor.detalhe_cunhais'),
  balaustrada: texto('editor.detalhe_balaustrada'), aletas: texto('editor.detalhe_aletas'), torre: texto('editor.detalhe_torre'),
}
