// O editor de correções no celular; o roteiro é o de editor.e2e.mjs.
// Uso: npm run build && node tests/editor-celular.e2e.mjs
process.argv[2] = 'celular'
await import('./editor.e2e.mjs')
