import { height } from '../relief.ts'
import type { Personagem } from '../missoes/personagens.ts'
import type { Maker } from './index.ts'
import type { Fala } from '../textos/compor.ts'
import { fraseCom, texto } from '../textos/index.ts'

const byId = (id: string) => document.getElementById(id)!

/** Conversa com quem faz parte da missão, ou por telefone: enquanto há fala na tela, o resto dos controles espera. */
export const talks: Maker = ({ player, input, mission, view, ambience }, { machine }) => {
  /** who: com quem; null ao telefone. */
  let lines: Fala[] = [], who: Personagem | null = null

  /** Mostra a próxima fala; no fim devolve os controles. */
  const next = () => {
    const line = lines.shift()
    if (!line) return void machine.change('a pé')
    byId('talk-who').textContent = line.quem
    byId('talk-text').textContent = line.fala
    byId('talk-next').textContent = lines.length ? texto('jogo.continuar_conversa') : texto('jogo.fechar_conversa')
    byId('talk-next').focus()
  }
  byId('talk-next').addEventListener('click', () => {
    next()
    if (!machine.is('conversando')) input.capture()
  })
  // Tecla que já vinha apertada, como o espaço que pulou a abertura, não passa a fala sozinha.
  byId('talk-next').addEventListener('keydown', (e) => { if (e.repeat) e.preventDefault() })
  // Com o mouse preso não há como apontar o botão: o clique vale em qualquer lugar.
  view.addEventListener('click', () => { if (machine.is('conversando') && document.pointerLockElement === view) next() })
  const show = (on: boolean) => {
    byId('talk').hidden = !on
    document.body.classList.toggle('talking', on)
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
        lines = who ? mission.talk(who) : mission.call()
        input.reset()
        if (who) player.heading = Math.atan2(who.at[0] - player.x, who.at[1] - player.y)
        else ambience.ring()
        show(true)
        next()
      },
      leave() {
        lines = []
        show(false)
        view.focus()
        return true
      },
      step(dt, intent) { player.update(dt, intent, player.view) },
      offers: () => [{ text: texto('jogo.continuar_conversa'), at: [player.x, player.y], reach: 1, act: next }],
    }],
    offers() {
      const { phone } = mission, talk = mission.contacts.filter((c) => mission.speaks(c))
        .map((c) => ({ text: texto('jogo.conversar'), at: c.at, reach: 2.6, priority: 10, floor: height(...c.at), act: () => open(c) }))
      if (!phone || phone === 'toca') return talk
      return [{ text: fraseCom(phone, {}), at: [player.x, player.y], reach: 1, priority: 11, act: () => open(null) }, ...talk]
    },
    update() { if (mission.phone === 'toca' && input.enabled && machine.is('a pé')) open(null) },
  }
}
