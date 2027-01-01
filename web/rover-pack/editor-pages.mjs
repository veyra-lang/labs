// The pages around the editor: my circuits, one circuit, sharing, circuits of other players.
//
// What others wrote is text, never HTML, and goes through nameOf() and esc(). Nothing here
// invents players, times or numbers: without a server the page says so.
import { MEDALS, MEDAL_NAMES, medals } from './attack.mjs'
import { build } from './course/build.mjs'
import { medalArt } from './decals.mjs'
import { esc } from './hud.mjs'
import { rooms } from './rooms.mjs'
import { avatar } from './avatar.mjs'
import { standings } from './editor-results.mjs'
import { drawMap, frame, survey } from './editor-map.mjs'
import { pen, shareIcon } from './editor-drive.mjs'
import {
  PLACES,
  SKIES,
  TIMES,
  clean,
  copyOf,
  idOf,
  nameOf,
  planOf,
  roadOf,
} from './editor-sketch.mjs'
import { decode } from './editor-link.mjs'
import { fileIcon, routeFile } from './editor-file.mjs'
import * as edit from './editor-edits.mjs'

const SORTS = [
  ['mine', 'Mine'],
  ['published', 'Published'],
  ['new', 'New'],
  ['driven', 'Popular'],
  ['rated', 'Top'],
]
const PAGE = 12

