import { defineConfig } from 'vite'
import { type City, dados, type Light, luck, readCity } from '../tools/dados.ts'
import type { Point } from '../src/types.ts'

// Cidade de mentira, bem maior: o Centro repetido nove vezes em volta da de verdade. Só para tests/cidade10.e2e.mjs; não vai para o jogo.
// Uso: npx vite build --config tests/cidade10.config.ts
const COPIES = [[0, 0], [1, 0], [2, 0], [-1, 0], [0, 1], [1, 1], [2, 1], [-1, 1], [0, -1], [1, -1]], WIDE = 10, TALL = 9, SIZE = 240
const round = (v: number) => Math.round(v * 100) / 100

/** Desloca todo ponto [x, y, ...] que houver dentro de um valor. */
function shift(value: unknown, dx: number, dy: number): unknown {
  if (Array.isArray(value)) return typeof value[0] === 'number' ? [round(value[0] + dx), round(value[1] + dy), ...value.slice(2)] : value.map((v) => shift(v, dx, dy))
  return value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, k === 'x' ? v : shift(v, dx, dy)])) : value
}

export function enlarge({ tiles, far, route }: City): City {
  const out: City = { tiles: {}, far: {}, route }
  for (const [a, b] of COPIES) for (const [key, tile] of Object.entries(tiles)) {
    const [i, j] = key.split('_').map(Number)
    // Só o miolo do Centro se repete; os bairros em volta já têm vizinhos de verdade.
    if ((a || b) && (i < -6 || i > 3 || j < -1 || j > 7)) continue
    const dx = a * WIDE * SIZE, dy = b * TALL * SIZE, to = `${i + a * WIDE}_${j + b * TALL}`
    if ((a || b) && tiles[to]) continue
    // As passagens têm formato próprio e não importam para a medida: ficam só no original.
    out.tiles[to] = shift(dx || dy ? { ...tile, passages: undefined } : tile, dx, dy) as City['tiles'][string]
    if (!far[key]) continue
    if (!dx && !dy) { out.far[to] = far[key]; continue }
    // A cor é sorteada pela posição: cada cópia tem as suas.
    const ids = new Map(tile.buildings.map((v) => { const [x, y] = v.p[0][0]; return [`${luck(v.p[0][0])} ${v.h}`, luck([round(x + dx), round(y + dy)] as Point)] }))
    const boxes = far[key].boxes.map((v, n, all) => n % 8 === 0 ? v + dx : n % 8 === 1 ? v + dy : n % 8 === 6 ? ids.get(`${v} ${all[n - 1]}`) ?? v : v)
    out.far[to] = { ...far[key], boxes, trees: far[key].trees.map((v, n) => v + (n % 2 ? dy : dx)), decks: undefined } as Light
  }
  return out
}

export default defineConfig({ base: './', plugins: [dados({ partes: true, city: () => enlarge(readCity()) })], build: { outDir: 'dist-teste', emptyOutDir: true } })
