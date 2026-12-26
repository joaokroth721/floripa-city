/**
 * Baixa os arquivos do jogo quando fazem falta: o mais urgente primeiro, poucos por vez, com nova tentativa se algo falhar.
 * Sem Three.js e sem tela: src/partida.ts mostra o andamento da abertura, e src/main.ts, o do passeio.
 *
 * Os nomes dos arquivos levam um resumo do conteúdo (tools/dados.ts): uma versão nova do jogo usa nomes novos,
 * e quem está jogando nunca mistura as duas.
 */
export interface Index {
  /** Por nome: arquivo ao lado da página e o tamanho dele, sem compressão. */
  files: Record<string, [path: string, bytes: number]>
  /** Até onde vão os prédios de cada quadrado, que podem passar da divisa: oeste, sul, leste, norte. */
  bounds: Record<string, [number, number, number, number]>
  /** Caixas onde o chão é aberto para uma rua em corte: oeste, sul, leste, norte. */
  cuts: number[][] // com quatro números, retângulo a esconder; com cinco, eixo e meia largura de uma boca de túnel
  /** O que precisa ter chegado antes do primeiro quadro. */
  first: string[]
  /** No arquivo único, o conteúdo vem em blocos da própria página, um <script id="dado:nome"> para cada nome. */
  page?: boolean
  /** No modo de desenvolvimento, o próprio conteúdo. */
  inline?: Record<string, string>
}

export interface Wish { name: string; rank: number }
interface Pull { tries: number; at: number; got: number; stop?: AbortController }
/** O que muda nos testes. */
export interface Means { fetch: typeof fetch; now(): number; later(f: () => void, ms: number): unknown }

/** Pedidos ao mesmo tempo, e quanto esperar sem receber nada antes de desistir de um. */
const LANES = 6, STALL = 15000
/** Textos guardados depois de lidos; o resto volta do cache do navegador. */
const KEEP = 96

/** Espera antes da próxima tentativa, em ms: dobra a cada falha, com um pouco de sorteio, até 20 s. */
export const pause = (tries: number, luck = Math.random()) => Math.min(20000, 700 * 2 ** Math.min(tries, 6)) * (0.8 + luck * 0.4)

export class Carga {
  readonly index: Index
  /** Chamado quando algo chega ou falha. */
  changed = () => {}
  private means: Means
  private held = new Map<string, string | Blob>()
  private pinned: Set<string>
  private pulls = new Map<string, Pull>()
  /** Pedidos de cada parte do jogo. */
  private wishes = new Map<string, Wish[]>()
  private waiting = new Map<string, (() => void)[]>()
  /** O que está sendo lido por bytes. */
  private reading = new Map<string, Promise<ArrayBuffer>>()
  /** Dos esperados, os que podem ficar para depois da cidade em volta. */
  private patient = new Map<string, number>()
  private busy = 0
  private alarm = Infinity
  /** Arquivos que o servidor já não tem: saiu uma versão nova. */
  private gone = new Set<string>()

  constructor(index: Index, means: Partial<Means> = {}) {
    this.index = index
    this.means = { fetch: (...a) => fetch(...a), now: () => performance.now(), later: (f, ms) => setTimeout(f, ms), ...means }
    this.pinned = new Set(index.first)
    globalThis.addEventListener?.('online', () => this.hurry())
    if (index.page) this.watch()
  }

  /** O que há em uma pasta: quadra, leve ou vulto. */
  list(folder: string): string[] { return Object.keys(this.index.files).map((name) => name.split('/')).filter(([place, key]) => key && place === folder).map(([, key]) => key) }

  has(name: string) { return this.held.has(name) || this.inside(name) !== undefined }

  /** Conteúdo que veio com a própria página, se o bloco já chegou inteiro. */
  private inside(name: string): string | undefined {
    if (!this.index.page) return this.index.inline?.[name]
    const block = name in this.index.files ? document.getElementById(`dado:${name}`) : null
    return block && (block.nextSibling || document.readyState !== 'loading') ? block.textContent : undefined
  }

