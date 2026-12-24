import type { Maker } from './index.ts'

/** Andar, correr e pular: o estado de repouso, para onde todos os outros voltam. */
export const onFoot: Maker = ({ player, life, walls, street, ambience, toast }) => ({
  states: [{
    name: 'a pé', to: ['conversando', 'sentado', 'dirigindo', 'pedalando'],
    controls: true, visible: true, afoot: true, girth: 0.3,
    buttons: { run: ['Correr', 'correr'], jump: ['Pular', 'pular'] },
    camera: () => ({ eye: 1.55, full: 5.2 }),
    step(dt, intent) {
      if (player.update(dt, intent, player.view)) toast('Por enquanto o mapa vai até aqui.', 2)
      const [px, py] = player.aloft ? [0, 0] : life.push(player.x, player.y)
      if (px || py) [player.x, player.y] = walls.move(player.x, player.y, px, py, 0.35, player.height)
      if (player.grounded && !player.aloft && street.bump(player.x, player.y, player.heading, player.speed)) ambience.knock(4, street.sound)
    },
  }],
})
