import {
  AREAS,
  ALL,
  options,
  PRIORITIES,
  PRIORITY,
  limits,
  PING_LIMIT,
  WIDEN,
} from './match-rules.mjs'
import { esc } from './hud.mjs'
import { KIND_NAME, carSpec } from './match-cars.mjs'
import { rankedReturn } from './ranked-return.mjs'
const areaNames = zones => AREAS.filter(x => x.bit & zones).map(x => x.title)
export function groups(mask) {
  const names = areaNames(mask)
  return mask === ALL
    ? 'All groups'
    : names.length < 3
      ? names.join(' + ')
      : names.length + ' groups'
}
export const summaryOf = p =>
  [groups(p.zones), PRIORITY(p.priority).title, p.lowPing ? '≤ ' + PING_LIMIT + ' ms' : null]
    .filter(Boolean)
    .join(' · ')
export const delta = n => (n === 0 ? '±0' : n > 0 ? '+' + n : '−' + Math.abs(n))

function sheet(host, title, body, buttons) {
  const dialog = document.createElement('dialog')
  dialog.className = 'match-options'
  dialog.setAttribute('aria-label', title)
  dialog.innerHTML =
    '<header><h2>' +
    title +
    '</h2><button data-dismiss aria-label="Close">×</button></header><section class="scroll">' +
    body +
    '</section><footer>' +
    buttons +
    '</footer>'
  const close = () => {
    dialog.close()
    dialog.remove()
  }
  dialog.onclose = () => dialog.remove()
  dialog.oncancel = e => {
    e.preventDefault()
    close()
  }
  dialog.onclick = e => {
    e.stopPropagation()
    if (e.target.closest('[data-dismiss]')) close()
  }
  host.ui.append(dialog)
  dialog.showModal()
  return dialog
}

const reasons = {
  repeat: 'Repeat limit · 15 min',
  short: 'Drive 25 m to qualify',
  alone: 'No rival drove 25 m',
  noFinish: 'Nobody finished',
  noContest: 'No qualifying rival',
}
export const noRating = (why, reason) =>
  reasons[reason] ?? (why === 'repeat' ? reasons.repeat : reasons.noContest)
function eloGuide(host, r) {
  const row = (key, value) =>
    '<div class="explain-line"><span>' +
    esc(key) +
    '</span><strong>' +
    esc(String(value)) +
    '</strong></div>'
  const a = r?.elo
  const unchanged = r?.noElo
  const details = a
    ? '<h3>' +
      r.before +
      ' → ' +
      r.after +
      ' Elo · ' +
      delta(r.after - r.before) +
      '</h3>' +
      row('Active comparisons', a.active + ' / ' + a.opponents) +
      row('Beaten in active pairs', a.beaten) +
      row('Half-weight pairs', a.half) +
      row('Weighted score', a.score) +
      row('Expected score', a.expected.toFixed(2)) +
      row('K factor', a.k) +
      '<p>Change = K × (score − expected) ÷ ' +
      a.opponents +
      '. Ratings are rounded for display.</p>'
    : unchanged
      ? '<h3>Elo unchanged</h3><p>' +
        noRating(unchanged, r.reason) +
        '. Each pair needs two active drivers and at least one finisher.' +
        '</p>'
      : ''
  sheet(
    host,
    'How Elo works',
    details +
      '<h3>Finish ahead</h3><p>Each opponent is one comparison. You score 1 for beating them, ½ for a tie and 0 for losing. Beating a stronger driver earns more. The change is averaged over all opponents.</p>' +
      '<h3>Fair races</h3><p>You race your own rover with installed upgrades. Only Elo and ping count for matching. Your first 5 results set your division. The estimates assume everyone competes. K is 56 for the first 10 rated races, then 32. The minimum rating is 100.</p>' +
      '<p>Each driver must finish or drive 25 m. A qualifying retirement counts as a loss against finishers. Two retirements do not trade points.</p>' +
      '<p>Lose connection? Your rover brakes. Return before the race ends. Leaving after Go or failing to return locks Ranked for 3 minutes. Server cancellations cost no Elo or time.</p>' +
      '<p>Per pair in 15 minutes, the first 3 results count fully, the next 2 at half weight, later ones at zero. Quick Play and hosted rooms never change Elo.</p>',
    '<button class="mp-go" data-dismiss>Got it</button>',
  )
}