  /** No arquivo único, a página chega aos poucos: entrega cada bloco a quem o espera assim que ele se completa. */
  private watch() {
    const look = () => {
      for (const [name, list] of this.waiting) if (this.has(name)) {
        this.waiting.delete(name)
        for (const done of list) done()
      } else if (document.readyState !== 'loading') this.gone.add(name) // a página chegou cortada
      if (document.readyState === 'loading') setTimeout(look, 60)
      this.changed()
    }
    addEventListener('DOMContentLoaded', look)
    look()
  }

  /** Texto de um arquivo que já chegou. */
  read(name: string): string {
    const text = this.held.get(name) ?? this.inside(name)
    if (typeof text !== 'string') throw new Error(`${name} ainda não chegou`)
    if (this.held.delete(name)) this.held.set(name, text) // volta para o fim da fila de descarte
    return text
  }

  /** Lê uma vez só e esquece: para o que o jogo guarda do próprio jeito. */
  take(name: string): string {
    const text = this.read(name)
    this.pinned.delete(name)
    this.held.delete(name)
    if (this.index.page) document.getElementById(`dado:${name}`)!.textContent = '' // não guarda duas vezes
    return text
  }

  /** Endereço de uma imagem; se ela não chegou, o do próprio arquivo. */
  url(name: string): string {
    const blob = this.held.get(name)
    return blob instanceof Blob ? URL.createObjectURL(blob) : this.inside(name) ?? this.index.files[name][0]
  }

  /** Um arquivo que não é texto. Lido uma vez só: quem também precisa dele pede antes de ele chegar, e os dois recebem o mesmo. */
  bytes(name: string, rank?: number): Promise<ArrayBuffer> {
    let now = this.reading.get(name)
    if (!now) this.reading.set(name, now = this.unpack(name, rank).finally(() => this.reading.delete(name)))
    return now
  }

  /** Sem fetch: a moldura do site publicado pode proibir qualquer busca. */
  private async unpack(name: string, rank?: number): Promise<ArrayBuffer> {
    await this.ready(name, rank)
    const blob = this.held.get(name)
    if (blob instanceof Blob) {
      this.held.delete(name)
      return blob.arrayBuffer()
    }
    return Uint8Array.from(atob(this.take(name).split(',')[1]), (c) => c.charCodeAt(0)).buffer
  }

  /** Troca o conteúdo de um arquivo só nesta visita. */
  put(name: string, text: string) {
    this.pinned.add(name)
    this.held.set(name, text)
  }

  /** O que uma parte do jogo quer agora; troca o pedido anterior dela. Menor rank, mais urgente. */
  wish(who: string, list: Wish[]) {
    this.wishes.set(who, list.filter(({ name }) => !this.has(name)))
    this.pump()
  }

  /** Espera um arquivo, por mais tentativas que leve. rank: na fila com os pedidos de wish; sem ele, passa na frente. */
  ready(name: string, rank = -1): Promise<void> {
    if (this.has(name)) return Promise.resolve()
    this.patient.set(name, Math.min(rank, this.patient.get(name) ?? Infinity))
    return new Promise((done) => {
      this.waiting.set(name, [...this.waiting.get(name) ?? [], done])
      this.pump()
    })
  }

  /** Traz a cidade inteira e a mantém à mão: para o editor, que lê qualquer quadrado na hora. */
  async whole(): Promise<void> {
    const names = ['quadra', 'leve'].flatMap((folder) => this.list(folder).map((key) => `${folder}/${key}`))
    for (const name of names) this.pinned.add(name)
    await Promise.all(names.map((name) => this.ready(name)))
  }

  /** Bytes recebidos de uma lista de arquivos, já sem compressão, e o total. */
  progress(names: string[]): { got: number; total: number } {
    let got = 0, total = 0
    for (const name of names) {
      const bytes = this.index.files[name][1]
      total += bytes
      const part = () => this.index.page ? document.getElementById(`dado:${name}`)?.textContent.length ?? 0 : this.pulls.get(name)?.got ?? 0
      got += this.has(name) ? bytes : Math.min(bytes, part())
    }
    return { got, total }
  }

