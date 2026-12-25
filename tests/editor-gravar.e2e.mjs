// O editor dentro da moldura do site publicado e o botão Gravar, com npm run dev; o roteiro é o de editor.e2e.mjs.
// Uso: npm run build && node tests/editor-gravar.e2e.mjs (gravar pede Python com shapely; sem ele, avisa e pula)
process.argv[2] = 'moldura,gravar'
await import('./editor.e2e.mjs')
