// The pages of the menus as HTML: home, online, circuits, one circuit, results,
// player, achievements. They only show what they are given.
import { earlier, nearest, progress, progressText, wall } from './achievements.mjs'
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
import { DAILY_PAY, MEDAL_PAY, levelOf, nutsOf } from './driver.mjs'
import { esc } from './hud.mjs'
import { since } from './rooms.mjs'
import { VERSION } from './version.mjs'

const plural = (n, one, many = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`
const two = n => String(n).padStart(2, '0')
export const nth = n =>
  n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th')

export function pages(host, pack) {
  const { icon, time, list, islands } = host
  const p = pack.profile
  const button = (act, html, cls = 'tab', more = '') =>
    `<button class="${cls}" data-act="${act}" ${more}>${html}</button>`
  const main = (act, html, more = '') =>
    button(act, html + icon('arrow'), 'action', 'data-first ' + more)
  const top = (act, label) =>
    `<header class="top">${button(act, icon('back') + label, 'return')}<div class="funds">${money(host.profile().credits)}</div></header>`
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
    return `<div class="tabs" role="tablist">${islands.map((name, k) => (list.some(c => c.region === k && c.id < most) ? tab(k, name + note(k)) : '')).join('')}${others ? tab('players', 'Players') : ''}</div>`
  }
  const tiles = (region, now, act, most = Infinity) => {
    const here = list.filter(c => c.region === region && c.id < most)
    const first = here.find(c => c.id === now) ?? here[0]
    return `<div class="tiles">${here
      .map(
        c =>
          `<button class="tile" data-act="${act}:${c.id}" ${c === first ? 'data-first' : ''} data-track="${c.id}">${photo(c.id)}${shape(c.id)}<b><small>${two(c.id + 1)}</small>${esc(c.name)}</b><q>${what(c.id)}</q><span>${medal(byWorth(p.tops[c.id]))}<em>${p.laps[c.id] ? time(p.laps[c.id]) : 'No lap'}</em></span></button>`,
      )
      .join('')}</div>`
  }

  // ---- pieces that change while a page stands ----
  const ladder = (reference, best, day) => {
    const at = reference ? medals(reference) : {}
    const pay = day ? DAILY_PAY : MEDAL_PAY
    const had = pay[(day ? p.dailyMedal[day] : 0) || 0]
    // The next medal to win is the easiest one that is still open.
    const next = reference && [...MEDALS].reverse().find(m => !best || best > at[m])
    return `<ol class="ladder">${MEDALS.map(m => {
      const has = reference && best && best <= at[m]
      const extra = has
        ? '<i></i>'
        : m === next && best
          ? `<em>${signed(at[m] - best)}</em>`
          : `<small>${money(pay[worth(m)] - had)}</small>`
      return `<li class="${has ? 'has' : ''} ${m === next ? 'next' : ''}">${medal(has ? m : 'none')}<b>${MEDAL_NAMES[m]}</b>${extra}<span>${reference ? time(at[m]) : '—'}</span></li>`
    }).join('')}</ol>`
  }
  /** Medals of a race with rivals: for a place. */
  const steps = day =>
    `<ol class="ladder">${['gold', 'silver', 'bronze']
      .map((m, k) => {
        const got = p.dailyMedal[day] || 0
        const has = got >= worth(m)
        return `<li class="${has ? 'has' : ''} ${got === worth(m) - 1 ? 'next' : ''}">${medal(has ? m : 'none')}<b>${MEDAL_NAMES[m]}</b>${has ? '<i></i>' : `<small>${money(DAILY_PAY[worth(m)] - DAILY_PAY[got])}</small>`}<span>${nth(k + 1)}</span></li>`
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
    <span><small>Ghost</small><b>${esc(now?.name ?? '…')}</b><em>${now?.time ? time(now.time) : ''}</em></span>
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
    if (!rows.length) return '<p class="quiet">No laps yet.</p>'
    const first = rows[0]?.rank === 1 ? rows[0].time : null
    const row = (r, k) => {
      const mine = me && r.id === me.id
      return `<li class="${mine ? 'mine' : ''}">${button(
        'rival:' + k,
        `<b>${r.rank}</b><i ${paint(r.skin)}></i><strong>${esc(r.name)}${rover(r.kind)}</strong><small ${first ? '' : 'class="ago"'}>${!first ? since(r.when, now) : r.rank > 1 ? '+' + (r.time - first).toFixed(3) : ''}</small><em>${time(r.time)}</em>`,
        'row-line',
        `aria-label="${esc(r.name)}, place ${r.rank}, ${time(r.time)}"`,
      )}</li>`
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
      ? `<li class="slot ${k === me ? 'mine' : ''} ${r.away ? 'away' : ''}" ${paint(r.skin)}><i class="stand" data-look='${esc(JSON.stringify(r.loadout ?? { skin: r.skin, kind: r.kind }))}'></i><b>${esc(r.name)}</b><small>${r.bot ? 'Bot' : [r.level ? 'Level ' + r.level : '', r.away ? 'Away' : r.host ? 'Host' : r.ready ? 'Ready' : ''].filter(Boolean).join(' · ')}</small></li>`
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
    home({ link, people, open, editor, solo }) {
      const { level, rest, need } = levelOf(p.xp)
      const medalled = Object.keys(p.tops).length
      const online =
        link === 'off'
          ? 'Bots, no connection'
          : people > 1
            ? plural(people, 'player') + ' online'
            : 'Race up to 5 rivals'
      const attack = open ? 'New daily challenge' : `${medalled} / ${list.length} medals`
      const tools =
        button('garage', icon('garage') + 'Garage', 'side') +
        (editor ? button('workshop', icon('slope') + 'My circuits', 'side') : '')
      return `<header class="top"><button class="me" data-act="player" aria-label="Player: ${esc(host.profile().name)}, level ${level}, ${won()} of ${all().length} achievements"><b class="lvl">${level}</b><span><strong>${esc(host.profile().name)}</strong>${bar(rest / need)}</span><span class="count">${icon('star')}${won()} / ${all().length}</span></button>
      <div class="funds">${money(host.profile().credits)}</div></header>
      <h1 class="wordmark">${host.wordmark}</h1>
      <nav class="doors${solo ? ' grid-start' : ''}">
        ${solo ? `<button class="door acid race-now" data-act="race-now" data-first><b>Race now</b><small>${esc(solo.name)} · 5 bots</small>${icon('arrow')}</button>` : ''}
        <button class="door${solo ? '' : ' acid'}" data-act="online" ${solo ? '' : 'data-first'}><b>Online</b><small>${online}</small>${icon('arrow')}</button>
        <button class="door" data-act="circuits"><b>Time attack</b><small>${attack}</small>${icon('arrow')}</button>
        ${solo ? '' : `<button class="door low" data-act="tables"><b>Leaderboards</b><small>Drivers, records, friends</small>${icon('arrow')}</button>`}
        <div>${tools}${solo ? button('tables', icon('cup') + 'Rankings', 'side') : ''}${button('settings', icon('settings') + 'Settings', 'side')}</div>
      </nav><small class="edition">Version ${VERSION}</small>`
    },

    name() {
      return `<div class="first-name"><h1 class="title">Your name</h1>
      <input id="new-name" maxlength="16" autocomplete="nickname" enterkeyhint="done" spellcheck="false" aria-label="Name" placeholder="${esc(host.profile().name)}">
      <div>${main('name-save', 'Save')}${button('name-skip', 'Skip')}</div></div>`
    },

    /** `mine` is the circuit of the last choice, `choice` says that the server knows wishes. */
    online({ link, first, reload, pictures, mine, choice }) {
      const off = link === 'off'
      const against = off || (link === 'on' && !choice)
      return `${top('home', 'Back')}<div class="lounge">
        <h1 class="title">Online</h1>
        <div class="ways"><button class="door acid" data-act="find" ${mine?.last ? '' : 'data-first'}><b>${off ? 'Race bots' : 'Quick race'}</b><small>${off ? 'Any circuit, no connection' : first ? 'Any circuit, classic rules' : 'Any circuit, fastest start'}</small>${icon('arrow')}</button>
        ${
          mine
            ? `<div class="chosen"><button class="door place" data-act="find-mine" ${mine.last ? 'data-first' : ''}>${photo(mine.id)}<b>${esc(mine.name)}</b><small>${against ? 'Your circuit, against bots' : 'Your circuit'}</small>${icon('arrow')}</button>${button('find-pick', 'Change')}</div>`
            : `<button class="door" data-act="find-pick"><b>Choose circuit</b><small>${against ? 'Race bots there' : `${list.length} to pick from`}</small>${icon('arrow')}</button>`
        }</div>
        ${reload ? button('new-version', 'Reload for the new version', 'tab') : ''}
        <h2 class="subhead">With friends</h2>
        <div class="friends-row"><input id="ticket" maxlength="5" placeholder="Code" aria-label="Room code" autocomplete="off" autocorrect="off" enterkeyhint="go" autocapitalize="characters" spellcheck="false" ${off ? 'disabled' : ''}>${button('join', 'Join', 'tab', off ? 'disabled' : '')}${button('create', icon('plus') + 'Create room', 'tab', off ? 'disabled' : '')}</div>
        <input type="hidden" id="call-sign" value="${esc(host.profile().name)}">
        ${pictures ? `<label class="share"><input type="checkbox" data-option="share" ${pack.sharing?.() ? 'checked' : ''}>${first ? 'Show my decal in rooms' : 'Show my own pictures in rooms'}</label>` : ''}
      </div>`
    },
    crew: friends =>
      `<ul class="crew" id="crew">${friends.map(f => `<li>${button('card:' + f.tag, `<i ${paint(f.skin)}></i><strong>${esc(f.name)}</strong><small>${f.online ? (f.circuit === undefined || f.circuit === null ? 'Online' : esc(list[f.circuit]?.name)) : 'Away'}</small>`, 'row-line' + (f.online ? '' : ' away'))}</li>`).join('')}</ul>`,

    /** The grid while a room fills. `room` comes from rooms.mjs or is null before the first answer. */
    lobby(room, { reactions, survival, about }) {
      if (!room)
        return `<div class="grid-page wait"><h1 class="title">Connecting</h1><input type="hidden" id="call-sign" value="${esc(host.profile().name)}"></div>${foot(button('leave-net', 'Cancel'), '')}`
      const track = about(room.track)
      const boss = room.private && room.isHost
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
    openRooms: (rows, about) =>
      `<div id="open-rooms"><h2 class="subhead">Open rooms</h2><ul class="crew">${rows
        .slice(0, 12)
        .map(
          r =>
            `<li>${button('join-room:' + r.code, `<i ${paint(r.host.skin)}></i><strong>${esc(r.host.name)}</strong><small>${esc(about(r.track)?.name ?? '')}${r.racing ? ' · racing' : ''}</small><em>${r.people} / ${r.seats}</em>`, 'row-line', `aria-label="Join the room of ${esc(r.host.name)}, ${r.people} of ${r.seats}"`)}</li>`,
        )
        .join('')}</ul></div>`,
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
        <button class="today" data-act="daily"><img src="${host.asset(host.shot(day.id))}" alt="" decoding="async"><span class="what"><small>Daily challenge</small><b>${esc(day.name)}</b><span>${[ruleOf(today.rule).name, today.rover].map(esc).join(' · ')}</span></span>
          <span class="state">${today.best ? medal(byWorth(today.medal)) + `<em>${time(today.best)}</em>` : today.medal ? medal(byWorth(today.medal)) : `<em>${today.done ? 'Done' : 'New'}</em>`}<small>${today.streak > 1 ? `${today.streak} days in a row` : ''}</small></span>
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
                    `<button class="tile" data-act="pick:${c.id}" ${c.id === now || (!k && !rows.some(r => r.id === now)) ? 'data-first' : ''}>${shape(c.id)}<b>${esc(c.name)}</b><q>${esc(c.by)}</q></button>`,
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
      const c = list[track.id]
      const nuts = p.nuts[track.id] || 0
      const fact = [
        `${Math.round(track.length)} m`,
        ...surfaces(track),
        ...air.map(a => esc(a)),
      ].join(' · ')
      const near = by => (track.id + by + list.length) % list.length
      return `${top('circuits', day ? 'Time attack' : islands[track.region])}<div class="course-page ${day ? 'of-day' : ''}">
        <section class="lead">${day ? '<p class="kicker">Daily challenge</p>' : ''}<h1 class="title">${esc(c.name)}</h1>
          ${day ? `<p class="terms"><b>${ruleOf(course.rule).name}</b><b>${esc(course.rover)}</b></p>` : ''}
          ${advice(c)}<p class="facts">${fact}</p>
          <div class="course-map">${host.map(track)}</div>
          ${day ? '' : `<p class="nuts-had" aria-label="Big coins: ${[0, 1, 2].filter(k => (nuts >> k) & 1).length} of 3">${[0, 1, 2].map(k => `<i class="${(nuts >> k) & 1 ? 'had' : ''}">${bigCoinIcon}</i>`).join('')}</p>`}</section>
        <section class="target"><h2 class="subhead">${course.field ? 'Your best win' : 'Your best'}</h2><strong class="big-time ${best ? '' : 'none'}">${best ? time(best) : course.field ? 'No win' : 'No lap'}</strong><div id="ladder">${course.field ? steps(day) : ladder(course.reference, best, day)}</div>${day ? days(day, streak) : ''}</section>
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
    next({ track, laps, rule, sky, tires, tire }) {
      const words = [
        plural(laps, 'lap'),
        ...(RACES[rule] ? [RACES[rule].name] : []),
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
        ${against === null || !t ? '' : `<p class="delta ${side(against)}">${signed(against)}<small>${esc(chase?.time ? chase.name : 'Your best')}</small></p>`}
        ${entry?.best && !entry.medal ? '<p class="stamp">New best</p>' : ''}
        ${entry?.medal ? `<p class="stamp medal-won">${medal(entry.medal)}${MEDAL_NAMES[entry.medal]} medal</p>` : ''}
        ${sectors.length ? `<ol class="sectors">${sectors.join('')}</ol>` : ''}
        ${lost >= 0.5 ? advice(list[race.track.id]) : ''}
        ${next && t ? `<p class="next-medal">${medal(next)}<span>${MEDAL_NAMES[next]}</span><b>${time(at[next])}</b><em>${signed(at[next] - best)}</em></p>` : ''}
        <p id="rank" class="rank-line standing">${race.rank ?? ''}</p>
        <div class="gains">${levelLine(settled)}${reward?.credits ? `<span class="prize">+${money(reward.credits)}</span>` : ''}</div>
        ${entry?.pay && p.days.streak > 1 ? `<p class="rank-line">${p.days.streak} days in a row <b>+${money(entry.pay)}</b></p>` : ''}
        ${fresh(settled?.stickers)}</div>
        ${foot(button('leave', course.day ? 'Challenge' : 'Circuit') + button('replay', 'Replay') + (race.link ? button('share', 'Send lap') : '') + repair(), main('restart', icon('rematch') + 'Again', '').replace(icon('arrow'), host.settings().touch ? '' : '<kbd>R</kbd>'))}`
    },

    /** What the player picked up on the way: coins, rows without a gap, the big ones. */
    loot({ count = {}, nuts = [] }) {
      if (!count.cell && !nuts.length) return ''
      const rows = count.perfect ? `<span>${plural(count.perfect, 'perfect row')}</span>` : ''
      const big = [0, 1, 2].map(
        k => `<i class="${nuts.includes(k) ? 'had' : ''}">${bigCoinIcon}</i>`,
      )
      return `<p class="loot"><span aria-label="Coins">${coinIcon}<b>${count.cell || 0}</b></span><span class="nuts-had" aria-label="Big coins: ${nuts.length} of 3">${big.join('')}</span>${rows}</p>`
    },

    /** The end of a race with others. */
    race(race, { reactions, next, vote, room }) {
      const { run, settled, reward, results, players, me } = race
      const mine = results.find(r => r.index === me)
      const first = results.find(r => r.finished)
      const rating = race.rating
      const course = race.plan?.course
      const won = settled?.entry?.medal
      return `<div class="outcome field"><p class="kicker">${course ? 'Daily challenge · ' : ''}${esc(race.track.name)}</p>
        <h1 class="place">${race.watch ? 'Finish' : mine?.finished || mine?.out ? nth(mine.place) : 'Time up'}</h1>
        ${won ? `<p class="stamp medal-won">${medal(won)}${MEDAL_NAMES[won]} medal</p>` : ''}
        <ol class="finish">${results
          .map(r => {
            const who = players[r.index]
            return `<li class="${r.index === me && !race.watch ? 'mine' : ''}" ${paint(who.loadout.skin)}><b>${r.place}</b><i></i><strong>${esc(who.name)}</strong><small>${who.bot ? 'Bot' : ''}</small><em>${r.out ? 'Out, lap ' + r.out : !r.finished ? '—' : r === first ? time(r.finished) : '+' + (r.finished - first.finished).toFixed(3)}</em></li>`
          })
          .join('')}</ol>
        ${mine?.bestLap && race.laps > 1 ? `<p class="quiet">Best lap ${time(mine.bestLap)}</p>` : ''}
        ${race.close ? `<p class="rank-line close-one">${esc(race.close.title)}${race.close.credits ? ` <b>+${money(race.close.credits)}</b>` : ''}</p>` : ''}
        <p id="rating" class="rank-line">${rating ? page.rating(rating) : ''}</p>
        ${course || race.net ? `<p id="rank" class="rank-line standing">${race.rank ?? ''}</p>` : ''}
        ${run ? page.loot(run) : ''}
        <div class="gains">${run ? levelLine(settled) : ''}${reward?.credits ? `<span class="prize">+${money(reward.credits)}</span>` : ''}</div>
        ${fresh(settled?.stickers)}</div>${next ? page.next(next) : ''}${vote ? '<section class="ballot" id="ballot" aria-label="Next circuit"></section>' : ''}
        ${foot(button('leave', course ? 'Challenge' : 'Leave') + button('replay', 'Replay') + (first && results.filter(r => r.finished).length > 1 ? button('photo-finish', 'Photo finish') : '') + (race.watch ? '' : repair()) + (reactions ? page.reactions() : ''), race.watch && !room ? '' : course ? button('restart', icon('rematch') + 'Again', 'action', 'data-first') : main(race.net ? 'rematch' : 'next-race', room ? 'Back to the room' : 'Next race'))}`
    },
    rating: ({ before, after }) =>
      `Rating <b>${after}</b> <em class="${after < before ? 'behind' : 'ahead'}">${after < before ? '−' : '+'}${Math.abs(after - before)}</em>`,

    player({ me, card }) {
      const { level, rest, need } = levelOf(p.xp)
      const s = p.stats
      const stat = (name, value) => `<div><dt>${name}</dt><dd>${value}</dd></div>`
      const soon = nearest(p, pack.facts, 3)
      return `${top('home', 'Back')}<div class="player-page">
        <section class="who"><label for="call-sign" class="subhead">Name</label><div><input id="call-sign" maxlength="16" autocomplete="nickname" spellcheck="false" value="${esc(host.profile().name)}">${me?.tag ? `<span class="tag">#${esc(me.tag)}</span>` : ''}</div>
          <div class="level-now"><b class="lvl">${level}</b><span>${bar(rest / need)}<small>${(need - rest).toLocaleString('en-US')} XP to level ${level + 1}</small></span></div>
          ${card?.rating ? `<p class="rank-line">${esc(card.division ?? 'Rating')} <b>${card.rating}</b></p>` : ''}
          <dl class="stats">${stat('Races', s.races)}${stat('Wins', s.wins)}${stat('Distance', (s.metres / 1000).toFixed(1) + ' km')}${stat('Big coins', `${nutsOf(p)} / ${list.length * 3}`)}</dl>
          <div class="tally">${tally()
            .map(([m, n]) => `<span title="${MEDAL_NAMES[m]}">${medal(m)}<b>${n}</b></span>`)
            .join(
              '',
            )}</div>${pack.net ? `<div id="keys">${button('keys', 'Other devices')}</div>` : ''}</section>
        <section class="soon"><h2 class="subhead">Achievements ${won()} / ${all().length}</h2>
          <ul>${soon.map(x => `<li>${decal(x.a, { got: false, circuits: list.length })}<div><b>${esc(x.a.name)}</b><p>${esc(x.a.hint)}</p>${x.need > 1 ? bar(x.share) + `<small>${progressText(x, x.a.unit)}</small>` : ''}</div></li>`).join('')}</ul>
          ${button('achievements', 'All achievements' + icon('arrow'))}</section></div>`
    },

    /** Take the online name to another device, or away. */
    keys: code =>
      `<p><small>For another device</small><b class="code">${esc(code)}</b></p>
      <div class="friends-row"><input id="moved" maxlength="19" placeholder="Code" aria-label="Code of another device" autocomplete="off" spellcheck="false">${button('recover', 'Use code')}</div>
      ${button('erase', 'Delete online data')}`,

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

    /** The card of another player, over the page that stands. */
    card({ who, row, following, friends, busy }) {
      const name = who?.name ?? row?.name ?? ''
      const records = who?.records ?? []
      return `<div class="card-veil" data-close></div><section class="player-card" role="dialog" aria-modal="true" aria-label="${esc(name)}" ${paint(who?.skin ?? row?.skin)}>
        <i class="stand" data-look='${esc(JSON.stringify({ skin: who?.skin ?? row?.skin ?? 0, kind: who?.kind ?? row?.kind }))}'></i>
        <h2 class="title">${esc(name)}</h2>${who?.tag ? `<span class="tag">#${esc(who.tag)}</span>` : ''}
        ${who ? `<p class="rank-line">${esc(who.division ?? 'Rating')} <b>${who.rating}</b></p><dl class="stats"><div><dt>Races</dt><dd>${who.races}</dd></div><div><dt>Wins</dt><dd>${who.wins}</dd></div><div><dt>Podiums</dt><dd>${who.podiums}</dd></div></dl>` : busy ? '<p class="quiet">Loading…</p>' : ''}
        ${
          records.length
            ? `<ol class="board">${records
                .slice(0, 5)
                .map(
                  r =>
                    `<li><div class="row-line"><b>${r.rank}</b><strong>${esc(list[r.track]?.name ?? 'Circuit of a player')}${rover(r.kind)}</strong><em>${time(r.time)}</em></div></li>`,
                )
                .join('')}</ol>`
            : ''
        }
        ${row?.seat ? `<div class="buttons">${row.away ? '' : button('crown:' + row.seat, icon('star') + 'Make host')}${button('kick:' + row.seat, 'Remove')}</div>` : ''}
        <div class="buttons">${row?.ghost ? main('chase-rival', 'Race this lap') : ''}${friends && who?.tag ? button('follow', following ? 'Following' : 'Follow', 'tab' + (following ? ' on' : '')) : ''}${button('card-close', 'Close', 'tab', row?.seat ? 'data-first' : '')}</div></section>`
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
