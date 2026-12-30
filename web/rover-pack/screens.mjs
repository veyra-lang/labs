// Menus of the pack, in the game's own visual language.
import { VERSION } from './version.mjs'
import {
  SKIES,
  TIERS,
  POINTS,
  PARCELS,
  PEOPLE,
  MEDALS,
  medals,
  cup,
  weekly,
  knockout,
  orders,
  daily,
  left,
  week,
} from './calendar.mjs'
import { STICKERS, TRAILS, GLOWS, HORNS, goalText, levelOf, nutsOf, unlocked } from './driver.mjs'

const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';')
const num = n => Math.round(n).toLocaleString('en-US')
const place = n => n + (['', 'st', 'nd', 'rd'][n] ?? 'th')
export const clock = ms => {
  const m = Math.max(0, Math.floor(ms / 6e4))
  return m >= 60 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : m + ' min'
}

// Equal lines become one: four stickers, one sum.
const sum = lines => {
  const out = new Map()
  for (const l of lines) {
    const old = out.get(l.name)
    if (old) ((old.xp += l.xp), old.n++)
    else out.set(l.name, { ...l, n: 1 })
  }
  return [...out.values()].map(l => (l.n > 1 ? { ...l, name: l.name + ' × ' + l.n } : l))
}

export function screens(host, pack) {
  const { h, icon, time } = host
  const me = () => pack.profile
  const track = id => host.list[id]
  const shot = id =>
    `style="--shot:url('${host.asset('assets/scout/' + String(id).padStart(2, '0') + '.jpg')}')"`
  const where = id => `${esc(track(id).name)}`
  const sky = id => (id ? `<span class="sky ${id}">${SKIES[id].name}</span>` : '')
  const disc = m => `<span class="disc" data-medal="${m ?? 'none'}"></span>`
  const bar = (have, need) =>
    `<span class="bar" style="--fill:${Math.min(1, have / need).toFixed(3)}"><i></i></span>`
  const head = (title, note = '') =>
    `<h1 class="title">${title}</h1>${note ? `<p class="note">${note}</p>` : ''}`
  const top = (to = 'events', label = 'Race') => h.Xn(host.profile(), to, label)

  const card = (act, kind, title, text, id, foot = '', extra = '') =>
    `<button class="card ${kind}" data-act="${act}" ${id === undefined ? '' : shot(id)}><b>${title}</b><span>${text}</span><em>${foot}</em>${extra}</button>`

  const self = {
    home(base) {
      const p = me()
      const l = levelOf(p.xp)
      const d = daily(p.daily.day)
      const done = p.goals.list.filter(g => g.have >= g.need).length
      return (
        base +
        `<div class="today">
        <button class="badge" data-act="driver" aria-label="Driver, level ${l.level}"><strong>${l.level}</strong><span>${l.rank}${bar(l.rest, l.need)}</span></button>
        <button class="tile" data-act="dash" ${shot(d.track)}><small>Daily Dash · ${clock(left(host.now()))} left</small><b>${where(d.track)}</b>${p.daily.medal ? disc(p.daily.medal) : ''}</button>
        <button class="tile goals" data-act="driver"><small>Goals today</small><b>${done} / 3</b>${p.goals.list.map(g => `<i class="${g.have >= g.need ? 'on' : ''}"></i>`).join('')}</button>
        ${p.days.streak > 1 ? `<button class="tile days" data-act="driver"><small>In a row</small><b>${p.days.streak} days</b></button>` : ''}
        </div>
        <small class="edition">Version ${VERSION}</small>`
      )
    },

    events() {
      const p = me()
      const base = host.profile()
      const reached = host.reached(base)
      const d = daily(p.daily.day)
      const k = knockout(p.daily.day)
      const list = orders(p.express.day, p.express.slot)
      const cupsWon = Object.values(p.cups).filter(x => x === 1).length
      return (
        top('home', 'Back') +
        `<div class="modes scroll">
        ${card('championship', 'wide', 'Championship', 'Fifty circuits, five islands. Finish one to open the next.', Math.min(49, reached), `${reached} / 50`)}
        ${card('dash', '', 'Daily Dash', 'One lap. Today it is the same for everyone.', d.track, p.daily.best ? time(p.daily.best) : 'New today', p.daily.medal ? disc(p.daily.medal) : '')}
        ${card('cups', '', 'Cups', 'Four races, one trophy.', 41, p.cup ? 'In progress' : `${cupsWon} won`)}
        ${card('knock', '', 'Knockout', 'Every ten seconds the last rover is out.', k[4].track, `${p.knock.wins} won`)}
        ${card('express', '', 'Express', 'Real parcels. Do not shake the cake.', list[0].track, `${p.express.total} delivered`)}
        ${card('quick', 'flat', 'Quick race', 'Your circuit, your rivals.', undefined, '')}
        ${card('trial', 'flat', 'Time trial', 'No turbo. Only you and your ghost.', undefined, '')}
        </div>`
      )
    },

    dash() {
      const p = me()
      const d = daily(p.daily.day)
      const t = track(d.track)
      const at = medals(pack.reference(d.track))
      return (
        top() +
        `<div class="track-info"><div class="subhead">Daily Dash · ${clock(left(host.now()))} left</div>
        <h1 class="title">${esc(t.name)}</h1><div class="lines">${sky(d.sky)}<span>${icon('race')} ${Math.round(host.circuit(d.track).length)} m · 1 lap</span><span>${icon('clock')} ${p.daily.best ? 'Best ' + time(p.daily.best) : 'No time yet'}</span></div>
        <p class="note">${SKIES[d.sky].text} Everyone gets this circuit today.</p></div>
        <div class="track-diagram">${host.map(host.circuit(d.track))}</div>
        <div class="medal-row">${MEDALS.map(m => `<div class="${p.daily.medal && MEDALS.indexOf(m) >= MEDALS.indexOf(p.daily.medal) ? 'got' : ''}">${disc(m)}<span>${m}</span><b>${time(at[m])}</b></div>`).join('')}</div>` +
        h.ti(
          h.jt('from-track', 'Garage', 'garage', 'tab') +
            (p.daily.best ? h.jt('share-daily', 'Challenge a friend', 'online', 'tab') : ''),
          h.jt('go:daily', p.daily.tries ? 'Again' : 'Start', 'race'),
        )
      )
    },

    duel(duel) {
      return (
        top('home', 'Home') +
        `<div class="track-info"><div class="subhead">Duel</div><h1 class="title">${esc(duel.name)}<br>${time(duel.time)}</h1>
        <div class="lines"><span>${icon('flag')} ${where(duel.track)}</span>${sky(duel.sky)}</div>
        <p class="note">${esc(duel.name)} drove this lap and dares you to beat it. The ghost shows the exact line.</p></div>
        <div class="track-diagram">${host.map(host.circuit(duel.track))}</div>` +
        h.ti(h.jt('from-track', 'Garage', 'garage', 'tab'), h.jt('go:duel', 'Accept', 'race'))
      )
    },

    cups() {
      const p = me()
      const tour = weekly(week(p.daily.day))
      const cell = (region, tier) => {
        const id = region + '-' + tier
        const best = p.cups[id]
        const open = pack.cupOpen(region, tier)
        return `<button class="cup-cell ${best === 1 ? 'won' : ''} ${open ? '' : 'shut'}" data-act="cup:${id}" ${open ? '' : 'aria-disabled="true"'}><b>${TIERS[tier]}</b><span>${open ? (best ? place(best) : 'New') : icon('lock')}</span></button>`
      }
      return (
        top() +
        `<div class="cup-list scroll">${head('Cups')}
        <button class="card wide tour" data-act="cup:${tour.id}" ${shot(tour.races[0].track)}><b>Weekly Tour</b><span>Five races, one on every island. The winner drives with a golden trail.</span><em>${p.cups[tour.id] ? 'Best ' + place(p.cups[tour.id]) : 'New this week'}</em></button>
        ${[0, 1, 2, 3, 4].map(r => `<div class="cup-row" ${shot(r * 10 + 6)}><div>${icon('cup')}<b>${cup(r, 0).name}</b><small>${cup(r, 0).island}</small></div>${[0, 1, 2].map(t => cell(r, t)).join('')}</div>`).join('')}</div>`
      )
    },

    cup(c, run) {
      const at = run?.race ?? 0
      const table = run
        ? pack
            .cupTable(run)
            .map(
              (row, k) =>
                `<div class="finish-row ${row.me ? 'mine' : ''}"><b>${k + 1}</b><span style="--paint:${host.paint[row.skin]}">${host.plates[row.skin]}</span><strong>${esc(row.name)}</strong><em>${row.points}</em></div>`,
            )
            .join('')
        : `<p class="note">${POINTS.join(', ')} points for the six places. The fastest lap is worth one more.</p>`
      const over = run && run.race >= c.races.length
      return (
        top('cups', 'Cups') +
        `<div class="cup-page"><div>${head(c.name, run ? '' : `${c.region < 0 ? 'All islands' : TIERS[c.tier]} · ${c.races.length} races · Prize ${num(c.prize)} CR`)}
        <ol class="legs">${c.races.map((r, k) => `<li class="${k < at ? 'done' : k === at ? 'on' : ''}" ${shot(r.track)}><b>${k + 1}</b><span>${where(r.track)}</span>${sky(r.sky)}</li>`).join('')}</ol></div>
        <div class="results">${table}</div></div>` +
        h.ti(
          run && !over
            ? h.Dn('cup-drop', 'Give up')
            : h.jt('from-track', 'Garage', 'garage', 'tab'),
          over ? h.qn('cups', 'Cups') : h.jt('go:cup', run ? `Race ${at + 1}` : 'Start', 'race'),
        )
      )
    },

    knock() {
      const p = me()
      return (
        top() +
        `<div class="cup-list scroll">${head('Knockout', 'Six rovers. After twenty seconds the last one is out, then another every ten. Last one rolling wins.')}
        <div class="shots">${knockout(p.daily.day)
          .map(
            (k, r) =>
              `<button class="card" data-act="knock-go:${r}" ${shot(k.track)}><b>${where(k.track)}</b><span>${host.islands[r]} · ${SKIES[k.sky].name}</span><em>${p.knock.done[r] ? 'Won today' : ''}</em>${p.knock.done[r] ? disc('gold') : ''}</button>`,
          )
          .join('')}</div></div>`
      )
    },

    express() {
      const p = me()
      const list = orders(p.express.day, p.express.slot)
      const all = list.every((_, k) => p.express.done[p.express.slot * 10 + k])
      return (
        top() +
        `<div class="cup-list scroll">${head('Express', 'Carry the parcel to the finish line. Bumps hurt it, time cools it.')}
        <div class="orders">${list
          .map((o, k) => {
            const who = PEOPLE.find(x => x.id === o.who)
            const what = PARCELS.find(x => x.id === o.parcel)
            const stars = p.express.done[p.express.slot * 10 + k] || 0
            return `<button class="order" data-act="express-go:${k}" ${shot(o.track)}><small>${esc(who.name)}, ${who.job.toLowerCase()}</small><b>${what.name}</b><q>${esc(what.ask)}</q>
            <span class="care-tags"><i>${what.fragile >= 1.5 ? 'Very fragile' : what.fragile >= 1 ? 'Fragile' : 'Sturdy'}</i><i>${what.time <= 1.16 ? 'In a hurry' : 'No rush'}</i>${o.sky ? `<i>${SKIES[o.sky].name}</i>` : ''}</span>
            <em>${where(o.track)} · ${what.pay} CR${stars ? ' · ' + '★'.repeat(stars) : ''}</em></button>`
          })
          .join('')}</div></div>` +
        h.ti(h.Dn('regulars', 'Regulars'), all ? h.qn('more-orders', 'More orders') : '')
      )
    },

    regulars() {
      const p = me()
      return (
        top('express', 'Express') +
        `<div class="cup-list scroll">${head('Regulars', 'Deliver with three stars or more and they write back.')}
        <div class="people">${PEOPLE.map(w => {
          const n = p.people[w.id] || 0
          return `<article><h2>${esc(w.name)}</h2><small>${w.job}, ${host.islands[w.island]}</small>${w.notes.map((t, k) => (k < n ? `<p>${esc(t)}</p>` : '')).join('')}${n < 4 ? `<p class="shut">${icon('lock')} ${4 - n} more</p>` : ''}</article>`
        }).join('')}</div></div>`
      )
    },

    driver() {
      const p = me()
      const l = levelOf(p.xp)
      const s = p.stats
      const rivals = Object.entries(p.rivals)
        .sort((a, b) => b[1].won + b[1].lost - a[1].won - a[1].lost)
        .slice(0, 6)
      const next = [...TRAILS, ...GLOWS, ...HORNS]
        .filter(x => x.level > l.level)
        .sort((a, b) => a.level - b.level)[0]
      return (
        top('home', 'Back') +
        `<div class="driver scroll"><section><div class="subhead">Level ${l.level}</div><h1 class="title">${l.rank}</h1>${bar(l.rest, l.need)}
        <p class="note">${num(l.need - l.rest)} XP to level ${l.level + 1}${next ? `. ${next.name} ${TRAILS.includes(next) ? 'trail' : GLOWS.includes(next) ? 'underglow' : 'horn'} at level ${next.level}` : ''}.</p>
        <h2 class="subhead">Goals today</h2>${p.goals.list.map(g => `<div class="goal ${g.have >= g.need ? 'done' : ''}"><span>${goalText(g)}</span><b>${num(Math.min(g.have, g.need))} / ${num(g.need)}</b>${bar(g.have, g.need)}</div>`).join('')}
        <p class="note">${p.days.streak ? `${p.days.streak} day${p.days.streak > 1 ? 's' : ''} in a row. Best ${p.days.best}. ` : ''}One missed day a week does not break the row.</p></section>
        <section><h2 class="subhead">Record</h2><div class="facts">${[
          ['Races', num(s.races)],
          ['Wins', num(s.wins)],
          ['Distance', (s.metres / 1000).toFixed(1) + ' km'],
          ['Sideways', num(s.drift) + ' m'],
          ['In the air', s.air.toFixed(1) + ' s'],
          ['Overtakes', num(s.pass)],
          ['Best chain', num(s.chain)],
          ['Kefir', nutsOf(p) + ' / ' + host.list.length * 3],
        ]
          .map(([a, b]) => `<div><small>${a}</small><b>${b}</b></div>`)
          .join('')}</div>
        ${rivals.length ? `<h2 class="subhead">Rivals</h2><div class="rivals">${rivals.map(([name, r]) => `<div><b>${esc(name)}</b><span class="versus" style="--fill:${(r.won / Math.max(1, r.won + r.lost)).toFixed(3)}"><i></i></span><em>${r.won} : ${r.lost}</em></div>`).join('')}</div>` : ''}</section></div>` +
        h.ti(
          h.Dn('stickers', `Stickers ${Object.keys(p.stickers).length} / ${STICKERS.length}`),
          h.qn('events', 'Race'),
        )
      )
    },

    stickers() {
      const p = me()
      return (
        top('driver', 'Driver') +
        `<div class="cup-list scroll">${head(`Stickers ${Object.keys(p.stickers).length} / ${STICKERS.length}`)}<div class="stickers">${STICKERS.map((s, k) => `<figure class="${p.stickers[s.id] ? 'got' : ''}" style="--hue:${(k * 47) % 360};--tilt:${((k * 37) % 9) - 4}deg"><i>${icon(p.stickers[s.id] ? s.icon : 'lock')}</i><b>${s.name}</b><figcaption>${s.hint}</figcaption></figure>`).join('')}</div></div>`
      )
    },

    style() {
      const p = me()
      const row = (kind, title, list, art) =>
        `<h2 class="subhead">${title}</h2><div class="swatches">${list
          .map(x => {
            const open = unlocked(p, x)
            return `<button data-act="wear:${kind}:${x.id}" class="${p.looks[kind] === x.id ? 'on' : ''} ${open ? '' : 'shut'}" ${open ? '' : 'aria-disabled="true"'}>${art(x)}<b>${x.name}</b><small>${open ? '' : (x.from ?? 'Level ' + x.level)}</small></button>`
          })
          .join('')}</div>`
      return (
        top('garage', 'Garage') +
        `<div class="style-page scroll">${head('Style')}
        ${row('trail', 'Turbo trail', TRAILS, x => `<i class="ribbon" style="background:${x.colors ? `linear-gradient(90deg,${x.colors.concat('transparent').join(',')})` : 'repeating-linear-gradient(90deg,#fff5 0 6px,transparent 6px 12px)'}"></i>`)}
        ${row('glow', 'Underglow', GLOWS, x => `<i class="orb" style="--c:${x.color ?? '#444'}"></i>`)}
        ${row('horn', 'Horn', HORNS, () => `<i class="orb horn">${icon('audio')}</i>`)}</div>`
      )
    },

    /** After a race: place, style, what was earned and what comes next. */
    award(race) {
      const run = race.run
      const got = race.settled
      if (!run || !got) return null
      const p = me()
      const plan = race.plan
      const solo = run.field === 1
      const cupRun = run.mode === 'cup'
      let title = run.finished || run.mode === 'knockout' ? place(run.place) : 'Time up'
      let lines = []
      if (run.mode === 'daily') {
        title = run.medal ? run.medal[0].toUpperCase() + run.medal.slice(1) : 'So close'
        const at = medals(plan.reference)
        const better = MEDALS[(run.medal ? MEDALS.indexOf(run.medal) : MEDALS.length) - 1]
        lines = [
          `${time(run.finished)}${race.improved ? ' · Best' : ''}`,
          better
            ? `${(run.finished - at[better]).toFixed(2)} s to ${better}`
            : 'Nobody can ask for more',
        ]
      } else if (run.mode === 'duel') {
        title = run.won ? 'Duel won' : 'Beaten'
        lines = [time(run.finished), `${esc(plan.duel.name)} ${time(plan.duel.time)}`]
      } else if (run.mode === 'express') {
        title = run.stars ? 'Delivered' : 'Broken'
        lines = [
          `${esc(plan.parcel.name)} · ${Math.round(run.parcel * 100)}%`,
          run.stars
            ? `${time(run.finished)} of ${time(plan.limit)}`
            : 'It did not survive the trip',
        ]
      } else if (run.mode === 'knockout') {
        title = run.place === 1 ? 'Last one rolling' : 'Out · ' + place(run.place)
        lines = [`${run.seconds.toFixed(1)} s on the road`]
      } else {
        lines = [
          run.finished
            ? time(run.finished) + (race.reward.improved ? ' · Best' : '')
            : esc(race.track.name),
        ]
        if (run.bestLap) lines.push('Lap best ' + time(run.bestLap))
      }
      const medalMark = run.medal ? disc(run.medal) : ''
      const starRow =
        run.mode === 'express'
          ? `<div class="big-stars">${[1, 2, 3, 4, 5].map(k => `<i class="${k <= run.stars ? 'on' : ''}">${icon('star')}</i>`).join('')}</div>`
          : race.reward.stars
            ? h.Ih(race.reward.stars)
            : ''
      const note = run.note
        ? `<blockquote><b>${esc(run.noteFrom)}</b>${esc(run.note)}</blockquote>`
        : ''
      const buttons =
        run.mode === 'cup'
          ? h.qn('cup-table', 'Table')
          : run.mode === 'express'
            ? h.qn('express', 'Orders')
            : run.mode === 'championship' && run.finished && race.track.id < 49
              ? h.qn('next', 'Next')
              : h.qn('restart', 'Again', 'rematch')
      const again = ['express', 'championship'].includes(run.mode) ? h.Dn('restart', 'Retry') : ''
      const share =
        (run.mode === 'daily' || run.mode === 'duel') && race.link
          ? h.jt('share', 'Challenge a friend', 'online', 'tab')
          : ''
      return (
        `<div class="award pack ${solo ? 'solo' : ''}"><div class="kicker">${race.modeName}${plan.sky ? ' · ' + SKIES[plan.sky].name : ''}</div>
        <h1 class="${title.length > 8 ? 'long' : ''}">${medalMark}${title}</h1>${starRow}
        ${lines.map(l => `<p>${l}</p>`).join('')}
        ${race.reward.credits ? `<p class="prize">+${num(race.reward.credits)} CR</p>` : ''}${note}</div>
        <div class="earned scroll"><div class="style-grade" data-grade="${run.grade}"><b>${run.grade}</b><div><small>Style</small><strong>${num(run.score)}</strong><small>Best chain ${num(run.chain)}</small></div></div>
        <ul>${sum(got.lines)
          .slice(0, 9)
          .map((l, k) => `<li style="--k:${k}"><span>${esc(l.name)}</span><b>+${l.xp}</b></li>`)
          .join('')}</ul>
        <div class="level"><strong>${got.after.level}</strong><div>${got.after.level > got.before.level ? `<b>Level up${got.gifts.length ? ' · ' + got.gifts.join(', ') : ''}</b>` : `<b>${got.after.rank}</b>`}${bar(got.after.rest, got.after.need)}</div><em>+${num(got.gained)} XP</em></div>
        ${got.goals.map(g => `<div class="toast goal">${icon('check')}${esc(g)}</div>`).join('')}
        ${got.stickers
          .slice(0, 4)
          .map(
            s =>
              `<div class="toast sticker" style="--hue:${(STICKERS.indexOf(s) * 47) % 360}">${icon(s.icon)}<span><small>New sticker</small>${s.name}</span></div>`,
          )
          .join('')}</div>` +
        h.ti(
          (cupRun || solo ? '' : h.Dn('standings', 'Results')) + h.Dn('replay', 'Replay') + share,
          again + buttons,
        ) +
        `<div class="exit-top">${h.jt('leave', 'Leave', 'back', 'tab')}</div>`
      )
    },
  }
  return self
}
