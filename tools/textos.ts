// Textos do jogo. Uso: npm run textos            confere tudo e grava folha-de-textos.md, para revisar de uma vez
//                      node tools/textos.ts --gerar   só refaz src/textos/gerado.ts (build e test já fazem isso)
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { FICHAS } from '../src/places/fichas.ts'
import { folha, gerar } from './textos/gerar.ts'
import { usadas, varrer } from './textos/varrer.ts'

const raiz = fileURLToPath(new URL('..', import.meta.url))
try {
  const grupos = gerar(raiz)
  if (!process.argv.includes('--gerar')) {
    const saida = join(raiz, 'folha-de-textos.md'), citadas = usadas(raiz), todos = grupos.filter((g) => !g.reserva).flatMap((g) => g.textos.map((t) => ({ ...t, arquivo: g.arquivo })))
    writeFileSync(saida, folha(grupos, FICHAS))
    for (const t of todos) if (!citadas.has(t.chave)) console.log(`Sem uso no jogo: ${t.chave} (${t.arquivo}, linha ${t.linha})`)
    for (const s of varrer(raiz)) console.log(`Fora de textos/: ${s.arquivo}, linha ${s.linha}: "${s.texto}"`)
    console.log(`${todos.length} textos em ${grupos.length} arquivos. Folha de revisão: ${saida}`)
  }
} catch (e) {
  console.error((e as Error).message)
  process.exitCode = 1
}
