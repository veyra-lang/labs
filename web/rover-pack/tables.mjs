// Leaderboards: drivers by rating, the record of every circuit, the challenge of
// today, and friends. Everything comes from the server; without it the page says so.
import { watchButton } from './replay/record.mjs'
import { signed } from './attack.mjs'
import { esc } from './hud.mjs'
import { nth } from './pages.mjs'
import { driverRow } from './roster.mjs'
import { changedText } from './friends.mjs'
import { avatar } from './avatar.mjs'
import { countryBoard } from './country-board.mjs'

const TABS = [
  ['drivers', 'Ranked'],
  ['circuits', 'Circuits'],
  ['today', 'Daily'],
  ['countries', 'Countries'],
  ['friends', 'Friends'],
]
const MANY = 20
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
  const before = rows.find(r => r.rank === me.rank - 1)
  const next = key === 'rating' && isPlaced(before) !== isPlaced(me) ? null : before
  return {
    rank: me.rank,
    next: next
      ? {
          name: next.name,
          gap: Math.abs(next[key] - me[key]),
          ...(tagOf(next.tag) ? { tag: next.tag, skin: next.skin } : {}),
        }
      : null,
  }
}
/** Friends by rating with the own line between them, in the shape of a table. */
export function among(friends, me) {
  const rows = [me, ...friends.filter(f => f.rating !== undefined)]
    .sort(
      (a, b) =>
        Number(isPlaced(b)) - Number(isPlaced(a)) ||
        b.rating - a.rating ||
        (a === me ? -1 : b === me ? 1 : 0),
    )
    .map((r, k) => ({ ...r, rank: k + 1 }))
  return { rows, me: rows.find(r => r.tag === me.tag), total: rows.length }
}
/** "World 4th", and how much is missing to the place before. */
export function standingLine(label, at, show) {
  if (!at) return ''
  const more = at.next
    ? ` <small>${show(at.next.gap)} to ${at.next.tag ? avatar(at.next) : ''}${esc(at.next.name)}</small>`
    : ''
  return `<span>${label} <b>${nth(at.rank)}</b>${more}</span>`
}

const count = n => (Number.isFinite(n) ? n.toLocaleString('en-US') : '—')
const plural = (n, word) => count(n) + ' ' + word + (n === 1 ? '' : 's')
const isPlaced = r => !!r?.division || r?.races >= PLACED
const placement = r => r.division ?? 'Placement · ' + Math.min(PLACED, r.races ?? 0) + '/' + PLACED
const spot = r => (r.rank > 9999 ? '#' + Math.floor(r.rank / 1000) + 'k' : '#' + r.rank)

/** Gaps are to the actual leader, even on the second page or around the
 * current player. A provisional Elo is never compared with a division. */
export function leaderGap(row, leader, timed) {
  if (!leader || row.rank === 1) return ''
  if (!timed && (!isPlaced(leader) || !isPlaced(row))) return '—'
  const gap = timed ? row.time - leader.time : leader.rating - row.rating
  if (gap < 0) return '—' // the board changed between requests
  if (!gap) return 'Tied'
  return timed ? signed(gap) : '−' + count(gap)
}

export function rankingPage(got) {
  const { rows, total, me } = got
  const first = rows[0]?.rank ?? 0,
    last = rows.at(-1)?.rank ?? 0
  return {
    first,
    last,
    previous: first > 1 ? Math.max(0, first - 1 - MANY) : null,
    next: last && last < total ? last : null,
    hasMe: !!me && me.rank >= first && me.rank <= last,
  }
}

const button = (act, content, cls = '', more = '') =>
  `<button type="button" class="rk-btn ${cls}" data-act="${esc(act)}" ${more}>${content}</button>`
const person = (row, content, cls) =>
  button(
    'card:' + row.tag,
    content,
    cls,
    `data-name="${esc(row.name)}" data-skin="${Number(row.skin) || 0}"`,
  )
const toggle = (key, selected, options) =>
  `<div class="rk-toggle" role="group">${options
    .map(([id, title]) => button(key + ':' + id, title, '', `aria-pressed="${id === selected}"`))
    .join('')}</div>`
