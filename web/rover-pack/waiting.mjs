// A private room while people gather: who is in it, what the host has set, and the
// results of the race before. The host changes everything in here at any time, the
// others see it at once. Nothing starts before the host says so.
import { CLOSING, SKIES } from './calendar.mjs'
import { maxLaps } from './course/catalog.mjs'
import { esc } from './hud.mjs'
import { weather } from './rules.mjs'
import { TIRES } from './upgrades.mjs'
import { shareIcon } from './editor-drive.mjs'
import { roomLink, showInvite } from './invite.mjs'

import { chatLabel, roomChat } from './chat.mjs'
import { avatar } from './avatar.mjs'
import { flag } from './country.mjs'
import { slotName } from './slots.mjs'
const KEPT = slotName('rover-rally-room')
const COUNTS = [2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 30]
const SURVIVORS = 6 // as on the server
const plural = (n, one) => `${n} ${n === 1 ? one : one + 's'}`

/** A room as it opens the first time, and after "Reset". */
export const USUAL = {
  rule: null,
  seats: 6,
  fill: true,
  grid: 6,
  skill: 1,
  parts: 'own',
  tire: null,
  turbo: true,
  coins: true,
  sky: null,
  late: true,
  listed: false,
  random: false,
}
const yes = { true: 'Yes', false: 'No' }
const on = { true: 'On', false: 'Off' }
const named = (list, more) => ({ ...more, ...Object.fromEntries(list) })
const RULE = {
  null: 'Classic',
  survival: 'Survival',
  endless: 'Endless turbo',
  nobrake: 'No brakes',
}
const PARTS = { equal: 'Equal parts', own: 'Own garage', light: 'Up to 8 parts', stock: 'Stock' }
const SKILL = { 0: 'Easy', 1: 'Normal', 2: 'Hard' }
const TIRE = named(
  TIRES.map(t => [t.id, t.name]),
  { null: 'Free choice' },
)
const SKY = named(
  Object.entries(SKIES).map(([id, s]) => [id, s.name]),
  { null: 'Changing' },
)
const from = names => ({ values: Object.keys(names).map(k => (k === 'null' ? null : k)), names })

/** What stands on the page for a room: { key, name, value, text, values, set, off }. */
export function rows(room) {
  const { set, rule } = room
  const last = rule === 'survival'
  const most = last ? Math.min(SURVIVORS, room.most) : room.most
  const counts = COUNTS.filter(n => n <= most)
  const people = room.players.length
  const pick = (key, name, { values, names }, more) => ({
    key,
    name,
    values,
    value: key === 'rule' ? rule : set[key],
    text: v => names[v],
    words: true,
    ...more,
  })
  const flip = (key, name, names, more) =>
    pick(key, name, { values: [false, true], names }, { flip: true, ...more })
  const closing = CLOSING[room.track] && people <= SURVIVORS
  return [
    pick('rule', 'Race', from(RULE), {
      values: [null, ...(closing || last ? ['survival'] : []), 'endless', 'nobrake'],
      set: v => ({ rule: v, ...(v === 'endless' ? { turbo: true } : {}) }),
    }),
    {
      key: 'laps',
      name: 'Laps',
      value: room.laps,
      values: Array.from({ length: maxLaps(room.track) }, (_, i) => i + 1),
      text: v => v,
      off: last || maxLaps(room.track) === 1,
    },
    {
      key: 'seats',
      name: 'Driver limit',
      value: set.seats,
      values: counts.filter(n => n >= people),
      text: v => v,
      rare: true,
    },
    {
      key: 'grid',
      name: 'Bot fill',
      rare: true,
      value: room.fill ? set.grid : 0,
      values: [0, ...counts],
      text: v => (v ? `Fill up to ${v}` : 'None'),
      set: v => (v ? { fill: true, grid: v } : { fill: false }),
    },
    pick(
      'skill',
      'Difficulty',
      { values: [0, 1, 2], names: SKILL },
      { off: !room.fill, rare: true },
    ),
    pick('parts', 'Rovers', from(PARTS)),
    pick('tire', 'Tires', from(TIRE), { rare: true }),
    pick('sky', 'Weather', from(SKY), { rare: true }),
    flip('turbo', 'Turbo', on, { rare: true, off: rule === 'endless' }),
    flip('coins', 'Coins', on, { rare: true }),
    flip('random', 'New circuit each race', yes, { rare: true }),
    flip('late', 'Join during a race', yes, { rare: true }),
    flip('listed', 'Public room', on),
  ]
}
/** The value one step on. Numbers have an end, words go round. */
export function stepped(row, by) {
  const { values, value } = row
  const at = values.indexOf(value)
  // A number between two steps, from another page.
  if (at < 0)
    return by > 0
      ? (values.find(v => v > value) ?? values.at(-1))
      : (values.findLast(v => v < value) ?? values[0])
  return typeof value === 'number'
    ? values[Math.max(0, Math.min(values.length - 1, at + by))]
    : values[(at + by + values.length) % values.length]
}

