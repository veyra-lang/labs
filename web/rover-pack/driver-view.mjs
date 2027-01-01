// The public and personal driver views share one shell. Only their changing
// facts are replaced when the server replies. Focus, scroll and the car survive.
import { actionsOf, countInbox } from './friends.mjs'
import { watchButton } from './replay/record.mjs'
import { avatar } from './avatar.mjs'
import { clientAccount, platformName, localPreview } from './mini/identity.mjs'
import { visitView } from './visit-view.mjs'
import { flag, flagButton } from './country.mjs'
import { esc } from './hud.mjs'
import { decal, money } from './decals.mjs'
import { ACHIEVEMENTS, nutsOf } from './achievements.mjs'
import { levelOf, jobOf } from './driver.mjs'
import { MODULES } from './modules.mjs'
import { appearance, equipment } from './profile-look.mjs'

const fmt = n => (Number.isFinite(n) ? Math.round(n).toLocaleString('en-US') : '—')
const percent = (n, base) => (base ? Math.round((100 * n) / base) + '%' : '—')
const delta = n => (n === 0 ? '±0' : n > 0 ? '+' + n : '−' + Math.abs(n))
const stat = (key, n) => `<div><dt>${key}</dt><dd>${n}</dd></div>`
const grade = (rating, races) => {
  if (races < 5)
    return {
      text: `Placement · ${races}/5${races === 0 ? ' races' : ''}`,
      ratio: races / 5,
      tint: '#e8ff00',
    }
  const grades = [
    [100, 'Bronze', '#eab48e'],
    [1000, 'Silver', '#d2e2ef'],
    [1150, 'Gold', '#ffce47'],
    [1300, 'Platinum', '#9af4f7'],
    [1500, 'Master', '#ebff00'],
  ]
  const at = grades.findLastIndex(g => rating >= g[0])
  const [low, name, tint] = grades[Math.max(0, at)]
  const next = grades[at + 1]
  return {
    text: next ? `${name} · ${next[0] - rating} to ${next[1]}` : name,
    ratio: next ? (rating - low) / (next[0] - low) : 1,
    tint,
  }
}
const tabs = [
  ['overview', 'Stats'],
  ['rover', 'Rover'],
  ['times', 'Records'],
  ['history', 'Form'],
]
const tabTitle = (name, action, icon = '') =>
  `<button class="pilot-btn" data-act="${action}">${icon}${name}</button>`