export function matchControls(host, pack) {
  const { acts, net, profile } = pack
  const read = () => options(profile.seen.match)
  pack.searchOptions = read
  rankedReturn(host, pack)
  acts['elo-guide'] = () => eloGuide(host, host.race()?.rating)
  acts['match-filters'] = () => {
    const room = net.room
    if (room && (!room.match || !room.searching)) return
    let p = read()
    const button = (key, value, text) =>
      '<button data-' + key + '="' + value + '" aria-pressed="false">' + text + '</button>'
    const d = sheet(
      host,
      'Match filters',
      '<h3>Circuit groups</h3><div class="mp-areas">' +
        AREAS.map(x => button('zone', x.bit, x.title)).join('') +
        '</div>' +
        '<small>Pick at least one. Ranked excludes long endurance courses.</small>' +
        '<h3>Skill range</h3><div class="mp-tiers">' +
        PRIORITIES.map(x => button('tier', x.id, x.title)).join('') +
        '</div><p data-bounds></p>' +
        '<button class="mp-toggle" role="switch" data-flag="lowPing"><span>Low ping only<small>Everyone at ' +
        PING_LIMIT +
        ' ms or less to the server.</small></span><b></b></button>' +
        '<button class="mp-toggle" role="switch" data-flag="fill"><span>Quick Play bots<small>Fill to 6 only after two drivers join. Ranked is always human.</small></span><b></b></button>',
      '<button data-default>Reset</button><button class="mp-go" data-apply>' +
        (room ? 'Apply & rejoin' : 'Apply filters') +
        '</button>',
    )
    const draw = () => {
      for (const b of d.querySelectorAll('[data-zone]'))
        b.setAttribute('aria-pressed', String(!!(p.zones & Number(b.dataset.zone))))
      for (const b of d.querySelectorAll('[data-tier]'))
        b.setAttribute('aria-pressed', String(p.priority === b.dataset.tier))
      for (const b of d.querySelectorAll('[data-flag]')) {
        const on = p[b.dataset.flag]
        b.setAttribute('aria-checked', String(on))
        b.querySelector('b').textContent = on ? 'On' : 'Off'
      }
      const v = PRIORITY(p.priority)
      d.querySelector('[data-bounds]').textContent =
        'Starts at ±' +
        v.start +
        ' Elo. Expands by ' +
        v.step +
        ' every ' +
        WIDEN / 1000 +
        ' s up to ±' +
        v.max +
        '. Both drivers must fit.'
    }
    d.addEventListener('click', e => {
      const b = e.target.closest('button')
      if (!b) return
      const { zone, tier, flag } = b.dataset
      if (zone) p.zones = p.zones ^ Number(zone) || p.zones
      if (tier) p.priority = tier
      if (flag) p[flag] = !p[flag]
      if (b.hasAttribute('data-default')) p = options()
      if (b.hasAttribute('data-apply')) {
        profile.seen.match = options(p)
        pack.save()
        d.close()
        if (!room) pack.lounge('refresh')
        else if (net.room?.code === room.code && net.room.searching)
          host.net()?.refine(options(p, room.ranked))
        return
      }
      draw()
    })
    draw()
  }
  acts['grid-rover'] = () => {
    const { garage } = pack,
      room = net.room
    if (!room?.confirming || room.players[room.me]?.ready || garage.switching) return
    const tiles = garage.list
      .map(v => {
        const g = garage.of(v.id)
        const current = room.match.vehicle === v.id
        const image = pack.rackPhoto?.(v.id) || host.asset('pack/rover-' + v.kind + '.webp')
        return (
          '<button data-vehicle="' +
          esc(v.id) +
          '" aria-pressed="' +
          current +
          '"><img src="' +
          esc(image) +
          '" alt="" decoding="async"><span><strong>' +
          esc(v.name) +
          '</strong><small>' +
          esc(KIND_NAME(v.kind)) +
          ' · ' +
          esc(carSpec(g.build)) +
          '</small></span>' +
          (current ? host.icon('check') : '') +
          '</button>'
        )
      })
      .join('')
    const d = sheet(
      host,
      'Your garage',
      '<p>Choose your active rover. Its parts stay fitted. Setup returns to As built.</p><div class="mp-cars">' +
        tiles +
        '</div>',
      '<button data-dismiss>Back</button>',
    )
    d.addEventListener('click', async e => {
      const item = e.target.closest('button[data-vehicle]')
      const target = item?.dataset.vehicle
      if (!target || garage.switching || !d.isConnected) return
      if (target === room.match.vehicle && target === garage.current) {
        d.close()
        return
      }
      const old = garage.current
      d.querySelectorAll('button').forEach(b => (b.disabled = true))
      try {
        if (!(await garage.drive(target))) throw Error()
        await pack.outfit(host.paint3d?.worn?.(), false)
        if (!d.isConnected || net.room?.code !== room.code || !net.selectRover(target))
          throw Error()
      } catch {
        if (garage.current === target && garage.current !== old) await garage.drive(old)
        host.notice('Your rover could not switch. Try again before the countdown.')
      } finally {
        if (d.isConnected) d.close()
      }
    })
  }
  acts['race-chassis'] = frame => {
    const room = net.room
    if (!room?.match?.setup || !room.confirming || room.players[room.me]?.ready) return
    host.net()?.tune({ frame })
  }
  acts['race-rubber'] = tire => {
    const room = net.room
    if (!room?.match?.setup || !room.confirming || room.players[room.me]?.ready) return
    host.net()?.tune({ tire })
  }
}

export function liveRange(el, room, ms) {
  const detail = room?.match
  if (!el || !detail) return
  const pref = detail.options,
    v = PRIORITY(pref.priority)
  const { elo, ping } = limits(pref, ms)
  const text = (key, value) => {
    const node = el.querySelector('[data-' + key + ']')
    if (node && node.textContent !== value) node.textContent = value
  }
  text('range', Math.max(100, detail.rating - elo) + ' – ' + (detail.rating + elo) + ' Elo')
  text('ping', detail.ping === null ? 'Measuring ping…' : detail.ping + ' ms to server')
  const blocked = pref.lowPing && detail.ping > ping
  text(
    'cap',
    blocked
      ? 'Over ' + PING_LIMIT + ' ms. Adjust filters to match.'
      : pref.lowPing
        ? 'Everyone ≤ ' + ping + ' ms'
        : 'Ping gap ≤ ' + ping + ' ms',
  )
  text(
    'expand',
    elo < v.max
      ? 'Widens in ' + Math.ceil((WIDEN - (ms % WIDEN)) / 1000) + ' s · Max ±' + v.max
      : 'Widest range reached',
  )
  el.classList.toggle('over-ping', blocked)
}
