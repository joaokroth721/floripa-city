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
  const input = el('input', { type: 'text', inputMode: step < 1 ? 'decimal' : 'numeric', value: pt(value), 'aria-label': unit ? `${name}, em ${unit}` : name, 'data-foco': name })
  input.addEventListener('change', () => {
    const v = Number(input.value.replace(',', '.'))
    if (!input.value.trim() || !Number.isFinite(v)) input.value = pt(value)
    else set(fit(step < 1 ? v : Math.round(v)))
  })
  const go = (sign: number) => () => { const v = fit(value + sign * step); if (v !== value) set(v) }
  return el('div', { className: 'linha' }, el('span', {}, name),
    el('div', { className: 'passo' }, button('−', go(-1), { 'aria-label': `${name}: menos`, 'data-foco': `${name}-` }), input, button('+', go(1), { 'aria-label': `${name}: mais`, 'data-foco': `${name}+` })))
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
  ['#f4f1e8', 'Branco'], ['#f2e8d3', 'Creme'], ['#f0d79c', 'Amarelo claro'], ['#e9cf8a', 'Amarelo'], ['#e6b78e', 'Pêssego'], ['#e3b3aa', 'Rosa'], ['#c98573', 'Terracota'],
  ['#a8c6bb', 'Verde-água'], ['#8fb08a', 'Verde'], ['#a9bfe0', 'Azul claro'], ['#6f8fb8', 'Azul'], ['#d3c6b0', 'Areia'], ['#d8d6cf', 'Cinza claro'], ['#9a9c9c', 'Cinza'],
]
export function colors(value: string, set: (v: string) => void) {
  const picker = el('input', { type: 'color', value, 'aria-label': 'Outra cor', 'data-foco': 'Outra cor' })
  picker.addEventListener('change', () => set(picker.value))
  return el('fieldset', {}, el('legend', {}, 'Cor'), el('div', { className: 'cores' },
    ...COLORS.map(([c, name]) => button('', () => set(c), { 'aria-label': name, title: name, 'aria-pressed': String(c === value), style: `background:${c}`, 'data-foco': name })),
    el('label', { className: 'outra' }, picker, 'Outra')))
}

export const BAY_NAMES: Record<string, string> = {
  liso: 'Parede lisa', portaArco: 'Porta em arco', portaReta: 'Porta reta', enrolar: 'Porta de enrolar', vitrine: 'Vitrine', lojaModerna: 'Loja moderna',
  guilhotina: 'Janela de guilhotina', veneziana: 'Janela com veneziana', arco: 'Janela em arco', sacada: 'Porta com sacada', deco: 'Janela art déco',
  aluminio: 'Janela de alumínio', persiana: 'Janela com persiana', faixa: 'Janela em faixa',
  moldura: 'Janela com moldura', esquadria: 'Janela larga', janelinha: 'Janela pequena', varanda: 'Varanda', varandaVidro: 'Varanda de vidro', cortina: 'Fachada de vidro',
  brise: 'Brises', aco: 'Porta de aço', portaria: 'Portaria', garagem: 'Garagem',
}
export const PART_NAMES: Record<string, string> = {
  curva: 'Esquina arredondada', pilotis: 'Térreo recuado, com colunas', balanco: 'Térreo recuado, sem colunas', arcos: 'Térreo recuado, com arcos', cunhais: 'Pedras brancas nos cantos',
  balaustrada: 'Balaústres no alto', aletas: 'Pilares inclinados', torre: 'Torre de igreja',
}
