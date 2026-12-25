// O jogo salvo: de onde quer que se saia, volta-se a pé; o roteiro é o de save.e2e.mjs.
// Uso: npm run build && node tests/save-estados.e2e.mjs
process.argv[2] = 'estados'
await import('./save.e2e.mjs')
