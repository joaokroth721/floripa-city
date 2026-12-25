// O editor de correções no PC: arrastar, andar, escolher pelo teclado, sair, voltar e recarregar; o roteiro é o de editor.e2e.mjs.
// Uso: npm run build && node tests/editor-teclado.e2e.mjs
process.argv[2] = 'teclado'
await import('./editor.e2e.mjs')
