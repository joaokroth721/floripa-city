import { defineConfig } from 'vite'
import { dados } from './tools/dados.ts'
import { editorSaves } from './tools/editor-dev.ts'

// Normal: tudo em um único HTML, que abre direto do disco e não busca nada na rede; dá para hospedar em qualquer lugar.
// npm run build:partes: os dados ficam em arquivos ao lado da página, baixados quando preciso; pede um servidor.
export default defineConfig(({ mode }) => ({ base: './', plugins: [dados({ partes: mode === 'partes' }), editorSaves()], build: { outDir: mode === 'partes' ? 'dist-partes' : 'dist' } }))
