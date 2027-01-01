// The pages of the menus as HTML: home, online, circuits, one circuit, results,
// player, achievements. They only show what they are given.
import { watchButton } from './replay/record.mjs'
import { earlier, progress, progressText, wall } from './achievements.mjs'
import { how, what } from './advice.mjs'
import {
  MEDALS,
  MEDAL_NAMES,
  byWorth,
  drivenBy,
  medals,
  ms,
  side,
  signed,
  worth,
} from './attack.mjs'
import { CLOSING, RACES, ruleOf } from './calendar.mjs'
import { bigCoinIcon, coinIcon, decal, medalArt, money } from './decals.mjs'
import { DAILY_PAY, MEDAL_PAY, levelOf } from './driver.mjs'
import { esc, fieldMap } from './hud.mjs'
import { longFinish, showResults } from './race-field.mjs'
import { since } from './rooms.mjs'
import { VERSION } from './version.mjs'
import { statusLine, lounge, publicRooms, match } from './match.mjs'
import { driverRow } from './roster.mjs'
import { avatar } from './avatar.mjs'
import { balance, receipt } from './wallet.mjs'
import { dailyLeader, dailyPage } from './day-page.mjs'

const plural = (n, one, many = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`
const two = n => String(n).padStart(2, '0')
export const nth = n =>
  n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th')

export function pages(host, pack) {
  pack.fieldMap = (svg, race) => fieldMap(host, svg, race)
  pack.acts['race-results'] = (_value, _act, race) => showResults(host, race, pack)
  const { icon, time, list, islands } = host
  const p = pack.profile
  const button = (act, html, cls = 'tab', more = '') =>
    `<button class="${cls}" data-act="${act}" ${more}>${html}</button>`
  const main = (act, html, more = '') =>
    button(act, html + icon('arrow'), 'action', 'data-first ' + more)
  const top = (act, label) =>
    `<header class="top">${button(act, icon('back') + label, 'return')}${balance(host.profile().credits)}</header>`
  const foot = (left, right) =>
    `<div class="footer"><div class="footer-group">${left}</div><div class="footer-group">${right}</div></div>`
  const paint = skin => `style="--paint:${host.paint[skin] ?? '#fffdf2'}"`
  const medal = name => `<i class="medal-art">${medalArt(name ?? 'none')}</i>`
  const tally = () => {
    const won = Object.values(p.tops)
    return MEDALS.map(m => [m, won.filter(n => byWorth(n) === m).length])
  }
  const bar = share =>
    `<i class="bar" style="--fill:${Math.max(0, Math.min(1, share)).toFixed(3)}"><i></i></i>`
  const all = () => wall(p, pack.facts)
  const won = () => all().filter(a => p.stickers[a.id]).length
  /** The rover of a lap, behind a name. */
  const rover = kind => {
    const name = pack.kindName(kind)
    return name ? `<span class="kind">${esc(name)}</span>` : ''
  }
  const surfaces = track => {
    const n = track.nodes.reduce(
      (all, { surface }) => ((all[surface] = (all[surface] ?? 0) + 1), all),
      {},
    )
    return Object.entries(n)
      .filter(([, k]) => k / track.nodes.length > 0.05)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([s]) => host.surfaces[s])
  }

  // ---- pictures of circuits ----
  const photo = id =>
    list[id]
      ? `<img src="${host.asset(host.shot(id))}" alt="" loading="lazy" decoding="async">`
      : ''
  /** Filled in later, one per frame: see choose.mjs. */
  const shape = id => `<i class="line" data-shape="${id}"></i>`
  /** One tab for each region, and one for the circuits of players. */
  const regionTabs = (now, note, act = 'island', { others = false, most = Infinity } = {}) => {
    const tab = (k, name) =>
      `<button role="tab" aria-selected="${k === now}" class="tab ${k === now ? 'on' : ''}" data-act="${act}:${k}">${name}</button>`
    // Surface the two event series on a phone without renumbering old records.
    const order = islands.map((_, k) => k)
    order.splice(1, 0, ...order.splice(6, 2))
    const tabs = order
      .filter(k => list.some(c => c.region === k && c.id < most))
      .map(k => tab(k, islands[k] + note(k)))
    if (others) tabs.push(tab('players', 'Players'))
    return `<div class="tabs" role="tablist">${tabs.join('')}</div>`
  }
  const tiles = (region, now, act, most = Infinity) => {
    const here = list.filter(c => c.region === region && c.id < most)
    const first = here.find(c => c.id === now) ?? here[0]
    return `<div class="tiles">${here
      .map(
        c =>
          `<button class="tile" data-act="${act}:${c.id}" ${c === first ? 'data-first' : ''} data-track="${c.id}">${photo(c.id)}${shape(c.id)}<b><small>${two(c.id + 1)}</small>${esc(c.name)}</b><q>${what(c.id)}</q><span class="track-winner" data-lap-leader="${c.id}">${medal(byWorth(p.tops[c.id]))}<em>${p.laps[c.id] ? 'You ' + time(p.laps[c.id]) : 'Set the first time'}</em></span></button>`,
      )
      .join('')}</div>`
  }

  // ---- pieces that change while a page stands ----
  const ladder = (reference, best, day, id) => {
    const at = reference ? medals(reference) : {}
    const pay = day ? DAILY_PAY : MEDAL_PAY
    const had = pay[(day ? p.dailyMedal[day] : p.tops[id]) || 0] || 0
    // The next medal to win is the easiest one that is still open.
    const next = reference && [...MEDALS].reverse().find(m => !best || best > at[m])
    return `<ol class="ladder">${MEDALS.map(m => {
      const has = reference && best && best <= at[m]
      const extra = has
        ? '<i></i>'
        : m === next && best
          ? `<em>${signed(at[m] - best)}</em>`
          : `<small>${money(Math.max(0, pay[worth(m)] - had), 'gain')}</small>`
      return `<li class="${has ? 'has' : ''} ${m === next ? 'next' : ''}">${medal(has ? m : 'none')}<b>${MEDAL_NAMES[m]}</b>${extra}<span>${reference ? time(at[m]) : '—'}</span></li>`
    }).join('')}</ol>`
  }
  /** Medals of a race with rivals: for a place. */
  const steps = day =>
    `<ol class="ladder">${['gold', 'silver', 'bronze']
      .map((m, k) => {
        const got = p.dailyMedal[day] || 0
        const has = got >= worth(m)
        return `<li class="${has ? 'has' : ''} ${got === worth(m) - 1 ? 'next' : ''}">${medal(has ? m : 'none')}<b>${MEDAL_NAMES[m]}</b>${has ? '<i></i>' : `<small>${money(DAILY_PAY[worth(m)] - DAILY_PAY[got], 'gain')}</small>`}<span>${nth(k + 1)}</span></li>`
      })
      .join('')}</ol>`
  /** The last seven days of the challenge: a medal, a finish or an empty place. */
  const days = (day, streak) =>
    `<div class="days"><ol aria-label="Last seven days">${Array.from({ length: 7 }, (_, k) => {
      const d = day - 6 + k
      const won = byWorth(p.dailyMedal[d])
      const name = new Date(d * 864e5).toLocaleDateString('en-GB', {
        weekday: 'short',
        timeZone: 'UTC',
      })
      return `<li class="${d === day ? 'now' : ''} ${p.dailyBest[d] || won ? 'done' : ''}" aria-label="${name}: ${won ? MEDAL_NAMES[won] : p.dailyBest[d] ? 'finished' : 'not driven'}">${medal(won ?? 'none')}<small>${d === day ? 'Today' : name}</small></li>`
    }).join('')}</ol>${streak > 1 ? `<b>${streak} days in a row</b>` : ''}</div>`
  const ghostPick = (now, many) =>
    `<div class="ghost-pick" role="group" aria-label="Ghost">${button('ghost:-1', icon('back'), 'step', `aria-label="Previous ghost" ${many ? '' : 'disabled'}`)}
    <span><small>Ghost</small><b>${now?.tag || now?.id === 'friend' ? avatar(now) : ''}${esc(now?.name ?? '…')}</b><em>${now?.time ? time(now.time) : ''}</em></span>
    ${button('ghost:1', icon('arrow'), 'step', `aria-label="Next ghost" ${many ? '' : 'disabled'}`)}</div>`
  /** How to drive a circuit, in one line. */
  const advice = c => {
    const text = how(c?.id, c?.hint)
    return text && `<p class="advice">${esc(text)}</p>`
  }
  /** A table of laps, or the own laps when the server has no tables. */
  const board = ({ rows, me, total, busy, why }, now) => {
    if (busy) return '<p class="quiet">Loading…</p>'
    if (why) return `<p class="quiet">${why}</p>`
    if (!rows.length) return '<p class="quiet empty-times">No laps yet.</p>'
    const first = rows[0]?.rank === 1 ? rows[0].time : null
    const row = (r, k) => {
      const mine = me && r.id === me.id
      return `<li class="${mine ? 'mine' : ''}">${button(
        'rival:' + k,
        `<b>${r.rank}</b>${driverRow(r, '', pack.kindName(r.kind))}<small ${first ? '' : 'class="ago"'}>${!first ? since(r.when, now) : r.rank > 1 ? '+' + (r.time - first).toFixed(3) : ''}</small><em>${time(r.time)}</em>`,
        'row-line grid-time',
        `aria-label="${esc(r.name)}, place ${r.rank}, ${time(r.time)}"`,
      )}${watchButton(r.ghost, r.name)}</li>`
    }
    const inside = me && rows.some(r => r.id === me.id)
    return `<ol class="board">${rows.map(row).join('')}${me && !inside ? '<li class="gap"></li>' + row(me, 'me') : ''}</ol>${total > rows.length ? `<p class="quiet">${plural(total, 'player')}</p>` : ''}`
  }
  const own = (laps = [], by, line) =>
    laps.length
      ? `<ol class="board own">${laps.map((t, k) => `<li class="${k ? '' : 'mine'}"><div class="row-line"><b>${k + 1}</b><strong>${k ? '+' + (t - laps[0]).toFixed(3) : 'Your best'}${rover(drivenBy(laps, by)[k])}</strong><em>${time(t)}</em></div></li>`).join('')}</ol><p class="quiet">${line}</p>`
      : `<p class="quiet">No laps yet.</p><p class="quiet">${line}</p>`

  const slot = (r, k, me) =>
    r
      ? `<li class="slot ${k === me ? 'mine' : ''} ${r.away ? 'away' : ''} ${r.checking && r.ready ? 'accepted' : ''}" ${paint(r.skin)}><i class="stand" data-seat-portrait="${r.id}" data-look='${esc(JSON.stringify(r.loadout ?? { skin: r.skin, kind: r.kind }))}'></i><b>${avatar(r)}${esc(r.name)}</b><small>${r.checking ? (r.ready ? 'Ready' : 'Confirming') : r.bot ? 'Bot' : [r.level ? 'Level ' + r.level : '', r.away ? 'Away' : k === me ? 'You' : r.host ? 'Host' : r.ready ? 'Ready' : ''].filter(Boolean).join(' · ')}</small></li>`
      : `<li class="slot free"><b>${k + 1}</b></li>`

  /** From the garage: empty when nothing is broken. */
  const repair = () => pack.garage?.repairButton?.('tab') ?? ''
  const levelLine = settled => {
    if (!settled) return ''
    const { before, after, gained } = settled
    const up = after.level > before.level
    return `<div class="level ${up ? 'up' : ''}"><b>${up ? 'Level ' + after.level : after.level}</b><i class="bar" style="--fill:${(after.rest / after.need).toFixed(3)};--from:${(up ? 0 : before.rest / before.need).toFixed(3)}"><i></i></i><span>+${gained} XP</span></div>`
  }
  const fresh = items =>
    items?.length
      ? `<div class="fresh">${items
          .slice(0, 3)
          .map(
            (a, k) =>
              `<figure style="--k:${k}">${decal(a, { circuits: list.length })}<figcaption>${esc(a.name)}</figcaption></figure>`,
          )
          .join('')}${items.length > 3 ? `<span>+${items.length - 3}</span>` : ''}</div>`
      : ''

  const page = {
    home({ link, people, editor, solo, activity, today }) {
      const { level, rest, need } = levelOf(p.xp)
      const medalled = Object.keys(p.tops).length
      const online = statusLine(link, people, activity)
      const attack = `${medalled} / ${list.length} medals`
      const featured = list[today.track]
      const tools =
        button('garage', icon('garage') + 'Garage', 'side') +
        (editor ? button('workshop', icon('slope') + 'My circuits', 'side') : '')
      return `<header class="top"><button class="me" data-act="player" aria-label="Player: ${esc(host.profile().name)}, level ${level}, ${won()} of ${all().length} achievements"><i class="driver-badge">${avatar({ mine: true, name: host.profile().name, tag: pack.net?.me?.tag })}<b class="lvl">${level}</b></i><span><strong>${esc(host.profile().name)}</strong>${bar(rest / need)}</span><span class="count">${icon('star')}${won()} / ${all().length}</span></button>
      ${balance(host.profile().credits)}</header>
      <h1 class="wordmark">${host.wordmark}</h1>
      <nav class="doors grid-start">
        <section class="solo-start">
        <button class="door acid race-now" data-act="race-now" data-first><b>Solo race</b><small>${esc(solo.name)} · ${plural(solo.count - 1, 'bot')}</small>${icon('arrow')}</button>
        <button class="race-setup" data-act="race-setup" aria-label="Race setup. Change circuit, bots or laps"><img class="setup-photo" src="${host.asset(host.shot(solo.id))}" alt="">${host.map(host.circuit(solo.id), true)}<span>Setup</span></button>
        </section>
        <button class="door" data-act="online"><b>Online</b><small>${online}</small>${icon('arrow')}</button>
        <button class="door" data-act="circuits"><b>Time attack</b><small>${attack}</small>${icon('arrow')}</button>
        <button class="home-day" data-race-day="${today.day}" data-act="daily" aria-label="Track of the day. ${esc(featured.name)}">
          ${photo(featured.id)}<b>${icon('clock')} Daily challenge</b>
          <strong>${esc(featured.name)}</strong><span data-day-leader>Race today</span>${icon('arrow')}
        </button>
        <div>${tools}${button('tables', '<span class="home-cup">' + icon('cup') + '<b data-home-rank></b></span>Rankings', 'side home-rank')}${button('settings', icon('settings') + 'Settings', 'side')}</div>
      </nav><small class="edition">Version ${VERSION}</small>`
    },

    name() {
      if (pack.garage?.first) {
        const me = host.profile()
        const invited = /^[A-Z2-9]{5}$/i.test(
          new URLSearchParams(location.search).get('room') || '',
        )
        return `<main class="welcome">
          <h1 class="welcome-logo">${host.wordmark}</h1>
          <div class="first-name signup">
            <div class="signup-hint">${invited ? 'Room invitation' : 'First drive'} · 1 / 2</div>
            <label for="new-name">Driver name</label>
            <input id="new-name" maxlength="16" autocomplete="nickname" enterkeyhint="next" spellcheck="false" aria-label="Driver name" placeholder="Racer" value="${me.name === 'Racer' ? '' : esc(me.name)}">
            <p>Start with ${money(me.credits)} · Any rover ${money(pack.garage.price)}</p>
            <div class="signup-buttons">${main('name-save', 'Choose rover')}${button('name-skip', 'Skip name')}</div>
            <button type="button" data-act="starter-restore">${icon('online')} Already raced? <strong>Restore driver</strong></button>
          </div>
        </main>`
      }
      return `<div class="first-name"><h1 class="title">Your name</h1>
      <input id="new-name" maxlength="16" autocomplete="nickname" enterkeyhint="done" spellcheck="false" aria-label="Name" placeholder="${esc(host.profile().name)}">
      <div>${main('name-save', 'Save')}${button('name-skip', 'Skip')}</div></div>`
    },

    online: state => lounge(host, pack, state),
    crew: friends =>
      `<ul class="crew" id="crew">${friends.map(f => `<li>${button('card:' + f.tag, `<i ${paint(f.skin)}></i><strong>${avatar(f)}${esc(f.name)}</strong><small>${f.online ? (f.circuit === undefined || f.circuit === null ? 'Online' : esc(list[f.circuit]?.name)) : 'Away'}</small>`, 'row-line' + (f.online ? '' : ' away'))}</li>`).join('')}</ul>`,

    /** The grid while a room fills. `room` comes from rooms.mjs or is null before the first answer. */
    lobby(room, { reactions, survival, about, filtered }) {
      if (!room)
        return `<div class="grid-page wait"><h1 class="title">Connecting</h1><input type="hidden" id="call-sign" value="${esc(host.profile().name)}"></div>${foot(button('leave-net', 'Cancel'), '')}`
      const track = about(room.track)
      if (!room.private) return match(host, room, { track, photo, shape, slot, filtered })
      const boss = room.isHost
      const seats = Math.max(
        room.players.length,
        room.fill || !room.private ? 6 : room.players.length,
      )
      const me = room.players[room.me]
      const go = !room.private
        ? ''
        : boss
          ? main(
              'launch',
              'Start',
              room.players.every((r, k) => k === room.me || r.ready || r.away || r.bot)
                ? ''
                : 'disabled',
            )
          : me
            ? main('ready', me.ready ? 'Ready' : 'Get ready')
            : ''
      const rule = RACES[room.rule]
      const facts = [plural(room.laps, 'lap'), ...(rule ? [rule.name] : [])].join(' · ')
      const view = `${photo(room.track)}${shape(room.track)}<b>${esc(track?.name ?? 'Circuit')}</b><span>${esc(track?.by ? 'By ' + track.by : room.private ? facts : islands[track?.region])}</span>`
      // The last rover wins on its own number of laps.
      const laps = `<div class="laps-pick" role="group" aria-label="Laps">${button('laps:-1', '−', 'step', `aria-label="Fewer laps" ${rule || room.laps < 2 ? 'disabled' : ''}`)}<b>${plural(room.laps, 'lap')}</b>${button('laps:1', '+', 'step', `aria-label="More laps" ${rule || room.laps > 8 ? 'disabled' : ''}`)}</div>`
      return `<div class="grid-page"><div class="grid-head">
        ${boss ? `<button class="tile here" data-act="room-pick" aria-label="Change circuit, now ${esc(track?.name)}">${view}<em>Change</em></button>` : `<div class="tile here">${view}</div>`}
        <div class="grid-title">${room.private ? `<h2 class="subhead">Room code</h2>` : `<h2 class="subhead">${facts}</h2>`}
        <h1 class="title">${room.private ? `<span class="code">${room.code}</span>` : `Start in <span id="wait">${Math.ceil(room.wait ?? 0)}</span>`}</h1></div>
        ${
          room.private
            ? `<div class="room-keys">${button('copy-invite', icon('save') + 'Copy link')}${
                boss
                  ? `${laps}<label class="share"><input type="checkbox" data-option="lobby-fill" ${room.fill ? 'checked' : ''}>Bots</label>${
                      survival
                        ? `<label class="share"><input type="checkbox" id="room-survival" ${rule === RACES.survival ? 'checked' : ''} ${CLOSING[room.track] ? '' : 'disabled'}>${RACES.survival.name}</label>`
                        : ''
                    }`
                  : `<p class="quiet">${facts}</p>`
              }</div>`
            : ''
        }</div>
        <ol class="grid">${Array.from({ length: seats }, (_, k) => slot(room.players[k], k, room.me)).join('')}</ol>
        ${room.message ? `<p class="quiet">${esc(room.message)}</p>` : ''}</div>
        ${foot(button('leave-net', 'Leave') + (reactions ? page.reactions() : ''), go)}`
    },
    /** Rooms that are open for everybody. */
    openRooms: (rows, about) => publicRooms(host, rows, about),
    reactions: () =>
      `<div class="reactions" role="group" aria-label="Quick messages">${REACTIONS.map(([id, text]) => button('react:' + id, text, 'say')).join('')}</div>`,

    circuits(region, today) {
      const tabs = regionTabs(region, k => {
        const all = list.filter(c => c.region === k)
        return `<small>${all.filter(c => p.tops[c.id]).length}/${all.length}</small>`
      })
      const now = host.profile().track
      const day = list[today.track]
      return `${top('home', 'Back')}<div class="circuits scroll"><div class="head"><h1 class="title">Time attack</h1>
        <div class="tally" aria-label="Medals">${tally()
          .map(([m, n]) => `<span title="${MEDAL_NAMES[m]}">${medal(m)}<b>${n}</b></span>`)
          .join('')}</div></div>
        <button class="today" data-race-day="${today.day}" data-act="daily"><img src="${host.asset(host.shot(day.id))}" alt="" decoding="async"><span class="what"><small>Daily challenge</small><b>${esc(day.name)}</b><span>${[ruleOf(today.rule).name, today.rover].map(esc).join(' · ')}</span></span>
          <span class="state day-banner"><small>Time to beat</small><span data-day-leader>${dailyLeader(today.leader, time, 'Set the first time')}</span></span>
          <span class="until"><small>Next in</small><b data-next-day></b></span>${icon('arrow')}</button>
        ${tabs}${tiles(region, now, 'track')}</div>`
    },

    /** The same pictures, to choose a circuit for a race with others. */
    choose({ title, label, now, region, others, most }) {
      return `${top('pick-back', label)}<div class="circuits choose scroll"><div class="head"><h1 class="title">${title}</h1></div>
        ${regionTabs(region, () => '', 'pick-region', { others, most })}
        ${region === 'players' ? '<div class="tiles"><p class="quiet">Loading…</p></div>' : tiles(region, now, 'pick', most)}</div>`
    },
    /** Circuits of players: { id, name, by }. */
    published: (rows, now) =>
      `<div class="tiles made">${
        !rows
          ? '<p class="quiet">No connection.</p>'
          : rows.length
            ? rows
                .map(
                  (c, k) =>
                    `<button class="tile" data-act="pick:${c.id}" ${c.id === now || (!k && !rows.some(r => r.id === now)) ? 'data-first' : ''}>${shape(c.id)}<b>${esc(c.name)}</b><q>${avatar({ name: c.by, tag: c.tag })}${esc(c.by)}</q></button>`,
                )
                .join('')
            : `<p class="quiet">Nobody has published a circuit yet.</p>${button('workshop', 'Build one')}`
      }</div>`,

    /** Where the next race goes: pictures to vote with one tap, and who wants what. */
    ballot({ vote, players, about }) {
      const who = track =>
        vote.votes
          .map((v, k) =>
            v === track && players[k]
              ? `<i ${paint(players[k].skin)} title="${esc(players[k].name)}"></i>`
              : '',
          )
          .join('')
      const said =
        vote.mine !== null || vote.left !== null
          ? ` <b id="ballot-left">${Math.ceil(vote.left ?? 0)}</b>`
          : ''
      return `<h2 class="subhead">Next circuit${said}</h2><div class="to-vote">${vote.options
        .map(({ track }) => {
          const n = vote.votes.filter(v => v === track).length
          const name = esc(about(track)?.name ?? 'Circuit')
          return `<button class="tile ${vote.mine === track ? 'on' : ''}" data-act="vote:${track}" aria-pressed="${vote.mine === track}" aria-label="${name}, ${plural(n, 'vote')}">${photo(track)}${shape(track)}<b>${name}</b><span class="votes">${who(track)}</span></button>`
        })
        .join('')}</div>`
    },

    /** One circuit, or the challenge of the day on one. */
    circuit({ course, best, tabs, tab, ghost, ghosts, air, streak }) {
      const { track, day } = course
      if (day && !course.field)
        return dailyPage(
          host,
          pack,
          { course, best, tabs, tab, ghost, ghosts, air, streak },
          { ladder, days, ghostPick },
        )
      const c = list[track.id]
      const nuts = p.nuts[track.id] || 0
      const fact = [
        `${Math.round(track.length)} m`,
        ...surfaces(track),
        ...air.map(a => esc(a)),
      ].join(' · ')
      const near = by => (track.id + by + list.length) % list.length
      return `${top('circuits', day ? 'Time attack' : islands[track.region])}<div class="course-page ${day ? 'of-day' : ''}">
        <section class="lead">${day ? '' : `<img class="lap-cover" src="${host.asset(host.shot(track.id))}" alt="">`}${day ? '<p class="kicker">Daily challenge</p>' : ''}<h1 class="title">${esc(c.name)}</h1>
          ${day ? `<p class="terms"><b>${ruleOf(course.rule).name}</b><b>${esc(course.rover)}</b></p>` : ''}
          ${advice(c)}<p class="facts">${fact}</p>
          <div class="course-map">${host.map(track)}</div>
          ${day ? '' : `<p class="nuts-had" aria-label="Big coins: ${[0, 1, 2].filter(k => (nuts >> k) & 1).length} of 3">${[0, 1, 2].map(k => `<i class="${(nuts >> k) & 1 ? 'had' : ''}">${bigCoinIcon}</i>`).join('')}</p>`}</section>
        <section class="target">${day ? '' : '<div class="lap-top" data-pace-leader></div>'}<div class="lap-personal"><h2 class="subhead">${course.field ? 'Your best win' : 'Your best'}</h2><strong class="big-time ${best ? '' : 'none'}">${best ? time(best) : course.field ? 'No win' : 'No lap'}</strong></div><div id="ladder">${course.field ? steps(day) : ladder(course.reference, best, day, course.id)}</div>${day ? days(day, streak) : ''}</section>
        <section class="table"><div class="tabs" role="tablist">${tabs.map(([id, name]) => `<button role="tab" aria-selected="${id === tab}" class="tab ${id === tab ? 'on' : ''}" data-act="board:${id}">${name}</button>`).join('')}</div><div id="board" class="scroll"></div></section></div>
        ${foot(
          day
            ? '<p class="until">Next in <b data-next-day></b></p>'
            : button('track:' + near(-1), icon('back'), 'square', 'aria-label="Previous circuit"') +
                button('track:' + near(1), icon('arrow'), 'square', 'aria-label="Next circuit"') +
                button(
                  'from-track',
                  icon('garage') + '<span class="wide">Garage</span>',
                  'tab',
                  'aria-label="Garage"',
                ),
          (course.field ? '' : `<div id="ghost">${ghostPick(ghost, ghosts > 1)}</div>`) +
            main('start', 'Start'),
        )}`
    },

    /** The next race against bots, and the tires for it. */
    next({ track, laps, rule, note, count, sky, tires, tire }) {
      const words = [
        plural(laps, 'lap'),
        ...(count ? [plural(count - 1, 'bot')] : []),
        ...(note || RACES[rule] ? [note || RACES[rule].name] : []),
        ...(sky ? [sky] : []),
      ]
      return `<section class="up-next"><h2 class="subhead">Next</h2><b>${esc(track.name)}</b><p>${esc(words.join(' · '))}</p>${
        tires.length > 1
          ? `<div role="group" aria-label="Tires">${tires.map(t => button('tire:' + t.id, esc(t.name), 'tab' + (t.id === tire ? ' on' : ''), `aria-pressed="${t.id === tire}"`)).join('')}</div>`
          : ''
      }${button('next-pick', 'Other circuit')}</section>`
    },

    /** The end of a lap in Time attack. */
    lap(race, course) {
      const { run, settled, reward, splits = [], chase, plan } = race
      const t = ms(run.finished)
      const entry = settled?.entry
      const reference = plan.reference
      const before = entry?.before || 0
      const at = medals(reference)
      const best = Math.min(t || Infinity, before || Infinity)
      const next = [...MEDALS].reverse().find(m => best > at[m])
      const against = chase?.time ? t - chase.time : before ? t - before : null
      let lost = 0 // seconds, in the worst part of the lap
      const sectors = t
        ? [...splits, t].map((s, k, all) => {
            const theirs =
              chase?.splits?.length === splits.length ? [...chase.splits, chase.time] : null
            const own = s - (all[k - 1] ?? 0)
            const gap = theirs ? own - (theirs[k] - (theirs[k - 1] ?? 0)) : null
            lost = Math.max(lost, gap)
            return `<li class="${gap === null ? '' : side(gap)}"><small>${k + 1}</small><b>${own.toFixed(2)}</b>${gap === null ? '' : `<em>${signed(gap, 2)}</em>`}</li>`
          })
        : []
      return `<div class="outcome lap"><p class="kicker">${course.day ? 'Daily challenge · ' : ''}${esc(race.track.name)}</p>
        <h1 class="lap-time">${t ? time(t) : 'No time'}</h1>
        ${against === null || !t ? '' : `<p class="delta ${side(against)}">${signed(against)}<small>${chase?.tag || chase?.id === 'friend' ? avatar(chase) : ''}${esc(chase?.time ? chase.name : 'Your best')}</small></p>`}
        ${entry?.best && !entry.medal ? '<p class="stamp">New best</p>' : ''}
        ${entry?.medal ? `<p class="stamp medal-won">${medal(entry.medal)}${MEDAL_NAMES[entry.medal]} medal</p>` : ''}
        ${sectors.length ? `<ol class="sectors">${sectors.join('')}</ol>` : ''}
        ${lost >= 0.5 ? advice(list[race.track.id]) : ''}
        ${next && t ? `<p class="next-medal">${medal(next)}<span>${MEDAL_NAMES[next]}</span><b>${time(at[next])}</b><em>${signed(at[next] - best)}</em></p>` : ''}
        <p id="rank" class="rank-line standing">${race.rank ?? ''}</p>
        ${receipt(reward)}
        <div class="gains">${levelLine(settled)}</div>
        ${fresh(settled?.stickers)}</div>
        ${foot(button('leave', course.day ? 'Challenge' : 'Circuit') + button('replay', 'Replay') + (race.link ? button('share', 'Send lap') : '') + repair(), main('restart', icon('rematch') + 'Again', '').replace(icon('arrow'), host.settings().touch ? '' : '<kbd>R</kbd>'))}`
    },

    /** What the player picked up on the way: coins, rows without a gap, the big ones. */
    loot({ count = {}, nuts = [], mode, finished }) {
      if (!count.cell && !nuts.length) return ''
      const rows = count.perfect ? `<span>${plural(count.perfect, 'perfect row')}</span>` : ''
      const big = [0, 1, 2].map(
        k => `<i class="${nuts.includes(k) ? 'had' : ''}">${bigCoinIcon}</i>`,
      )
      return `<p class="loot"><span aria-label="Coins">${coinIcon}<b>${finished && count.cell ? '+' : ''}${count.cell || 0}</b></span><span ${mode === 'online' ? 'hidden' : ''} class="nuts-had" aria-label="Big coins: ${nuts.length} of 3">${big.join('')}</span>${rows}</p>`
    },

    /** The end of a race with others. */
    race(race, { reactions, next, vote, room }) {
      const { run, settled, reward, results, players, me } = race
      const mine = results.find(r => r.index === me)
      const first = results.find(r => r.finished)
      const rating = race.rating
      const course = race.plan?.course
      const won = settled?.entry?.medal
      const large = race.mode === 'bots' && results.length > 31
      const header = large
        ? `<div class="race-heading"><h1 class="place"><span>${mine.place}<sup>${nth(mine.place).slice(-2)}</sup></span><small>/ ${results.length}</small></h1>
          <span>${mine?.finished ? time(mine.finished) : 'DNF'}</span></div>`
        : ''
      return `<div class="outcome field${large ? ' long-field' : ''}"><p class="kicker">${course ? 'Daily challenge · ' : ''}${esc(race.track.name)}</p>
        ${header || `<h1 class="place">${race.watch ? 'Finish' : mine?.finished || mine?.out ? nth(mine.place) : 'Time up'}</h1>`}
        ${won ? `<p class="stamp medal-won">${medal(won)}${MEDAL_NAMES[won]} medal</p>` : ''}
        ${receipt(reward)}
        ${
          large
            ? longFinish(host, race)
            : `${results.length > 6 ? `<button class="grid-results" data-act="grid-results" aria-expanded="false">All ${results.length} results ${icon('arrow')}</button>` : ''}
        <ol class="finish">${results
          .map(r => {
            const who = players[r.index]
            const outside =
              results.length > 6 && r.place > 3 && Math.abs(r.place - (mine?.place ?? 1)) > 1
            return `<li data-driver="${r.index}" class="${r.index === me && !race.watch ? 'mine' : outside ? 'outside' : ''}" ${paint(who.loadout.skin)}><b>${r.place}</b><i></i><strong>${avatar({ ...who, mine: r.index === me && !race.watch })}${esc(who.name)}</strong><small>${r.index === me && !race.watch ? 'You' : who.bot ? 'Bot' : ''}</small><em>${r.out ? 'Out, lap ' + r.out : !r.finished ? '—' : r === first ? time(r.finished) : '+' + (r.finished - first.finished).toFixed(3)}</em></li>`
          })
          .join('')}</ol>`
        }
        ${mine?.bestLap && race.laps > 1 ? `<p class="quiet">Best lap ${time(mine.bestLap)}</p>` : ''}
        ${race.close ? `<p class="rank-line close-one">${esc(race.close.title)}</p>` : ''}
        <p id="rating" class="rank-line">${rating ? page.rating(rating) : ''}</p>
        ${course || race.net ? `<p id="rank" class="rank-line standing">${race.rank ?? ''}</p>` : ''}
        ${run ? page.loot(run) : ''}
        ${run ? `<div class="gains">${levelLine(settled)}</div>` : ''}
        ${fresh(settled?.stickers)}</div>${next ? page.next(next) : ''}${vote ? '<section class="ballot" id="ballot" aria-label="Next circuit"></section>' : ''}
        ${foot(button('leave', course ? 'Challenge' : 'Leave') + button('replay', 'Replay') + (mine?.finished && (race.replay?.pending || results.some(r => r.finished && r !== mine)) ? button('photo-finish', 'Photo finish') : '') + (race.watch ? '' : repair()) + (reactions ? page.reactions() : ''), race.watch && !room ? '' : course ? button('restart', icon('rematch') + 'Again', 'action', 'data-first') : main(race.net ? 'rematch' : 'next-race', room ? 'Back to the room' : race.plan?.ranked ? 'Queue again' : 'Next race'))}`
    },
    rating: ({ before, after, rated, division, noElo, reduced }) =>
      noElo
        ? noElo === 'repeat'
          ? 'Elo unchanged · Repeat rivals in 15 min'
          : 'Elo unchanged · No active opponent'
        : `${esc(division || 'Placement ' + Math.min(5, rated || 1) + '/5')} · <b>${after} Elo</b> <em class="${after < before ? 'behind' : 'ahead'}">${after < before ? '−' : '+'}${Math.abs(after - before)}</em>${reduced ? ' · Repeat rivals' : ''}`,

    achievements(id) {
      const world = pack.facts
      const old = earlier(p)
      const items = all()
      const now =
        [...items, ...old].find(a => a.id === id) ?? items.find(a => p.stickers[a.id]) ?? items[0]
      const one = a => {
        const x = a.past ? { got: true } : progress(a, p, world)
        const text = a.past ? '' : progressText(x, a.unit)
        return `<li>${button('decal:' + a.id, decal(a, { got: x.got, circuits: list.length }) + (text ? `<small>${text}</small>` : ''), 'stuck-on' + (a === now ? ' on' : ''), `aria-label="${esc(a.name)}${x.got ? ', earned' : ''}" aria-pressed="${a === now}"`)}</li>`
      }
      return `${top('player', 'Player')}<div class="shell-page">
        <aside id="decal-info">${page.decalInfo(now)}</aside>
        <div class="shell scroll"><h1 class="title">Achievements <em>${won()} / ${all().length}</em></h1>
        <ul class="wall">${items.map(one).join('')}</ul>
        ${old.length ? `<h2 class="subhead">Earlier</h2><ul class="wall">${old.map(one).join('')}</ul>` : ''}</div></div>`
    },
    decalInfo(a) {
      const x = a.past ? { got: true } : progress(a, p, pack.facts)
      const text = a.past ? '' : progressText(x, a.unit)
      const day = p.stickers[a.id]
      return `${decal(a, { got: x.got, circuits: list.length })}<h2 class="subhead">${esc(a.name)}</h2><p>${a.past ? 'From an earlier version. No longer given out.' : esc(a.hint)}</p>${text ? bar(x.share) + `<small>${text}</small>` : ''}${x.got && day > 1 ? `<small>Earned ${new Date(day * 864e5).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</small>` : ''}`
    },
  }
  return Object.assign(page, { ladder, ghostPick, board, own, medal, photo, shape, paint })
}

export const REACTIONS = [
  [0, 'Go!'],
  [1, 'Thanks'],
  [2, 'Sorry'],
  [3, 'Wow'],
  [4, 'Close one'],
  [5, 'Good game'],
]
