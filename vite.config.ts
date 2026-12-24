import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { editorSaves } from './tools/editor-dev.ts'

// Tudo em um único HTML: dá para abrir ou hospedar em qualquer lugar.
export default defineConfig({ base: './', plugins: [viteSingleFile(), editorSaves()] })
