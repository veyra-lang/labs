// Choosing a circuit from pictures, for an online race, a room, or a race against
// bots, and the vote for the next circuit after a public race.
import { build } from './course/build.mjs'
import { outlineOf } from './course/line.mjs'
import { known as builtIn, note } from './course/plans.mjs'
import { nameOf } from './editor-sketch.mjs'

const PLAYERS = 'players' // the tab with the circuits of players
const MANY = 18

export function chooser(host, pack, { page, net }) {
  const { ui, list } = host
  const { acts } = pack
  const $ = s => ui.querySelector(s)
  let open = null // what stands on the screen: { title, back, pick, now, region, others }

  // ---- circuits of players ----
  const known = new Map() // number -> { id, name, by, region }, from lists and rooms
  const ready = new Map() // number -> the built circuit
  const tracks = new Map() // number -> a promise of the built circuit, for its shape
  const learn = c => {
    if (c?.id > 999)
      known.set(c.id, {
        id: c.id,
        name: nameOf(c.name),
        by: nameOf(c.by?.name ?? c.by, 16),
        byTag: c.by?.tag ?? c.byTag,
        region: c.region,
      })
    return known.get(c?.id)
  }
  function track(id) {
    if (list[id]) {
      return Promise.resolve(host.circuit(id))
    }
    if (!tracks.has(id))
      tracks.set(
        id,
        net.ask('circuit', null, id).then(got => {
          if (got?.plan) {
            ready.set(id, build(got.plan))
            return ready.get(id)
          }
          tracks.delete(id)
          return null
        }),
      )
    return tracks.get(id)
  }
  /** Name and region of any circuit. Null when it is one of a player that nobody told us about. */
  const about = id => list[id] ?? known.get(id) ?? null

  /** The shape of every circuit on a page, one per frame. */
  async function outline() {
    const node = $('[data-shape]:empty')
    if (!node) return
    node.innerHTML = '<svg></svg>' // taken
    const id = +node.dataset.shape
    const made = builtIn(id) ? outlineOf(note(id)) : await track(id).catch(() => null)
    if (made)
      node.innerHTML = `<svg viewBox="0 0 256 256" aria-hidden="true"><polygon points="${host.spots(made).d}"/></svg>`
    requestAnimationFrame(outline)
  }

  // ---- the page with the pictures ----
  /**
   * title, label  the heading, and where "Back" leads
   * now           the circuit that is chosen already
   * most          only circuits below this number: an old server knows fifty
   * others        also the circuits that players have published
   * pick(id), back()
   */
  function show(options) {
    const { now } = options
    const region = now > 999 && options.others ? PLAYERS : (about(now)?.region ?? 0)
    open = { ...options, region: options.region ?? region }
    draw()
  }
  function draw() {
    const { title, label, now, region, others, most } = open
    const many = others && net.can('circuits')
    if (region === PLAYERS && !many) open.region = 0
    host.menu(
      page.choose({ title, label, now, region: open.region, others: many, most }),
      'circuits',
      host.shot(list[now] ? now : host.profile().track),
    )
    if (open.region === PLAYERS) community()
    outline()
  }
  async function community() {
    const mine = open
    const tag = net.me?.tag
    const [own, all] = await Promise.all([
      tag ? net.ask('circuits', null, { by: tag, limit: MANY }) : null,
      net.ask('circuits', null, { sort: 'driven', limit: MANY }),
    ])
    const node = $('.tiles')
    if (open !== mine || mine.region !== PLAYERS || !node) return
    const rows = [...(own?.rows ?? []), ...(all?.rows ?? [])]
    const seen = new Map(rows.map(r => [r.id, learn(r)]))
    node.outerHTML = page.published(all && [...seen.values()], mine.now)
    outline()
  }
  acts['pick-region'] = k => {
    if (!open) return
    open.region = k === PLAYERS ? k : +k
    draw()
    $(`[data-act="pick-region:${k}"]`)?.focus()
  }
  acts.pick = id => {
    const { pick } = open ?? {}
    open = null
    pick?.(+id)
  }
  acts['pick-back'] = () => {
    const { back } = open ?? {}
    open = null
    back?.()
  }

  // ---- the vote ----
  let left = null // when the vote ends, by the clock of the page
  function ballot(room = net.room()) {
    const node = $('#ballot')
    if (!node) return
    const vote = room?.status === 'over' ? room.vote : null
    left = vote && vote.left !== null ? performance.now() + vote.left * 1000 : null
    for (const o of vote?.options ?? []) learn(o.circuit)
    const held = document.activeElement?.dataset?.act
    node.innerHTML = vote ? page.ballot({ vote, players: room.players, about }) : ''
    const main = $('.footer [data-first]')
    if (main && vote) {
      main.dataset.act = 'vote:-1'
      main.disabled = vote.mine !== null
    }
    if (held?.startsWith('vote:')) node.querySelector(`[data-act="${held}"]`)?.focus()
    tick()
    outline()
  }
  function tick() {
    const node = $('#ballot-left')
    if (node && left !== null)
      node.textContent = Math.max(0, Math.ceil((left - performance.now()) / 1000))
  }
  setInterval(tick, 200)
  acts.vote = track => void host.net()?.vote(+track)

  return {
    track,
    /** A circuit that is built already, or nothing. */
    built: id => (list[id] ? host.circuit(id) : ready.get(id)),
    show,
    ballot,
    outline,
    learn,
    about,
    /** The picker stands over a room: the state of the room must not push it away. */
    get open() {
      return open && host.screen() === 'circuits' ? open : null
    },
    close: () => (open = null),
  }
}
