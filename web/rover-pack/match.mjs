// The menu can tell people apart from bots and a search from a running race.
// Counts come from the server. An unlisted room has no representation here.
import { esc } from './hud.mjs'

const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's')
export function statusLine(link, people, activity) {
  if (link === 'off') return 'No connection'
  if (link !== 'on') return 'Play with friends'
  if (activity?.looking) return activity.looking + ' searching'
  if (activity?.open) return plural(activity.open, 'public room')
  if (people > 1) return people + ' online'
  return 'Play with friends'
}

export function liveNumbers(activity, total) {
  if (!activity) return total > 0 ? total + ' online' : 'Connected'
  if (activity.online === 1) return 'Just you online'
  return [
    activity.online + ' online',
    activity.looking ? activity.looking + ' searching' : 'No searches',
    activity.racing ? activity.racing + ' racing' : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

export function lounge(host, pack, top, state) {
  const { link, first, reload, pictures, mine, choice, rooms, activity, people, human } = state
  const on = link === 'on'
  const off = link === 'off'
  const circuit = mine?.last && choice ? mine : null
  const alt = on ? 'Race bots' : 'Solo race'
  const bot = `<button class="match-bots ${on ? 'tab' : 'action'}" data-act="race-offline">${alt}${host.icon('arrow')}</button>`
  const create = (
    title,
    hint,
    listed,
  ) => `<button data-act="create${listed ? ':public' : ''}" ${on ? '' : 'disabled'}>
    ${host.icon(listed ? 'online' : 'lock')}<b>${title}</b><small>${hint}</small></button>`
  const join = `<div class="friends-row">
    <input id="ticket" maxlength="5" placeholder="Room code" aria-label="Room code" autocomplete="off" autocorrect="off" enterkeyhint="go" autocapitalize="characters" spellcheck="false">
    <button class="tab" data-act="join" ${on ? '' : 'disabled'}>Join ${host.icon('arrow')}</button>
  </div>`
  const heading = off ? 'Offline' : on ? 'Online' : 'Connecting…'
  const detail = human
    ? 'Starts with 2 drivers · Bots fill to 6'
    : 'Starts with bots if no one joins'
  const status = off ? 'No connection. You can still race bots.' : 'Checking the race server…'
  const note = first ? 'Classic server · Standard rovers only' : ''
  return (
    top +
    `<main class="match-hub scroll" data-link="${link}">
    <section class="find-race">
      <div class="match-head"><h1 class="title">${heading}</h1>
        ${on ? `<span role="status" data-activity>${liveNumbers(activity, people)}</span>` : ''}
      </div>
      ${
        on
          ? `<button class="door acid" data-act="find" data-first>
          <b>Quick match</b><small>${detail}</small>${host.icon('arrow')}
        </button>
        ${
          choice
            ? `<div class="select-race">
          <button data-act="find-pick">${host.icon('race')}<span>${esc(circuit?.name || 'Any circuit')}</span><b>Change</b></button>
          ${circuit ? '<button data-act="find-any" aria-label="Clear circuit choice">×</button>' : ''}
        </div>`
            : ''
        }
        ${note ? `<p class="match-note">${note}</p>` : ''}
        ${reload ? '<button class="tab" data-act="new-version">Reload for the new version</button>' : ''}
        `
          : `<section class="match-fallback"><p role="status">${status}</p>
          <div>${bot}${off ? '<button class="tab" data-act="try-online">Retry</button>' : ''}</div>
        </section>`
      }
      <h2 class="subhead">Join by code</h2>${join}
      <input type="hidden" id="call-sign" value="${esc(host.profile().name)}">
      ${
        on
          ? `<h2 class="subhead">Create room</h2>
      <div class="host-choices">
        ${create('Private', 'Invite only', false)}
        ${rooms ? create('Public', 'Open to all', true) : ''}
      </div>
      ${pictures ? `<label class="share"><input type="checkbox" data-option="share" ${pack.sharing?.() ? 'checked' : ''}>Share my custom images in rooms</label>` : ''}`
          : ''
      }
    </section>
    ${
      on
        ? `<section class="public-games">
      ${
        rooms
          ? `<div class="open-head"><h2 class="subhead">Public rooms</h2>
        <button data-act="refresh-rooms" aria-label="Refresh rooms">${host.icon('rematch')}</button></div>
        <div id="open-rooms"><p class="match-note">Checking rooms…</p></div>`
          : ''
      }
      <div class="solo-shortcut"><span>Prefer bots?</span>${bot}</div>
    </section>`
        : ''
    }
  </main>`
  )
}

const rules = { endless: 'Endless turbo', nobrake: 'No brakes', survival: 'Survival' }
export function publicRooms(host, rows, about) {
  if (!rows) return '<p class="match-note">Room list unavailable. Try refreshing.</p>'
  if (!rows.length)
    return '<p class="match-note empty-list">No public rooms yet. Create one or try a quick match.</p>'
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
        <small>${esc(detail)}</small><span>${r.racing ? 'Racing · ' : ''}${plural(n, 'spot')} left</span>
        <b>${text} ${host.icon('arrow')}</b>
      </button>`
    })
    .join('')
}

export function match(host, room, { track, photo, shape, slot, filtered }) {
  const live = room.players.filter(p => !p.away && !p.bot)
  const wait = room.searching
  const missing = Math.max(0, 6 - live.length)
  const words = wait
    ? 'Starts when another driver joins.'
    : [plural(live.length, 'driver'), missing && plural(missing, 'bot')].filter(Boolean).join(' + ')
  const choices = wait
    ? `${filtered ? '<button class="tab" data-act="find-any">Any circuit</button>' : ''}
    <button class="action" data-act="race-offline">Race bots ${host.icon('arrow')}</button>`
    : '<span class="race-ready">Get ready ' + host.icon('race') + '</span>'
  const seats = Array.from({ length: wait ? 2 : 6 }, (_, i) =>
    live[i]
      ? slot({ ...live[i], host: false }, i, live.indexOf(room.players[room.me]))
      : `<li class="slot free${wait ? '' : ' reserved'}"><b>${wait ? 'Searching…' : host.icon('pad') + ' Bot'}</b></li>`,
  ).join('')
  return `<main class="match-screen">
    <section class="match-banner">
      <div class="match-title"><h2 class="subhead">Quick match</h2>
        <h1 class="title" role="status">${wait ? 'Finding a rival' : 'Start in <span id="wait">' + Math.ceil(room.wait || 0) + '</span>'}</h1>
        <p>${words}</p></div>
      <div class="tile here">${photo(room.track)}${shape(room.track)}<b>${esc(track?.name || 'Circuit')}</b><span>${plural(room.laps, 'lap')}</span></div>
    </section>
    <ol class="match-drivers${wait ? ' seeking' : ''}">${seats}</ol>
    <footer><button class="tab" data-act="leave-net">Cancel</button>${choices}</footer>
  </main>`
}
