import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { textos } from './tools/textos/gerar.ts'

// Tudo em um único HTML: dá para abrir ou hospedar em qualquer lugar.
export default defineConfig({ base: './', plugins: [textos(), viteSingleFile()] })
