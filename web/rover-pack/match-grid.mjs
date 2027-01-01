import { avatar } from './avatar.mjs'
import { KIND_NAME, carSpec } from './match-cars.mjs'
import { esc } from './hud.mjs'
import { SETUPS, setupBy } from './match-rules.mjs'
import { tire } from './upgrades.mjs'
import { delta, groups } from './match-controls.mjs'

const button = (action, text, go = false) =>
  '<button class="' +
  (go ? 'mp-go' : 'mp-secondary') +
  '" data-act="' +
  action +
  '" ' +
  (go ? 'data-first' : '') +
  '>' +
  text +
  '</button>'

export function league(driver, rating = driver?.rating) {
  const label =
    driver?.division ||
    (Number.isInteger(driver?.rated)
      ? 'Placement ' + Math.min(5, driver.rated) + '/5'
      : 'Placement')
  return Number.isFinite(rating)
    ? Math.round(rating).toLocaleString('en-US') + ' Elo · ' + esc(label)
    : ''
}

function searching(host, room, clock) {
  const { match, ranked } = room
  const me = room.players[room.me]
  return `<main class="mp-stage mp-search" data-room="${esc(room.code)}">
 <header><div><small>${ranked ? 'Ranked matchmaking' : 'Quick Play · Unranked'}</small><h1>Finding a rival</h1></div><time data-queue>${clock}</time></header>
 <section class="mp-board scroll"><div class="mp-intro">
   <img src="${host.asset('pack/online.jpg')}" alt="">
   <div class="mp-pair"><i>${avatar({ ...me, mine: true })}</i><span></span><i aria-hidden="true">?</i></div>
   <div class="mp-intro-text"><strong>${esc(me?.name || 'You')}</strong>${ranked ? `<span data-queue-elo>${league(me, match.rating)}</span>` : ''}<p>${ranked ? '2–6 drivers · Your rover · No bots' : room.fill ? 'Starts with 2 drivers · Bots fill to 6' : '2–6 drivers · No bots'}</p></div>
 </div>
 <div class="mp-info">
   <h2>Search range</h2><strong data-range></strong><p data-expand></p>
   <div class="mp-rule"><b data-ping></b><small data-cap></small></div>
   <div class="mp-rule"><b>${esc(groups(match.options.zones))}</b><small>Course drawn when a rival joins</small></div>
   <p class="mp-note">${ranked ? 'Only Elo and ping are compared. Warm up while you wait. Your queue spot stays yours.' : 'Your own rover · No Elo changes. We’ll keep looking until someone joins.'}</p>
 </div></section>
 <footer>${button('leave-net', 'Cancel')}${button('match-filters', host.icon('tune') + ' Filters')}${ranked ? button('warm-up', 'Warm up ' + host.icon('race'), true) : ''}</footer>
 </main>`
}

