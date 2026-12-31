// Home, Time attack, online, tables of laps, achievements.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
import { ACHIEVEMENTS, award, earlier, xpOf } from './achievements.mjs'
import {
  align,
  chosen,
  ghostsFor,
  inherit,
  medal,
  ms,
  splitsFrom,
  splitsOf,
  worth,
} from './attack.mjs'
import {
  CLOSING,
  LOANERS,
  RACES,
  SKIES,
  loan,
  ruleOf,
  daily,
  left,
  pick,
  skyFor,
  today,
} from './calendar.mjs'
import { chooser } from './choose.mjs'
import { waiting } from './waiting.mjs'
import { shine } from './decals.mjs'
import { streakNow, turnTo } from './driver.mjs'
import { moment } from './drama.mjs'
import { decode, encode, line } from './duel.mjs'
import { showInvite } from './invite.mjs'
import { focus } from './focus.mjs'
import { gates } from './gates.mjs'
import { esc } from './hud.mjs'
import { pages, REACTIONS } from './pages.mjs'
import { rooms } from './rooms.mjs'
import { among, standing, standingLine, tables } from './tables.mjs'
import { clock, timed } from './splits.mjs'
import { TIRES } from './upgrades.mjs'

const NAME = /^[\p{L}\p{M}\p{N}_. '’-]{1,16}$/u
const ITEMS = { cells: true, nuts: true }

export function menus(host, pack) {
  const { ui, list } = host
  const { profile, save, acts, screens } = pack
  const page = pages(host, pack)
  const net = rooms(host, pack)
  const $ = s => ui.querySelector(s)
  const now = () => host.now?.() ?? Date.now()
  const shotOf = id => host.shot(id)
  const later = (fn, ms = 30) => setTimeout(fn, ms)
  let sharing = false
  pack.sharing = () => sharing
  pack.menus = { page, net }
  const choose = chooser(host, pack, { page, net })

  // ---- Time attack: a course is a circuit, or the challenge of the day ----
  // What is known about the course on the screen: ghosts, table, reference.
  let at = null
  const open = (key, more) => {
    if (at?.key === key) return at
    const track = host.circuit(more.id)
    at = {
      key,
      day: 0, // the day of a challenge
      laps: 1,
      rule: null,
      sky: null,
      loadout: null, // a rover that everybody gets, else the own one
      ...more,
      track,
      marks: splitsOf(track, more.laps),
      reference: 0,
      best: undefined, // the line of the own best lap: undefined until read
      rows: [], // rows of other players that have a ghost
      lines: new Map(), // ghosts from the server by id
      rival: null, // a row that the player picked from the table
      friend: !more.day && pack.friend?.track === more.id ? pack.friend : null,
      tab: null,
      want: null, // the ghost that the player picked here
    }
    return at
  }
  const circuit = id => open('c' + id, { id })
  const dayNow = () => today(now())
  function challenge() {
    const d = daily(dayNow(), list.length)
    turnTo(profile, d.day)
    const loaner = LOANERS[d.loaner]
    return open('d' + d.day, {
      id: d.track,
      day: d.day,
      laps: d.laps,
      rule: d.rule,
      field: RACES[d.rule]?.field ?? 0, // rovers in a race with rivals
      sky: d.sky,
      rover: loaner?.name ?? 'Your rover',
      loadout: loaner ? loan(loaner, host.kit()) : null,
    })
  }
  const bestOf = c => ms((c.day ? profile.dailyBest[c.day] : profile.laps[c.id]) || 0)
  function reference(c) {
    if (c.reference || c.field) return c.reference
    c.lap = pack.author(
      c.day
        ? { track: c.id, laps: c.laps, loadout: c.loadout ?? undefined, rule: c.rule, sky: c.sky }
        : c.id,
    )
    return (c.reference = ms(c.lap.time))
  }
  /** Where the grid stands: a drawn lap must start there. */
  const gridOf = c =>
    (c.grid ??= host.sim(host.wasm(), c.track, { players: [host.kit()], laps: 1 }).cars[0].progress)
  const choices = c => {
    const all = ghostsFor({
      best: bestOf(c),
      kind: (c.day ? profile.triedBy : profile.by[c.id])?.[0],
      author: c.reference || undefined,
      friend: c.friend,
      me: net.me,
      rows: c.rows,
    })
    if (c.rival)
      all.unshift({
        id: 'rival',
        name: c.rival.name,
        time: c.rival.time,
        ghost: c.rival.ghost,
        kind: c.rival.kind,
      })
    return all
  }
  const picked = c => chosen(choices(c), c.want ?? (c.friend ? 'friend' : profile.chase))
  /** The line of a ghost: 30 poses a second. */
  async function lineOf(c, ghost) {
    if (ghost.id === 'best') {
      if (c.best === undefined) {
        const kept = await host.store(c.day ? 'ghost-daily' : 'ghost-' + c.id)
        c.best = (c.day ? (kept?.day === c.day ? kept.line : null) : kept) ?? null
      }
      return c.best
    }
    if (ghost.id === 'author') return c.lap.line
    const shape = path =>
      Array.isArray(path?.[0])
        ? path
        : align(line(c.track, path).slice(1), gridOf(c), c.track.length)
    if (ghost.id === 'friend') return (c.friend.line ??= shape(c.friend.path))
    if (!ghost.ghost) return null
    if (!c.lines.has(ghost.ghost)) {
      const got = await net.ask('ghost', null, ghost.ghost)
      if (!got?.path?.length) return null
      c.lines.set(ghost.ghost, shape(got.path))
    }
    return c.lines.get(ghost.ghost)
  }
  async function chaseOf(c) {
    if (c.field) return null
    reference(c)
    const ghost = picked(c)
    if (!ghost?.time) return null
    const poses = await lineOf(c, ghost)
    return { ...ghost, line: poses, splits: poses ? splitsFrom(poses, c.marks) : [] }
  }

  const planOf = c => ({
    course: c,
    track: c.id,
    count: 1,
    laps: c.laps,
    skill: 2,
    seed: 7,
    turbo: true,
    rule: c.rule,
    sky: c.sky,
    items: ITEMS,
    flight: !c.day && !profile.runs[c.id],
    reference: reference(c),
    marks: c.marks,
    display: clock,
  })
  pack.plans.trial = () => planOf(circuit(at && !at.day ? at.id : host.profile().track))
  const raceOf = c => ({
    course: c,
    track: c.id,
    count: c.field,
    laps: c.laps,
    skill: 1.2,
    seed: c.day,
    turbo: true,
    rule: c.rule,
    sky: c.sky,
    items: ITEMS,
  })
  pack.plans.daily = () => {
    const c = challenge()
    return c.field ? raceOf(c) : planOf(c)
  }
  // A race of the day has the same bots for everybody: the server drives it again.
  const dress = pack.grid
  pack.grid = (players, track, skill, seed, plan) => {
    if (!plan?.course?.field || !pack.arena?.grid) return dress?.(players, track, skill, seed, plan)
    const own = players[0].loadout
    const all = pack.arena.grid({ track: track.id, own, skill, seed, count: players.length })
    for (const [k, p] of players.entries()) if (p.bot) p.loadout = all[k]
  }
  /** The game asks for the ghost when the stage stands. */
  pack.ghost = async race => {
    const c = race.plan.course
    race.chase = await chaseOf(c)
    c.shown = race.chase?.line
    return race.chase?.line
  }
  const begin = pack.begin
  pack.begin = race => {
    const out = begin(race)
    if (race.plan?.marks) timed(race, race.plan.marks)
    return out
  }
  /** The same lap again, at once: no loading, no menu. */
  pack.restart = () => {
    const race = host.race()
    if (!race?.local || race.net || race.mode === 'test') return false
    if (!['race', 'pause', 'award'].includes(host.screen())) return false
    pack.leaveReplay()
    if (race.plan?.marks) {
      const c = race.plan.course
      if (race.next !== undefined) race.chase = race.next
      race.next = undefined
      if (race.chase?.line !== c.shown) host.stage().setGhost(race.chase?.line)
      c.shown = race.chase?.line
    }
    Object.assign(race, { run: null, settled: null, link: null, rank: '' })
    host.again(race, 1)
    return true
  }
  acts.restart = () => {
    if (!pack.restart()) return false
  }

  // One key restarts: R, Backspace or Delete, as in other time trial games.
  addEventListener(
    'keydown',
    e => {
      if (e.target.closest?.('.invite-sheet')) return
      if (e.metaKey || e.ctrlKey || e.altKey || e.target.matches?.('input,select,textarea')) return
      if (e.key === 'Escape') {
        if (closeCard()) e.stopImmediatePropagation()
        else if (host.screen() === 'lobby') {
          seeking = null
          pack.net?.leave?.()
        }
        return
      }
      const race = host.race()
      if (!race?.plan?.marks || !['KeyR', 'Backspace', 'Delete'].includes(e.code)) return
      if (!['race', 'pause', 'award'].includes(host.screen())) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (!e.repeat) pack.restart()
    },
    true,
  )
  const input = pack.input
  let asked = false
  pack.input = (race, state) => {
    if (race.plan?.marks) {
      // Y on a controller restarts. Nothing else puts the rover back on the road here.
      if (state.recover && !asked) queueMicrotask(pack.restart)
      asked = state.recover
      state.recover = false
    }
    return input(race, state)
  }

  /** Before the game counts a finished run: medal, ghost gaps, the record. */
  pack.finish = (race, run) => {
    run.kind = pack.kindOf(race.players[race.me].loadout)
    run.close = race.close = moment(race)
    if (race.mode === 'bots') {
      const step = run.place === 1 ? 0.25 : run.place <= 3 ? 0.05 : -0.2
      profile.rivals = Math.max(0, Math.min(2, profile.rivals + step))
    }
    run.out = race.results.find(r => r.index === race.me)?.out ?? 0
    const c = race.plan?.course
    if (!c) return
    const { chase } = race
    run.day = c.day
    if (c.field) {
      run.medal = [null, 'gold', 'silver', 'bronze'][run.place] ?? null
      const before = bestOf(c)
      if (run.place === 1 && run.finished && (!before || ms(run.finished) < before))
        later(() => submit(race, c))
      return
    }
    run.medal = medal(run.finished, race.plan.reference)
    if (!run.finished) return
    const gaps = race.splits.map((t, k) => ms(t - (chase?.splits?.[k] ?? NaN)))
    run.chase = chase?.time ? { id: chase.id, time: chase.time, gaps } : null
    const before = bestOf(c)
    const better = !before || ms(run.finished) < before
    if (better) {
      c.best = race.line
      if (c.day) host.store('ghost-daily', { day: c.day, line: race.line })
    }
    // A challenge has its own rules, so its lap is no link to the circuit.
    if (!c.day)
      race.link = encode({
        track: race.track,
        time: run.finished,
        name: host.profile().name,
        skin: race.players[0].loadout.skin,
        path: race.local.actual.trace,
      })
    later(async () => {
      race.next = await chaseOf(c)
      if (better) await submit(race, c)
    })
  }
  const hasTable = c => net.can(c.day ? 'daily' : 'boards')
  async function submit(race, c) {
    // Without a table the lap is still handed over: pack.net keeps it and sends it later.
    if (!pack.net?.submit) return
    const { actual, inputs } = race.local
    const { run } = race
    const answer = await net.ask(
      'submit',
      { ok: false },
      {
        track: c.id,
        laps: c.laps,
        loadout: race.players[0].loadout,
        inputs: inputs.slice(0, actual.tick),
        time: run.finished,
        bestLap: run.bestLap,
        ...(c.day ? { daily: c.day } : {}),
      },
    )
    if (race.run !== run || !hasTable(c)) return
    const label = c.day ? 'Today' : 'World'
    const say = html => {
      race.rank = html
      const node = $('#rank')
      if (node && host.race() === race) node.innerHTML = html
    }
    say(
      answer.ok
        ? standingLine(label, { rank: answer.rank })
        : answer.text
          ? `<small>${esc(answer.text)}</small>`
          : '',
    )
    if (answer.ok) {
      // Who is next, in the world and among friends.
      const where = { ...(c.day ? { daily: c.day } : { track: c.id }), around: true, limit: 5 }
      const [world, crew] = await Promise.all([
        net.ask('board', null, where),
        net.can('friends') ? net.ask('board', null, { ...where, friends: true }) : null,
      ])
      if (race.run !== run) return
      const gap = s => s.toFixed(3)
      say(
        standingLine(label, standing(world) ?? { rank: answer.rank }, gap) +
          (crew?.total > 1 ? standingLine('Friends', standing(crew), gap) : ''),
      )
    }
    await table(c, c.day ? 'all' : 'around')
    race.next = await chaseOf(c)
  }

  // ---- tables ----
  const TABS = [
    ['day', 'Day', { span: 'day' }],
    ['week', 'Week', { span: 'week' }],
    ['all', 'All', { span: 'all' }],
    ['around', 'Near me', { span: 'all', around: true }],
    ['friends', 'Friends', { span: 'all', friends: true }],
  ]
  async function table(c, tab) {
    const [, , query] = TABS.find(t => t[0] === tab)
    const { span, ...only } = query
    const where = c.day ? { daily: c.day } : { track: c.id, kind: 'lap', span }
    const got = await net.ask('board', null, { ...where, ...only, limit: 10, offset: 0 })
    if (got)
      for (const r of got.rows)
        if (r.ghost && !c.rows.some(x => x.ghost === r.ghost)) c.rows.push(r)
    return got
  }
  let shown = { rows: [] }
  async function fill(c, tab) {
    c.tab = tab
    const node = $('#board')
    if (!node) return
    for (const n of ui.querySelectorAll('.table .tab')) {
      const on = n.dataset.act === 'board:' + tab
      n.classList.toggle('on', on)
      n.setAttribute('aria-selected', on)
    }
    if (!hasTable(c)) {
      const none = net.link === 'off' ? 'no connection.' : 'not open yet.'
      node.innerHTML = c.day
        ? page.own(profile.tries, profile.triedBy, 'Table of the day: ' + none)
        : page.own(profile.times[c.id], profile.by[c.id], 'World table: ' + none)
      return
    }
    node.innerHTML = page.board({ busy: true })
    const got = await table(c, tab)
    if (at !== c || c.tab !== tab || !$('#board')) return
    shown = got ?? { rows: [], why: 'No connection.' }
    $('#board').innerHTML = page.board(shown, now())
    ghostBox(c)
  }
  const ghostBox = c => {
    const node = !c.field && $('#ghost')
    if (node && at === c) node.innerHTML = page.ghostPick(picked(c), choices(c).length > 1)
  }

  // ---- pages ----
  pack.home = () =>
    host.garage(
      page.home({
        link: net.link,
        people: net.people,
        open: profile.days.last !== dayNow(),
        editor: !!pack.editor?.open,
        solo: pack.touch?.handheld ? soloTrack() : null,
      }),
      'home',
    )
  screens.home = pack.home
  /** The challenge of today in a few words. */
  const todayCard = () => {
    const d = daily(dayNow(), list.length)
    return {
      ...d,
      name: ruleOf(d.rule).name,
      rover: LOANERS[d.loaner]?.name ?? 'Your rover',
      best: profile.dailyBest[d.day] || 0,
      done: profile.days.last === d.day,
      medal: profile.dailyMedal[d.day] || 0,
      streak: streakNow(profile, d.day),
    }
  }
  screens.circuits = region => {
    inheritOld()
    const here = list[host.profile().track]?.region ?? 0
    host.menu(page.circuits(region ?? here, todayCard()), 'circuits', shotOf(host.profile().track))
    tellTime()
    choose.outline()
    measure()
  }
  const tabsOf = c =>
    !hasTable(c)
      ? [['own', c.day ? 'Your tries' : 'Your laps']]
      : TABS.filter(
          ([t]) =>
            (t !== 'friends' || net.can('friends')) && !(c.day && ['day', 'week'].includes(t)),
        ).map(([t, name]) => [t, c.day && t === 'all' ? 'Today' : name])
  function show(c) {
    inheritOld()
    const tabs = tabsOf(c)
    const tab = (tabs.find(t => t[0] === c.tab) ?? tabs.find(t => t[0] === 'all') ?? tabs[0])[0]
    host.menu(
      page.circuit({
        course: c,
        best: bestOf(c),
        tabs,
        tab,
        ghost: c.reference ? picked(c) : null,
        ghosts: choices(c).length,
        air: airOf(c),
        streak: c.day ? streakNow(profile, c.day) : 0,
      }),
      'circuit',
      shotOf(c.id),
    )
    tellTime()
    fill(c, tab)
    // The author lap takes a moment to drive, so the page stands first.
    later(() => {
      if (at !== c || host.screen() !== 'circuit') return
      reference(c)
      if (!c.day) settleOld(c.id, c.reference)
      const node = $('#ladder')
      if (node && !c.field) node.innerHTML = page.ladder(c.reference, bestOf(c), c.day)
      ghostBox(c)
    }, 60)
  }
  screens.track = id => {
    host.aim(id)
    show(circuit(id))
  }
  screens.daily = () => show(challenge())
  /** Light and weather of a course in a few words, from the areas that make them. */
  function airOf(c) {
    const mode = c.day ? 'daily' : 'trial'
    const words = [
      () => pack.light?.card?.(c.id, { mode, sky: c.sky }) ?? (c.sky && SKIES[c.sky].name),
      () => pack.weather?.next?.(c.id, mode, c.laps, c.sky)?.text,
    ]
    return words.flatMap(say => {
      try {
        const text = say()
        return typeof text === 'string' && text ? [text] : []
      } catch {
        return []
      }
    })
  }
  /** Hours and minutes until the next challenge. */
  function tellTime() {
    const min = Math.ceil(left(now()) / 6e4)
    const text = [Math.floor(min / 60), min % 60].map(n => String(n).padStart(2, '0')).join(':')
    for (const node of ui.querySelectorAll('[data-next-day]')) node.textContent = text
  }
  setInterval(tellTime, 5000)
  pack.menus.tell = tellTime
  /** Best laps from before Time attack count from now on. */
  let known = false
  function inheritOld() {
    if (known) return
    known = true
    inherit(profile, host.profile().pace)
    save()
  }
  function settleOld(id, time) {
    const has = worth(medal(profile.laps[id], time))
    if (has > (profile.tops[id] || 0)) {
      profile.tops[id] = has
      save()
      return true
    }
    return false
  }
  /** Medals of old laps, one circuit at a time while the list is open. */
  function measure() {
    const id = Object.keys(profile.laps).find(
      k => !profile.tops[k] && !measure.done.has(k) && list[k],
    )
    if (id === undefined) return
    measure.done.add(id)
    later(() => {
      if (host.screen() !== 'circuits') return measure.done.delete(id)
      if (settleOld(+id, pack.reference(+id))) {
        const node = $(`[data-track="${id}"] .medal-art`)
        if (node)
          node.outerHTML = page.medal(['bronze', 'silver', 'gold', 'author'][profile.tops[id] - 1])
      }
      measure()
    }, 120)
  }
  measure.done = new Set()

  screens.player = () => {
    host.garage(page.player({ me: net.me, card: pack.menus.mine }), 'player', 'garage')
    if (net.me?.tag && net.can('profiles') && !pack.menus.mine)
      net.ask('player', null, net.me.tag).then(card => {
        pack.menus.mine = card
        if (card && host.screen() === 'player' && document.activeElement?.id !== 'call-sign')
          screens.player()
      })
  }
  let decalNow = null
  screens.achievements = () => {
    host.garage(page.achievements(decalNow), 'achievements', 'garage')
  }
  screens.name = () => {
    host.garage(page.name(), 'name', 'garage')
    if (!host.settings().touch) $('#new-name')?.focus()
  }

  // ---- names ----
  async function rename(name) {
    const own = host.profile()
    const text = name.trim()
    if (!text || text === own.name) return true
    if (!NAME.test(text)) {
      host.notice('Use letters and numbers, up to 16.')
      return false
    }
    // Without an answer the new name stays; pack.net tells the server later.
    const got = net.can('profiles') ? await net.ask('rename', null, text) : null
    if (got && !got.ok) {
      host.notice(got.text ?? 'Choose another name.')
      return false
    }
    own.name = got?.name ?? text
    host.credit(0)
    return true
  }
  let onward = null // where to go once there is a name
  function goOn() {
    profile.seen.name = true
    save()
    const next = onward ?? pack.home
    onward = null
    next()
  }
  /** Before others see this player: ask for a name, once. */
  function named(next) {
    if (profile.seen.name || host.profile().name !== 'Racer') return next()
    onward = next
    screens.name()
  }
  acts['name-save'] = async () => {
    if (await rename($('#new-name')?.value ?? '')) goOn()
  }
  acts['name-skip'] = goOn
  ui.addEventListener('change', e => {
    if (e.target.id === 'call-sign' && host.screen() === 'player')
      rename(e.target.value).then(() => (e.target.value = host.profile().name))
  })
  ui.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.isComposing) return
    if (e.target.id === 'new-name') acts['name-save']()
    else if (e.target.id === 'moved') acts.recover()
    else if (e.target.id === 'ticket') acts.join()
    else if (e.target.id === 'call-sign') e.target.blur()
    else return
    e.stopPropagation()
  })

  // ---- online ----
  let seeking = null
  // The server has another version of the game than this page: until both are the
  // same, online races have the classic rules. A reload helps when the page is the
  // older one. When it did not help, the server is, and asking again would be a loop.
  const RELOADED = 'rover-rally-reloaded'
  const stale = () => {
    try {
      return !!net.other && sessionStorage.getItem(RELOADED) !== net.other
    } catch {
      return false
    }
  }
  acts['new-version'] = () => {
    sessionStorage.setItem(RELOADED, net.other)
    location.reload()
  }
  // Stickers of the game are always seen, like the livery. Own pictures only when wanted.
  const pictures = () =>
    net.first ? host.custom() : !!pack.paint3d?.design?.()?.items.some(i => i.id[0] === '#')
  let drawn = ''
  const loungeKey = () =>
    [net.link, net.can('choice'), net.first, stale(), pictures(), mine()?.name].join()
  // The circuit that the player chose for races with others, and whether it was the last way in.
  const { seen } = profile
  function mine() {
    const id = seen.circuit
    const c = Number.isInteger(id) ? choose.about(id) : null
    return c && { id, name: c.name, last: !!seen.chose }
  }
  /** Can people meet on this circuit? Else it is a race against bots there. */
  const meets = () => net.link !== 'off' && (net.link !== 'on' || net.can('choice'))
  pack.lounge = mode => {
    fromHome = false
    // The search ended without a room: race bots instead and say so.
    choose.close()
    if (seeking?.kind === 'queue' && !seeking.met) return bots(seeking.wish)
    // An invite can arrive before the first handshake. Redraw the disabled
    // Join button when the link comes up, keeping even a partly typed code.
    const entered = mode === 'refresh' ? $('#ticket') : null
    const editing = entered && entered === document.activeElement
    const code =
      entered?.value ??
      (mode === 'code' && !seeking ? new URLSearchParams(location.search).get('room') : '')
    seeking = null
    drawn = loungeKey()
    host.menu(
      page.online({
        link: net.link,
        first: net.first,
        reload: stale(),
        pictures: pictures(),
        mine: mine(),
        choice: net.can('choice'),
      }),
      'online',
      shotOf(40),
    )
    if (code || editing) {
      const ticket = $('#ticket')
      ticket.value = code.toUpperCase()
      if (editing && !ticket.disabled) {
        ticket.focus({ preventScroll: true })
        ticket.setSelectionRange(entered.selectionStart, entered.selectionEnd)
      }
      ticket.scrollIntoView({ block: 'nearest' })
    }
    // One of a player: ask for its name once.
    if (seen.circuit > 999 && !mine() && net.can('circuits'))
      net.ask('circuit', null, seen.circuit).then(c => {
        if (c) choose.learn(c)
        else delete seen.circuit
        if (c && !seeking && host.screen() === 'online') pack.lounge('refresh')
      })
    openRooms()
    if (net.can('friends'))
      net.ask('friends', []).then(friends => {
        if (friends.length && !$('#crew'))
          $('.lounge')?.insertAdjacentHTML('beforeend', page.crew(friends))
      })
  }
  screens.online = () => pack.lounge('hub')
  let last = []
  let upcoming = null
  /** The next race against bots. It is known before it starts: weather decides about tires. */
  function deal(wish) {
    if (list[wish]) return against(list[wish], false)
    // One race of four has the survival rule, on a circuit that suits it.
    const hard = Math.random() < 0.25 && list.some(c => CLOSING[c.id])
    const free = list.filter(c => !last.includes(c.id) && (!hard || CLOSING[c.id]))
    const next = pick(free.length ? free : list.filter(c => !hard || CLOSING[c.id]), Math.random)
    last = [...last, next.id].slice(-Math.min(12, list.length - 1))
    return against(next, hard)
  }
  function against(next, hard) {
    return {
      mode: 'bots',
      track: next.id,
      count: 6,
      laps: hard ? CLOSING[next.id] : Math.max(2, next.laps),
      rule: hard ? 'survival' : null,
      skill: Math.round(profile.rivals),
      seed: 1 + Math.floor(Math.random() * 1e9),
      turbo: true,
      items: ITEMS,
      sky: skyFor(next.region, Math.random),
      note:
        (hard ? RACES.survival.name + ' · ' : '') +
        (net.link === 'off' ? 'Bots, no connection' : 'Bots'),
    }
  }
  // A local race from the home screen never waits for a connection. Start
  // newcomers on the short training circuit, then follow the next-race card.
  let fromHome = false
  function soloTrack() {
    upcoming ??= profile.stats.races ? deal() : deal(0)
    return list[upcoming.track]
  }
  acts['race-now'] = () => {
    if (host.screen() !== 'home') return
    fromHome = true
    bots()
  }
  function bots(wish) {
    seeking = null
    // A circuit of a player comes from the server, and there is none.
    if (wish > 999) {
      host.notice('No connection. Choose one of the circuits of the game.', 4500)
      return screens.online()
    }
    const plan = Number.isInteger(wish) ? deal(wish) : (upcoming ?? deal())
    upcoming = null
    if (fromHome) plan.note = plan.rule ? RACES[plan.rule].name : ''
    pack.plans.bots = () => plan
    later(() => host.start('bots'), 0)
  }
  /** What the page after a race against bots says about the next one. */
  function ahead() {
    upcoming ??= deal()
    const track = host.circuit(upcoming.track)
    const own = pack.garage?.own
    return {
      track,
      laps: upcoming.laps,
      rule: upcoming.rule,
      sky: pack.weather?.of?.(upcoming, track)?.text,
      tires: TIRES.filter(t => own?.tires?.includes(t.id)),
      tire: own?.build?.tire,
    }
  }
  acts.tire = id => {
    const { own } = pack.garage
    if (!own.tires.includes(id)) return
    own.build.tire = id
    pack.garage.keep()
    host.jingle('fit')
    for (const node of ui.querySelectorAll('.up-next [data-act]')) {
      const on = node.dataset.act === 'tire:' + id
      node.classList.toggle('on', on)
      node.setAttribute('aria-pressed', on)
    }
  }
  async function seek(kind, options = {}) {
    if (net.link === 'off') {
      if (kind === 'queue') return bots(options.wish)
      return host.notice('No connection.')
    }
    const me = (seeking = { kind, met: false, wish: options.wish })
    if (pack.net?.join) {
      const got = await (kind === 'host'
        ? pack.net.host(options)
        : pack.net.join(
            kind === 'queue'
              ? { kind: 'quick', wish: options.wish }
              : { kind: 'code', code: options.code },
          ))
      if (got && got.ok === false && seeking === me) {
        if (kind === 'queue') return bots(options.wish)
        seeking = null
        host.notice(got.text ?? 'This room is not open.')
        screens.online()
      }
      return
    }
    // The published client gives up after a long time. Four seconds are enough.
    later(() => {
      if (seeking === me && !me.met && host.screen() === 'lobby') host.leaveNet()
    }, 4000)
    await host.seek(kind, options)
  }
  /** The circuit of the player, if the server knows it. */
  const wish = () => (host.profile().track < net.circuits ? host.profile().track : 0)
  acts.find = () => {
    seen.chose = false
    save()
    named(() => seek('queue', { track: wish(), skill: 1 }))
  }
  acts['find-mine'] = (id = seen.circuit) => {
    Object.assign(seen, { circuit: +id, chose: true })
    save()
    if (meets()) named(() => seek('queue', { track: wish(), skill: 1, wish: +id }))
    else bots(+id)
  }
  acts['find-pick'] = () =>
    choose.show({
      title: 'Choose circuit',
      label: 'Online',
      now: seen.circuit,
      others: meets(),
      pick: acts['find-mine'],
      back: screens.online,
    })
  /** After a race against bots: the next one somewhere else. */
  acts['next-pick'] = () => {
    const now = host.race()?.track.id
    host.leaveRace()
    choose.show({
      title: 'Next circuit',
      label: 'Online',
      now,
      pick: id => bots(id),
      back: screens.online,
    })
  }
  // The host of a room chooses while the others wait in it.
  acts['room-pick'] = () => {
    const back = () => pack.lobby(host.net()?.state)
    choose.show({
      title: 'Choose circuit',
      label: 'Room',
      now: net.room(host.net()?.state)?.track,
      others: true,
      most: net.circuits,
      room: true,
      pick(id) {
        host.net()?.configure({ track: id })
        back()
      },
      back,
    })
  }
  acts.laps = by => {
    const room = net.room(host.net()?.state)
    if (room) host.net().configure({ laps: Math.max(1, Math.min(9, room.laps + +by)) })
  }
  acts.create = () => void named(create)
  function create() {
    if (net.can('rooms')) {
      const { track, laps, skill, fill, ...room } = waits.opening(wish())
      return seek('host', { track, laps, skill, fill, equal: room.parts === 'equal', room })
    }
    seek('host', {
      track: wish(),
      laps: list[wish()].laps,
      skill: 1,
      fill: true,
      equal: true,
    })
  }
  acts['join-room'] = code => void named(() => seek('code', { code }))
  /** Rooms that their hosts have put on the list. */
  async function openRooms() {
    if (!net.can('rooms')) return
    const rows = await net.ask('rooms', [])
    const node = $('.lounge')
    if (!node || host.screen() !== 'online') return
    for (const r of rows) if (r.circuit) choose.learn(r.circuit)
    const html = rows.length ? page.openRooms(rows, choose.about) : ''
    const old = $('#open-rooms')
    if (old?.contains(document.activeElement)) return
    old?.remove()
    if (html) $('.friends-row').insertAdjacentHTML('afterend', html)
  }
  setInterval(() => host.screen() === 'online' && !document.hidden && openRooms(), 8000)
  // A phone can paste the invitation itself into the five-character field.
  ui.addEventListener('paste', event => {
    if (event.target.id !== 'ticket') return
    const text = event.clipboardData?.getData('text/plain')?.trim() ?? ''
    const code = text.match(/[?&]room=([A-Z2-9]{5})(?:[&#\s]|$)/i)?.[1] ?? text
    if (!/^[A-Z2-9]{5}$/i.test(code)) return
    event.preventDefault()
    event.target.value = code.toUpperCase()
  })
  acts.join = () => {
    const code = ($('#ticket')?.value ?? '').trim().toUpperCase()
    if (!/^[A-Z2-9]{5}$/.test(code)) return host.notice('A code has five letters or numbers.')
    named(() => seek('code', { code }))
  }
  acts['leave-net'] = () => {
    seeking = null
    if (!pack.net?.leave) return false
    pack.net.leave()
    return false
  }
  acts['next-race'] = () => bots()
  pack.exits.bots = () => (fromHome ? pack.home() : screens.online())
  pack.exits.trial = () => screens.track(host.profile().track)
  pack.exits.daily = () => screens.daily()
  pack.lobby = state => {
    const room = net.room(state)
    if (room && seeking && !seeking.met) {
      seeking.met = true
      if (Number.isInteger(seeking.wish) && !room.private && room.track !== seeking.wish)
        host.notice('This server picks the circuit.', 4000)
    }
    // The host looks at the pictures.
    if (choose.open?.room && room?.isHost && room.status === 'waiting') return
    choose.close()
    if (room?.circuit) choose.learn(room.circuit)
    if (room && waits.show(room)) return
    if (host.screen() === 'lobby' && room && patch(room)) return
    const held =
      host.screen() === 'lobby' &&
      ui.contains(document.activeElement) &&
      document.activeElement.dataset.act
    host.menu(
      page.lobby(room, {
        reactions: net.can('reactions') && !!room,
        about: choose.about,
        survival: net.can('survival'),
      }),
      'lobby',
      shotOf(list[room?.track] ? room.track : 40),
    )
    lobbyKey = keyOf(room)
    if (held) $(`[data-act="${held}"]:not(:disabled)`)?.focus()
    choose.outline()
    stand()
  }
  // The clock of the room ticks without drawing the page again: pictures stay and so does the focus.
  let lobbyKey = ''
  const keyOf = room => room && JSON.stringify({ ...room, wait: 0, rtt: 0 })
  function patch(room) {
    if (keyOf(room) !== lobbyKey) return false
    const node = $('#wait')
    if (node) node.textContent = Math.ceil(room.wait ?? 0)
    return true
  }

  // ---- pictures of rovers ----
  const looks = new Map()
  /** A cut-out picture of a rover, made by the garage view of the game. */
  function portrait(look) {
    const key = JSON.stringify(look)
    if (looks.has(key)) return looks.get(key)
    let url = ''
    try {
      const stage = host.stage()
      stage.pit({ ...host.kit(), ...look }, null, 'home')
      const from = host.canvas
      const w = 640
      const h = Math.round((w * from.height) / from.width)
      const all = document.createElement('canvas')
      all.width = w
      all.height = h
      const ctx = all.getContext('2d', { willReadFrequently: true })
      ctx.drawImage(from, 0, 0, w, h)
      const { data } = ctx.getImageData(0, 0, w, h)
      let [x0, y0, x1, y1] = [w, h, 0, 0]
      for (let y = 0; y < h; y += 2)
        for (let x = 0; x < w; x += 2)
          if (data[(y * w + x) * 4 + 3] > 200) {
            x0 = Math.min(x0, x)
            x1 = Math.max(x1, x)
            y0 = Math.min(y0, y)
            y1 = Math.max(y1, y)
          }
      if (x1 > x0) {
        const cut = document.createElement('canvas')
        const scale = from.width / w
        const size = Math.min(1, 420 / ((x1 - x0) * scale)) * scale
        cut.width = Math.round((x1 - x0 + 6) * size)
        cut.height = Math.round((y1 - y0 + 6) * size)
        cut
          .getContext('2d')
          .drawImage(
            from,
            (x0 - 3) * scale,
            (y0 - 3) * scale,
            (x1 - x0 + 6) * scale,
            (y1 - y0 + 6) * scale,
            0,
            0,
            cut.width,
            cut.height,
          )
        url = cut.toDataURL('image/webp', 0.9)
      }
    } catch {
      /* The paint of the rover stands there instead. */
    }
    looks.set(key, url)
    return url
  }
  /** Put pictures into the empty stands of a page, one per frame. */
  function stand() {
    const node = $('.stand:not([data-done])')
    if (!node) return
    node.dataset.done = ''
    const url = portrait(JSON.parse(node.dataset.look))
    if (url) node.innerHTML = `<img alt="" src="${url}">`
    host.stage().suspend()
    requestAnimationFrame(stand)
  }

  const waits = waiting(host, pack, {
    page,
    net,
    choose,
    pictureOf: look => looks.get(look),
    stand,
    openCard: (tag, row) => openCard(tag, row),
  })

  /** After a race with others: the place among all drivers, and among friends. */
  async function climbed(race) {
    if (!net.can('tables')) return
    const [all, crew] = await Promise.all([
      net.ask('drivers', null, { around: true, limit: 5 }),
      net.ask('friends', []),
    ])
    if (!all?.me || host.race() !== race) return
    const points = n => `${n} ${n === 1 ? 'point' : 'points'}`
    const own = among(crew, all.me)
    race.rank =
      standingLine('Drivers', standing(all, 'rating'), points) +
      (own.total > 1 ? standingLine('Friends', standing(own, 'rating'), points) : '')
    const node = $('#rank')
    if (node) node.innerHTML = race.rank
  }
  const charts = tables(host, pack, {
    page,
    net,
    today: todayCard,
    named,
    keep: got => (shown = got),
  })

  // ---- other players ----
  let card = null
  function drawCard() {
    $('.card-box')?.remove()
    const box = document.createElement('div')
    box.className = 'card-box'
    box.innerHTML = page.card({ ...card, friends: net.can('friends') })
    ui.append(box)
    box.querySelector('[data-first],button')?.focus()
    stand()
  }
  function closeCard() {
    if (!card) return false
    card = null
    const box = $('.card-box')
    box?.remove()
    return !!box
  }
  async function openCard(tag, row) {
    card = { row, busy: !!tag }
    const mine = card
    drawCard()
    if (!tag) return
    const [who, crew] = await Promise.all([
      net.ask('player', null, tag),
      net.can('friends') ? net.ask('friends', []) : [],
    ])
    if (card !== mine) return
    Object.assign(card, { who, busy: false, following: crew.some(f => f.tag === tag) })
    drawCard()
  }
  for (const name of ['kick', 'crown']) {
    const act = acts[name]
    acts[name] = id => {
      closeCard()
      act(id)
    }
  }
  acts.rival = k => {
    const row = k === 'me' ? shown.me : shown.rows[+k]
    if (row) openCard(row.tag, row)
  }
  acts.card = tag => void openCard(tag)
  acts['card-close'] = () => void closeCard()
  acts['chase-rival'] = () => {
    if (!at || !card?.row) return
    at.rival = card.row
    at.want = 'rival'
    closeCard()
    ghostBox(at)
  }
  acts.follow = async () => {
    const { who, following } = card
    card.following = !following
    drawCard()
    await net.ask('follow', null, who.tag, !following)
  }
  ui.addEventListener('click', e => {
    if (e.target.matches?.('[data-close]')) closeCard()
  })

  /** What is earned outside a race, as in the garage: count it now and say so. */
  pack.menus.award = () => {
    const got = award(profile, pack.facts, dayNow())
    if (!got.length) return got
    for (const a of got) profile.xp += xpOf(a)
    save()
    host.notice('New achievement: ' + got.map(a => a.name).join(', '))
    return got
  }

  // ---- reactions, results of a room ----
  acts.react = k => void pack.net?.react?.(+k)
  pack.menus.hear = event => {
    // Nobody came and the server did not start: race bots instead of waiting on.
    if (event?.type === 'late') {
      if (seeking?.kind === 'queue') return bots()
      host.notice('This race did not start.')
      return screens.online()
    }
    if (event?.type === 'room' && host.screen() === 'award') choose.ballot()
    if (event?.type === 'pings') waits.pings(event.pings)
    if (event) charts.heard(event)
    if (event?.type === 'react') {
      const race = host.race()
      const who =
        net.room(host.net()?.state)?.players.find(p => event.seat && p.id === event.seat) ??
        race?.players?.[event.player] ??
        net.room(host.net()?.state)?.players[event.player]
      const text = REACTIONS.find(r => r[0] === event.k)?.[1]
      if (!who || !text) return
      const node =
        ui.querySelector(`[data-seat="${event.seat}"]`) ??
        ui.querySelectorAll('.slot, .finish li')[event.player]
      const say = document.createElement('q')
      say.textContent = text
      node?.querySelector('q')?.remove()
      if (node) node.append(say)
      else host.notice(`${who.name}: ${text}`)
      later(() => say.remove(), 3200)
    } else if (event?.type === 'results') {
      const race = host.race()
      const mine = race && event.rows.find(r => r.player === race.me)
      if (!mine?.after) return
      race.rating = { before: mine.before, after: mine.after }
      const node = $('#rating')
      if (node) node.innerHTML = page.rating(race.rating)
      climbed(race)
    } else if (event?.type === 'link' && host.screen() === 'online') {
      if (!seeking && drawn !== loungeKey()) pack.lounge('refresh')
    } else if (event?.type === 'link' && host.screen() === 'home') {
      const node = $('.door[data-act="online"] small')
      if (node)
        node.textContent =
          net.link === 'off'
            ? 'Bots, no connection'
            : net.people > 1
              ? `${net.people} players online`
              : 'Race up to 5 rivals'
    }
  }
  pack.net?.on?.(pack.menus.hear)

  // ---- results ----
  /** A list of results that is longer than the screen fades out where it goes on. */
  function edge() {
    const node = $('.outcome')
    if (!node) return
    const mark = () =>
      node.classList.toggle('more', node.scrollHeight - node.scrollTop - node.clientHeight > 3)
    node.onscroll = mark
    mark()
  }
  addEventListener('resize', () => later(edge))
  pack.result = race => {
    later(edge)
    if (race.net) later(choose.ballot, 0)
    return outcome(race)
  }
  const outcome = race =>
    race.mode === 'test'
      ? null
      : race.plan?.marks
        ? page.lap(race, race.plan.course)
        : page.race(race, {
            reactions: !!race.net && net.can('reactions'),
            room: !!race.net && !!net.room()?.private,
            vote: !!race.net && net.can('choice') && !net.room()?.private && !race.watch,
            next: race.mode === 'bots' && !race.watch ? ahead() : null,
          })

  // ---- commands ----
  Object.assign(acts, {
    circuits: () => void pack.open('circuits'),
    events: () => void pack.open('circuits'),
    map: () => void pack.open('circuits'),
    returnRace: () => void (at ? show(at) : pack.home()),
    island: k => void screens.circuits(+k),
    track: id => void screens.track(+id),
    select: () => void (at ? show(at) : screens.track(host.profile().track)),
    daily: () => void pack.open('daily'),
    player: () => void screens.player(),
    achievements: () => void screens.achievements(),
    board: tab => void fill(at, tab),
    ghost: way => {
      const all = choices(at)
      const k = Math.max(
        0,
        all.findIndex(g => g.id === picked(at)?.id),
      )
      const next = all[(k + +way + all.length) % all.length]
      at.want = next.id
      if (['best', 'next', 'record', 'author', 'none'].includes(next.id)) {
        profile.chase = next.id
        save()
      }
      ghostBox(at)
      $(`#ghost [data-act="ghost:${way}"]`)?.focus()
    },
    start: () => {
      if (host.screen() !== 'circuit') return false
      // Midnight may have passed while the page stood.
      const c = at.day ? challenge() : at
      host.start(c.day ? 'daily' : 'trial', c.loadout ?? undefined)
    },
    decal: id => {
      decalNow = id
      for (const b of ui.querySelectorAll('.stuck-on')) {
        const on = b.dataset.act === 'decal:' + id
        b.classList.toggle('on', on)
        b.setAttribute('aria-pressed', on)
      }
      const item = [...ACHIEVEMENTS, ...earlier(profile)].find(a => a.id === id)
      const box = $('#decal-info')
      if (box && item) box.innerHTML = page.decalInfo(item)
    },
    share: (_, __, race) => void share(race),
    keys: async () => {
      const got = await net.ask('recovery', null)
      const box = $('#keys')
      if (!got?.code) return void host.notice(net.link === 'off' ? 'No connection.' : 'Not now.')
      if (box) box.innerHTML = page.keys(got.code)
      $('#moved')?.focus()
    },
    recover: async () => {
      const code = $('#moved').value.trim()
      if (!code) return
      const got = await net.ask('recover', { ok: false, text: 'No connection.' }, code)
      host.notice(got.ok ? 'This device has your online name now.' : (got.text ?? 'Wrong code.'))
      if (!got.ok || host.screen() !== 'player') return
      if (net.me?.name) host.profile().name = net.me.name
      host.credit(0)
      screens.player()
    },
    erase: async () => {
      const b = $('[data-act=erase]')
      if (!b.dataset.sure) {
        b.dataset.sure = 1
        b.textContent = 'Delete it now?'
        return
      }
      const got = await net.ask('erase', { ok: false })
      host.notice(got.ok ? 'Online data deleted.' : 'No connection.')
      if (host.screen() === 'player') screens.player()
    },
  })
  async function share(race) {
    const url = new URL(location.href)
    url.search = ''
    url.hash = 'duel=' + race.link
    const text = `${race.track.name}: ${host.time(race.run.finished)}. Beat my lap.`
    try {
      if (navigator.share && host.settings().touch)
        await navigator.share({ title: 'Rover Rally', text, url: url.href })
      else {
        await navigator.clipboard.writeText(text + ' ' + url.href)
        host.notice('Link copied')
      }
    } catch (error) {
      if (error?.name !== 'AbortError' && race === host.race()) showInvite(host, url.href)
    }
  }

  // The light on rare decals follows the pointer.
  ui.addEventListener(
    'pointermove',
    e => {
      if (host.settings().reduced || host.screen() !== 'achievements') return
      for (const svg of ui.querySelectorAll('.vinyl.got:not([data-rare="0"])')) {
        const r = svg.getBoundingClientRect()
        const x = ((e.clientX - r.left) / r.width) * 160
        const y = ((e.clientY - r.top) / r.height) * 120
        if (Math.abs(x - 80) < 420 && Math.abs(y - 60) < 420) shine(svg, x, y)
      }
    },
    { passive: true },
  )

  // Painted marks where split times are taken.
  const mount = pack.mount
  const unmount = pack.unmount
  let marks = null
  pack.mount = stage => {
    mount(stage)
    marks?.dispose()
    const race = host.race()
    marks = race?.plan?.marks ? gates(host.T, stage, race.plan.marks) : null
  }
  pack.unmount = () => {
    marks?.dispose()
    marks = null
    unmount()
  }

  focus(host, pack)

  /** After the first page: a lap in the link, a room in the link or the first name. */
  pack.boot = () => {
    const from = new URLSearchParams(location.hash.slice(1)).get('duel')
    if (from)
      try {
        const lap = decode(from, host.circuit)
        pack.friend = lap
        history.replaceState(null, '', location.pathname + location.search)
        screens.track(lap.track)
        host.notice(`${lap.name} drove ${host.time(lap.time)} here.`, 4500)
        return
      } catch (error) {
        host.notice(error.message, 4500)
      }
    if (host.screen() !== 'home') return
    const own = host.profile()
    const fresh =
      own.name === 'Racer' && !profile.seen.name && !profile.xp && !Object.keys(own.records).length
    // On touch, let the player drive first. named() still runs before joining a room.
    if (fresh && !pack.touch?.handheld) screens.name()
  }
}
