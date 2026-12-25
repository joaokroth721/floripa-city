/** Lista dos arquivos do jogo, feita na montagem por tools/dados.ts. */
declare module 'virtual:dados' {
  const index: import('./carga.ts').Index
  export default index
}
/** Como o jogo começa depois que o indispensável chegou: baixado à parte ou já dentro da página. */
declare module 'virtual:partida' {
  export function run(carga: import('./carga.ts').Carga): Promise<unknown>
}
