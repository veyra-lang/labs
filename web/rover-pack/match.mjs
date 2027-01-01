// All online entry points share a single live hub. Never switch the actions
// beneath a finger as players arrive. Only their emphasis and labels change.
import { avatar } from './avatar.mjs'
import { esc } from './hud.mjs'
import { summaryOf } from './match-controls.mjs'
import { queueView } from './match-grid.mjs'

const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's')
export function statusLine(link, people, activity) {
  if (link === 'off') return 'No connection'
  if (link !== 'on') return 'Play with friends'
  const waiting =
    activity?.casual !== undefined
      ? activity.queued + activity.casual
      : (activity?.queued ?? activity?.looking)
  if (waiting) return waiting + ' searching'
  if (activity?.open) return plural(activity.open, 'public room')
  if (people > 1) return people + ' online'
  return 'Play with friends'
}

export function liveNumbers(activity, total) {
  if (!activity) return total > 0 ? total + ' online' : 'Connected'
  return activity.online + ' online' + (activity.racing ? ' · ' + activity.racing + ' racing' : '')
}

export function raceState(link, people, activity, ranked, first) {
  const on = link === 'on'
  const off = link === 'off'
  const waiting = ranked ? activity?.queued : activity?.looking
  return {
    hot: on,
    online: on ? liveNumbers(activity, people) : off ? 'No connection' : 'Connecting…',
    sub: off ? 'Reconnect to race others. Solo Race is on Home.' : 'Checking the race server…',
    action: ranked ? 'Join ranked' : 'Quick Play',
    hint: first
      ? 'Classic rules'
      : waiting
        ? waiting + ' searching'
        : ranked
          ? 'Find a rival'
          : 'Find drivers',
  }
}

export function lounge(host, pack, state) {
  const {
    link,
    first,
    reload,
    pictures,
    mine,
    choice,
    rooms,
    activity,
    people,
    human,
    ranked,
    me,
    filters,
    invite,
  } = state
  const on = link === 'on',
    off = link === 'off'
  const view = raceState(link, people, activity, ranked, first)
  const circuit = mine?.last && choice && !ranked ? mine : null
  const { icon } = host
  const launch = (
    act,
    title,
    sub,
    art = 'arrow',
    primary = false,
  ) => `<button data-act="${act}" class="race-key" ${primary ? 'data-first' : ''}>
    <b>${title}</b>${sub ? '<small>' + sub + '</small>' : ''}${art ? icon(art) : ''}</button>`
  const hostKey = (
    listed,
    title,
    text,
  ) => `<button class="host-key" data-act="create${listed ? ':public' : ''}" aria-label="Create ${title.toLowerCase()} room. ${text}">
    ${icon(listed ? 'online' : 'lock')}<b>${title}</b><small>${text}</small></button>`
  const title = on ? (ranked ? 'Ranked matchmaking' : 'Quick Play') : off ? 'Offline' : 'Connecting'
  const terms = on
    ? ranked
      ? filters
        ? 'Your rover · 2–3 laps · No bots'
        : '2–6 drivers · Equal rovers · No bots'
      : human
        ? 'Unranked · 2+ drivers · Bots fill to 6'
        : 'Classic rules · Bots fill empty places'
    : view.sub
  const code = `<div class="entry-code">
    <div class="friends-row">
      <input id="ticket" type="text" maxlength="5" placeholder="Enter room code" aria-label="Five-character room code" aria-describedby="ticket-help" autocomplete="off" autocorrect="off" enterkeyhint="go" autocapitalize="characters" spellcheck="false">
      <button data-act="join" disabled>Join ${icon('arrow')}</button>
    </div>
    <p id="ticket-help" role="status" hidden></p></div>`
  const ranking = me?.division
    ? me.division + ' · '
    : Number.isInteger(me?.rated)
      ? 'Placement ' + Math.min(5, me.rated) + '/5 · '
      : ''
  return `<main class="match-hub scroll" data-link="${link}" data-hot="${view.hot}" data-invited="${!!invite}">
    <header class="hub-top">
      <button data-act="home" aria-label="Back to home">${icon('back')}<span>Online</span></button>
      <span class="live-count" data-activity role="status">${view.online}</span>
    </header>
    <section class="find-race">
      <div class="hub-picture">
        <img src="${host.asset('pack/online.jpg')}" alt="" fetchpriority="high">
        <div class="race-caption">
        ${ranked ? `<button data-act="tables" class="rating-link" aria-label="World rankings, ${me?.rating ?? 1000} Elo">${icon('cup')}<span data-elo>${esc(ranking)}${(me?.rating ?? 1000).toLocaleString('en-US')} Elo</span> · World ${icon('arrow')}</button>` : ''}
        <h1>${title}</h1><p>${terms}</p>
        </div>
      </div>
      <div class="quick-keys">
      ${
        on
          ? launch('find', view.action, view.hint, 'arrow', view.hot && !invite)
          : off
            ? launch('try-online', 'Reconnect', '', 'rematch')
            : ''
      }
      ${on && ranked ? launch('quick-play', 'Quick Play', filters ? 'Unranked' + (activity?.casual ? ' · ' + activity.casual + ' waiting' : '') : 'No Elo', 'arrow') : ''}
      </div>
      ${
        on && choice && !ranked
          ? `<div class="select-race"><button data-act="find-pick">${icon('race')}<span>${esc(circuit?.name || 'Any circuit')}</span>${icon('tune')}</button>
        ${circuit ? '<button data-act="find-any" aria-label="Clear circuit choice">×</button>' : ''}</div>`
          : ''
      }
      ${on && filters ? `<button class="mp-filter-link" data-act="match-filters">${icon('tune')}<b>Filters</b><span>${esc(summaryOf(filters))}</span>${icon('arrow')}</button>` : ''}
      ${reload ? '<button class="tab" data-act="new-version">Reload for the new version</button>' : ''}
    </section>
    <section class="public-games">
      <div class="open-head"><h2>${invite ? 'Room invitation' : 'Rooms'}</h2>
        ${on && rooms ? `<button data-act="refresh-rooms" aria-label="Refresh public rooms"><span data-open>Checking…</span>${icon('rematch')}</button>` : ''}
      </div>
      <input type="hidden" id="call-sign" value="${esc(host.profile().name)}">
      ${invite ? code : ''}
      ${on ? `<div class="host-choices">${hostKey(false, 'Private', 'Invite friends')}${rooms ? hostKey(true, 'Public', 'Open to all') : ''}</div>` : ''}
      ${invite ? '' : code}
      ${pictures && on ? `<label class="share"><input type="checkbox" data-option="share" ${pack.sharing?.() ? 'checked' : ''}>Share my uploaded images in rooms</label>` : ''}
      ${on && rooms ? '<div id="open-rooms"></div>' : ''}
      <div class="hub-friends"></div>
    </section>
  </main>`
}

