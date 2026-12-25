import { height } from '../relief.ts'
import type { Personagem } from '../missoes/personagens.ts'
import type { Maker } from './index.ts'
import { texto } from '../textos/index.ts'

const byId = (id: string) => document.getElementById(id)!

/** Conversa com quem faz parte da missão: enquanto há fala na tela, o resto dos controles espera. */
export const talks: Maker = ({ player, input, mission, view }, { machine }) => {
  let lines: string[] = [], who: Personagem | null = null

  /** Mostra a próxima fala; no fim devolve os controles. */
  const next = () => {
    const line = lines.shift()
    if (!line) return void machine.change('a pé')
    byId('talk-text').textContent = line
    byId('talk-next').textContent = lines.length ? texto('jogo.continuar_conversa') : texto('jogo.fechar_conversa')
    byId('talk-next').focus()
  }
  byId('talk-next').addEventListener('click', () => {
    next()
    if (!machine.is('conversando')) input.capture()
  })
  const show = (on: boolean) => {
    byId('talk').hidden = !on
    document.body.classList.toggle('talking', on)
  }

  return {
    states: [{
      name: 'conversando', to: ['a pé'],
      controls: false, visible: true, afoot: true, girth: 0.3,
      buttons: { run: null, jump: null },
      camera: () => ({ eye: 1.55, full: 5.2 }),
      enter() {
        const said = mission.talk(who!)
        byId('talk-who').textContent = said.who
        lines = said.lines
        input.reset()
        player.heading = Math.atan2(who!.at[0] - player.x, who!.at[1] - player.y)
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
    offers: () => mission.contacts.filter((c) => mission.speaks(c)).map((c) => ({
      text: texto('jogo.conversar'), at: c.at, reach: 2.6, priority: 10, floor: height(...c.at),
      act() {
        who = c
        machine.change('conversando')
      },
    })),
  }
}