export function pages(host, pack, { shelf, drives, desk }) {
  const { ui, icon, time } = host
  const net = pack.menus?.net ?? rooms(host, pack)
  const $ = s => ui.querySelector(s)
  const button = (act, html, cls = 'tab', more = '') =>
    `<button class="${cls}" data-act="${act}" ${more}>${html}</button>`
  const main = (act, html) => button(act, html + icon('arrow'), 'action', 'data-first')
  const top = (act, label) =>
    `<header class="top">${button(act, icon('back') + label, 'return')}</header>`
  const art = name => `<i class="medal-art">${medalArt(name ?? 'none')}</i>`
  let now = null // the circuit on the page: { record, track, line, bot }
  let tab = 'mine'
  let found = null // what the server sent for a tab
  const results = standings(host, pack, net, () => now)
  let worldRequest = 0

  // ---- pictures ----
  /** Draw a circuit into a canvas that is on the page. */
  function picture(canvas, sketch, line, room = [14, 14, 14, 14], track = null) {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h) return
    const ratio = Math.min(2, devicePixelRatio || 1)
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(h * ratio)
    const info = survey(sketch, line, track)
    drawMap(canvas.getContext('2d'), w, h, frame(info, w, h, room), info, { ratio, track })
  }
  /** The small maps of a list, one per frame. */
  function thumbs(find) {
    const node = $('canvas[data-map]:not([data-done])')
    if (!node) return
    node.dataset.done = ''
    const sketch = find(node.dataset.map)
    if (sketch) {
      try {
        picture(node, sketch, roadOf(sketch), [10, 10, 10, 10])
      } catch {
        /* The card stays without a map. */
      }
    }
    requestAnimationFrame(() => thumbs(find))
  }

  let observing = null
  function watchSize(canvas, render) {
    observing?.disconnect()
    if (!globalThis.ResizeObserver) return
    let first = true
    observing = new ResizeObserver((_, observer) => {
      if (!canvas.isConnected) {
        observer.disconnect()
        return
      }
      if (!first) render()
      first = false
    })
    observing.observe(canvas)
  }
  // ---- my circuits ----
  function home() {
    observing?.disconnect()
    pack.pageOf = 'workshop'
    drives.stop()
    now = null
    const { list } = shelf
    found = null
    worldRequest++
    const tabs = `<nav class="shelf-filters" aria-label="My circuits">${SORTS.map(([id, name]) => button('shelf-tab:' + id, name, 'shelf-filter', `aria-pressed="${tab === id}"`)).join('')}</nav>`
    host.menu(
      `<main class="screen shelf">${top('home', 'Home')}
        <h1 class="title">My circuits</h1>${tabs}
        <div class="scroll shelf-list">${tab === 'mine' ? mine(list) : '<p class="quiet">Loading…</p>'}</div>

      </main>`,
      'workshop',
      host.shot(host.profile().track),
    )
    if (tab === 'mine') thumbs(key => shelf.find(key)?.sketch)
    else community()
  }
  const card = (act, map, name, line, more = '') =>
    `<button class="shelf-card" data-act="${act}" ${more}><canvas data-map="${esc(map)}" aria-hidden="true"></canvas><b>${esc(name)}</b><span>${line}</span></button>`
  function mine(list) {
    const cards = list.map(r => {
      const best = shelf.best(r)
      const by = r.mine
        ? ''
        : `<em>${r.sketch.by ? avatar({ name: r.sketch.by }) : ''}${esc(r.sketch.by || 'Unknown')}</em>`
      const line = best ? time(best) : r.mine ? 'Not finished yet' : 'Not driven yet'
      return card('built:' + r.key, r.key, r.sketch.name, by + line)
    })
    return `<div class="shelf-grid"><button class="shelf-card blank" data-act="build" data-first><i>${pen}</i><b>New circuit</b></button>
      <button class="shelf-card blank" data-act="shelf-import"><i>${fileIcon}</i><b>Import route</b></button>
      <button class="shelf-card blank" data-act="shelf-copy"><i>${copyIcon}</i><b>Copy a circuit</b></button>${cards.join('')}</div>`
  }
  pack.acts['shelf-import'] = () => routeFile(host, { shelf, onOpen: record => desk.open(record) })

  /** The circuits of the game, to open as a copy. */
  function originals() {
    host.menu(
      `<main class="screen shelf">${top('workshop', 'My circuits')}<h1 class="title">Copy a circuit</h1>
        <div class="scroll shelf-list">${host.islands
          .slice(0, 5)
          .map(
            (island, k) =>
              `<h2 class="subhead">${esc(island)}</h2><div class="shelf-names">${host.list
                .filter(c => c.region === k && c.id < 50)
                .map(c =>
                  button(
                    'shelf-take:' + c.id,
                    `<small>${String((c.id % 10) + 1).padStart(2, '0')}</small>${esc(c.name)}`,
                    'chip',
                  ),
                )
                .join('')}</div>`,
          )
          .join('')}</div></main>`,
      'workshop',
      host.shot(host.profile().track),
    )
  }
  async function community() {
    const section = tab
    const published = section === 'published'
    const node = $('.shelf-list')
    if (!net.can('circuits') && net.link !== 'off') await linked()
    if (!node?.isConnected || tab !== section) return
    const by = published ? net.me?.tag : null
    const sort = published ? 'new' : section
    const query = { sort, limit: PAGE, ...(by ? { by } : {}) }
    // A missing tag must never fall back to listing everybody as "mine".
    const got =
      net.can('circuits') && (!published || by)
        ? await net.ask('circuits', null, { ...query, offset: 0 })
        : null
    if (!node.isConnected || tab !== section) return
    if (!got) {
      node.innerHTML = `<div class="shelf-empty"><p>Reconnect to see ${published ? 'your published' : 'community'} circuits.</p>${button('shelf-tab:' + section, 'Retry')}</div>`
      return
    }
    const rows = published ? got.rows.filter(r => r.by?.tag === by && r.mine) : got.rows
    found = { section, query, rows, total: got.total, offset: got.rows.length, plans: new Map() }
    node.innerHTML = rows.length
      ? `<div class="shelf-grid">${rowsOf(rows)}</div>${got.total > found.offset ? button('shelf-more', 'More', 'tab') : ''}`
      : published
        ? `<div class="shelf-empty"><h2>No published circuits yet</h2><p>Finish your own lap, then choose Share and Publish.</p>${button('shelf-tab:mine', 'My circuits')}</div>`
        : '<p class="quiet">Nobody has published a circuit yet.</p>'
    maps()
  }
  const drivesOf = n => ((n = Number(n) || 0) === 1 ? '1 drive' : n + ' drives')
  const rowsOf = rows =>
    rows
      .map(r =>
        card(
          'world:' + Number(r.id),
          'w' + Number(r.id),
          nameOf(r.name),
          tab === 'published'
            ? `<em class="my-published">${r.best?.time > 0 ? time(+r.best.time) : 'No time'}</em><small>${drivesOf(r.drives)}</small>`
            : `<em>${r.by ? avatar(r.by) : ''}${esc(nameOf(r.by?.name, 16))}</em>${r.best?.time > 0 ? time(+r.best.time) : ''}<small>${drivesOf(r.drives)}</small>`,
        ),
      )
      .join('')
  /** Plans of the circuits on the page, one after the other. */
  async function maps() {
    const at = found
    for (const r of at.rows) {
      if (at !== found || host.screen() !== 'workshop') return
      const node = $(`canvas[data-map="w${Number(r.id)}"]:not([data-done])`)
      if (!node) continue
      node.dataset.done = ''
      const one = await fetched(r.id)
      if (one && node.isConnected) picture(node, one.sketch, one.line, [10, 10, 10, 10])
    }
  }
  const worlds = new Map()
  /** Right after the page has opened there is no connection yet: give it a few seconds. */
  async function linked() {
    if (net.link === 'on' || !pack.net?.connect) return
    host.notice('Loading the circuit…', 8000)
    pack.net.connect()
    for (let k = 0; k < 40 && net.link !== 'on'; k++)
      await new Promise(done => setTimeout(done, 200))
    host.notice('')
  }
  /** The sketch behind a plan, when its author sent it along and it makes the same road. */
  function sketchOf(plan, track) {
    try {
      const { sketch } = decode(plan.code)
      const id = idOf(planOf(sketch))
      if (id === plan.id && id === idOf(plan)) return sketch
    } catch {
      // Then it is worked out from the road.
    }
    return copyOf(track)
  }
  /** A circuit of the server: its own plan is what one drives, the sketch is for pictures. */
  async function fetched(id) {
    const viewer = net.me?.tag
    if (worlds.has(id) && worlds.get(id).viewer === viewer) return worlds.get(id)
    // One that was driven here before can be driven without a server too.
    const kept = await host.store('world-' + id)
    if (!kept) await linked()
    const got = (await net.ask('circuit', null, id)) ?? kept
    if (!got?.plan) return null
    try {
      // It keeps the number of its plan: weather and turbo cells hang on it, here and there.
      const track = build(got.plan)
      const sketch = clean({ ...sketchOf(got.plan, track), name: got.name, by: got.by?.name })
      const one = { got, track, sketch, line: roadOf(sketch), viewer }
      if (worlds.size >= 24) worlds.delete(worlds.keys().next().value)
      worlds.set(id, one)
      return one
    } catch {
      return null
    }
  }

  /** Show a circuit of the server, from a list, a short link or the own shelf. */
  async function world(id) {
    const request = ++worldRequest
    const screen = host.screen()
    const known = shelf.list.find(r => shelf.online(r) === id)
    const one = await fetched(id)
    if (request !== worldRequest || host.screen() !== screen) return
    if (!one && known?.mine) return circuit(known)
    // Somebody did not want to wait for it.
    if (['loading', 'race', 'pause'].includes(host.screen())) return
    if (!one) return host.notice('This circuit cannot be loaded now.')
    const { got, track, sketch } = one
    circuit(
      known ??
        shelf.make(sketch, {
          mine: false,
          server: id,
          road: track.id,
          claimed: got.author || got.best?.time || 0,
        }),
      one,
    )
  }

  // ---- one circuit ----
  /** Show a circuit from the shelf, a link or the server. */
  function circuit(record, given = null) {
    observing?.disconnect()
    const ready = given ?? prepare(record.sketch)
    if (!ready) return host.notice('This link is damaged. Ask for a new one.')
    now = { record, ...ready, bot: null, loading: false, publicId: shelf.online(record) }
    const mine = now
    draw()
    if (!record.mine)
      drives.test(ready.track, bot => {
        if (now !== mine) return
        mine.bot = bot
        // Nobody is that much faster than the bot. Then the bot makes the medals.
        if (bot.time && !record.server && (!record.claimed || record.claimed < bot.time * 0.68)) {
          record.claimed = Math.round(bot.time * 1000) / 1000
          mine.guessed = true
        }
        const node = $('#built-ladder')
        if (node) node.innerHTML = ladder(mine)
      })
    if (now.publicId) void results.load(now, now.publicId)
  }
  function prepare(sketch) {
    const open = edit.open(sketch)
    if (open.no) return null
    const proof = edit.prove(open)
    return proof.stop ? null : { track: proof.track, line: open.line, sketch }
  }
  function ladder({ record, track, guessed }) {
    const reference = shelf.author(record, track.id)
    const best = shelf.best(record, track.id)
    if (!reference)
      return record.mine
        ? '<p class="quiet">Your lap sets the medal times.</p>'
        : '<p class="quiet">…</p>'
    const at = medals(reference)
    return `<ol class="medal-row tall">${[...MEDALS]
      .reverse()
      .map(m => {
        const has = best && best <= at[m]
        return `<li class="${has ? 'has' : ''}">${art(has ? m : 'none')}<b>${m === 'author' && guessed ? 'Bot' : MEDAL_NAMES[m]}</b><span>${time(at[m])}</span></li>`
      })
      .join(
        '',
      )}</ol>${best && !record.mine ? `<p class="own-best">Your best <b>${time(best)}</b></p>` : ''}`
  }
  const likes = at => heart + (at.got?.likes ? String(Number(at.got.likes)) : 'Like')
  function draw() {
    const { record, track, line } = now
    const sketch = now.sketch ?? record.sketch
    const facts = [
      Math.round(line.length) + ' m',
      PLACES[sketch.place].name,
      sketch.time ? TIMES[sketch.time].name : '',
      sketch.sky ? SKIES[sketch.sky].name : '',
    ].filter(Boolean)
    const source = record.mine && !now.got
    const posted = !!now.publicId
    const mine =
      record.mine || now.got?.mine || !!(now.got?.by?.tag && now.got.by.tag === net.me?.tag)
    const others = posted && !mine && net.can('circuits')
    const left =
      button('built-edit', pen + (source ? 'Edit' : 'Open a copy')) +
      button('built-share', shareIcon + 'Share') +
      (shelf.list.includes(record) && !now.got ? button('built-drop', 'Delete') : '')
    const by = now.got?.by ?? (record.mine ? net.me : null)
    const authorName = by?.name || sketch.by || host.profile().name
    const byline = posted
      ? `<div class="posted-by">${avatar(by ?? { name: authorName })}<b>${esc(authorName)}</b>
        ${mine ? '<small>Yours</small>' : ''}
        ${others ? button('built-like', likes(now), 'like' + (now.got?.liked ? ' on' : ''), 'aria-label="Like circuit"') + button('built-flag', 'Report', 'flag', 'aria-label="Report circuit"') : ''}
        </div>`
      : record.mine
        ? ''
        : `<p class="kicker">By ${sketch.by ? avatar({ name: sketch.by }) : ''}${esc(sketch.by || 'Unknown')}</p>`
    const times = posted
      ? `<div class="posted-tools">
      <span class="posted-subhead"><b>Lap times</b> <span class="posted-count"></span></span>
      ${button('posted-medals', 'Medals', 'posted-toggle', 'aria-pressed="false"')}
      </div><div id="built-board" class="scroll" aria-label="Lap times"><p>Loading…</p></div>`
      : ''
    host.menu(
      `<main class="screen built-page${posted ? ' posted' : ''}">${top('workshop', 'My circuits')}
        <canvas class="built-map" aria-label="Map"></canvas>
        <section class="built-info">
           <div class="built-name">
             ${byline}
             <h1 class="title">${esc(sketch.name)}</h1>
             <p class="built-facts">${facts.map(esc).join(' · ')}</p>
           </div>
           ${times}
           <div id="built-ladder" ${posted ? 'hidden' : ''}>${ladder(now)}</div>
        </section>
        <div class="footer"><div class="footer-group">${left}</div><div class="footer-group">${main('built-drive', 'Drive')}</div></div>
      </main>`,
      'built',
      null,
    )
    const canvas = $('.built-map')
    const render = () => picture(canvas, sketch, line, posted ? [24, 13, 15, 13] : undefined, track)
    render()
    if (posted) watchSize(canvas, render)
  }
  const back = () => (now ? circuit(now.record, now) : home())
  function drive() {
    const { record, track, line } = now
    drives.stop()
    const at = now
    // Keep the plan: next time there may be no server.
    if (at.got) host.store('world-' + record.server, at.got)
    drives.go({
      record,
      track,
      from: 0,
      count: 3,
      enter:
        shelf.online(record) && net.can('boards')
          ? lap =>
              net.ask(
                'submit',
                { ok: false, text: 'No connection.' },
                { ...lap, track: shelf.online(record) },
              )
          : null,
      back: () => circuit(record, { got: at.got, track, line, sketch: at.sketch }),
    })
  }

  // ---- sharing ----
  const linkOf = record => {
    const url = new URL(location.href)
    url.search = ''
    url.hash = 'circuit=' + shelf.codeOf(record, host.profile().name)
    return url.href
  }
  /** The picture to send: the map, the name, the author, the medals. */
  function poster(record, track, line) {
    const [w, h] = [1200, 1200]
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    const info = survey(record.sketch, line)
    drawMap(ctx, w, h, frame(info, w, h, [70, 70, 330, 70]), info, { ratio: 1, track })
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    const shade = ctx.createLinearGradient(0, h - 420, 0, h)
    shade.addColorStop(0, '#080a0900')
    shade.addColorStop(0.55, '#080a09d9')
    shade.addColorStop(1, '#080a09f2')
    ctx.fillStyle = shade
    ctx.fillRect(0, h - 420, w, 420)
    const font = size => `italic 800 ${size}px Sprint, Impact, sans-serif`
    const by = record.mine ? host.profile().name : record.sketch.by
    ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = '#ebff00'
    ctx.font = font(40)
    ctx.fillText('ROVER RALLY', 64, h - 212)
    ctx.fillStyle = '#fffdf2'
    let size = 118
    do ctx.font = font((size -= 4))
    while (ctx.measureText(record.sketch.name.toUpperCase()).width > w - 128 && size > 40)
    ctx.fillText(record.sketch.name.toUpperCase(), 60, h - 112)
    ctx.font = font(44)
    const best = shelf.author(record, track.id)
    const line2 = [by, Math.round(line.length) + ' m', best ? time(best) : ''].filter(Boolean)
    ctx.fillText(line2.join('   ').toUpperCase(), 64, h - 50)
    return canvas
  }
  let sending = null
  function share(record, { proof, drive } = {}) {
    const ready = proof
      ? { track: proof.track, line: roadOf(record.sketch) }
      : prepare(record.sketch)
    if (!ready) return
    if (!shelf.author(record, ready.track.id)) {
      host.notice('Complete a full lap to share.', 3600)
      return void drive?.()
    }
    const from = host.screen() === 'editor' ? 'desk' : 'page'
    sending = { record, ...ready, link: linkOf(record), from }
    const files = !!navigator.canShare
    const world = record.mine && net.can('circuits')
    const there = world && shelf.online(record)
    host.menu(
      `<main class="screen share-page">${top('share-back', 'Back')}
        <canvas class="share-map" role="img" aria-label="Picture of the circuit"></canvas>
        <section class="share-info"><h1 class="title">Share</h1>
          <p class="share-link" id="share-link">${esc(sending.link)}</p>
          <div class="share-keys">${main('share-link', files && host.settings().touch ? 'Send' : 'Copy link')}
          ${button('share-picture', icon('save') + 'Picture')}
          ${there ? button('share-undo', 'Take it back', 'tab', 'id="publish"') : world ? button('share-publish', icon('online') + 'Publish', 'tab', 'id="publish"') : ''}</div>
          ${world || there ? `<p class="quiet" id="publish-note">${there ? 'Published' : 'Publish to open a leaderboard'}</p>` : ''}
        </section></main>`,
      'share',
      null,
    )
    const canvas = $('.share-map')
    sending.poster = poster(record, ready.track, ready.line)
    canvas.width = canvas.height = 1200
    canvas.getContext('2d').drawImage(sending.poster, 0, 0)
  }
  const blobOf = canvas => new Promise(done => canvas.toBlob(done, 'image/jpeg', 0.92))
  const fileName = () =>
    (sending.record.sketch.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') ||
      'circuit') + '.jpg'
  const send = () => give(sending.record, sending.track, sending.link, sending.poster)
  /** Hand a link to the system, or put it on the clipboard. */
  async function give(record, track, link, picture = null) {
    const text = `${record.sketch.name}: ${time(shelf.author(record, track.id))}. Beat my time.`
    try {
      if (navigator.share && host.settings().touch) {
        const all = { title: 'Rover Rally', text, url: link }
        if (picture)
          all.files = [new File([await blobOf(picture)], fileName(), { type: 'image/jpeg' })]
        if (!navigator.canShare?.(all)) delete all.files
        await navigator.share(all)
      } else {
        await navigator.clipboard.writeText(link)
        host.notice('Link copied')
      }
    } catch (error) {
      if (error?.name === 'AbortError') return
      // Without the clipboard the link stands there to be marked by hand.
      if (!$('#share-link')) return host.notice(link, 9000)
      const range = document.createRange()
      range.selectNodeContents($('#share-link'))
      getSelection().removeAllRanges()
      getSelection().addRange(range)
      host.notice('Copy the marked link.')
    }
  }
  async function save() {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(await blobOf(sending.poster))
    a.download = fileName()
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 4000)
  }
  async function publish() {
    const { record, track } = sending
    const node = $('#publish')
    const say = text => {
      const note = $('#publish-note')
      if (note) note.textContent = text
    }
    const run = record.run?.track === track.id ? record.run : await host.store('run-c' + track.id)
    if (!run?.inputs) return say('Drive one more lap from the start line first.')
    node.disabled = true
    say('Sending…')
    const plan = { ...track.plan, name: record.sketch.name, code: shelf.codeOf(record) }
    const got = await net.ask(
      'publish',
      { ok: false, text: 'No answer. Try again later.' },
      { plan, run },
    )
    if (node.isConnected) node.disabled = false
    if (got.ok) {
      shelf.published(record, Number(got.id))
      node.dataset.act = 'share-undo'
      node.textContent = 'Take it back'
      say('Published')
    } else say(got.problems?.[0]?.text ?? got.text ?? 'It did not work.')
  }

  // ---- commands ----
  let doomed = null
  Object.assign(pack.acts, {
    // From the menu an empty shelf opens the editor. The arrow of a page leads to the list.
    workshop: () => void (host.screen() === 'home' ? pack.open('workshop') : home()),
    build: () => void pack.editor.open(null),
    built: key => {
      const record = shelf.find(key)
      if (record?.server && !record.mine) return void world(record.server)
      if (record) circuit(record)
    },
    world: id => void world(Number(id)),
    'shelf-tab': name => {
      tab = name
      home()
    },
    'shelf-more': async () => {
      const at = found
      if (!at || at.waiting) return
      at.waiting = true
      const got = await net.ask('circuits', null, { ...at.query, offset: at.offset })
      at.waiting = false
      if (at !== found || !$('.shelf-grid')) return
      if (!got) return host.notice('Check the connection and try again.')
      at.offset += got.rows.length
      const rows = got.rows.filter(
        r =>
          !at.rows.some(a => a.id === r.id) &&
          (!at.query.by || (r.mine && r.by?.tag === at.query.by)),
      )
      at.rows.push(...rows)
      $('.shelf-grid').insertAdjacentHTML('beforeend', rowsOf(rows))
      if (!got.rows.length || at.offset >= got.total) $('[data-act="shelf-more"]')?.remove()
      maps()
    },
    'shelf-copy': () => originals(),
    'shelf-take': id => {
      try {
        const sketch = copyOf(host.circuit(+id))
        desk.open(shelf.make({ ...sketch, name: nameOf(sketch.name + ' 2') }))
      } catch {
        host.notice('This circuit cannot be copied yet.')
      }
    },
    'built-drive': () => drive(),
    'built-edit': () => {
      const { record } = now
      if (record.mine && !now.got) return void desk.open(record)
      const sketch = now.sketch ?? record.sketch
      const name = nameOf(nameOf(sketch.name, 22) + ' 2')
      desk.open(shelf.make({ ...sketch, name, by: '' }))
    },
    'built-share': () => {
      if (!now.got || !now.record.server) return share(now.record, { drive })
      // The server has it: a short link is enough.
      const url = new URL(location.href)
      url.search = ''
      url.hash = 'world=' + now.record.server
      give(now.record, now.track, url.href)
    },
    'built-like': async () => {
      const at = now
      if (!at?.got || at.got.mine || at.record.mine || at.got.by?.tag === net.me?.tag) return
      const on = !at.got.liked
      const got = await net.ask('like', { ok: false, text: 'No connection.' }, at.record.server, on)
      if (!got.ok) return host.notice(got.text ?? 'It did not work.')
      Object.assign(at.got, { liked: on, likes: got.likes })
      const node = $('[data-act="built-like"]')
      if (now !== at || !node) return
      node.innerHTML = likes(at)
      node.classList.toggle('on', on)
    },
    'built-flag': async () => {
      if (!now?.got || now.got.mine || now.record.mine || now.got.by?.tag === net.me?.tag) return
      const node = $('[data-act="built-flag"]')
      const got = await net.ask('flag', { ok: false, text: 'No connection.' }, now.record.server)
      if (node) node.textContent = got.ok ? 'Reported. Thank you.' : got.text
      if (node && got.ok) node.disabled = true
    },
    'built-drop': () => {
      const node = $('[data-act="built-drop"]')
      if (doomed !== now.record) {
        // Nothing is deleted by one careless touch.
        doomed = now.record
        node.textContent = 'Really delete'
        node.classList.add('sure')
        return
      }
      shelf.drop(doomed)
      if (doomed.server) host.store('world-' + doomed.server, null)
      doomed = null
      home()
    },
    'share-link': () => void send(),
    'share-picture': () => void save(),
    'share-publish': () => void publish(),
    'share-undo': async () => {
      const { record } = sending
      const node = $('#publish')
      if (doomed !== record) {
        // The table of times goes with it.
        doomed = record
        node.textContent = 'Really take it back'
        return void node.classList.add('sure')
      }
      doomed = null
      const got = await net.ask('unpublish', null, record.server)
      if (!got?.ok) return host.notice('No connection.')
      worlds.delete(record.server)
      shelf.published(record, 0)
      share(record)
    },
    'share-back': () => (sending.from === 'desk' ? desk.open(sending.record) : back()),
    'share-built': (_, __, race) => {
      const { record } = race.plan.ride
      host.leaveRace()
      share(record, { drive: null })
    },
  })
  return { home, circuit, world, share, back }
}
const heart =
  '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M12 20C5 15 3 12 3 8.500A4.500 4.500 0 0112 7a4.500 4.500 0 019 1.500c0 3.500-2 6.500-9 11.500z"/></svg>'
const copyIcon =
  '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" d="M9 9h11v11H9zM15 9V4H4v11h5"/></svg>'