const line = (title, detail = '') =>
  `<span class="rk-line"><strong>${esc(title)}</strong>${detail ? `<small>${esc(detail)}</small>` : ''}</span>`
const info = (title, detail, go = '') =>
  `<div class="rk-info" role="status"><strong>${esc(title)}</strong>${detail ? '<p>' + esc(detail) + '</p>' : ''}${go}</div>`

/** Presentation only. All rank numbers, records and participants come from
 * the server. A rider's own time is a small comparison, never a fake record. */
export function rankingsView(host, pack, page) {
  const { time, icon, list, islands } = host
  const kind = r => pack.kindName(r?.kind) || ''
  const race = (act, title) => button(act, title + icon('arrow'), 'rk-race')
  const play = (day, ranked) =>
    day
      ? race('daily', 'Race today')
      : ranked
        ? race('find', 'Race ranked')
        : race('online', 'Online')
  const action = (r, current) =>
    !r?.ghost
      ? ''
      : `<span class="rv-timed-actions">${watchButton(r.ghost, r.name)}${
          !r.mine && !current
            ? button(
                'table-chase:' + r.rank,
                'Chase',
                'rk-chase',
                `aria-label="Chase ${esc(r.name)}’s ghost"`,
              )
            : ''
        }</span>`
  function champion(top, day, live) {
    const timed = !!day
    const title = timed ? 'Time to beat' : isPlaced(top) ? 'World leader' : 'Placement leader'
    const race = timed ? list[day.track] : null
    const banner = timed
      ? `<div class="rk-event"><span>${icon('race')}${esc(day.name)}${live ? ' · ' + count(live) + ' live' : ''}</span><span>Next in <b data-next-day></b></span></div><h2>${esc(race.name)}</h2>`
      : ''
    const image = page.photo(timed ? day.track : host.profile().track)
    const take = top
      ? person(
          top,
          `<span class="rk-hero-rank">${icon('cup')} <b>1</b></span>
      <span class="rk-hero-id">${driverRow(top, title, '', timed)}</span>
      <span class="rk-metric">${timed ? time(top.time) : count(top.rating)}${timed ? '' : '<small>Elo</small>'}</span>`,
          'rk-champion',
        )
      : ''
    const summary = top
      ? timed
        ? `<div class="rk-caption">${kind(top) ? 'Set with ' + esc(kind(top)) : ''}${action(top, top.mine)}</div>`
        : `<div class="rk-caption"><span>${esc(placement(top))}</span><span>${plural(top.wins, 'win')} · ${plural(top.races, 'race')}</span></div>`
      : ''
    return `<aside class="rk-podium ${timed ? 'rk-event-lead' : ''} ${top ? '' : 'rk-vacant'}">
      <div class="rk-cover">${image}</div>${banner}
      ${top ? take : `<div class="rk-empty-title">${icon('cup')}${timed ? 'Set the first time' : 'Take the lead'}</div>`}
      ${summary}</aside>`
  }
  function own(me, top, day, ranked) {
    const progress = Math.min(PLACED, me?.races ?? 0)
    const gap = me ? leaderGap(me, top, !!day) : ''
    const badge = me
      ? day
        ? me.rank === 1
          ? 'Leading today'
          : gap && gap !== '—'
            ? gap + ' to first'
            : 'Daily time'
        : isPlaced(me)
          ? me.rank === 1
            ? 'World leader'
            : gap && gap !== '—'
              ? gap === 'Tied'
                ? 'Tied for first'
                : count(top.rating - me.rating) + ' to #1'
              : me.division
          : placement(me)
      : day
        ? 'No time yet'
        : 'No ranked starts'
    const title = me ? 'You · ' + spot(me) : day ? 'Your first attempt' : 'Placements'
    const self = me
      ? person(
          me,
          `${avatar(me)}${line(title, badge)}<b>${day ? time(me.time) : count(me.rating) + ' Elo'}</b>`,
          'rk-self',
        )
      : `<div class="rk-self">${line(title, day ? 'Your rover · No contact' : '0/' + PLACED + ' ranked races')}</div>`
    const marks =
      !day && progress < PLACED
        ? `<span class="rk-placement" aria-hidden="true">${Array.from({ length: PLACED }, (_, i) => `<i class="${i < progress ? 'done' : ''}"></i>`).join('')}</span>`
        : ''
    return `<footer class="rk-own"><div>${self}${marks}</div>${play(day, ranked)}</footer>`
  }
  function board(got, { day = null, ranked = true, near = false } = {}) {
    const { rows, me, total, live } = got
    const timed = !!day
    const top = got.leader ?? (rows[0]?.rank === 1 ? rows[0] : null)
    const { first, last, previous, next, hasMe } = rankingPage(got)
    const visible = rows.filter(r => r.rank !== 1 || !top)
    const allowNear = !!me && (total > 8 || near)
    const select = allowNear
      ? toggle('table-near', near ? 'near' : 'all', [
          ['all', 'All'],
          ['near', 'Near me'],
        ])
      : `<h3>${timed ? 'Today’s times' : 'World ranking'}</h3>`
    const controls = `<div class="rk-tools">${select}<span>${plural(total, 'driver')}</span></div>`
    const lineItems = visible
      .map(r => {
        const self = r.mine || r.tag === me?.tag
        const place = timed ? '' : placement(r)
        const note = timed
          ? ''
          : `<span class="rk-stat">${count(r.wins)} / ${count(r.races)}</span>`
        const gap = timed ? `<span class="rk-gap">${leaderGap(r, top, true)}</span>` : ''
        return `<li class="${self ? 'is-me' : ''}" data-rank="${r.rank}">
      ${person(
        r,
        `<b class="rk-num">${count(r.rank)}</b>
        <span class="rk-driver">${driverRow(r, place, timed ? kind(r) : '')}</span>${note}
        ${gap}<b class="rk-score">${timed ? time(r.time) : count(r.rating)}</b>`,
        'rk-row',
      )}
      ${timed ? action(r, self) : ''}</li>`
      })
      .join('')
    const firstHeader = timed ? 'Time' : 'Elo'
    const header = `<div class="rk-row rk-headings" aria-hidden="true"><span>#</span><span>Driver</span>
      ${timed ? '<span>Gap</span>' : '<span class="rk-stat">Wins / races</span>'}<span>${firstHeader}</span></div>`
    const pageLinks =
      previous !== null || next !== null
        ? `<nav class="rk-pagination" aria-label="Standings pages">
      ${button('table-page:' + previous, icon('back') + 'Prev', '', previous === null ? 'disabled' : '')}
      <span>${count(first)}–${count(last)} of ${count(total)}</span>
      ${button('table-page:' + next, 'Next' + icon('arrow'), '', next === null ? 'disabled' : '')}</nav>`
        : ''
    const empty = top
      ? info('No challengers yet')
      : timed
        ? info('Live drivers · No collisions')
        : info('5 ranked races to earn a division')
    return `<div class="rk-stage rk-results ${timed ? 'rk-timed' : ''} ${hasMe ? 'has-me' : ''}">
      <div class="rk-scroll scroll">
        ${champion(top, day, live)}
        <section class="rk-sheet">
          ${controls}
          ${visible.length ? header + `<ol class="rk-list" aria-label="${timed ? 'Times today' : 'Ranked drivers'}">${lineItems}</ol>` : empty}
          ${pageLinks}
        </section>
      </div>
      ${own(me, top, day, ranked)}</div>`
  }
  function records(got, { span = 'all', region = -1 } = {}) {
    const best = new Map(got.rows.map(r => [r.track, r]))
    const mine = places(got.mine ?? [])
    const groups = islands
      .map((name, k) => ({ k, name, tracks: list.filter(c => c.region === k) }))
      .filter(g => g.tracks.length)
    const lineOf = c => {
      const r = best.get(c.id),
        me = mine.get(c.id)
      const owned = !!me && me.rank === 1 && !!r
      const gap = owned ? 'You lead' : me && r ? spot(me) + ' · ' + signed(me.time - r.time) : ''
      const record = `<span class="rk-photo">${page.photo(c.id)}</span>${line(c.name, r ? plural(r.drivers, 'driver') : 'No time yet')}
        <span class="rk-target">${r ? time(r.time) : 'Set a time'}${icon('arrow')}</span>`
      return `<li class="rk-record ${owned ? 'is-me' : ''}">
        ${button('table-track:' + c.id, record, 'rk-open-track', `aria-label="${esc(c.name)}, ${r ? time(r.time) : 'set a time'}"`)}
        ${r ? person(r, `${driverRow(r, '', kind(r))}${gap ? `<span class="rk-holder-gap">${gap}</span>` : ''}`, 'rk-holder') : ''}${watchButton(r?.ghost, r?.name)}</li>`
    }
    return `<div class="rk-stage rk-tracks">
      <div class="rk-tools">${toggle('table-span', span, [
        ['all', 'All time'],
        ['week', 'This week'],
      ])}
      <select aria-label="Region" id="rank-region"><option value="-1">All ${list.length} circuits</option>${groups.map(({ k, name }) => `<option value="${k}" ${region === k ? 'selected' : ''}>${esc(name)}</option>`).join('')}</select></div>
      <div class="rk-scroll scroll">${groups
        .filter(g => region === -1 || region === g.k)
        .map(
          ({ k, name, tracks }) =>
            `<section data-rank-region="${k}"><h3>${esc(name)}<small>${tracks.filter(c => best.has(c.id)).length}/${tracks.length} records</small></h3>
        <ol class="rk-records">${tracks.map(lineOf).join('')}</ol></section>`,
        )
        .join('')}</div></div>`
  }
  function people(got, { me }) {
    const following = sorted(got.friends),
      fans = got.received ?? [],
      sent = got.sent ?? []
    const tag = me?.tag
    const tile = (p, fan = false) => {
      const at = p.room?.track ?? p.circuit
      const circuit = list[at]?.name ?? 'Custom circuit'
      const status = fan
        ? fan === 'outgoing'
          ? 'Request sent'
          : 'Friend request'
        : p.room
          ? 'Open room · ' + circuit
          : !p.online
            ? 'Away'
            : p.circuit != null
              ? 'Racing · ' + circuit
              : 'Online'
      const side = fan
        ? fan === 'outgoing'
          ? button('friend-cancel:' + p.tag, 'Cancel', 'rk-add muted')
          : '<span class="rk-reply">' +
            button('friend-back:' + p.tag, 'Accept', 'rk-add') +
            button('friend-decline:' + p.tag, 'Decline', 'rk-add muted') +
            '</span>'
        : p.room
          ? button(
              'join-room:' + p.room.code,
              'Join ' + icon('arrow'),
              'rk-add',
              `aria-label="Join ${esc(p.name)}’s room"`,
            )
          : ''
      return `<li class="${p.online ? 'is-online' : ''}">
        ${person(
          p,
          `${driverRow(p, status)}
        ${p.rating != null ? `<span class="rk-friend-elo">${count(p.rating)} <small>Elo</small></span>` : ''}`,
          'rk-friend',
        )}${side}</li>`
    }
    return `<div class="rk-stage rk-network"><div class="rk-scroll scroll">
      <aside class="rk-contact">
        <div class="rk-tag">
          <div>${avatar(me ?? { mine: true })}${line(tag ? '#' + tag : 'Connecting…', 'Your driver tag')}</div>
          ${button('tag-copy', icon('save') + 'Copy', '', tag ? '' : 'disabled')}</div>
        <label for="friend-tag">Add friend</label>
        <div class="rk-friend-form"><input id="friend-tag" maxlength="6" placeholder="#ABCDE" aria-label="Driver tag" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done">
        ${button('friend-add', icon('plus') + 'Add', 'rk-add')}</div>
        <p role="status" data-friend-message></p>
        ${pack.steam ? button('steam-friends', icon('online') + 'Steam Friends' + icon('arrow'), 'steam-entry') : ''}
      </aside>
      <section class="rk-sheet">
        ${me?.challenges ? button('challenges', 'Challenges · ' + me.challenges + icon('arrow'), 'rk-add call-button') : ''}
        ${fans.length ? `<h3>Requests<small>${fans.length}</small></h3><ul class="rk-friends">${fans.map(p => tile(p, true)).join('')}</ul>` : ''}
        <h3>Friends<small>${following.filter(p => p.online).length} online · ${following.length} total</small></h3>
        ${following.length ? `<ul class="rk-friends">${following.map(p => tile(p)).join('')}</ul>` : !sent.length && !fans.length ? info('Friends’ public rooms appear here') : ''}
        ${sent.length ? `<h3>Sent<small>${sent.length}</small></h3><ul class="rk-friends">${sent.map(p => tile(p, 'outgoing')).join('')}</ul>` : ''}
      </section>
    </div></div>`
  }
  return { board, records, people }
}