const getLook = (host, state) => appearance(host, state).kit
export function portraitBlock(host, state) {
  const kit = getLook(host, state)
  const { row, who, self } = state
  return `<i class="stand" data-profile-portrait ${self || row?.mine ? 'data-self' : ''} data-seat-portrait="${row?.driver ?? ''}"
  data-stickers="${esc(who?.stickers ?? '')}" data-look='${esc(JSON.stringify(kit))}'></i>`
}
export function driverFrame(host, pack, state) {
  const { icon } = host
  const { row, who, self } = state
  const me = self || row?.mine || (state.tag && state.tag === pack.net?.me?.tag)
  const name = self ? host.profile().name : (row?.name ?? who?.name ?? 'Driver')
  const tag = state.tag
  const level = me ? levelOf(pack.profile.xp).level : (row?.level ?? who?.loadout?.level)
  const paint = host.paint[getLook(host, state).skin] ?? '#ebff00'
  return `<section class="driver-file ${self ? 'personal' : ''}" aria-label="Driver profile" style="--driver:${paint}">
 <header class="pilot-top">${self ? `<button data-act="home" class="return">${icon('back')} Home</button>` : '<h2>Driver profile</h2>'}
 ${self ? `<button class="pilot-btn pilot-inbox" data-act="inbox">Friends <span class="inbox-count" data-inbox hidden></span></button>` : ''}
 ${self ? (localPreview ? '<span class="mini-account">Offline</span>' : clientAccount ? `<button class="pilot-btn mini-account" data-act="mini-data">${platformName}</button>` : `<div id="keys">${tabTitle('Accounts', 'keys', icon('save'))}</div>`) : '<button data-act="card-close" class="pilot-close" aria-label="Close driver profile"><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="m5 5 14 14M5 19 19 5" stroke="currentColor" stroke-width="3" fill="none"/></svg></button>'}
 </header>
 <div class="pilot-show">
 <div class="pilot-machine" data-rover-cutout>${row?.loadout || who || self || row?.mine ? portraitBlock(host, state) : '<span class="pilot-loading" aria-hidden="true"></span>'}</div>
 <div class="pilot-id">
 ${self ? `<button data-act="avatar" aria-label="Edit avatar" class="avatar-edit">` : '<div class="avatar-edit">'}
  <i class="driver-badge">${avatar({ name, tag, mine: me, avatar: who?.avatar })}${level ? `<b class="lvl">${level}</b>` : ''}</i>
 ${self ? `<small>Change</small></button>` : '</div>'}
 <div class="pilot-name">${self ? `<label for="call-sign">Driver name ${icon('tune')}</label><input id="call-sign" aria-label="Driver name" value="${esc(name)}" maxlength="16" autocomplete="nickname" spellcheck="false" enterkeyhint="done">` : `<h2 data-driver-name>${esc(name)}</h2>`}
 <div class="pilot-meta"><button class="pilot-tag" data-act="copy-tag" ${tag ? '' : 'disabled'}>${tag ? '#' + esc(tag) + ' ' + icon('save') : 'On this device'}</button><span data-country-slot>${flagButton(self ? pack.net?.me : who, self)}</span></div></div>
 </div>
 <button class="pilot-inspect" data-act="inspect-rover" aria-label="Inspect rover in 3D"><svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 2 20 6.4v9.2L12 20 4 15.6V6.4zM4 6.4l8 4.3 8-4.3M12 10.7V20"/><path d="M2 17c0 4 5 5 11 5m-2-2 2 2-2 2"/></svg><span>Inspect</span> 3D</button>
 <div class="pilot-rating" aria-live="polite"></div>
 </div>
 <div class="pilot-details">
 <nav class="pilot-tabs" aria-label="Driver details">${tabs.map(([id, title]) => `<button data-act="pilot-tab:${id}" aria-pressed="${id === state.tab}">${title}</button>`).join('')}</nav>
 <div class="pilot-data scroll"></div>
 </div>
 <footer class="pilot-actions">
 ${self ? tabTitle('Achievements', 'achievements', icon('star')) : ''}
 ${row?.ghost ? tabTitle('Chase lap', 'chase-rival', icon('race')) + watchButton(row.ghost, row.name) : ''}
 ${row?.seat ? (row.away ? '' : tabTitle('Make host', 'crown:' + row.seat, icon('star'))) + tabTitle('Remove', 'kick:' + row.seat) : ''}
 ${!me && tag && pack.net?.state.features.friends ? '<button data-act="decline-request" class="pilot-btn" hidden>Decline</button><button data-act="friendship" class="pilot-btn" disabled>Add friend</button>' : ''}
 ${self ? tabTitle('World rank', 'tables', icon('cup')) : ''}
 </footer></section>`
}
function progress(text, ratio) {
  return `<small>${text}</small><div class="pilot-progress"><i style="width:${Math.min(100, Math.max(0, ratio * 100)).toFixed(2)}%"></i></div>`
}
// The chevrons represent the division. A starter gets a hollow outline
// until five verified placements have been completed.
function crest(who) {
  const tiers = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Master']
  const index = tiers.indexOf(who.division)
  return `<svg class="pilot-crest" viewBox="0 0 56 50" aria-hidden="true">
 <path d="M4 4H52L45 36L28 47L11 36Z" fill="#101419" stroke="currentColor" stroke-width="2.4"/>
 <path d="M9 9H47L41 33L28 42L15 33Z" opacity=".22" fill="currentColor"/>
 ${index >= 0 ? Array.from({ length: index + 1 }, (_, k) => `<path d="M17 ${24 + index * 2 - k * 5}l11 6 11-6" fill="none" stroke="currentColor" stroke-width="3"/>`).join('') : `<path d="M22 17c0-8 15-8 13 0-1 5-7 3-7 11m0 3v4" fill="none" stroke="currentColor" stroke-width="4"/>`}
 </svg>`
}
function ladder(who) {
  if (!who) return ''
  const n = who.rating ?? 1000
  const g = grade(n, who.rated ?? 0)
  return `<div style="--tone:${g.tint}"><strong>${crest(who)}${fmt(n)} <small>Elo</small></strong>${progress(g.text, g.ratio)}</div>
 <div class="pilot-world"><small>World</small><strong>${who.rank ? '#' + fmt(who.rank) : 'Unranked'}</strong></div>`
}
function summary(host, pack, state) {
  const { who: w, self } = state
  const p = pack.profile
  const title = n => host.list[n]?.name ?? 'Custom circuit'
  let out = ''
  if (self) {
    const { level, rest, need } = levelOf(p.xp)
    const stats = p.stats
    out += `<div class="xp-row">${progress('Level ' + level + ' · ' + fmt(p.xp) + ' XP' + (level < 60 ? ' · ' + fmt(need - rest) + ' to level ' + (level + 1) : ''), level === 60 ? 1 : rest / need)}</div>
   <h3>Career</h3>
   <dl class="stat-line">${stat('Races', fmt(stats.races))}${stat('Wins', fmt(stats.wins))}${stat('Win rate', percent(stats.wins, stats.races))}
   ${stat('Distance', (stats.metres / 1000).toFixed(1) + ' km')}${stat('Passes', fmt(stats.pass))}${stat('Big coins', fmt(nutsOf(p)))}</dl>`
    out += visitView(host, pack)
    const job = jobOf(p)
    out += `<button class="pilot-goal" data-act="wallet"><span><small>Next goal · ${fmt(job.count)} / ${fmt(job.goal)}</small>${esc(job.name)}</span>${money(job.pay, 'gain')}${host.icon('arrow')}</button>`
    const got = ACHIEVEMENTS.filter(a => p.stickers[a.id]).sort(
      (a, b) => p.stickers[b.id] - p.stickers[a.id],
    )
    if (got.length)
      out += `<div class="pilot-badges">${got
        .slice(0, 4)
        .map(
          a =>
            `<button title="${esc(a.name)}" aria-label="${esc(a.name)}" data-act="achievements">${decal(a, { circuits: host.list.length })}</button>`,
        )
        .join('')}</div>`
  }
  if (w) {
    const best = w.records?.[0]
    const rate = w.rated ? percent(w.rankedWins, w.rated) : '—'
    out += `<h3>Online career</h3>
  <dl class="stat-line">${stat('Races', fmt(w.races))}${stat('Wins', fmt(w.wins))}${stat('Podiums', fmt(w.podiums))}
   ${stat('Ranked', fmt(w.rated))}${stat('Peak Elo', fmt(w.peak))}${stat('Best streak', fmt(w.longest))}
   ${w.rated ? stat('Ranked wins', fmt(w.rankedWins)) + stat('Win rate', rate) + stat('Win streak', fmt(w.streak)) : ''}</dl>
   ${host.list[w.favourite] ? `<div class="pilot-circuit"><img alt="" src="${host.asset(host.shot(w.favourite))}"><div><small>Favourite circuit</small><strong>${esc(title(w.favourite))}</strong></div>${host.map(host.circuit(w.favourite), true)}</div>` : ''}
   ${best ? `<button data-act="pilot-tab:times" class="pilot-pair">Top result<b>#${best.rank} · ${esc(title(best.track))}</b></button>` : ''}
   ${w.total && w.rank ? `<div class="pilot-pair">World standings<b>#${fmt(w.rank)} of ${fmt(w.total)}</b></div>` : ''}
   <div class="pilot-pair">Member since<b>${new Date(w.since).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</b></div>`
  } else if (!self)
    out += `<p class="pilot-note">${state.busy ? 'Loading career…' : 'No public stats yet.'}</p>`
  return out
}
function kitView(host, pack, state) {
  const { kit, origin } = appearance(host, state)
  const title = pack.kindName(kit.kind) || 'Courier'
  const name = state.self && pack.garage.name !== title ? pack.garage.name : origin
  const published = !!state.who?.wrap
  const personal = state.self && pack.showcase
  const ready =
    personal && pack.showcase.authorized(state.tag) && !state.busy && !!state.who && !state.changing
  const images = personal && pack.showcase.custom()
  const privacy = personal
    ? `<div class="show-permission">
   <button data-act="wrap-sharing" role="switch" aria-checked="${published}" ${ready && (images || published) ? '' : 'disabled'}>
     <span>Custom wrap · Friends</span><b>${published ? 'On' : 'Off'}</b></button>
    <small aria-live="polite">${esc(state.changing ? 'Saving…' : state.message || (published ? 'Only mutual friends can see your wrap. Turn off to delete the shared copy.' : !ready ? 'Connect to manage picture sharing.' : images ? 'Share this wrap with mutual friends. They can save a screenshot. Your original files stay private.' : 'Game stickers are visible. Uploaded pictures stay private until you share.'))}</small>
    </div>`
    : ''
  return `<div class="show-title"><h3>${esc(name)} · ${esc(title)}</h3><button class="pilot-btn" data-act="inspect-rover">View 3D</button></div>${privacy}${equipment(host, kit)}
  ${state.self ? '<div class="pilot-pair">Modules owned <b>' + MODULES.filter(m => pack.profile.modules[m.id]).length + ' / ' + MODULES.length + '</b></div>' + tabTitle('Open garage', 'garage', host.icon('garage')) : ''}`
}

export function canOpenRecord(host, pack) {
  return !pack.net?.room && ['tables', 'player', 'circuit'].includes(host.screen())
}
function timesView(host, pack, state) {
  const mine = state.self || state.row?.mine || (state.tag && state.tag === pack.net?.me?.tag)
  const rows = [...(state.who?.records || [])]
  if (mine)
    for (const [id, time] of Object.entries(pack.profile.laps)) {
      const match = rows.findIndex(r => r.track === +id)
      const lap = { track: +id, time, kind: pack.profile.by[id]?.[0] }
      if (match === -1) rows.push(lap)
      else if (time + 0.0005 < rows[match].time) rows[match] = lap
    }
  if (!rows.length && state.busy) return '<p class="pilot-note">Loading records…</p>'
  if (!rows.length)
    return (
      '<p class="pilot-note">No laps on the board yet.</p>' +
      (state.self ? tabTitle('Time attack', 'circuits', host.icon('race')) : '')
    )
  const ready = canOpenRecord(host, pack)
  const results = rows.map(r => {
    const track = host.list[r.track]
    const name = track?.name || 'Custom circuit'
    const live = track && ready
    const title = live
      ? mine || !r.ghost
        ? 'Open ' + name
        : 'Chase ' + state.who.name + ' on ' + name
      : ''
    const local = pack.profile.laps[r.track]
    const gap = !mine && local ? local - r.time : null
    const compare =
      gap == null
        ? ''
        : Math.abs(gap) < 0.0005
          ? 'Tied with you'
          : Math.abs(gap).toFixed(3) + (gap > 0 ? ' s to beat' : ' s behind you')
    const model = pack.kindName(r.kind) || (r.rank ? 'Verified' : 'Local lap')
    const text = esc(compare || model)
    const tag = live ? 'button' : 'div'
    const go = live
      ? ` type="button" data-act="record-lap:${r.track}" aria-label="${esc(title)}, ${host.time(r.time)}"`
      : ''
    const play = live && r.ghost ? watchButton(r.ghost, name) : ''
    const result = `<${tag} class="pilot-result"${go}>
      ${track ? `<img class="result-road" loading="lazy" src="${host.asset(host.shot(r.track))}" alt="">` : ''}
      <b>${r.rank ? '#' + r.rank : '—'}</b>
      <div>${flag(r.country)}${esc(name)}<small>${text}</small></div>
      <strong>${host.time(r.time)}</strong>${live ? host.icon('arrow') : ''}
    </${tag}>`
    return play ? `<div class="rv-pilot-record">${result}${play}</div>` : result
  })
  const n = rows.filter(r => r.rank === 1).length
  return `<h3>${rows.length} ${rows.length === 1 ? 'circuit' : 'circuits'} · ${n} ${n === 1 ? 'world lead' : 'world leads'}</h3>
    ${ready && !mine && rows.some(r => r.ghost && host.list[r.track]) ? '<p class="record-hint">Pick a circuit to chase this driver’s ghost.</p>' : ''}${results.join('')}`
}
function formView(host, state) {
  const rows = state.who?.history || []
  if (!rows.length)
    return (
      '<p class="pilot-note">Finish an online race to see recent results and Elo changes here.</p>' +
      (state.self ? tabTitle('Online', 'online', host.icon('online')) : '')
    )
  const ranked = rows.filter(r => r.ranked).reverse()
  let chart = ''
  if (ranked.length) {
    const values = [ranked[0].before, ...ranked.map(r => r.after)]
    const min = Math.min(...values) - 5
    const span = Math.max(...values) + 5 - min
    const change = values.at(-1) - values[0]
    const xs = values.map((_, k) => 8 + (304 * k) / (values.length - 1))
    const ys = values.map(v => 79 - (68 * (v - min)) / span)
    const path = xs.map((x, k) => (k ? 'L' : 'M') + x.toFixed(2) + ' ' + ys[k].toFixed(2)).join(' ')
    chart = `<h3>Last ${ranked.length} ranked · ${delta(change)} Elo</h3>
    <div class="elo-line"><small>${fmt(values[0])}</small><b>${fmt(values.at(-1))}</b></div>
    <svg class="elo-history" viewBox="0 0 320 88" role="img" aria-label="Elo history ${values.join(', ')}">
    <path d="M7 13H313M7 45H313M7 77H313" stroke="#ffffff29" stroke-dasharray="3 4"/>
    <path d="${path} L312 86 H8 Z" fill="#d1ff0914"/>
    <path d="${path}" stroke="#e7ff12" stroke-width="2.5" fill="none" stroke-linejoin="round"/>
    ${values.map((v, k) => `<circle cx="${xs[k]}" cy="${ys[k]}" r="${k === values.length - 1 ? 4.9 : 3.7}" stroke="#0c1013" stroke-width="1.5" fill="${k && v < values[k - 1] ? '#ff977c' : '#dcff31'}"><title>${v} Elo</title></circle>`).join('')}
    </svg>`
  }
  return (
    chart +
    `<h3>Recent races</h3>${rows
      .map(
        r => `<div class="pilot-result">
   <b>${r.place ? r.place + '/' + r.grid : 'DNF'}</b>
   <div>${esc(host.list[r.track]?.name || 'Custom circuit')}<small>${r.ranked ? 'Ranked' : 'Room'} · ${new Date(r.made).toLocaleDateString('en-GB', { month: 'short', day: 'numeric' })}</small></div>
   <strong>${r.ranked ? delta(r.after - r.before) + ' Elo' : r.time ? host.time(r.time) : '—'}</strong></div>`,
      )
      .join('')}`
  )
}
export function refreshDriver(host, pack, state) {
  const root = state.root
  if (!root?.isConnected) return
  const { who: w } = state
  const field = s => root.querySelector(s)
  for (const b of root.querySelectorAll('[data-act=inspect-rover]'))
    b.disabled = !!(state.busy && !state.row?.loadout && !state.self)
  const slot = field('[data-country-slot]')
  if (slot) slot.innerHTML = flagButton(state.self ? pack.net?.me : w, state.self)
  const rank = field('.pilot-rating')
  rank.innerHTML =
    ladder(w ?? (state.self ? pack.net?.me : null)) ||
    `<small>${state.busy ? 'Loading stats…' : state.self ? 'Enter Ranked to earn Elo.' : 'No ranked results'}</small>`
  if (w && !state.self) {
    field('[data-driver-name]').textContent = w.name
    const badge = field('.driver-badge')
    if (badge && !badge.querySelector('.lvl') && Number.isInteger(w.loadout?.level))
      badge.insertAdjacentHTML('beforeend', `<b class="lvl">${w.loadout.level}</b>`)
    if (!field('.stand') || (!state.row?.driver && !field('.stand[data-final]'))) {
      field('.pilot-machine').innerHTML = portraitBlock(host, state)
      field('.stand').dataset.final = ''
    }
    root.style.setProperty('--driver', host.paint[getLook(host, state).skin] || '#ebff00')
  }
  if (state.self) countInbox(host, pack)
  const action = field('[data-act=friendship]')
  if (action) {
    const type = state.friend || 'none'
    action.disabled = !w || !!state.sending
    action.textContent = state.confirmRemove
      ? 'Confirm removal'
      : (actionsOf[type] || actionsOf.none)[1]
    action.classList.toggle('quiet-action', type === 'outgoing' || type === 'friends')
    const decline = field('[data-act=decline-request]')
    decline.hidden = type !== 'incoming'
    decline.disabled = !!state.sending
  }
  for (const tab of root.querySelectorAll('.pilot-tabs button'))
    tab.setAttribute('aria-pressed', tab.dataset.act === 'pilot-tab:' + state.tab)
  const panel = field('.pilot-data')
  const visitsOpen = panel.querySelector('.daily-visit')?.open
  const top = state.view === state.tab ? panel.scrollTop : 0
  state.view = state.tab
  panel.innerHTML =
    state.tab === 'rover'
      ? kitView(host, pack, state)
      : state.tab === 'times'
        ? timesView(host, pack, state)
        : state.tab === 'history'
          ? formView(host, state)
          : summary(host, pack, state)
  if (visitsOpen) panel.querySelector('.daily-visit')?.setAttribute('open', '')
  panel.scrollTop = top
}