const rules = { endless: 'Endless turbo', nobrake: 'No brakes', survival: 'Survival' }
export function publicRooms(host, rows, about) {
  if (!rows) return '<p class="connect-hint">Rooms unavailable</p>'
  return [...rows]
    .sort((a, b) => Number(a.racing) - Number(b.racing) || b.people - a.people)
    .map(r => {
      const t = about(r.track)
      const n = Math.max(0, r.seats - r.people)
      const detail = [r.host.name, plural(r.laps, 'lap'), rules[r.rule]].filter(Boolean).join(' · ')
      const text = r.racing ? 'Join next' : 'Join'
      const image = host.list[r.track]
        ? `<img alt="" loading="lazy" src="${host.asset(host.shot(r.track))}">`
        : ''
      return `<button class="listed-room" data-act="join-room:${esc(r.code)}">
       ${image}<strong>${esc(t?.name || 'Custom circuit')}</strong>
       <small>${avatar(r.host)}${esc(detail)}</small><span>${r.racing ? 'Racing · ' : ''}${plural(n, 'spot')} left</span>
       <b>${text} ${host.icon('arrow')}</b></button>`
    })
    .join('')
}

export function queueTime(ms) {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}

export function match(host, room, { track, photo, shape, slot, filtered, garage }) {
  if (room.match)
    return queueView(host, room, { track, photo, shape, garage }, queueTime(room.queued ?? 0))
  const live = room.players.filter(p => !p.away && !p.bot)
  const wait = room.searching
  const missing = room.ranked ? 0 : Math.max(0, 6 - live.length)
  const checking = room.confirming
  const me = room.players[room.me]
  const accepted = live.filter(p => p.ready).length
  const words = wait
    ? room.ranked
      ? `${live.length} / 6 drivers · Starts with 2`
      : 'Starts when another driver joins.'
    : checking
      ? accepted +
        ' / ' +
        live.length +
        ' ready · ' +
        (room.impact === 0
          ? 'Repeat rivals · No Elo'
          : room.impact === 0.5
            ? 'Repeat rivals · Half Elo'
            : 'Equal rovers')
      : [plural(live.length, 'driver'), missing && plural(missing, 'bot')]
          .filter(Boolean)
          .join(' + ')
  const choices = checking
    ? `<button class="action" data-act="accept-race" ${me?.ready ? 'disabled' : 'data-first'}>${me?.ready ? 'Ready' : 'Accept race'} ${host.icon('check')}</button>`
    : wait
      ? room.ranked
        ? `<button class="action" data-first data-act="warm-up">Warm up ${host.icon('race')}</button>`
        : filtered
          ? '<button class="tab" data-act="find-any">Any circuit</button>'
          : ''
      : '<span class="race-ready">Get ready ' + host.icon('race') + '</span>'
  const seats = Array.from(
    { length: room.ranked && !checking && !wait ? live.length : 6 },
    (_, i) => {
      const p = live[i]
      if (!p)
        return wait || checking
          ? `<li class="slot free" aria-label="Open place ${i + 1}"><b>${String(i + 1).padStart(2, '0')}</b></li>`
          : `<li class="slot free reserved"><b>${host.icon('pad')} Bot</b></li>`
      return slot({ ...p, ranked: room.ranked, host: false, checking }, i, live.indexOf(me))
    },
  ).join('')
  const clock = `<span id="wait">${Math.ceil(room.wait || 0)}</span>`
  const headline = room.waitingForGrid
    ? 'Waiting for a free grid'
    : wait
      ? 'Finding drivers'
      : checking
        ? 'Match found · ' + clock
        : 'Start in ' + clock
  return `<main class="match-screen ${room.ranked ? 'ranked' : ''}">
    <section class="match-banner">
      <div class="match-title"><h2 class="subhead">${room.ranked ? 'Ranked matchmaking' : 'Quick Play'}${wait ? ` · <time data-queue>${queueTime(room.queued ?? 0)}</time>` : ''}</h2>
        <h1 class="title" role="status">${headline}</h1>
        <p>${words}</p></div>
      <div class="tile here">${photo(room.track)}${shape(room.track)}<b>${esc(track?.name || 'Circuit')}</b><span>${plural(room.laps, 'lap')}</span></div>
    </section>
    <ol class="match-drivers ${wait ? 'seeking' : ''}" data-count="${live.length}">${seats}</ol>
    <footer><button class="tab" data-act="leave-net">Cancel</button>${choices}</footer>
  </main>`
}
