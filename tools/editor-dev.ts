import { spawn, spawnSync } from 'node:child_process'
import type { IncomingMessage } from 'node:http'
import type { Plugin } from 'vite'

const LIMIT = 256 * 1024, HERE = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/

/** Só esta máquina, e só a página do próprio jogo: outro site aberto no navegador não consegue gravar. */
function refused(req: IncomingMessage): string | null {
  const { host = '', origin } = req.headers, from = req.socket.remoteAddress ?? ''
  if (!/^(127\.|::1$|::ffff:127\.)/.test(from) || !HERE.test(host)) return 'Só dá para gravar no próprio computador, em http://localhost.'
  if (!origin || origin.replace(/^https?:\/\//, '') !== host || req.headers['content-type'] !== 'application/toml') return 'Pedido de outra página.'
  return null
}

function read(req: IncomingMessage): Promise<string> {
  return new Promise((done, fail) => {
    const parts: Buffer[] = []
    let size = 0
    req.on('data', (part: Buffer) => {
      size += part.length
      if (size > LIMIT) fail(new Error('São correções demais de uma vez.'))
      else parts.push(part)
    }).on('end', () => done(Buffer.concat(parts).toString('utf8'))).on('error', fail)
  })
}

/** O Python que tem o que as ferramentas usam; no Windows o nome muda. */
const python = () => ['python3', 'python', 'py'].find((name) => spawnSync(name, ['-c', 'import tomllib, shapely']).status === 0)

function run(name: string, args: string[], cwd: string, input = ''): Promise<{ ok: boolean; out: string }> {
  return new Promise((done) => {
    const p = spawn(name, args, { cwd, env: { ...process.env, PYTHONUTF8: '1' } })
    let out = ''
    for (const stream of [p.stdout, p.stderr]) stream.setEncoding('utf8').on('data', (text: string) => { out += text })
    p.on('error', (e) => done({ ok: false, out: e.message })).on('close', (code) => done({ ok: code === 0, out: out.trim() }))
    p.stdin.on('error', () => {}).end(input)
  })
}

/**
 * Botão Gravar do editor, que só existe em npm run dev: confere com as ferramentas, acrescenta as correções no fim de
 * tools/correcoes.toml e refaz o mapa. Não aceita nome de arquivo nem comando: só o texto das correções.
 */
export function editorSaves(): Plugin {
  let root = '', busy = false, quiet = 0
  return {
    name: 'editor-grava', apply: 'serve',
    configResolved(config) { root = config.root },
    // O editor recarrega a página quando está tudo pronto; antes disso, cada arquivo do mapa recarregaria uma vez.
    hotUpdate({ file }) { if ((busy || Date.now() < quiet) && file.includes('/src/map/')) return [] },
    configureServer(server) {
      server.middlewares.use('/__editor/gravar', (req, res) => {
        const answer = (status: number, saved: boolean, ready: boolean, message: string) => {
          res.statusCode = status
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ saved, ready, message }))
        }
        const no = req.method !== 'POST' ? 'Use o botão Gravar do editor.' : refused(req)
        if (no) return answer(403, false, false, no)
        if (busy) return answer(409, false, false, 'Ainda estou gravando a anterior.')
        busy = true
        void (async () => {
          const text = await read(req), name = python()
          if (!name) return answer(500, false, false, 'Não achei o Python com o que as ferramentas usam: pip install -r tools/requirements.txt')
          const saved = await run(name, ['tools/gravar_correcoes.py'], root, text)
          if (!saved.ok) return answer(400, false, false, `Nada foi gravado. ${saved.out}`)
          const map = await run(name, ['tools/mapa.py', '--correcoes'], root)
          server.moduleGraph.invalidateAll()
          answer(200, true, map.ok, map.ok ? saved.out : `python tools/mapa.py --correcoes\n${map.out}`)
        })().catch((e: Error) => answer(400, false, false, e.message)).finally(() => { busy = false; quiet = Date.now() + 3000 })
      })
    },
  }
}
