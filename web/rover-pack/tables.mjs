// Leaderboards: drivers by rating, the record of every circuit, the challenge of
// today, and friends. Everything comes from the server; without it the page says so.
import { signed } from './attack.mjs'
import { esc } from './hud.mjs'
import { nth } from './pages.mjs'

const TABS = [
  ['drivers', 'Drivers'],
  ['circuits', 'Circuits'],
  ['today', 'Today'],
  ['friends', 'Friends'],
]
const MANY = 50
export const PLACED = 5 // races until a driver has a division: as on the server
export const TAG = /^#?([A-Z2-9]{5})$/

/** What a player typed as a tag, or null. */
export const tagOf = text => TAG.exec(String(text).trim().toUpperCase())?.[1] ?? null
/** Friends who are here come first, those with a free room before the others. */
export const sorted = friends =>
  [...friends].sort(
    (a, b) => !!b.room - !!a.room || b.online - a.online || a.name.localeCompare(b.name),
  )
/** Own places on circuits: { track: { rank, time } }. */
export const places = mine => new Map(mine.map(([track, rank, time]) => [track, { rank, time }]))

/** The own place in a table and who is next: { rank, next: { name, gap } }, or null. */
export function standing(got, key = 'time') {
  const { me, rows = [] } = got ?? {}
  if (!me?.rank) return null
  const next = rows.find(r => r.rank === me.rank - 1)
  return {
    rank: me.rank,
    next: next ? { name: next.name, gap: Math.abs(next[key] - me[key]) } : null,
  }
}
/** Friends by rating with the own line between them, in the shape of a table. */
export function among(friends, me) {
  const rows = [me, ...friends.filter(f => f.rating !== undefined)]
    .sort((a, b) => b.rating - a.rating || (a === me ? -1 : b === me ? 1 : 0))
    .map((r, k) => ({ ...r, rank: k + 1 }))
  return { rows, me: rows.find(r => r.tag === me.tag), total: rows.length }
}
/** "World 4th", and how much is missing to the place before. */
export function standingLine(label, at, show) {
  if (!at) return ''
  const more = at.next ? ` <small>${show(at.next.gap)} to ${esc(at.next.name)}</small>` : ''
  return `<span>${label} <b>${nth(at.rank)}</b>${more}</span>`
}