function setup(host, detail, ready, me, garage) {
  const { brief, setup, vehicle } = detail
  const frame = setupBy(setup.frame)
  const key = (type, id, text, active, recommended, loan) =>
    `<button data-act="${type}:${id}" aria-pressed="${active}" ${ready ? 'disabled' : ''}><span>${esc(text)}${loan ? '<small>Loan · 1 race</small>' : ''}</span>${recommended ? '<i aria-label="Recommended">★</i>' : ''}</button>`
  const options = (type, list) =>
    '<div class="mp-choices">' + list.map(values => key(type, ...values)).join('') + '</div>'
  const chosen = tire(setup.tire)
  const vehicleInfo = garage?.of(vehicle)
  const model = KIND_NAME(me.loadout.kind)
  const name = vehicleInfo && garage.current === vehicle ? garage.name : model
  const rubber =
    brief.tires.length > 4
      ? [...new Set([brief.tires[0], setup.tire, me.loadout.build.tire, ...brief.tires])]
      : brief.tires
  return `<section class="mp-setup">
 <button data-act="grid-rover" class="mp-car" ${ready ? 'disabled' : ''}>
   <i class="stand" data-self data-look='${esc(JSON.stringify(me.loadout))}'><img src="${host.asset('pack/rover-' + me.loadout.kind + '.webp')}" alt=""></i>
   <span><b>${esc(name)}</b><small>${esc(carSpec(me.loadout.build))}</small></span>
   <strong>${ready ? 'Your rover' : 'Garage'} ${ready ? '' : host.icon('arrow')}</strong>
 </button>
 <h3>Chassis <small>★ Suggested</small></h3>
 ${options(
   'race-chassis',
   SETUPS.map(s => [s.id, s.title, s.id === setup.frame, s.id === brief.frame]),
 )}
 <p class="mp-effect">${esc(frame.hint)}</p>
 <h3>Tires ${brief.loan === setup.tire ? '<small>Free for this race</small>' : ''}</h3>
 ${options(
   'race-rubber',
   rubber.map(id => [
     id,
     tire(id).name,
     id === setup.tire,
     id === brief.tires[0],
     id === brief.loan,
   ]),
 )}
 <p class="mp-effect">${esc(chosen.text)}</p>
 </section>`
}
function impact({ first, last, half, full, count }) {
  const repeat = count - half - full
  const estimate = repeat === count ? 'No Elo change' : `1st ${delta(first)} · Last ${delta(last)}`
  const terms =
    repeat === count
      ? '15 min repeat limit'
      : half === count
        ? 'Rematch · ½ Elo'
        : half || repeat
          ? 'Reduced Elo · ' +
            [half ? half + ' half' : null, repeat ? repeat + ' zero' : null]
              .filter(Boolean)
              .join(', ')
          : 'Elo · Min 25 m'
  return `<button class="mp-impact" data-act="elo-guide" aria-label="${terms}. ${estimate}. How Elo works"><span><small>${terms}</small><strong>${estimate}</strong></span><b>?</b></button>`
}
export function queueView(host, room, { track, photo, shape, garage }, clock) {
  if (room.searching) return searching(host, room, clock)
  const { ranked, match, confirming } = room
  const players = room.players.filter(p => !p.away && !p.bot)
  const ready = room.players[room.me]?.ready
  const accepted = players.filter(p => p.ready).length
  const bots = room.fill ? Math.max(0, 6 - players.length) : 0
  const title = room.waitingForGrid
    ? 'Waiting for a free grid'
    : confirming
      ? ready
        ? 'You’re ready'
        : 'Set up your rover'
      : ranked
        ? 'Grid locked'
        : 'Match found'
  const brief = match.brief
  const info = brief ? brief.surface + ' · ' + brief.forecast : 'No Elo changes'
  const drive = players
    .map(
      p =>
        `<li class="${p.ready ? 'is-ready' : ''}">${avatar(p)}<div><b>${esc(p.name)}</b><small>${esc(KIND_NAME(p.loadout.kind))}${ranked ? '' : ' · ' + (p.ping ?? '—') + ' ms'}</small>${ranked ? `<small data-queue-elo>${league(p)}</small>` : ''}</div>${ranked && p.ready ? host.icon('check') : ''}</li>`,
    )
    .join('')
  const pending = confirming ? (ready ? 'Edit setup' : 'Ready') : ''
  return `<main class="mp-stage ${!ranked ? 'mp-casual' : ''}" data-room="${esc(room.code)}">
 <header><div><small>${ranked ? 'Ranked matchmaking' : 'Quick Play · Unranked'}</small><h1 role="status">${title}</h1></div>
 ${room.waitingForGrid ? '' : `<time><small>${confirming ? 'Confirm in' : 'Start in'}</small><b id="wait">${Math.ceil(room.wait)}</b>s</time>`}</header>
 <section class="mp-board scroll">
 <div class="mp-event">
   <div class="mp-course">${photo(room.track)}${shape(room.track)}
    <div><small>${room.laps} lap${room.laps === 1 ? '' : 's'}${brief ? ' · ' + brief.metres + ' m' : ''}</small><h2>${esc(track?.name || 'Circuit')}</h2></div>
   </div>
   <p class="mp-weather">${esc(info)}</p>
   <div class="mp-field"><h3>${players.length} drivers${ranked ? ' · ' + accepted + ' ready' : bots ? ' + ' + bots + ' bots' : ' · No bots'}</h3><ul>${drive}</ul>${ranked ? '' : '<p class="mp-note">Your rover · No Elo changes</p>'}</div>
 </div>
 ${ranked ? setup(host, match, !confirming || ready, room.players[room.me], garage) : ''}
 </section>
 <footer>${button('leave-net', 'Cancel')}${confirming ? impact(match.projection) : '<span class="mp-confirm-note">' + (room.waitingForGrid ? 'Your place is saved' : 'Preparing the start') + '</span>'}${confirming ? button('accept-race', pending + (ready ? '' : ' ' + host.icon('check')), !ready) : ''}</footer>
 </main>`
}
