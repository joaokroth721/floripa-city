import { height } from '../relief.ts'
import type { Personagem } from '../missoes/personagens.ts'
import type { Maker } from './index.ts'
import type { Fala } from '../textos/compor.ts'
import { fraseCom, texto } from '../textos/index.ts'

const byId = (id: string) => document.getElementById(id)!
/** Botões de resposta; cada um tem o seu número no teclado. */
const ANSWERS = ['answer-1', 'answer-2', 'answer-3']

/** Conversa com quem faz parte da missão, ou por telefone: enquanto há fala na tela, o resto dos controles espera. */
export const talks: Maker = ({ player, input, mission, view, ambience }, { machine }) => {
  /** who: com quem; null ao telefone. */
  let lines: Fala[] = [], who: Personagem | null = null, asking = false

  /** Mostra a próxima fala; no fim devolve os controles. */
  const next = () => {
    const line = lines.shift()
    if (!line) return void machine.change('a pé')
    byId('talk-who').textContent = line.quem
    byId('talk-text').textContent = line.fala
    // A pergunta aparece junto da última fala.
    const options = lines.length ? null : mission.choice
    asking = !!options
    byId('talk-next').hidden = asking
    byId('talk-answers').hidden = !asking
    if (!options) {
      byId('talk-next').textContent = lines.length ? texto('jogo.continuar_conversa') : texto('jogo.fechar_conversa')
      return byId('talk-next').focus()
    }
    ANSWERS.forEach((id, i) => {
      byId(id).hidden = !options[i]
      if (options[i]) byId(`${id}-label`).textContent = fraseCom(options[i].texto, {})
    })
    input.loosen()
    // O foco fica na caixa: quem vinha passando as falas não responde sem querer.
    byId('talk').focus()
  }
  const answer = (n: number) => {
    if (!asking || !mission.choice?.[n]) return
    lines = mission.answer(n)
    next()
    if (!machine.is('conversando')) input.capture()
  }
  ANSWERS.forEach((id, n) => byId(id).addEventListener('click', () => answer(n)))
  byId('talk').addEventListener('keydown', (e) => {
    if (!asking || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
    const digit = /^(?:Digit|Numpad)([1-3])$/.exec(e.code), way = { ArrowDown: 1, ArrowUp: -1 }[e.code]
    if (digit) answer(Number(digit[1]) - 1)
    else if (way) {
      const all = ANSWERS.map(byId).filter((b) => !b.hidden), now = all.indexOf(document.activeElement as HTMLElement)
      all[now < 0 ? (way > 0 ? 0 : all.length - 1) : (now + way + all.length) % all.length].focus()
    } else return
    e.preventDefault()
  })
  byId('talk-next').addEventListener('click', () => {
    next()
    if (!machine.is('conversando')) input.capture()
  })
  // Tecla que já vinha apertada, como o espaço que pulou a abertura, não passa a fala sozinha.
  byId('talk-next').addEventListener('keydown', (e) => { if (e.repeat) e.preventDefault() })
  // Com o mouse preso não há como apontar o botão: o clique vale em qualquer lugar.
  view.addEventListener('click', () => {
    if (asking) byId('talk').focus() // clicar fora não pode desligar o teclado
    else if (machine.is('conversando') && document.pointerLockElement === view) next()
  })
  const show = (on: boolean) => {
    byId('talk').hidden = !on
    document.body.classList.toggle('talking', on)
    if (!on) document.body.classList.remove('dark')
  }

  const open = (to: Personagem | null) => {
    who = to
    machine.change('conversando')
  }

  return {
    states: [{
      name: 'conversando', to: ['a pé'],
      controls: false, visible: true, afoot: true, girth: 0.3,
      buttons: { run: null, jump: null },
      camera: () => ({ eye: 1.55, full: 5.2 }),
      enter() {
        document.body.classList.toggle('dark', mission.dark)
        lines = who ? mission.talk(who) : mission.call()
        input.reset()
        if (who) player.heading = Math.atan2(who.at[0] - player.x, who.at[1] - player.y)
        else ambience.ring()
        show(true)
        next()
      },
      leave() {
        lines = []
        asking = false
        show(false)
        view.focus()
        return true
      },
      step(dt, intent) { player.update(dt, intent, player.view) },
      offers: () => asking ? [] : [{ text: texto('jogo.continuar_conversa'), at: [player.x, player.y], reach: 1, act: next }],
    }],
    offers() {
      const { phone } = mission, talk = mission.contacts.filter((c) => mission.speaks(c) && mission.present(c))
        .map((c) => ({ text: texto('jogo.conversar'), at: c.at, reach: 2.6, priority: 10, floor: height(...c.at), act: () => open(c) }))
      if (!phone || phone === 'toca') return talk
      // Enquanto há de quem se despedir, a ligação, que se faz em qualquer lugar, dá a vez.
      return [{ text: fraseCom(phone, {}), at: [player.x, player.y], reach: 1, priority: mission.extras.length ? 4 : 11, act: () => open(null) }, ...talk]
    },
    update() { if (mission.phone === 'toca' && input.enabled && machine.is('a pé')) open(null) },
  }
}