export function tables(host, pack, { page, net, today, named, inspectTrack, chase }) {
  const { ui, icon } = host
  const { acts, screens } = pack
  const views = rankingsView(host, pack, page)
  const $ = s => ui.querySelector(s)
  let tab = 'drivers'
  let scope = 'official'
  let region = -1,
    span = 'all',
    near = false,
    offset = 0
  let current = null,
    day = null,
    asked = 0,
    adding = false
  let draft = '',
    linkState = ''
  let preference = 'home'
  const allowed = () =>
    tab === 'countries'
      ? net.can('countries')
      : net.can(tab === 'today' ? 'daily' : tab === 'friends' ? 'friends' : 'tables')
  const connection = () => net.link + '.' + allowed()
  const frame = () => `<main class="rankings" data-tab="${tab}">
    <header class="rk-header">
      ${button(preference, icon('back') + '<h1>Rankings</h1>', 'rk-back', 'aria-label="Back from rankings"')}
      <nav class="rk-tabs" role="tablist" aria-label="Rankings">
        ${TABS.map(([id, title]) => button('table:' + id, title, '', `role="tab" aria-selected="${tab === id}" aria-controls="table" ${tab === id ? 'data-first' : ''}`)).join('')}
      </nav>
      ${button('table-refresh', icon('rematch'), 'rk-refresh', 'aria-label="Refresh rankings"')}
    </header><div id="table" class="rk-content" role="tabpanel"></div></main>`
  const state = kind => {
    const offline = net.link === 'off'
    const go = button('table-refresh', 'Retry', 'rk-race')
    if (kind === 'pending')
      return `<div class="rk-loading" role="status"><b>${allowed() ? 'Loading rankings…' : 'Connecting…'}</b>${'<i></i>'.repeat(4)}</div>`
    const local =
      tab === 'today'
        ? button('daily', 'Race today', 'rk-race')
        : button('circuits', 'Time attack', 'rk-race')
    if (kind === 'error') return info('No answer yet', 'Check your connection and try again.', go)
    if (offline) return info('Offline', 'Offline · Local times available', go + local)
    return info(
      'Rankings unavailable',
      'This server doesn’t support this table.',
      net.other ? button('new-version', 'Reload game', 'rk-race') : local,
    )
  }
  async function read() {
    if (tab === 'drivers' || tab === 'today') {
      const method = tab === 'drivers' ? 'drivers' : 'board'
      const q = tab === 'today' ? { daily: day.day } : {}
      const [got, first] = await Promise.all([
        net.ask(method, null, { ...q, limit: near ? 13 : MANY, around: near, offset }),
        near || offset ? net.ask(method, null, { ...q, limit: 1 }) : null,
      ])
      if (!got || (got.rows.length && got.rows[0].rank !== 1 && !first?.rows?.length)) return null
      return { ...got, leader: got.rows[0]?.rank === 1 ? got.rows[0] : (first?.rows?.[0] ?? null) }
    }
    if (tab === 'circuits') return net.ask('records', null, { span })
    if (tab === 'countries') return net.ask('countries', null, { scope })
    if (!net.me) await net.ask('self', null)
    const [friends, requests] = await Promise.all([
      net.ask('friends', null),
      net.can('requests') ? net.ask('requests', null) : null,
    ])
    return friends && { friends: friends.filter(p => p.mutual), ...requests }
  }
  function draw() {
    if (tab === 'circuits') return views.records(current, { span, region })
    if (tab === 'countries') return countryBoard(current, scope, net.me, icon)
    if (tab === 'friends') return views.people(current, { me: net.me })
    return views.board(current, { day, near, ranked: net.can('ranked') })
  }
  function render(silent = false) {
    const node = $('#table')
    if (!node) return
    const y = silent ? $('.rk-scroll')?.scrollTop : 0
    const focus =
      silent && node.contains(document.activeElement) ? document.activeElement.dataset.act : null
    node.innerHTML = draw()
    const scroll = $('.rk-scroll')
    if (y && scroll) scroll.scrollTop = y
    else if (near && !silent && scroll) {
      const rows = [...node.querySelectorAll('.rk-list li')]
      const index = rows.findIndex(row => row.classList.contains('is-me'))
      if (index >= 0) {
        const height = rows[index].offsetHeight + 3
        const top =
          node.querySelector('.rk-tools').offsetHeight +
          node.querySelector('.rk-headings').offsetHeight
        const before = Math.max(0, Math.floor((scroll.clientHeight - top - height) / 2 / height))
        const anchor = rows[Math.max(0, index - before)]
        scroll.scrollTop = Math.max(
          0,
          anchor.getBoundingClientRect().top - scroll.getBoundingClientRect().top - top,
        )
      }
    }
    if (tab === 'friends' && draft && $('#friend-tag')) $('#friend-tag').value = draft
    if (focus)
      for (const item of node.querySelectorAll('button[data-act]'))
        if (item.dataset.act === focus) {
          item.focus({ preventScroll: true })
          break
        }
    pack.roster?.mount(node.firstElementChild)
    pack.menus.tell?.()
  }
  const locked = () =>
    adding ||
    !!$('.card-box,dialog[open]') ||
    document.activeElement?.id === 'friend-tag' ||
    !!$('#friend-tag')?.value
  async function fill(silent = false) {
    const root = $('.rankings')
    const node = $('#table')
    if (!node || !root || (silent && locked())) return
    const request = ++asked
    linkState = connection()
    day = tab === 'today' ? today() : null
    root.dataset.tab = tab
    if (!allowed()) {
      current = null
      node.removeAttribute('aria-busy')
      node.innerHTML = state(['connecting', 'unknown'].includes(net.link) ? 'pending' : 'offline')
      return
    }
    node.setAttribute('aria-busy', 'true')
    if (!silent && !current) node.innerHTML = state('pending')
    const got = await read()
    if (request !== asked || host.screen() !== 'tables' || !node.isConnected) return
    node.removeAttribute('aria-busy')
    if (silent && (!got || locked())) return
    if (day && day.day !== today().day) {
      reset()
      return fill()
    }
    if (!got) {
      current = null
      node.innerHTML = state('error')
      return
    }
    if (offset > 0 && got.total !== undefined && !got.rows.length) {
      reset()
      return fill()
    }
    current = got
    render(silent)
  }
  function reset() {
    current = null
    near = false
    offset = 0
  }
  screens.tables = (next = 'drivers') => {
    if (host.screen() !== 'tables')
      preference = ['online', 'player'].includes(host.screen()) ? host.screen() : 'home'
    tab = TABS.some(([id]) => id === next) ? next : 'drivers'
    reset()
    host.menu(frame(), 'tables', host.shot(host.profile().track))
    void fill()
  }
  acts.tables = () => screens.tables('drivers')
  acts.table = id => {
    if (!TABS.some(t => t[0] === id) || host.screen() !== 'tables') return
    tab = id
    reset()
    for (const b of ui.querySelectorAll('.rk-tabs button')) {
      const active = b.dataset.act === 'table:' + tab
      b.setAttribute('aria-selected', String(active))
      b.toggleAttribute('data-first', active)
    }
    void fill()
  }
  const again = act =>
    void fill().then(() => $(`[data-act="${act}"]`)?.focus({ preventScroll: true }))
  acts['table-near'] = way => {
    near = way === 'near'
    offset = 0
    again('table-near:' + way)
  }
  acts['table-page'] = start => {
    if (!Number.isSafeInteger(+start) || +start < 0) return
    offset = +start
    near = false
    again('table:' + tab)
  }
  acts['table-maps'] = id => {
    if (tab !== 'countries' || scope === id) return
    scope = id === 'community' ? 'community' : 'official'
    reset()
    again('table-maps:' + scope)
  }
  acts['table-span'] = id => {
    span = id === 'week' ? 'week' : 'all'
    again('table-span:' + span)
  }
  acts['table-refresh'] = () => {
    if (net.link === 'off') void pack.connect?.()
    void fill()
  }
  acts['table-track'] = id => {
    if (tab === 'circuits' && host.list[+id]) inspectTrack(+id, span)
  }
  acts['table-chase'] = rank => {
    if (tab !== 'today' || !current) return
    const row =
      current.leader?.rank === +rank ? current.leader : current.rows.find(r => r.rank === +rank)
    if (row?.ghost && !row.mine) chase(row, day.day)
  }
  ui.addEventListener('change', e => {
    if (e.target.id !== 'rank-region' || !current || tab !== 'circuits') return
    region = Number(e.target.value)
    render()
    $('#rank-region')?.focus({ preventScroll: true })
  })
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
  const note = text => {
    const field = $('[data-friend-message]')
    if (field) field.textContent = text
  }
  async function add(tag, action = 'request') {
    if (adding) return
    if (!tag) return note('Enter five letters or numbers.')
    if (tag === net.me?.tag) return note('That’s your own tag.')
    if (action === 'request') {
      if (current?.friends?.some(f => f.tag === tag)) return note('Already friends.')
      if (current?.sent?.some(f => f.tag === tag)) return note('Request already sent.')
      if (current?.received?.some(f => f.tag === tag)) return note('Accept this request below.')
    }
    adding = true
    note('One moment…')
    const got = await net.ask('friendship', { ok: false, text: 'No connection.' }, tag, action)
    adding = false
    if (tab !== 'friends' || host.screen() !== 'tables') return
    if (!got.ok) return note(got.text ?? 'Could not add this driver.')
    host.jingle('unlock')
    draft = ''
    host.notice(changedText[action])
    void fill()
  }
  const follow = tag => {
    if (!tag) return note('Enter five letters or numbers.')
    named(() => {
      if (host.screen() !== 'tables') screens.tables('friends')
      void add(tag)
    })
  }
  acts['friend-add'] = () => follow(tagOf($('#friend-tag')?.value))
  acts['friend-back'] = tag => void add(tag, 'accept')
  acts['friend-decline'] = tag => void add(tag, 'decline')
  acts['friend-cancel'] = tag => void add(tag, 'cancel')
  ui.addEventListener('input', e => {
    if (e.target.id === 'friend-tag') {
      draft = e.target.value.slice(0, 6)
      note('')
    }
  })
  ui.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.isComposing || e.target.id !== 'friend-tag') return
    e.stopPropagation()
    e.preventDefault()
    acts['friend-add']()
  })
  ui.addEventListener('click', e => {
    if (
      tab === 'friends' &&
      host.screen() === 'tables' &&
      e.target.closest?.('[data-act="card-close"],[data-close]')
    )
      queueMicrotask(() => void fill(true))
  })
  setInterval(() => {
    if (host.screen() !== 'tables' || document.hidden || !allowed() || locked()) return
    if (tab === 'friends' || tab === 'countries') void fill(true)
    else if (tab === 'today' && day?.day !== today().day) {
      reset()
      void fill()
    }
  }, 8000)
  return {
    revisit() {
      const y = $('.rk-scroll')?.scrollTop ?? 0
      return () => {
        host.menu(frame(), 'tables', host.shot(host.profile().track))
        const root = $('.rankings')
        if (root) root.dataset.tab = tab
        if (!current) return void fill()
        render()
        const scroll = $('.rk-scroll')
        if (scroll) scroll.scrollTop = y
      }
    },
    heard(event) {
      if (host.screen() !== 'tables') return
      if (event.type === 'social' && tab === 'friends' && !adding && !locked()) void fill(true)
      if (event.type === 'link' && linkState !== connection()) void fill()
      if (event.type === 'me' && tab === 'countries' && !locked()) void fill(true)
      if (event.type === 'me' && tab === 'friends' && current && !locked()) render(true)
    },
  }
}
