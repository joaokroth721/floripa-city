import index from 'virtual:dados'
import { run } from 'virtual:partida'
import { Carga } from './carga.ts'
import './style.css'

// Primeira coisa que roda: mostra quanto falta, baixa o indispensável e só então começa o jogo.

const byId = (id: string) => document.getElementById(id)!
const carga = new Carga(index)
Object.assign(globalThis, { __carga: carga })
document.body.classList.toggle('is-touch', matchMedia('(pointer: coarse)').matches)

const bar = byId('load-bar') as HTMLProgressElement, note = byId('load-note'), again = byId('load-again')
const mega = (bytes: number) => (bytes / 1e6).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
let tick = 0, over = false

function say(text: string, retry = false) {
  if (note.textContent !== text) note.textContent = text
  again.hidden = !retry
}

function report() {
  clearTimeout(tick)
  if (over) return
  const { got, total } = carga.progress(index.first), { tries, wait, gone } = carga.trouble(index.first)
  bar.max = total
  bar.value = got
  if (gone) say('Não achei um arquivo do jogo. Pode ter saído uma versão nova: recarregue a página.', true)
  else if (tries > 1) say(wait > 900 ? `A conexão falhou. Nova tentativa em ${Math.ceil(wait / 1000)} s.` : 'A conexão falhou. Tentando de novo…', true)
  else say(`Baixando a cidade: ${mega(got)} de ${mega(total)} MB`)
  if (tries) tick = window.setTimeout(report, 500)
}
carga.changed = report
again.addEventListener('click', () => carga.hurry())

/** Fim sem jogo: diz o que houve em vez de deixar a tela parada. */
function broken() {
  if (!document.body.classList.contains('loading')) return
  document.body.classList.add('broken')
  say('O jogo não conseguiu abrir. Recarregue a página; se continuar, atualize o navegador ou tente outro aparelho.')
}

async function start() {
  report()
  // Sem a foto do solo dá para jogar: ela não segura a abertura além de algumas tentativas.
  const patient = (name: string) => name !== 'solo' ? carga.ready(name) : Promise.race([carga.ready(name),
    new Promise<void>((done) => { const look = () => carga.trouble([name]).tries > 3 ? done() : setTimeout(look, 500); look() })])
  await Promise.all(index.first.map(patient))
  over = true
  clearTimeout(tick)
  carga.changed = () => {}
  bar.removeAttribute('value') // sem medida: a montagem não tem como dizer quanto falta
  say('Montando a cidade…')
  addEventListener('error', broken)
  addEventListener('unhandledrejection', broken)
  // Dois quadros, para o aviso aparecer antes de a montagem ocupar a página.
  await new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(done)); setTimeout(done, 300) })
  await run(carga)
}
start().catch(broken)