export function waiting(host, pack, { page, net, choose, pictureOf, stand, openCard }) {
  const { ui, icon, time } = host
  const { acts } = pack
  const syncChat = roomChat(host, pack)
  const $ = s => ui.querySelector(s)
  const now = () => net.room(host.net()?.state)
  const send = change => host.net()?.configure(change)
  let more = false // the rare settings are open
  let tab = 'crew' // on an upright phone
  let known = null // who was here: { code, host, names: Map(id -> name) }
  let fresh = new Set() // who came a moment ago
  let starts = null // by the clock of the page
  let beat = -1
  let said = '' // who has just come or gone
  let quiet

  // ---- what the host set last time ----
  function kept() {
    try {
      return JSON.parse(localStorage.getItem(KEPT)) ?? {}
    } catch {
      return {}
    }
  }
  function keep(room) {
    const { track, laps, rule, fill, set } = room
    try {
      localStorage.setItem(KEPT, JSON.stringify({ track, laps, rule, fill, ...set }))
    } catch {
      /* The next room opens with the usual settings. */
    }
  }
  const usual = track => ({ ...USUAL, track, laps: host.list[track]?.laps ?? 2 })

  // ---- the page ----
  const button = (act, html, cls = 'tab', etc = '') =>
    `<button class="${cls}" data-act="${act}" ${etc}>${html}</button>`
  function setting(row, boss) {
    const text = esc(row.text(row.value) ?? row.value)
    if (!boss) return `<div class="set"><dt>${row.name}</dt><dd>${text}</dd></div>`
    if (row.flip)
      return `<div class="set"><button class="flip" role="switch" aria-checked="${!!row.value}" data-act="room-set:${row.key}:1" ${row.off ? 'disabled' : ''}><span>${row.name}</span><b>${text}</b><i></i></button></div>`
    const end = by => row.off || stepped(row, by) === row.value
    const step = (by, name) =>
      button(
        `room-set:${row.key}:${by}`,
        row.words ? icon(by < 0 ? 'back' : 'arrow') : by < 0 ? '−' : '+',
        'step',
        `aria-label="${row.name}: ${name}" ${end(by) ? 'disabled' : ''}`,
      )
    return `<div class="set" role="group" aria-label="${row.name}"><span>${row.name}</span>${step(-1, typeof row.value === 'number' ? 'less' : 'the one before')}<b>${text}</b>${step(1, typeof row.value === 'number' ? 'more' : 'the next one')}</div>`
  }
  /** The weather is known before the race: it comes from the number that the race will have. */
  function forecast(room) {
    const track = choose.built(room.track)
    if (!track || !room.seed) return ''
    try {
      const { laps, seed, set } = room
      const plan = room.track > 999 ? track.plan : undefined
      return weather(track, { seed, laps, mode: 'race', sky: set.sky, plan })?.text ?? ''
    } catch {
      return ''
    }
  }
  function setup(room, boss) {
    const about = choose.about(room.track)
    const all = rows(room)
    const sky = forecast(room)
    const view = `${page.photo(room.track)}${page.shape(room.track)}<b>${esc(about?.name ?? 'Circuit')}</b><span>${about?.by ? avatar({ name: about.by, tag: about.byTag }) : ''}${esc([about?.by ? 'By ' + about.by : host.islands[about?.region], sky].filter(Boolean).join(' · '))}</span>`
    const some = boss && !more ? all.filter(r => !r.rare) : all
    const list = some.map(r => setting(r, boss)).join('')
    const most = room.rule === 'survival' ? SURVIVORS : room.most
    const sizes = [...new Set([2, 6, 12, 20, most])].filter(n => n <= most)
    const selected = n => room.set.seats === n && (!room.fill || room.set.grid === n)
    const grid = boss
      ? `<div class="grid-size" role="group" aria-label="Rovers on the grid">
      <div><b>Grid size</b><label>Fill with bots<input type="checkbox" data-room-fill ${room.fill ? 'checked' : ''}></label></div>
      <div>${sizes.map(n => button('room-size:' + n, n, 'grid-option', `aria-pressed="${selected(n)}" ${n < room.players.length ? 'disabled' : ''}`)).join('')}</div>
    </div>`
      : ''
    const odd = all.filter(
      r => r.rare && !['seats', 'grid'].includes(r.key) && r.value !== USUAL[r.key],
    ).length
    return `${
      boss
        ? `<div class="host-course"><button class="tile here" data-act="room-pick" aria-label="Change circuit, now ${esc(about?.name)}">${view}<em>Change</em></button><button data-act="room-random" aria-label="Pick a random circuit">${icon('rematch')} Random</button></div>`
        : `<div class="tile here">${view}</div>`
    }${grid}${boss ? `<div class="sets">${list}</div><div class="set-more">${button('room-more', more ? 'Less' : 'More' + (odd ? `<small>${odd} changed</small>` : ''), 'tab', `aria-expanded="${more}"`)}${button('room-reset', 'Reset')}</div>` : `<dl class="sets">${list}</dl>`}`
  }
  const state = r =>
    r.garage
      ? '<span class="mark in-shop">Garage</span>'
      : r.away && !r.results
        ? '<span class="mark away">Away</span>'
        : r.results
          ? '<span class="mark">Results</span>'
          : r.host
            ? `<span class="mark host">${icon('star')}Host</span>`
            : r.ready
              ? `<span class="mark ready">${icon('check')}Ready</span>`
              : '<span class="mark choosing">Waiting</span>'
  function seat(r, k, room) {
    const look = JSON.stringify(r.loadout ?? { skin: r.skin })
    const compact = room.players.length > 12
    const url = compact || k === room.me || r.sheet != null ? null : pictureOf(look)
    const words = r.division ?? (r.level ? 'Level ' + r.level : '')
    const mine = k === room.me
    return `<li class="seat ${mine ? 'mine' : ''} ${r.away && !r.results ? 'away' : ''} ${fresh.has(r.id) ? 'came' : ''}" data-ready="${r.away ? 'away' : r.garage ? 'shop' : r.host ? 'host' : r.ready ? 'yes' : 'no'}" data-seat="${r.id}" ${page.paint(r.skin)}><button data-act="room-seat:${r.id}" aria-label="${esc(r.name)}${r.host ? ', host' : r.ready ? ', ready' : ''}">${compact ? '' : `<i class="stand" ${url ? 'data-done' : ''} data-seat-portrait="${r.id}" data-look='${esc(look)}'>${url ? `<img alt="" src="${url}">` : ''}</i>`}<b>${avatar(r)}<span>${flag(r.country)}${esc(r.name)}</span></b><small>${esc(pack.kindName(r.loadout?.kind) || words)}</small>${state(r)}<em data-ping="${r.id}">${r.ping === null ? '' : r.ping + ' ms'}</em></button></li>`
  }
  function crew(room) {
    const { players, set } = room
    const people = players.length
    const free = Math.max(0, set.seats - people)
    // A few empty places say enough. The rest is a number.
    const shown = Math.min(free, people < 6 ? 6 - people : (4 - (people % 4)) % 4 || 1)
    const bots = room.fill ? Math.max(0, set.grid - people) : 0
    const size = Math.max(people + shown, 1)
    const available = net.can('invites') && room.me >= 0 && room.starting === null
    const empty = (_, k) => {
      const total = k === shown - 1 && free > shown
      const at = total ? `+${free - shown + 1} free` : people + k + 1
      return `<li class="seat free">${
        available
          ? `<button type="button" data-act="room-invite" aria-haspopup="dialog" aria-label="Invite a friend · Place ${people + k + 1}">${icon('plus')}<span>${total ? at : 'Invite'}</span></button>`
          : '<span>' + at + '</span>'
      }</li>`
    }
    return `<h2 class="subhead">${plural(people, 'driver')} <b>/ ${set.seats}</b>${bots ? `<small>+ ${plural(bots, 'bot')}</small>` : ''}${room.spectators ? `<small>${room.spectators} watching</small>` : ''}</h2>
      <ol class="seats ${size <= 6 ? 'few' : size <= 12 ? 'some' : 'many'}">${players.map((r, k) => seat(r, k, room)).join('')}${Array.from({ length: shown }, empty).join('')}</ol>${room.last ? before(room) : ''}`
  }
  function before({ last }) {
    const first = last.rows.find(r => r.time)
    const name = last.circuit?.name ?? host.list[last.track]?.name ?? ''
    const list = [...last.rows].sort((a, b) => a.place - b.place)
    return `<section class="last"><h2 class="subhead">Last race <small>${esc(name)}</small></h2><ol>${list
      .map(
        r =>
          `<li ${page.paint(r.skin)}><b>${r.place}</b><i></i><strong>${avatar(r)}${esc(r.name)}</strong><em>${!r.time ? '—' : r === first ? time(r.time) : '+' + (r.time - first.time).toFixed(3)}</em></li>`,
      )
      .join('')}</ol></section>`
  }
  function head(room) {
    const boss = room.isHost
    const chief = room.players.find(p => p.host)
    return `<div class="room-code"><h2 class="subhead">${room.set.listed ? 'Public' : 'Private'} · Code</h2><h1 class="title code">${room.code}</h1></div>
      <div class="room-keys">${pack.touch?.handheld ? (navigator.share ? button('invite', shareIcon + 'Invite') : button('copy-code', 'Copy code')) : button('copy-invite', icon('save') + 'Copy link') + button('copy-code', 'Copy code')}${button('room-qr', 'QR code')}</div>
      <p class="room-say ${said ? 'news' : ''}" role="status">${
        room.waitingForGrid
          ? 'Waiting for a free grid'
          : starts !== null
            ? 'Starts in <b id="starts"></b>'
            : said
              ? said
              : boss
                ? room.set.listed
                  ? 'Anyone can join'
                  : 'Invite by code or link'
                : `${chief ? avatar(chief) : ''}${esc(chief?.name ?? 'The host')} starts the race`
      }</p>
      <div class="tabs room-tabs" role="tablist">${[
        ['crew', `Drivers <small>${room.players.length}/${room.set.seats}</small>`],
        ['setup', 'Race'],
      ]
        .map(
          ([id, name]) =>
            `<button role="tab" aria-selected="${id === tab}" class="tab ${id === tab ? 'on' : ''}" data-act="room-tab:${id}">${name}</button>`,
        )
        .join('')}</div>`
  }
  function go(room) {
    const { players } = room
    const me = players[room.me]
    const people = players.filter(p => !p.bot && (!p.away || p.results))
    const ready = people.filter(p => !p.garage && (p.ready || p.host)).length
    const progress = people.length > 1 ? `<small>${ready}/${people.length} ready</small>` : ''
    if (room.isHost) {
      if (starts !== null)
        return button('hold', 'Stop', 'action stop', 'data-first aria-label="Stop the countdown"')
      const inGarage = players.filter(p => p.garage && !p.away).length
      if (inGarage) return button('launch', inGarage + ' in garage', 'action', 'disabled')
      if (!room.fill && players.filter(p => !p.away).length < 2)
        return button('launch', 'Waiting for a rival', 'action', 'disabled')
      return button(
        'launch',
        `<span>Start${progress}</span>${icon('arrow')}`,
        'action',
        'data-first',
      )
    }
    if (!me) return ''
    return button(
      'ready',
      me.ready
        ? icon('check') + `<span>Ready${progress}</span>`
        : `<span>Get ready${progress}</span>` + icon('arrow'),
      'action' + (me.ready ? ' is-ready' : ''),
      `data-first aria-pressed="${me.ready}"`,
    )
  }

  /** Replace a part of the page only when it has changed: pictures and the focus stay. */
  const parts = new WeakMap()
  function put(node, html) {
    if (!node || parts.get(node) === html) return
    parts.set(node, html)
    const active = document.activeElement
    const act = node.contains(active) ? active.dataset.act : null
    const scroll = node.scrollTop
    node.innerHTML = html
    node.scrollTop = scroll
    if (!act) return
    const [name, key, by] = act.split(':')
    const next =
      node.querySelector(`[data-act="${act}"]:not(:disabled)`) ??
      node.querySelector(`[data-act="${name}:${key}:${-by}"]:not(:disabled)`) ??
      node.querySelector('[data-first],button:not(:disabled)')
    next?.focus({ preventScroll: true })
  }
  function news(room) {
    const names = new Map(room.players.map(p => [p.id, { name: p.name, tag: p.tag, skin: p.skin }]))
    const chief = room.players.find(p => p.host)
    const was = known?.code === room.code ? known : null
    known = { code: room.code, host: chief?.id, names }
    fresh = new Set()
    if (!was) {
      more = false
      tab = 'crew'
      said = ''
      return
    }
    const came = [...names].filter(([id]) => !was.names.has(id))
    const left = [...was.names].filter(([id]) => !names.has(id))
    fresh = new Set(came.map(([id]) => id))
    const identity = who => avatar(who) + esc(who.name)
    const words = [
      ...came.map(([, who]) => identity(who) + ' is here'),
      ...left.map(([, who]) => identity(who) + ' left'),
    ]
    if (chief && was.host !== chief.id)
      words.push(room.isHost ? 'You are the host now' : identity(chief) + ' is the host now')
    if (!words.length) return
    host.jingle(came.length ? 'fit' : left.length ? 'back' : 'unlock')
    said = words.slice(-2).join(', ')
    clearTimeout(quiet)
    quiet = setTimeout(() => {
      said = ''
      redraw()
    }, 2600)
  }
  function show(room) {
    if (!room.set) return false
    if (room.starting !== null) {
      $('.invite-sheet')?.close()
      $('.room-chat')?.close()
    }
    const boss = room.isHost
    starts = room.starting === null ? null : performance.now() + room.starting * 1000
    if (boss) keep(room)
    news(room)
    if (host.screen() !== 'lobby' || !$('.room')) {
      const track = host.list[room.track] ? room.track : 40
      host.menu(
        `<div class="room"><div class="room-head"></div><section class="room-setup scroll" aria-label="Race"></section><section class="room-crew scroll" aria-label="Drivers"></section></div>
        <div class="footer pit-footer"><div class="footer-group">${button('leave-net', 'Leave')}
        ${net.can('garage') && room.me >= 0 ? button('room-garage', icon('garage') + 'Garage', 'tab') : ''}
        ${net.can('chat') && room.me >= 0 ? button('room-chat', chatLabel, 'tab chat-key', 'aria-haspopup="dialog"') : ''}
        ${net.can('reactions') ? page.reactions() : ''}</div><div class="footer-group" id="room-go"></div></div>`,
        'lobby',
        host.shot(track),
      )
      if (!room.players.some(p => p.id && fresh.has(p.id))) fresh = new Set()
    }
    $('.room').dataset.tab = tab
    put($('.room-head'), head(room))
    put($('.room-setup'), setup(room, boss))
    put($('.room-crew'), crew(room))
    put($('#room-go'), go(room))
    const bay = $('[data-act="room-garage"]')
    if (bay) bay.disabled = starts !== null
    syncChat(room)
    tick()
    choose.outline()
    stand()
    // The road of this circuit is built once, for its forecast.
    if (!choose.built(room.track)) choose.track(room.track).then(t => t && redraw())
    return true
  }
  function redraw() {
    const room = now()
    if (host.screen() === 'lobby' && room?.set && $('.room')) show(room)
  }
  /** The countdown of the host. */
  function tick() {
    const node = $('#starts')
    if (!node || starts === null) return (beat = -1)
    const left = Math.max(0, Math.ceil((starts - performance.now()) / 1000))
    if (left === beat) return
    beat = left
    node.textContent = left
    host.jingle(left ? 'tick' : 'go')
  }
  setInterval(tick, 100)

  // ---- commands ----
  const mine = () => {
    const room = now()
    return room?.isHost && room.set ? room : null
  }
  acts['room-random'] = () => {
    if (mine()) send({ shuffle: true })
  }
  acts['room-size'] = value => {
    const room = mine()
    const seats = +value
    if (!room || seats < room.players.length || seats > room.most) return
    send({ seats, grid: seats })
  }
  ui.addEventListener('change', event => {
    if (event.target.hasAttribute('data-room-fill') && mine()) send({ fill: event.target.checked })
  })
  acts['room-set'] = (_, whole) => {
    const [, key, by] = whole.split(':')
    const room = mine()
    const row = room && rows(room).find(r => r.key === key)
    if (!row || row.off) return
    const v = stepped(row, +by)
    if (v !== row.value) send(row.set ? row.set(v) : { [key]: v })
  }
  acts['room-more'] = () => {
    more = !more
    redraw()
  }
  acts['room-reset'] = () => {
    const room = mine()
    if (!room) return
    const { track } = room
    send({ ...usual(track), seats: Math.max(USUAL.seats, room.players.length) })
    host.notice('Settings are back to normal.')
  }
  acts['room-tab'] = id => {
    tab = id
    redraw()
    $(`[data-act="room-tab:${id}"]`)?.focus()
  }
  acts['room-seat'] = id => {
    const room = now()
    const r = room?.players.find(p => p.id === +id)
    if (!r) return
    const power = room.isHost && +id !== room.players[room.me]?.id
    openCard(r.tag, {
      name: r.name,
      skin: r.skin,
      loadout: r.loadout,
      driver: r.id,
      mine: room.me >= 0 && room.players[room.me] === r,
      level: r.level,
      ...(power ? { seat: r.id, away: r.away } : {}),
    })
  }
  acts.kick = id => host.net()?.kick(+id)
  acts.crown = id => host.net()?.crown(+id)
  acts.hold = () => host.net()?.start(false)
  acts['room-qr'] = () => {
    const { code } = now() ?? {}
    if (code) showInvite(host, roomLink(location.href, code), code, now())
  }
  acts.invite = async () => {
    const { code } = now() ?? {}
    if (!code) return
    try {
      await navigator.share({ title: 'Rover Rally', url: roomLink(location.href, code) })
    } catch (error) {
      if (error?.name !== 'AbortError') acts['room-qr']()
    }
  }
  acts['copy-code'] = async () => {
    const { code } = now() ?? {}
    if (!code) return
    try {
      await navigator.clipboard.writeText(code)
      host.notice('Code copied')
    } catch {
      acts['room-qr']()
    }
  }

  return {
    show,
    /** How a new room opens: as the last one was. */
    opening(track, listed = false) {
      const last = kept()
      const at = Number.isInteger(last.track) ? last.track : track
      // Private unless deliberately listed for this session. Old installations
      // saved 'equal' and a forced tire even when they were never selected.
      return {
        ...usual(at),
        ...last,
        track: at,
        parts: 'own',
        tire: null,
        rule: null,
        turbo: true,
        listed,
      }
    },
    /** Delays of the lines, without drawing anything again. */
    pings(list) {
      for (const [id, ping] of list) {
        const node = $(`[data-ping="${id}"]`)
        if (node) node.textContent = ping + ' ms'
      }
    },
  }
}
