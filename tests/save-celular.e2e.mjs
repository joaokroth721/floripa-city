// O jogo salvo no celular, deitado e sem permissão de gravar; o roteiro é o de save.e2e.mjs.
// Uso: npm run build && node tests/save-celular.e2e.mjs
process.argv[2] = 'celular,deitado,bloqueado'
await import('./save.e2e.mjs')
