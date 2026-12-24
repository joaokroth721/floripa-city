import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { dados } from './tools/dados.ts'

// Normal: a página e, ao lado, os dados que ela baixa quando precisa; pede um servidor, ainda que simples.
// npm run build:unico: tudo em um único HTML, que abre direto do disco.
export default defineConfig(({ mode }) => {
  const unico = mode === 'unico'
  return { base: './', plugins: [dados({ unico }), ...unico ? [viteSingleFile()] : []], build: { outDir: unico ? 'dist-unico' : 'dist' } }
})
