// O editor de correções no PC: prédio novo, ladeira e marco; o roteiro é o de editor.e2e.mjs.
// Uso: npm run build && node tests/editor-terreno.e2e.mjs
process.argv[2] = 'terreno'
await import('./editor.e2e.mjs')