export function tables(host, pack, { page, net, today, named, keep }) {
  const { ui, icon, list, islands, time } = host
  const { acts, screens } = pack
  const { paint, photo } = page
  const $ = s => ui.querySelector(s)
  let tab = 'drivers'
  let near = false // drivers around the own place
  let span = 'all' // records of all time or of this week
  let asked = 0 // only the last question may draw
  let here = null // { friends, fans } on the page

  const button = (act, html, cls = 'tab', more = '') =>
    `<button class="${cls}" data-act="${act}" ${more}>${html}</button>`
  const quiet = text => `<p class="quiet">${text}</p>`
  const pair = (act, now, options) =>
    `<div class="pair" role="group">${options.map(([id, name]) => button(`${act}:${id}`, name, 'tab' + (id === now ? ' on' : ''), `aria-pressed="${id === now}"`)).join('')}</div>`
  const rover = kind => {
    const name = pack.kindName(kind)
    return name ? `<span class="kind">${esc(name)}</span>` : ''
  }

  // ---- drivers ----
  function driver(r, me) {
    const mine = r.id === me?.id
    return `<li class="${mine ? 'mine' : ''}">${button(
      'card:' + r.tag,
      `<b>${r.rank}</b><i ${paint(r.skin)}></i><strong>${esc(r.name)}</strong><small class="class ${(r.division ?? 'none').toLowerCase()}">${r.division ?? 'New'}</small><small class="wide">${r.races} ${r.races === 1 ? 'race' : 'races'}</small><small class="wide">${r.wins} won</small><em>${r.rating}</em>`,
      'row-line',
      `aria-label="${esc(r.name)}, place ${r.rank}, ${r.division ?? 'no division yet'}, rating ${r.rating}"`,
    )}</li>`
  }
  function drivers(got) {
    const { rows, me, total } = got
    const inside = me && rows.some(r => r.id === me.id)
    const left = me ? PLACED - me.races : PLACED
    const lead = me
      ? `<p class="kicker">Your place</p><h2 class="place">${nth(me.rank)}</h2><p class="rank-line">${me.division ?? 'Rating'} <b>${me.rating}</b></p><p class="quiet">${left > 0 ? `${left} more ${left === 1 ? 'race' : 'races'} against people for a division.` : `Of ${total.toLocaleString('en-US')} ${total === 1 ? 'driver' : 'drivers'}`}</p>`
      : `<p class="kicker">Your place</p><h2 class="place none">None</h2>${quiet('Race against people once.')}`
    return `<aside class="lead">${lead}${button('online', 'Race online' + icon('arrow'), 'action')}</aside>
      <section class="list">${
        total > MANY && me
          ? pair('table-near', near ? 'near' : 'top', [
              ['top', 'Best'],
              ['near', 'Near me'],
            ])
          : ''
      }
      ${rows.length ? `<ol class="board drivers">${rows.map(r => driver(r, me)).join('')}${me && !inside ? '<li class="gap"></li>' + driver(me, me) : ''}</ol>` : quiet('Nobody has raced against people yet.')}</section>`
  }

  // ---- circuits ----
  function circuits({ rows, mine }) {
    const own = places(mine)
    const best = new Map(rows.map(r => [r.track, r]))
    const held = rows.filter(r => own.get(r.track)?.rank === 1).length
    const line = c => {
      const r = best.get(c.id)
      const me = own.get(c.id)
      const where = !me
        ? ''
        : me.rank === 1
          ? '<span class="top">Yours</span>'
          : `<span>${nth(me.rank)}</span><small>${signed(me.time - r.time)}</small>`
      return `<li class="${me?.rank === 1 ? 'mine' : ''}">${button(
        'track:' + c.id,
        `<span class="shot">${photo(c.id)}</span><strong>${esc(c.name)}<small>${r ? `<i ${paint(r.skin)}></i>${esc(r.name)}${rover(r.kind)}` : 'No lap yet'}</small></strong><span class="own">${where}</span><em>${r ? time(r.time) : '—'}</em>`,
        'record',
        `aria-label="${esc(c.name)}, ${r ? `${esc(r.name)}, ${time(r.time)}` : 'no lap yet'}${me ? `, you ${nth(me.rank)}` : ''}"`,
      )}</li>`
    }
    return `<section class="list full"><div class="head">${pair('table-span', span, [
      ['all', 'All time'],
      ['week', 'This week'],
    ])}<p class="quiet">${held ? `You hold ${held} of ${list.length} records` : own.size ? `You have a time on ${own.size} of ${list.length}` : ''}</p></div>
      ${islands
        .map((name, k) => {
          const some = list.filter(c => c.region === k)
          return some.length
            ? `<h2 class="subhead">${esc(name)}</h2><ol class="records">${some.map(line).join('')}</ol>`
            : ''
        })
        .join('')}</section>`
  }

  // ---- the challenge of today ----
  function daily(got) {
    const day = today()
    // The card of a driver, without a ghost: that belongs to the page of the challenge.
    if (got) {
      const bare = r => r && { ...r, ghost: null }
      got = { ...got, rows: got.rows.map(bare), me: bare(got.me) }
      keep(got)
    }
    const lead = `<p class="kicker">Daily challenge</p><h2 class="title">${esc(list[day.track].name)}</h2>
      <p class="terms"><b>${esc(day.name)}</b><b>${esc(day.rover)}</b></p>
      <p class="rank-line">${got?.me ? `Your place <b>${nth(got.me.rank)}</b>` : day.done ? 'Not in the table' : 'Not driven yet'}</p>
      <p class="quiet">Next in <b data-next-day></b></p>${button('daily', 'Challenge' + icon('arrow'), 'action')}`
    return `<aside class="lead">${lead}</aside><section class="list">${got ? page.board(got, Date.now()) : quiet('The table of today is not open here.')}</section>`
  }

  // ---- friends ----
  const place = id => (id === null || id === undefined ? '' : esc(list[id]?.name ?? 'a circuit'))
  function friend(f) {
    const state = !f.online
      ? 'Away'
      : f.room
        ? `Room open · ${place(f.room.track)}`
        : f.circuit !== null
          ? `Racing · ${place(f.circuit)}`
          : 'Online'
    return `<li class="${f.online ? 'here' : ''}">${button('card:' + f.tag, `<i ${paint(f.skin)}></i><strong>${esc(f.name)}<small>${state}</small></strong><small class="class ${(f.division ?? 'none').toLowerCase()}">${f.division ?? ''}</small><em>${f.rating ?? ''}</em>`, 'row-line' + (f.online ? '' : ' away'))}${f.room ? button('join-room:' + f.room.code, 'Join', 'tab join', `aria-label="Join the room of ${esc(f.name)}"`) : ''}</li>`
  }
  function friends({ friends: all, fans }) {
    const tag = net.me?.tag
    const row = sorted(all)
    return `<aside class="lead"><p class="kicker">Your tag</p><h2 class="place tag-own">${tag ? '#' + esc(tag) : '…'}</h2>
      ${button('tag-copy', icon('save') + 'Copy', 'tab', tag ? '' : 'disabled')}
      <label class="subhead" for="friend-tag">Add a friend</label>
      <div class="friends-row"><input id="friend-tag" maxlength="6" placeholder="Tag" autocomplete="off" autocapitalize="characters" spellcheck="false">${button('friend-add', icon('plus') + 'Add')}</div></aside>
      <section class="list">${fans.length ? `<h2 class="subhead">Added you</h2><ul class="board people">${fans.map(f => `<li>${button('card:' + f.tag, `<i ${paint(f.skin)}></i><strong>${esc(f.name)}</strong><small class="class ${(f.division ?? 'none').toLowerCase()}">${f.division ?? ''}</small><em>${f.rating ?? ''}</em>`, 'row-line')}${button('friend-back:' + f.tag, 'Add', 'tab join', `aria-label="Add ${esc(f.name)}"`)}</li>`).join('')}</ul><h2 class="subhead">Friends</h2>` : ''}
      ${row.length ? `<ul class="board people">${row.map(friend).join('')}</ul>` : quiet('Nobody here yet. Send your tag to a friend, or add theirs.')}</section>`
  }

  // ---- the page ----
  const has = () => (tab === 'today' ? net.can('daily') : net.can('tables'))
  function frame() {
    return `<header class="top">${button('home', icon('back') + 'Back', 'return')}</header>
      <div class="tables scroll" data-tab="${tab}"><h1 class="title">Leaderboards</h1>
      <div class="tabs" role="tablist">${TABS.map(([id, name]) => `<button role="tab" aria-selected="${id === tab}" class="tab ${id === tab ? 'on' : ''}" data-act="table:${id}" ${id === tab ? 'data-first' : ''}>${name}</button>`).join('')}</div>
      <div id="table"></div></div>`
  }
  async function read() {
    if (tab === 'drivers') return net.ask('drivers', null, { limit: MANY, around: near })
    if (tab === 'circuits') return net.ask('records', null, { span })
    if (tab === 'today') return net.ask('board', null, { daily: today().day, limit: MANY })
    // The server makes a player on the first need, and this is one: there is no tag before.
    if (!net.me) await net.ask('self', null)
    const [all, fans] = await Promise.all([net.ask('friends', null), net.ask('fans', [])])
    return all && { friends: all, fans }
  }
  const draw = { drivers, circuits, today: daily, friends }
  async function fill(calm = false) {
    const mine = ++asked
    const node = $('#table')
    if (!node) return
    if (!has()) {
      node.innerHTML =
        net.link === 'connecting' || net.link === 'unknown'
          ? quiet('Connecting…')
          : tab === 'today'
            ? daily(null)
            : quiet(net.link === 'off' ? 'No connection.' : 'This server has no tables yet.')
      return
    }
    if (!calm) node.innerHTML = quiet('Loading…')
    const got = await read()
    if (mine !== asked || host.screen() !== 'tables' || !$('#table')) return
    if (calm && (!got || $('#table').contains(document.activeElement))) return
    here = tab === 'friends' ? got : null
    $('#table').innerHTML = got ? draw[tab](got) : quiet('No answer. Try again in a moment.')
    pack.menus.tell?.()
  }
  screens.tables = (next = tab) => {
    tab = TABS.some(t => t[0] === next) ? next : 'drivers'
    host.menu(frame(), 'tables', host.shot(host.profile().track))
    fill()
  }
  acts.tables = () => void named(() => screens.tables())
  acts.table = id => {
    screens.tables(id)
    $(`[data-act="table:${id}"]`)?.focus()
  }
  const again = act => {
    fill().then(() => $(`[data-act="${act}"]`)?.focus())
  }
  acts['table-near'] = way => {
    near = way === 'near'
    again('table-near:' + way)
  }
  acts['table-span'] = way => {
    span = way
    again('table-span:' + way)
  }
  acts['tag-copy'] = async () => {
    const tag = net.me?.tag
    if (!tag) return
    try {
      await navigator.clipboard.writeText('#' + tag)
      host.notice('Tag copied')
    } catch {
      host.notice('Your tag is #' + tag, 5000)
    }
  }
  async function add(tag) {
    if (tag === net.me?.tag) return host.notice('That is your own tag.')
    if (here?.friends.some(f => f.tag === tag)) return host.notice('Already on your list.')
    const got = await net.ask('follow', { ok: false, text: 'No connection.' }, tag, true)
    if (!got.ok) return host.notice(got.text ?? 'Not now.')
    host.jingle('unlock')
    host.notice('Added')
    if (host.screen() === 'tables' && tab === 'friends') await fill()
  }
  acts['friend-add'] = () => {
    const tag = tagOf($('#friend-tag')?.value ?? '')
    if (!tag) return void host.notice('A tag has five letters or numbers.')
    return void add(tag).then(() => $('#friend-tag')?.focus())
  }
  acts['friend-back'] = tag => void add(tag)
  ui.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.target.id !== 'friend-tag') return
    e.stopPropagation()
    acts['friend-add']()
  })
  // Friends come and go while the page stands.
  setInterval(() => {
    if (host.screen() === 'tables' && tab === 'friends' && !document.hidden && has()) fill(true)
  }, 8000)
  return {
    /** The connection has come or gone, or the player has a tag now. */
    heard(event) {
      if (host.screen() !== 'tables') return
      if (event.type === 'me' && tab === 'friends') {
        const node = $('.tag-own')
        const tag = net.me?.tag
        if (node && tag) {
          node.textContent = '#' + tag
          $('[data-act="tag-copy"]').disabled = false
        }
      }
      if (event.type === 'link' && !$('#table')?.querySelector('.lead')) fill()
    },
  }
}
