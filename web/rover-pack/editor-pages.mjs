// The pages around the editor: my circuits, one circuit, sharing, circuits of other players.
//
// What others wrote is text, never HTML, and goes through nameOf() and esc(). Nothing here
// invents players, times or numbers: without a server the page says so.
import { MEDALS, MEDAL_NAMES, medals } from './attack.mjs'
import { build } from './course/build.mjs'
import { medalArt } from './decals.mjs'
import { esc } from './hud.mjs'
import { shareSource } from './mini/identity.mjs'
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
import { routeFile } from './editor-file.mjs'
import { catalog } from './community/catalog.mjs'
import { driverTag, invite, mapNumber, MAX_NOTE, noteOf } from './community/meta.mjs'
import { btn, favoriteButton, glyph } from './community/presentation.mjs'
import { goals } from './community/goals.mjs'
import { shareChoices, description } from './community/panels.mjs'
import * as edit from './editor-edits.mjs'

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
  const browser = catalog(host, pack, {
    shelf,
    net,
    enter: home,
    play: (id, challenge) => world(id, { play: true, challenge }),
  })
  function home(section) {
    observing?.disconnect()
    pack.pageOf = 'workshop'
    drives.stop()
    now = null
    worldRequest++
    browser.open(section)
  }
  pack.acts['shelf-import'] = () => routeFile(host, { shelf, onOpen: record => desk.open(record) })

  /** The circuits of the game, to open as a copy. */
  function originals() {
    host.menu(
      `<main class="screen shelf">${top('shelf-tab:mine', 'My Maps')}<h1 class="title">Copy a circuit</h1>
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
  /** Keep a plan, not a remote driver's private state or stale rankings. */
  function portable(got) {
    const { id, plan, name, description, source, by, length, region, theme, author } = got
    return { id, plan, name, description, source, by, length, region, theme, author }
  }
  async function fetched(id, challenge) {
    const kept = await host.store('world-' + id)
    if (!kept && !net.can('circuits')) await linked()
    const remote = net.can('community')
      ? await net.ask('community', null, { action: 'map', circuit: id, challenge })
      : net.can('circuits')
        ? await net.ask('circuit', null, id)
        : null
    const got = remote ?? (kept && !net.can('circuits') ? portable(kept) : null)
    if (!got?.plan) return null
    try {
      let road = worlds.get(id)
      if (!road) {
        const track = build(got.plan)
        const sketch = clean({ ...sketchOf(got.plan, track), name: got.name, by: got.by?.name })
        road = { track, sketch, line: roadOf(sketch) }
        if (worlds.size >= 6) worlds.delete(worlds.keys().next().value)
        worlds.set(id, road)
      }
      return { ...road, got }
    } catch {
      return null
    }
  }

  async function world(id, { play = false, challenge = '', back = false } = {}) {
    if (!mapNumber(id)) return
    const request = ++worldRequest
    const screen = host.screen()
    const owner = net.me?.tag
    const root = $('.cm-browser')
    root?.setAttribute('aria-busy', 'true')
    const known = shelf.list.find(r => shelf.online(r) === id)
    const one = await fetched(id, challenge)
    if (request !== worldRequest || host.screen() !== screen || (root && !root.isConnected)) return
    root?.removeAttribute('aria-busy')
    if (owner && owner !== net.me?.tag) return
    if (!one && known?.mine) return circuit(known)
    if (!back && ['loading', 'race', 'pause'].includes(host.screen())) return
    if (!one) return host.notice('This map is unavailable. Check the link or reconnect.')
    browser.remember()
    const { got, track, sketch } = one
    const record =
      known ??
      shelf.make(sketch, {
        mine: false,
        server: id,
        road: track.id,
        claimed: got.author || 0,
      })
    if (!record.mine) record.claimed = got.author || 0
    circuit(record, { ...one, challenge }, play)
  }

  // ---- one circuit ----
  /** Show a circuit from the shelf, a link or the server. */
  function circuit(record, given = null, play = false) {
    observing?.disconnect()
    const ready = given ?? prepare(record.sketch)
    if (!ready) return host.notice('This link is damaged. Ask for a new one.')
    now = { record, ...ready, bot: null, loading: false, publicId: shelf.online(record) }
    now.choices = goals(now.got, shelf.best(record, now.track.id), now.challenge)
    if (play) return drive()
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
      return record.mine || record.server
        ? '<p class="quiet">The creator hasn’t set a lap yet.</p>'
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
  const aimTitle = key =>
    ({
      none: 'Ghost off',
      best: 'My best',
      personal: 'My best',
      challenge: 'Challenge',
      next: 'Next',
      record: 'World',
    })[key]
  function targets() {
    if (!now?.publicId) return ''
    const { list, pick } = now.choices
    const caption =
      pick.id === 'none'
        ? now.choices.best
          ? 'No ghost'
          : 'First lap · No ghost'
        : pick.label + ' · ' + pick.name + ' · ' + time(pick.time)
    return `<span class="cm-goal-title">${esc(caption)}</span>
       ${list.length > 1 ? `<div class="cm-goals">${list.map(row => btn('built-goal:' + row.id, aimTitle(row.id), '', `aria-pressed="${row === pick}" aria-label="${esc(row.label + ' ' + row.name)}"`)).join('')}</div>` : ''}`
  }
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
    const owner = driverTag(by?.tag)
      ? btn(
          'card:' + by.tag,
          avatar(by) + '<b>' + esc(authorName) + '</b>',
          'cm-by',
          `data-name="${esc(authorName)}"`,
        )
      : avatar(by ?? { name: authorName }) + '<b>' + esc(authorName) + '</b>'
    const byline = posted
      ? `<div class="posted-by">${owner}
        ${mine ? '<small>Yours</small>' : ''}
        ${others ? button('built-like', likes(now), 'like' + (now.got?.liked ? ' on' : ''), `aria-label="Like circuit" aria-disabled="${net.can('community') && !now.got?.liked && !now.got?.targets?.me}"`) + button('built-flag', 'Report', 'flag', 'aria-label="Report circuit"') : ''}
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
      `<main class="screen built-page${posted ? ' posted' : ''}">${top('workshop', 'Maps')}
        <canvas class="built-map" aria-label="Map"></canvas>
        ${
          posted
            ? `<div class="cm-map-tools">${now.got?.description || now.got?.source ? btn('built-about', 'About', 'cm-info-btn') : ''}
          ${net.can('community') ? favoriteButton(now.publicId, sketch.name, now.got?.saved) : ''}</div>
          <div class="cm-target">${targets()}</div>`
            : ''
        }
        <section class="built-info">
           <div class="built-name">
             ${byline}
             <h1 class="title">${esc(sketch.name)}</h1>
             <p class="built-facts">${facts.map(esc).join(' · ')}${now.got?.drives != null ? ' · ' + now.got.drives + (now.got.drives === 1 ? ' finish' : ' finishes') : ''}</p>
           </div>
           ${times}
           <div id="built-ladder" ${posted ? 'hidden' : ''}>${ladder(now)}</div>
        </section>
        <div class="footer"><div class="footer-group">${left}</div><div class="footer-group">${main('built-drive', posted ? 'Play' : 'Drive')}</div></div>
      </main>`,
      'built',
      null,
    )
    const canvas = $('.built-map')
    const render = () =>
      picture(
        canvas,
        sketch,
        line,
        posted ? [54, 18, now.choices.list.length > 1 ? 74 : 37, 18] : undefined,
        track,
      )
    render()
    if (posted) watchSize(canvas, render)
  }
  const back = () => (now ? circuit(now.record, now) : home())
  function drive() {
    const { record, track, line } = now
    drives.stop()
    const at = now
    if (at.got) host.store('world-' + record.server, portable(at.got))
    const id = shelf.online(record)
    const submit = id
      ? async lap => {
          const got = await net.ask(
            'submit',
            { ok: false, text: 'Will retry when connected.' },
            { ...lap, track: id },
          )
          if (got.ok) {
            const previous = at.got?.targets?.me?.time
            const best = previous ? Math.min(previous, lap.time) : lap.time
            browser.update(id, {
              time: best,
              ...(got.rank === 1 ? { best: { time: best } } : {}),
              ...(got.mapFinish ? { drives: (at.got?.drives ?? 0) + 1 } : {}),
            })
          }
          return got
        }
      : null
    drives.go({
      record,
      track,
      from: 0,
      count: 3,
      goal: id ? at.choices.pick : null,
      map: id,
      best: at.choices.best,
      enter: submit,
      back: () =>
        id ? void world(id, { back: true }) : circuit(record, { track, line, sketch: at.sketch }),
    })
  }

  // ---- sharing ----
  const linkOf = record => {
    const url = new URL(shareSource(location.href))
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
    const from = host.screen() === 'editor' ? 'desk' : 'page'
    sending = { record, ...ready, link: linkOf(record), from }
    const files = !!navigator.canShare
    const world = record.mine && net.can('circuits')
    const there = world && shelf.online(record)
    if (there) sending.link = invite(location.href, there)
    const proofAvailable = !!shelf.best(record, ready.track.id)
    const details =
      world && !there && net.can('community')
        ? `<div class="cm-publish">
       <label>Description <small>Optional · 150 characters</small><textarea id="cm-note" maxlength="${MAX_NOTE}" rows="2" placeholder="What makes this map fun?"></textarea></label>
       ${record.origin ? '<small>Based on a map by ' + esc(record.origin) + '</small>' : ''}
       ${proofAvailable ? '<label class="cm-check"><input type="checkbox" id="cm-proof">Include my best lap</label>' : ''}</div>`
        : ''
    host.menu(
      `<main class="screen share-page">${top('share-back', 'Back')}
        <canvas class="share-map" role="img" aria-label="Picture of the circuit"></canvas>
        <section class="share-info"><h1 class="title">${world && !there ? 'Publish map' : 'Share'}</h1>${details}
          <p class="share-link" id="share-link" ${world && !there ? 'hidden' : ''}>${esc(sending.link)}</p>
          <div class="share-keys cm-share">
          ${there ? btn('share-undo', 'Unpublish', 'cm-remove', 'id="publish"') : world ? btn('share-publish', icon('online') + 'Publish map', '', 'id="publish" data-first') : ''}
          ${btn('share-link', files && host.settings().touch ? 'Send link' : 'Copy link')}
          ${btn('share-picture', 'Save poster')}</div>
          ${world || there ? `<p class="quiet" id="publish-note">${there ? 'Published' : net.can('community') ? 'A test rover checks the route. Publishing creates a fixed copy.' : 'Complete a lap to publish.'}</p>` : ''}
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
    const text = record.sketch.name + ' · Rover Rally'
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
      $('#share-link').hidden = false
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
    if (!node || node.disabled) return
    node.disabled = true
    const description = noteOf($('#cm-note')?.value)
    if ([...description].length > MAX_NOTE) {
      node.disabled = false
      return say('Use 150 characters or fewer.')
    }
    const include = $('#cm-proof')?.checked ?? !net.can('community')
    const run = include
      ? record.run?.track === track.id
        ? record.run
        : await host.store('run-c' + track.id)
      : null
    if (include && !run?.inputs) {
      node.disabled = false
      return say('Drive one more lap to include your time.')
    }
    say('Test rover on track…')
    const plan = { ...track.plan, name: record.sketch.name, code: shelf.codeOf(record) }
    const got = await net.ask(
      'publish',
      { ok: false, text: 'No answer. Check My Maps before trying again.' },
      { plan, run, description, source: record.source },
    )
    if (node.isConnected) node.disabled = false
    if (got.ok) {
      shelf.published(record, Number(got.id))
      browser.reset()
      if (!node.isConnected) return
      sending.link = invite(location.href, got.id)
      $('#share-link').textContent = sending.link
      $('#share-link').hidden = false
      $('.cm-publish')?.remove()
      $('.share-info .title').textContent = 'Map published'
      node.insertAdjacentHTML('beforebegin', btn('world:' + got.id, 'View map'))
      node.dataset.act = 'share-undo'
      node.textContent = 'Unpublish'
      say(run ? 'Author lap verified' : 'Ready for the first record')
    } else say(got.problems?.[0]?.text ?? got.text ?? 'It did not work.')
  }

  // ---- commands ----
  let doomed = null
  Object.assign(pack.acts, {
    workshop: () => void (host.screen() === 'home' ? pack.open('workshop') : home()),
    build: () => {
      browser.remember()
      pack.editor.open(null)
    },
    built: key => {
      const record = shelf.find(key)
      if (record && shelf.online(record)) return void world(record.server)
      if (record) {
        browser.remember()
        circuit(record)
      }
    },
    world: id => void world(mapNumber(id)),
    'built-goal': id => {
      const goal = now?.choices.list.find(g => g.id === id)
      if (!goal) return
      now.choices.pick = goal
      $('.cm-target').innerHTML = targets()
      $('.cm-target [aria-pressed=true]')?.focus({ preventScroll: true })
    },
    'built-about': () => now?.got && description(host, now.got, world),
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
      const origin = nameOf(now.got?.by?.name || sketch.by, 16)
      desk.open(shelf.make({ ...sketch, name, by: '' }, { source: now.publicId || 0, origin }))
      if (origin) host.notice('Copy of ' + sketch.name + ' · by ' + origin)
    },
    'built-share': () => {
      if (!now.got || !now.record.server) return share(now.record, { drive })
      shareChoices(host, now.got, net.me?.tag)
    },
    'built-like': async () => {
      const at = now
      if (!at?.got || at.got.mine || at.record.mine || at.got.by?.tag === net.me?.tag) return
      if (net.can('community') && !at.got.liked && !at.got.targets?.me)
        return host.notice('Finish a verified lap to like this map.')
      const on = !at.got.liked
      const got = await net.ask('like', { ok: false, text: 'No connection.' }, at.record.server, on)
      if (!got.ok) return host.notice(got.text ?? 'It did not work.')
      Object.assign(at.got, { liked: on, likes: got.likes })
      browser.update(at.record.server, { liked: on, likes: got.likes })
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
      browser.reset()
      shelf.published(record, 0)
      share(record)
    },
    'share-back': () => (sending.from === 'desk' ? desk.open(sending.record) : back()),
    'share-built': async (_, __, race) => {
      const { record, map } = race.plan.ride
      if (map) {
        const card = await net.ask('community', null, { action: 'map', circuit: map })
        if (host.race() !== race) return
        if (card) shareChoices(host, card, net.me?.tag)
        else host.notice('Connect to share this map.')
        return
      }
      host.leaveRace()
      share(record, { drive: null })
    },
  })
  return { home, circuit, world, share, back }
}
const heart =
  '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M12 20C5 15 3 12 3 8.500A4.500 4.500 0 0112 7a4.500 4.500 0 019 1.500c0 3.500-2 6.500-9 11.500z"/></svg>'
