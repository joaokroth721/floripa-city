// O editor de correções no PC: peças da rua; o roteiro é o de editor.e2e.mjs.
// Uso: npm run build && node tests/editor-pecas.e2e.mjs
process.argv[2] = 'pecas'
await import('./editor.e2e.mjs')