  /** Falhas seguidas do pedido mais difícil, quanto falta para a próxima tentativa e se o arquivo deixou de existir. */
  trouble(names?: string[]): { tries: number; wait: number; gone: boolean } {
    let tries = 0, wait = Infinity
    for (const [name, pull] of this.pulls) if (pull.tries && (!names || names.includes(name)) && this.wanted(name)) {
      tries = Math.max(tries, pull.tries)
      wait = Math.min(wait, pull.stop ? 0 : pull.at - this.means.now())
    }
    return { tries, wait: tries ? Math.max(0, wait) : 0, gone: this.gone.size > 0 }
  }

  /** Tenta de novo já, sem esperar. */
  hurry() {
    for (const pull of this.pulls.values()) pull.at = 0
    this.pump()
  }

  private wanted(name: string) { return this.waiting.has(name) || [...this.wishes.values()].some((list) => list.some((w) => w.name === name)) }

  private pump() {
    if (this.index.inline || this.index.page) return
    const ranks = new Map<string, number>([...this.waiting.keys()].map((name) => [name, this.patient.get(name) ?? -1]))
    for (const list of this.wishes.values()) for (const { name, rank } of list) if (!this.has(name)) ranks.set(name, Math.min(rank, ranks.get(name) ?? Infinity))
    const now = this.means.now()
    let next = Infinity
    for (const [name] of [...ranks].sort((a, b) => a[1] - b[1])) {
      const pull = this.pulls.get(name)
      if (pull?.stop) continue
      if (pull && pull.at > now) next = Math.min(next, pull.at)
      else if (this.busy < LANES) void this.pull(name)
    }
    if (next < this.alarm) {
      this.alarm = next
      this.means.later(() => { this.alarm = Infinity; this.pump() }, next - now + 1)
    }
  }

  private async pull(name: string) {
    const pull = this.pulls.get(name) ?? { tries: 0, at: 0, got: 0 }, stop = pull.stop = new AbortController()
    this.pulls.set(name, pull)
    this.busy++
    pull.got = 0
    let last = this.means.now(), over = false
    const watch = () => {
      if (over) return
      if (this.means.now() - last >= STALL) stop.abort()
      else this.means.later(watch, 1000)
    }
    this.means.later(watch, 1000)
    try {
      const [path, bytes] = this.index.files[name]
      const answer = await this.means.fetch(path, { signal: stop.signal })
      if (!answer.ok) {
        // Quem fica com a página antiga aberta pode pedir algo que a versão nova apagou.
        if ([404, 410].includes(answer.status) && pull.tries > 1) this.gone.add(name)
        throw new Error(`${path}: ${answer.status}`)
      }
      const parts: Uint8Array<ArrayBuffer>[] = [], reader = answer.body!.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        parts.push(value)
        pull.got += value.length
        last = this.means.now()
        if (this.waiting.has(name)) this.changed()
      }
      // Resposta cortada, ou uma página de erro no lugar do arquivo.
      if (pull.got !== bytes) throw new Error(`${path}: ${pull.got} bytes de ${bytes}`)
      const blob = new Blob(parts)
      this.keep(name, path.endsWith('.webp') ? new Blob(parts, { type: 'image/webp' }) : path.endsWith('.bin') ? blob : await blob.text())
      this.pulls.delete(name)
      this.gone.delete(name)
      // Pedido atendido: se o texto for descartado depois, só volta se alguém pedir de novo.
      for (const [who, list] of this.wishes) this.wishes.set(who, list.filter((w) => w.name !== name))
      for (const done of this.waiting.get(name) ?? []) done()
      this.waiting.delete(name)
    } catch {
      pull.tries++
      pull.got = 0
      pull.at = this.means.now() + pause(pull.tries - 1)
      pull.stop = undefined
    }
    over = true
    this.busy--
    this.changed()
    this.pump()
  }

  private keep(name: string, value: string | Blob) {
    this.held.set(name, value)
    if (this.held.size <= KEEP + this.pinned.size) return
    for (const old of this.held.keys()) if (!this.pinned.has(old) && old !== name) return void this.held.delete(old)
  }

  info() { return { guardados: this.held.size, letras: [...this.held.values()].reduce((n, v) => n + (typeof v === 'string' ? v.length : 0), 0), pedidos: this.busy } }
}
