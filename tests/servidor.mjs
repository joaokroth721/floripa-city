// Servidor mínimo para os roteiros do navegador: entrega dist/ como o jogo é publicado, sem dependência nova.
// jogo: endereço da página. servir: outra pasta, ou com arquivos lentos e com falha de propósito.
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp' }

/**
 * trouble(caminho, vez): o que fazer com um pedido. Nada: entrega normal. { wait: ms } demora. { status: 503 } recusa.
 * { slow: n } entrega n bytes por segundo. { cut: true } corta no meio. { page: true } devolve uma página de erro com cara de sucesso.
 */
export async function servir({ pasta = 'dist', trouble = () => {} } = {}) {
  const root = fileURLToPath(new URL(`../${pasta}`, import.meta.url)), times = new Map(), zipped = new Map(), log = []
  const server = createServer(async (request, response) => {
    const path = decodeURIComponent(new URL(request.url, 'http://x').pathname).replace(/^\/$/, '/index.html'), file = resolve(root, `.${path}`)
    if (path === '/favicon.ico') return response.writeHead(204).end()
    const time = (times.get(path) ?? 0) + 1, how = server.trouble(path, time) ?? {}
    times.set(path, time)
    log.push({ path, status: how.status ?? 200 })
    if (how.wait) await new Promise((done) => setTimeout(done, how.wait))
    if (how.status) return response.writeHead(how.status).end()
    if (how.page) return response.writeHead(200, { 'content-type': 'text/html' }).end('<!DOCTYPE html><p>erro')
    if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) return response.writeHead(404).end()
    const type = extname(file), head = { 'content-type': TYPES[type] ?? 'application/octet-stream', 'cache-control': type === '.html' ? 'no-cache' : 'max-age=3600' }
    if (how.cut) {
      const all = readFileSync(file)
      response.writeHead(200, { ...head, 'content-length': all.length })
      response.write(all.subarray(0, all.length >> 1))
      return setTimeout(() => response.destroy(), 100)
    }
    if (how.slow) {
      response.writeHead(200, head)
      const all = readFileSync(file), step = Math.ceil(how.slow / 20)
      for (let at = 0; at < all.length && !response.destroyed; at += step) {
        response.write(all.subarray(at, at + step))
        await new Promise((done) => setTimeout(done, 50))
      }
      return response.end()
    }
    if (type === '.webp') return createReadStream(file).pipe(response.writeHead(200, head))
    if (!zipped.has(file)) zipped.set(file, gzipSync(readFileSync(file)))
    response.writeHead(200, { ...head, 'content-encoding': 'gzip' }).end(zipped.get(file))
  })
  server.trouble = trouble
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  server.unref() // o roteiro termina sem precisar fechar
  return { url: `http://127.0.0.1:${server.address().port}/`, log, set trouble(how) { server.trouble = how } }
}

export const jogo = (await servir()).url
