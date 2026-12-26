import { height } from '../relief.ts'
import type { ItemId } from '../bag/itens.ts'
import type { Quem } from '../missoes/personagens.ts'
import type { Maker } from './index.ts'
import { picture } from '../bag/lembrancas.ts'
import { SEATED } from '../coisas.ts'
import type { Point } from '../types.ts'
import type { Fala } from '../textos/compor.ts'
import { fraseCom, texto } from '../textos/index.ts'

const byId = (id: string) => document.getElementById(id)!
/** Botões de resposta; cada um tem o seu número no teclado. */
const ANSWERS = ['answer-1', 'answer-2', 'answer-3']

/** Até onde a mão alcança uma coisa, em metros. */
const THING = 1.7

/** Conversa com quem faz parte da missão, ou por telefone: enquanto há fala na tela, o resto dos controles espera. */
export const talks: Maker = ({ player, input, mission, view, ambience, veil }, { machine }) => {
  /** who: com quem; null ao telefone. */
  // shown: a figura que toma a tela junto da próxima fala.
  let lines: Fala[] = [], who: Quem | null = null, asking = false, dark = false, shown: ItemId | null = null
  /** De onde quem joga saiu para sentar, e o rumo da câmera de lá. */
  let stood: { x: number; y: number; yaw: number } | null = null
  /** Lugar no banco da conversa: side = 1 é o de quem joga. */
  const seat = (side: number) => {
    const { at: [x, y], facing } = mission.bench!, sin = Math.sin(facing), cos = Math.cos(facing)
    // Um pouco virados um para o outro.
    return { at: [x + sin * 0.08 + cos * 0.42 * side, y + cos * 0.08 - sin * 0.42 * side] as Point, facing: facing - side * 0.2 }
  }
  const sit = () => {
    const { at, facing } = seat(1)
    player.ride(...at, facing)
    player.sit(SEATED)
  }

  /** Mostra a próxima fala; no fim devolve os controles. */
  const next = () => {
    const line = lines.shift()
    picture(shown)
    shown = null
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
      if (!options[i]) return
      const { texto: chave, custa } = options[i], able = mission.able(options[i])
      byId(`${id}-label`).textContent = fraseCom(chave, {})
      // Apagada, mas ainda na ordem do teclado: quem não vê a tela também precisa saber que ela existe, e por que não dá.
      byId(id).setAttribute('aria-disabled', String(!able))
      byId(`${id}-why`).textContent = able ? '' : fraseCom(custa!.falta, {})
    })
    input.loosen()
    // O foco fica na caixa: quem vinha passando as falas não responde sem querer.
    byId('talk').focus()
  }
  const answer = (n: number) => {
    if (!asking || !mission.choice?.[n] || !mission.able(mission.choice[n])) return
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

  const open = (to: Quem | null) => {
    who = to
    dark = mission.dark
    lines = to ? mission.talk(to) : mission.call()
    shown = mission.picture
    // Largar um caixote não abre caixa nenhuma.
    if (!lines.length) return
    machine.change('a pé')
    machine.change('conversando')
  }

  return {
    states: [{
      name: 'conversando', to: ['a pé'],
      controls: false, visible: true, afoot: true, girth: 0.3,
      buttons: { run: null, jump: null },
      // Com um bicho a câmera desce até ele, e os dois ficam acima da caixa.
      // A caixa com respostas é alta: a câmera olha mais para baixo, e quem pergunta fica acima dela. No banco, também.
      camera: () => stood ? { eye: -0.1, full: 3.9 } : asking ? { eye: 0.1, full: 4.6 } : who && 'bicho' in who ? { eye: -0.15, full: 3.2 } : { eye: 1.55, full: 5.2 },
      enter() {
        document.body.classList.toggle('dark', dark)
        input.reset()
        if (mission.bench) {
          stood = { x: player.x, y: player.y, yaw: input.yaw }
          mission.seat = seat(-1)
          sit()
          // De frente, pelo lado de quem joga: assim os dois cabem em uma tela em pé.
          input.yaw = mission.bench.facing + Math.PI + 0.75
          veil()
        } else if (who) player.heading = Math.atan2(who.at[0] - player.x, who.at[1] - player.y)
        else ambience.ring()
        show(true)
        next()
      },
      leave() {
        lines = []
        asking = false
        picture(null)
        if (stood) {
          player.stand(stood.x, stood.y)
          input.yaw = stood.yaw
          mission.seat = stood = null
          veil()
        }
        show(false)
        view.focus()
        return true
      },
      step(dt, intent) { if (stood) sit(); else player.update(dt, intent, player.view) },
      offers: () => asking ? [] : [{ text: texto('jogo.continuar_conversa'), at: [player.x, player.y], reach: 1, act: next }],
    }],
    offers() {
      const { phone } = mission, talk = mission.contacts.filter((c) => mission.speaks(c))
        .map((c) => {
          const due = mission.awaits(c)
          return { text: due?.botao ? fraseCom(due.botao, {}) : c.botao ?? texto('jogo.conversar'), at: c.at, reach: 'modelo' in c || 'alto' in c ? THING : 2.6, priority: due ? 11 : 'who' in c ? 10 : 9, floor: height(...c.at), due: !!due, act: () => open(c) }
        })
      if (!phone || phone === 'toca') return talk
      // Enquanto há de quem se despedir, a ligação, que se faz em qualquer lugar, dá a vez.
      return [{ text: fraseCom(phone, {}), at: [player.x, player.y], reach: 1, priority: mission.opcionais.length ? 4 : 12, act: () => open(null) }, ...talk]
    },
    update() { if (mission.phone === 'toca' && input.enabled && machine.is('a pé')) open(null) },
  }
}
