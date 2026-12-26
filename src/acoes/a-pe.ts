import type { Maker } from './index.ts'
import { texto } from '../textos/index.ts'

/** Andar, correr e pular: o estado de repouso, para onde todos os outros voltam. */
export const onFoot: Maker = ({ player, life, street, ambience, toast }) => ({
  states: [{
    name: 'a pé', to: ['conversando', 'sentado', 'dirigindo', 'pedalando', 'carregando'],
    controls: true, visible: true, afoot: true, girth: 0.3,
    buttons: { run: [texto('jogo.correr'), 'correr'], jump: [texto('jogo.pular'), 'pular'] },
    camera: () => ({ eye: 1.55, full: 5.2 }),
    step(dt, intent) {
      if (player.update(dt, intent, player.view)) toast(texto('avisos.fim_do_mapa'), 2)
      const [px, py] = life.push(player.x, player.y, player.floor)
      if (px || py) player.shove(px, py)
      if (player.grounded && !player.aloft && street.bump(player.x, player.y, player.heading, player.speed)) ambience.knock(4, street.sound)
    },
  }],
})
