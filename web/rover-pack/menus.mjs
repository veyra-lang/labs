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
import { LOANERS, RACES, SKIES, loan, ruleOf, daily, today, dayKit } from './calendar.mjs'
import { dayRemaining } from './day-clock.mjs'
import { dayLeaders, paintDayRecord, personalRecord } from './day-page.mjs'
import { dailySession } from './day-session.mjs'
import { chooser } from './choose.mjs'
import { archivedMelt, meltChase, oldRoad } from './course/index.mjs'
import { solo } from './solo.mjs'
import { avatar } from './avatar.mjs'
import { chooseCountry, flag } from './country.mjs'
import { canOpenRecord, driverFrame, refreshDriver } from './driver-view.mjs'
import { roster, driverRow } from './roster.mjs'
import { showcase } from './showcase.mjs'
import { inspectRover } from './profile-view.mjs'
import { driverPaint } from './profile-look.mjs'
import { statusLine, raceState } from './match.mjs'
import { matchControls, liveRange } from './match-controls.mjs'
import { waiting } from './waiting.mjs'
import { shine } from './decals.mjs'
import { streakNow, turnTo } from './driver.mjs'
import { driverName } from './driver-name.mjs'
import { moment } from './drama.mjs'
import { decode, encode, line } from './duel.mjs'
import { showInvite } from './invite.mjs'
import { shareSource } from './mini/identity.mjs'
import { focus } from './focus.mjs'
import { gates } from './gates.mjs'
import { esc } from './hud.mjs'
import { pages, REACTIONS } from './pages.mjs'
import { rooms } from './rooms.mjs'
import { among, standing, standingLine, tables } from './tables.mjs'
import { clock, timed } from './splits.mjs'
import { TIRES } from './upgrades.mjs'
import { actionsOf, changedText } from './friends.mjs'
import { animateReceipt } from './tally.mjs'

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
  function driverNotice(who, text, ms) {
    host.notice(text, ms)
    const notice = document.getElementById('notice')
    if (notice?.textContent === text) notice.insertAdjacentHTML('afterbegin', avatar(who))
  }
  let sharing = false
  pack.sharing = () => sharing
  pack.menus = { page, net }
  const choose = chooser(host, pack, { page, net })
  const local = solo(host, pack, choose)

  // ---- Time attack: a course is a circuit, or the challenge of the day ----
  // What is known about the course on the screen: ghosts, table, reference.
  let at = null
  const open = (key, more) => {
    if (at?.key === key) return at
    const track = oldRoad({ track: more.id, day: more.day })
      ? archivedMelt()
      : host.circuit(more.id)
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
  const leaders = dayLeaders(host, pack, net)
  dailySession(host, pack, net)
  function challenge() {
    const d = daily(dayNow(), list.length)
    turnTo(profile, d.day)
    const loaner = LOANERS[d.loaner]
    const own = host.profile().kit
    const c = open('d' + d.day + ':' + own.kind, {
      id: d.track,
      day: d.day,
      laps: d.laps,
      rule: d.rule,
      field: RACES[d.rule]?.field ?? 0, // rovers in a race with rivals
      sky: d.sky,
      rover: loaner?.name ?? (pack.kindName(own.kind) || 'Your rover'),
      loadout: loaner ? loan(loaner, own) : null,
    })
    c.dailyRide = dayKit(d, own, c.track)
    return c
  }
  const bestOf = c => ms((c.day ? profile.dailyBest[c.day] : profile.laps[c.id]) || 0)
  function reference(c) {
    if (c.reference || c.field) return c.reference
    c.lap = pack.author(
      c.day
        ? {
            track: c.id,
            day: c.day,
            laps: c.laps,
            loadout: c.loadout ?? undefined,
            rule: c.rule,
            sky: c.sky,
          }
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
        tag: c.rival.tag,
        name: c.rival.name,
        time: c.rival.time,
        ghost: c.rival.ghost,
        kind: c.rival.kind,
      })
    return all
  }
  const picked = c => {
    const all = choices(c)
    if (!c.friend && c.want == null && (!profile.chase || (c.day && profile.chase !== 'none'))) {
      const rival = all.find(g => g.id === 'next') ?? all.find(g => g.id === 'record')
      if (rival) return rival
    }
    return chosen(all, c.want ?? (c.friend ? 'friend' : profile.chase))
  }
  /** The line of a ghost: 30 poses a second. */
  async function lineOf(c, ghost) {
    if (ghost.id === 'best') {
      if (c.best === undefined) {
        const kept = await host.store(c.day ? 'ghost-daily' : 'ghost-' + c.id)
        c.best =
          (c.day ? (kept?.day === c.day ? kept.line : null) : meltChase(c.track, kept)) ?? null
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
      c.lines.set(ghost.ghost, meltChase(c.track, shape(got.path), got.view?.legacyMelt))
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
    ...(c.day ? { dailyRide: c.dailyRide } : {}),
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
    const plan = c.field ? raceOf(c) : planOf(c)
    if (c.track.legacyMelt) plan.road = c.track
    return plan
  }
  // A race of the day has the same bots for everybody: the server drives it again.
  const dress = pack.grid
  pack.grid = (players, track, skill, seed, plan) => {
    if (!plan?.course?.field || !pack.arena?.grid) return dress?.(players, track, skill, seed, plan)
    const own = players[0].loadout
    const all = pack.arena.grid({
      track: track.id,
      day: plan.course.day,
      own,
      skill,
      seed,
      count: players.length,
    })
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
      if (e.target.closest?.('dialog')) return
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
      if (run.place === 1 && run.finished) void submit(race, c, run)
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
    // A retry reuses the race object and replaces its inputs. Capture the
    // completed attempt before waiting for a ghost or the results animation.
    void submit(race, c, run)
    later(async () => {
      const next = await chaseOf(c)
      if (race.run === run && race.results) race.next = next
    })
  }
  const hasTable = c => net.can(c.day ? 'daily' : 'boards')
  const recordKey = c => (c.day ? { daily: c.day } : { track: c.id })
  const official = c => (c.verified?.tag === net.me?.tag ? c.verified : null)
  function rememberRank(c, board) {
    if (board) c.verified = board.me?.mine && board.me.time > 0 ? board.me : null
  }
  function paintRecord(c) {
    if (c.day) {
      paintDayRecord(host, pack, c.day, c.top ? { ...c.top, me: official(c) } : null)
      return
    }
    const node = $('.lap-personal')
    if (!node) return
    const pb = personalRecord(bestOf(c), official(c), pack.net?.pendingRun?.(recordKey(c)))
    if (!pb.time) return
    const value = node.querySelector('.big-time')
    if (value) {
      value.classList.remove('none')
      value.textContent = host.time(pb.time)
    }
    const label = node.querySelector('.subhead')
    if (label) label.textContent = pb.status === 'Pending' ? 'Pending' : pb.status + ' best'
  }

  async function submit(race, c, run) {
    if (!pack.net?.submit) return
    const label = c.day ? 'Today' : 'World'
    const checked = official(c)
    // PB belongs to this device. A slower lap can still be the driver's
    // first verified time, or a better time than the existing server entry.
    if (checked && checked.time <= run.finished) {
      race.rank = standingLine(label, { rank: checked.rank })
      return
    }
    const local = race.local
    const { actual, inputs } = local
    if (!inputs?.length || !actual?.tick) {
      race.rank = '<small>Local only · Race again to post a time</small>'
      return
    }
    const current = () => race.local === local && race.run === run && !!race.results
    const say = html => {
      race.rank = html
      const node = $('#rank')
      if (node && host.race() === race) node.innerHTML = html
    }
    race.rank = '<small>Pending · Checking run</small>'
    const answer = await net.ask(
      'submit',
      { ok: false },
      {
        track: c.id,
        laps: c.laps,
        loadout: race.plan.dailyRide ?? race.players[0].loadout,
        inputs: inputs.slice(0, actual.tick),
        time: run.finished,
        bestLap: run.bestLap,
        ...recordKey(c),
      },
    )
    if (!current()) return
    if (!answer.ok) {
      const queued = pack.net.pendingRun?.(recordKey(c))
      const note = queued
        ? pack.net.state?.other
          ? 'Pending · Waiting for game update'
          : 'Pending · Will retry automatically'
        : answer.text || 'Race again to verify your time'
      say(`<small>${queued ? '' : 'Local only · '}${esc(note)}</small>`)
      return
    }
    say(standingLine(label, { rank: answer.rank }))
    if (!hasTable(c)) return
    const where = { ...recordKey(c), around: true, limit: 5 }
    const [world, crew] = await Promise.all([
      net.ask('board', null, where),
      net.can('friends') ? net.ask('board', null, { ...where, friends: true }) : null,
    ])
    if (!current()) return
    rememberRank(c, world)
    const gap = s => s.toFixed(3)
    say(
      standingLine(label, standing(world) ?? { rank: answer.rank }, gap) +
        (crew?.total > 1 ? standingLine('Friends', standing(crew), gap) : ''),
    )
    await table(c, c.day ? 'all' : 'around')
    if (!current()) return
    const next = await chaseOf(c)
    if (current()) race.next = next
  }

  // ---- tables ----
  const TABS = [
    ['all', 'All', { span: 'all' }],
    ['day', 'Day', { span: 'day' }],
    ['week', 'Week', { span: 'week' }],
    ['around', 'Near me', { span: 'all', around: true }],
    ['friends', 'Friends', { span: 'all', friends: true }],
  ]
  async function table(c, tab) {
    const [, , query] = TABS.find(t => t[0] === tab)
    const { span, ...only } = query
    const where = c.day ? { daily: c.day } : { track: c.id, kind: 'lap', span }
    const got = await net.ask('board', null, { ...where, ...only, limit: 10, offset: 0 })
    if (tab === 'all' || tab === 'around') rememberRank(c, got)
    if (c.day && tab === 'all') {
      c.top = got
      leaders.update(c.day, got)
    }
    if (got)
      for (const r of got.rows) {
        if (!r.ghost) continue
        const k = c.rows.findIndex(x => x.id === r.id)
        if (k === -1) c.rows.push(r)
        else c.rows[k] = r
      }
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
    const label = $('[data-pace-leader]')
    if (label) label.replaceChildren()
    paintRecord(c)
    if (!hasTable(c)) {
      const none = net.link === 'off' ? 'no connection.' : 'not open yet.'
      node.innerHTML = c.day
        ? page.own(profile.tries, profile.triedBy, 'Table of the day: ' + none)
        : page.own(profile.times[c.id], profile.by[c.id], 'World table: ' + none)
      return
    }
    node.innerHTML = page.board({ busy: true })
    const got = await table(c, tab)
    if (at !== c || c.tab !== tab || !node.isConnected) return
    shown = got ?? { rows: [], why: 'No connection.' }
    $('#board').innerHTML = page.board(shown, now())
    paintRecord(c)
    const leader = $('[data-pace-leader]')
    if (leader) {
      const first = shown.rows?.find(r => r.rank === 1)
      const label =
        tab === 'day'
          ? 'Today'
          : tab === 'week'
            ? 'This week'
            : tab === 'friends'
              ? 'Friends'
              : 'World'
      leader.innerHTML = first
        ? `<p class="kicker">${label} leader</p><button data-act="rival:0">${driverRow(first, '', pack.kindName(first.kind))}<b>${host.time(first.time)}</b></button>`
        : shown.total === 0
          ? '<p class="quiet">Set the first time.</p>'
          : ''
    }
    pack.roster?.mount(node.closest('.course-page'))
    ghostBox(c)
  }
  const ghostBox = c => {
    const node = !c.field && $('#ghost')
    if (node && at === c) node.innerHTML = page.ghostPick(picked(c), choices(c).length > 1)
  }

  // ---- pages ----
  pack.home = () => {
    pack.visits?.local()
    return pack.garage?.first
      ? welcome()
      : host.garage(
          page.home({
            link: net.link,
            people: net.people,
            open: profile.days.last !== dayNow(),
            editor: !!pack.editor?.open,
            solo: local.home(),
            today: todayCard(),
            activity: net.activity,
          }),
          'home',
        )
  }
  screens.home = pack.home
  /** The challenge of today in a few words. */
  const todayCard = () => {
    const d = daily(dayNow(), list.length)
    return {
      ...d,
      remaining: dayRemaining(now()),
      name: ruleOf(d.rule).name,
      rover: LOANERS[d.loaner]?.name ?? (pack.kindName(host.profile().kit.kind) || 'Your rover'),
      leader: leaders.get()?.rows?.[0] ?? null,
      best: profile.dailyBest[d.day] || 0,
      done: profile.days.last === d.day,
      medal: profile.dailyMedal[d.day] || 0,
      streak: streakNow(profile, d.day),
    }
  }
  // Fill the real world records without moving the circuit selector.
  async function showLeaders() {
    const root = $('.circuits:not(.choose)')
    if (!root || !net.can('tables')) return
    const got = await net.ask('records', null, { span: 'all' })
    if (!root.isConnected || !got) return
    const top = new Map(got.rows.map(r => [r.track, r]))
    for (const el of root.querySelectorAll('[data-lap-leader]')) {
      const id = +el.dataset.lapLeader,
        r = top.get(id),
        own = profile.laps[id]
      if (!r) continue
      const gap = own && own > r.time + 0.0005 ? '+' + (own - r.time).toFixed(3) : ''
      el.innerHTML = `${avatar(r)}<b>${flag(r.country)}${esc(r.name)}</b><em>${host.time(r.time)}</em>${gap ? `<small>${gap}</small>` : ''}`
      el.setAttribute(
        'aria-label',
        `Leader ${r.name} ${host.time(r.time)}${gap ? ', you ' + gap : ''}`,
      )
    }
  }
  screens.circuits = region => {
    inheritOld()
    const here = list[host.profile().track]?.region ?? 0
    host.menu(page.circuits(region ?? here, todayCard()), 'circuits', shotOf(host.profile().track))
    tellTime()
    choose.outline()
    measure()
    showLeaders()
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
      if (node && !c.field) node.innerHTML = page.ladder(c.reference, bestOf(c), c.day, c.id)
      ghostBox(c)
    }, 60)
  }
  screens.track = id => {
    host.aim(id)
    show(circuit(id))
  }
  screens.daily = () => show(challenge())
  pack.net?.on?.(e => {
    if (e.type === 'record' && at && at.id === e.track && (at.day || undefined) === e.daily) {
      const c = at
      if (host.screen() === 'circuit') {
        paintRecord(c)
        if (e.phase === 'accepted' && hasTable(c) && c.tab !== 'own') void fill(c, c.tab)
      }
      if (e.retry && e.phase !== 'pending' && host.screen() === 'award') {
        const race = host.race()
        const run = race?.run
        if (race?.plan?.course === c && run?.finished === e.time) {
          const display = text => {
            if (host.race() !== race || race.run !== run || host.screen() !== 'award') return
            race.rank = text
            const node = $('#rank')
            if (node) node.innerHTML = text
          }
          if (e.phase === 'accepted')
            void table(c, c.day ? 'all' : 'around').then(board => {
              if (board?.me)
                display(standingLine(c.day ? 'Today' : 'World', { rank: board.me.rank }))
            })
          else display('<small>Local only · Race again to verify your time</small>')
        }
      }
    }
    if (
      e.type === 'link' &&
      at &&
      host.screen() === 'circuit' &&
      !$('.card-box') &&
      hasTable(at) === (at.tab === 'own')
    )
      show(at)
  })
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
  // Never count down a stale day under a modal. On return, resolve from the
  // current timestamp instead of subtracting timer callbacks missed in sleep.
  function tellTime() {
    const featured = $('[data-race-day]')
    if (
      featured &&
      Number(featured.dataset.raceDay) !== dayNow() &&
      !$('dialog[open],.card-veil')
    ) {
      if (host.screen() === 'circuit' && at?.day) return screens.daily()
      if (host.screen() === 'home') return pack.home()
      if (host.screen() === 'circuits') {
        const current = $('.circuits [aria-selected=true]')?.dataset.act
        return screens.circuits(current ? Number(current.split(':')[1]) : undefined)
      }
    }
    if (!featured && !$('[data-next-day]')) return
    leaders.refresh()
    const text =
      featured && Number(featured.dataset.raceDay) !== dayNow() ? '00:00:00' : dayRemaining(now())
    for (const node of ui.querySelectorAll('[data-next-day],[data-day-clock]')) {
      if (node.textContent !== text) node.textContent = text
    }
  }
  // One wake-up per visible second on the relevant menus only. Invalidating
  // a page cancels the previous handle. No timer DOM work on a racing frame.
  let tickDay
  function scheduleDay() {
    clearTimeout(tickDay)
    if (document.hidden) return
    const hasClock = ui.querySelector('[data-race-day],[data-next-day]')
    if (hasClock) tellTime()
    if (hasClock) tickDay = setTimeout(scheduleDay, Math.max(60, 1008 - (now() % 1000)))
  }
  document.addEventListener('visibilitychange', scheduleDay)
  window.addEventListener('pageshow', scheduleDay)
  pack.menus.dayScreen = () => queueMicrotask(scheduleDay)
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

  showcase(host, pack)
  roster(host, pack)
  let personal = null
  pack.visitChanged = () => {
    if (host.screen() === 'player' && personal?.root?.isConnected && personal.tab === 'overview')
      refreshDriver(host, pack, personal)
  }
  const updateFlag = async () => {
    const state = personal
    const tag = net.me?.tag
    if (!tag || !state?.self || !state.root?.isConnected || state.tag !== tag) return
    const wanted = net.me?.country ?? ''
    if (state.requestedCountry === wanted) return
    state.requestedCountry = wanted
    const profile = await net.ask('player', null, tag)
    if (state.requestedCountry !== wanted) return
    delete state.requestedCountry
    if (!profile || state !== personal || profile.tag !== net.me?.tag || !state.root.isConnected)
      return
    pack.menus.mine = state.who = profile
    refreshDriver(host, pack, state)
  }
  acts.country = () =>
    void chooseCountry(host, pack, () => {
      if (host.screen() === 'tables') void acts['table-refresh']()
      else void updateFlag()
    })
  screens.player = () => {
    const tag = net.me?.tag
    const data = pack.menus.mine?.tag === tag ? pack.menus.mine : null
    const state = (personal = { tag, self: true, who: data, tab: 'overview', busy: !!tag })
    host.menu(driverFrame(host, pack, state), 'player', null)
    state.root = $('.driver-file')
    refreshDriver(host, pack, state)
    stand()
    if (!tag || !net.can('profiles')) return
    net.ask('player', null, tag).then(who => {
      if (personal !== state || !state.root?.isConnected || !who) return
      pack.menus.mine = state.who = who
      state.busy = false
      refreshDriver(host, pack, state)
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
  const rename = driverName(host, pack)
  let onward = null // where to go once there is a name
  let submittingName = false
  const chooseFirst = () => pack.open('rover', 'first')
  function welcome() {
    if (profile.seen.name) return chooseFirst()
    onward = chooseFirst
    screens.name()
    pack.connect?.()
  }
  acts['starter-back'] = () => {
    if (!pack.garage.first) return
    profile.seen.name = false
    save()
    welcome()
  }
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
    const field = $('#new-name')
    if (submittingName || !field) return
    submittingName = true
    const submit = $('[data-act=name-save]')
    if (submit) submit.disabled = true
    try {
      if ((await rename(field.value)) && field.isConnected) goOn()
    } finally {
      if (submit?.isConnected) submit.disabled = false
      submittingName = false
    }
  }
  acts['name-skip'] = () => {
    if (!submittingName) goOn()
  }
  ui.addEventListener('change', e => {
    if (e.target.id === 'call-sign' && host.screen() === 'player')
      rename(e.target.value).then(() => (e.target.value = host.profile().name))
  })
  ui.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.isComposing) return
    if (e.target.id === 'new-name') acts['name-save']()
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
  matchControls(host, pack)
  function mine() {
    const id = seen.circuit
    const c = Number.isInteger(id) ? choose.about(id) : null
    return c && { id, name: c.name, last: !!seen.chose }
  }
  const meets = () => net.link === 'on' && net.can('choice')
  let invited = false
  let ticketDraft = ''
  function validateTicket(message = '') {
    const input = $('#ticket'),
      join = $('[data-act="join"]')
    if (!input || !join) return
    const code = input.value.trim().toUpperCase()
    ticketDraft = code
    const valid = /^[A-Z2-9]{5}$/.test(code)
    join.disabled = net.link !== 'on' || !valid
    const hint = $('#ticket-help')
    if (hint) {
      const reason =
        message || (code.length >= 5 && !valid ? 'Use five letters or digits 2–9.' : '')
      hint.textContent = reason
      hint.hidden = !reason
      input.setAttribute('aria-invalid', String(!!reason))
    }
  }
  ui.addEventListener('input', e => {
    if (e.target.id === 'ticket') validateTicket()
  })
  ui.addEventListener('change', e => {
    if (e.target.dataset.option === 'share') sharing = e.target.checked
  })
  pack.lounge = (mode, initialCode = '') => {
    choose.close()
    pack.leavePit?.()
    if (mode !== 'refresh') invited = mode === 'code'
    if (net.link === 'unknown') pack.connect?.()
    // An invite can arrive before the first handshake. Redraw the disabled
    // Join button when the link comes up, keeping even a partly typed code.
    const entered = mode === 'refresh' ? $('#ticket') : null
    const editing = entered && entered === document.activeElement
    const code =
      entered?.value ??
      (mode === 'code' && !seeking
        ? initialCode || new URLSearchParams(location.search).get('room') || ticketDraft
        : ticketDraft)
    const scroll = $('.match-hub')?.scrollTop ?? 0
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
        rooms: net.can('rooms'),
        activity: net.activity,
        people: net.people,
        human: net.can('matchmaking'),
        ranked: net.can('ranked'),
        me: net.me,
        filters: net.can('matchSetup') ? pack.searchOptions() : null,
        invite: invited && !!code,
      }),
      'online',
      null,
    )
    if (mode === 'refresh') $('.match-hub').scrollTop = scroll
    pack.paintRank?.()
    if (code || editing) {
      const ticket = $('#ticket')
      ticket.value = code.toUpperCase()
      if (editing && !ticket.disabled) {
        ticket.focus({ preventScroll: true })
        ticket.setSelectionRange(entered.selectionStart, entered.selectionEnd)
      }
      if (editing || invited) ticket.scrollIntoView({ block: 'nearest' })
    }
    validateTicket()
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
        if (friends.length && !$('.hub-friends .crew'))
          $('.hub-friends')?.insertAdjacentHTML(
            'beforeend',
            '<h2 class="subhead">Friends</h2>' + page.crew(friends),
          )
      })
  }
  screens.online = () => pack.lounge('hub')
  function ahead() {
    const upcoming = local.following()
    const track = host.circuit(upcoming.track)
    const own = pack.garage?.own
    return {
      track,
      laps: upcoming.laps,
      rule: upcoming.rule,
      note: upcoming.note,
      count: upcoming.count,
      sky: pack.weather?.of?.(upcoming, track)?.text,
      tires: TIRES.filter(t => own?.tires?.includes(t.id)),
      tire: own?.build?.tire,
    }
  }
  acts.tire = id => {
    const { own } = pack.garage
    if (!own.tires.includes(id)) return
    if (
      !pack.garage.change(() => {
        own.build.tire = id
      })
    )
      return
    host.jingle('fit')
    for (const node of ui.querySelectorAll('.up-next [data-act]')) {
      const on = node.dataset.act === 'tire:' + id
      node.classList.toggle('on', on)
      node.setAttribute('aria-pressed', on)
    }
  }
  async function seek(kind, options = {}) {
    if (net.link !== 'on') {
      screens.online()
      return host.notice('No connection. Solo races are available offline.')
    }
    const me = (seeking = { kind, met: false, wish: options.wish })
    if (pack.net?.join) {
      const got = await (kind === 'host'
        ? pack.net.host(options)
        : pack.net.join(
            kind === 'queue'
              ? { kind: 'quick', wish: options.wish, ranked: options.ranked, match: options.match }
              : { kind: 'code', code: options.code },
          ))
      if (got && got.ok === false && seeking === me) {
        seeking = null
        screens.online()
        if (got.why !== 'left') {
          if (kind === 'code' && options.code === ticketDraft) {
            validateTicket(got.text || 'Check the code and try again.')
            $('#ticket')?.scrollIntoView({ block: 'nearest' })
          } else host.notice(got.text || 'Could not join this race.')
        }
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
  let linkingGarage = false
  const matchNow = ranked =>
    named(async () => {
      if (linkingGarage) return
      if (ranked && pack.sync?.linked) {
        linkingGarage = true
        try {
          await pack.sync.flush()
          if (host.screen() !== 'online') return
        } catch {
          return host.notice('Couldn’t sync your rover. Check your connection and try again.')
        } finally {
          linkingGarage = false
        }
      }
      return seek('queue', {
        ranked,
        match: net.can('matchSetup') ? pack.searchOptions() : undefined,
      })
    })
  acts['quick-play'] = () => void matchNow(false)
  acts.find = () => {
    if (pack.rankEntry?.()) return
    if (net.can('ranked')) return void matchNow(true)
    const track = meets() && mine()?.last ? mine().id : undefined
    named(() => seek('queue', { track: wish(), skill: 1, wish: track }))
  }
  acts['find-any'] = () => {
    seen.chose = false
    save()
    if (host.screen() === 'lobby') {
      seeking = null
      host.quit()
      return seek('queue', { track: wish(), skill: 1 })
    }
    screens.online()
  }
  acts['find-pick'] = () =>
    choose.show({
      title: 'Choose circuit',
      label: 'Online',
      now: seen.circuit,
      others: meets(),
      pick(id) {
        Object.assign(seen, { circuit: id, chose: true })
        save()
        screens.online()
      },
      back: screens.online,
    })
  acts['race-offline'] = () => {
    const id = seeking?.wish ?? net.room()?.track
    seeking = null
    if (host.net()) host.quit()
    return local.against(id)
  }
  acts['try-online'] = () => {
    if (navigator.onLine === false) return host.notice('No connection.')
    pack.connect?.()
    pack.lounge('refresh')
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
  acts.create = visibility => void named(() => create(visibility === 'public'))
  function create(listed) {
    if (net.can('rooms')) {
      const { track, laps, skill, fill, ...room } = waits.opening(wish(), listed)
      return seek('host', { track, laps, skill, fill, equal: room.parts === 'equal', room })
    }
    seek('host', {
      track: wish(),
      laps: list[wish()].laps,
      skill: 1,
      fill: true,
      equal: false,
    })
  }
  acts['join-room'] = code => void named(() => seek('code', { code }))
  // A delayed reply belongs only to the list that requested it.
  let roomCount = -1
  let fetching = null
  async function openRooms() {
    const list = $('#open-rooms')
    if (!list || fetching === list || !net.can('rooms')) return
    fetching = list
    const rows = await net.ask('rooms', null)
    if (fetching === list) fetching = null
    if (!list.isConnected) return
    if (rows) for (const r of rows) if (r.circuit) choose.learn(r.circuit)
    roomCount = rows?.length ?? -1
    const count = $('[data-open]')
    if (count)
      count.textContent = !rows
        ? 'Refresh'
        : rows.length
          ? rows.length + ' public'
          : 'No rooms open'
    const html = page.openRooms(rows, choose.about)
    if (list.saved === html) return
    const held = list.contains(document.activeElement) && document.activeElement.dataset.act
    list.innerHTML = list.saved = html
    if (held) list.querySelector(`[data-act="${held}"]`)?.focus({ preventScroll: true })
  }
  acts['refresh-rooms'] = () => {
    const el = $('[data-act="refresh-rooms"] .icon')
    if (!host.settings().reduced)
      el?.animate([{ transform: 'none' }, { transform: 'rotate(-360deg)' }], { duration: 430 })
    return openRooms()
  }
  setInterval(() => host.screen() === 'online' && !document.hidden && openRooms(), 5000)
  // A phone can paste the invitation itself into the five-character field.
  ui.addEventListener('paste', event => {
    if (event.target.id !== 'ticket') return
    const text = event.clipboardData?.getData('text/plain')?.trim() ?? ''
    const code = text.match(/[?&]room=([A-Z2-9]{5})(?:[&#\s]|$)/i)?.[1] ?? text
    if (!/^[A-Z2-9]{5}$/i.test(code)) return
    event.preventDefault()
    event.target.value = code.toUpperCase()
    validateTicket()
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
  pack.exits.trial = () => screens.track(host.profile().track)
  pack.exits.daily = () => screens.daily()
  pack.lobby = state => {
    const room = net.room(state)
    pack.queueScreen?.(room)
    if (room) ticketDraft = ''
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
    if (room?.match && room.searching && $('.mp-search')?.dataset.room === room.code) {
      liveRange($('.mp-search'), room, room.queued)
      return
    }
    if (host.screen() === 'lobby' && room && patch(room)) return
    const previousTop = $('.mp-board')?.scrollTop ?? 0
    const overlay = ui.querySelector('dialog.match-options[open]')
    const stage = $('.mp-stage')
    // Confirmations and tire changes arrive while another driver has
    // their garage open. Keep the dialog and focus alive through them.
    if (
      room?.match &&
      room.confirming &&
      stage?.dataset.room === room.code &&
      overlay &&
      !stage.classList.contains('mp-search')
    ) {
      stage.outerHTML = page.lobby(room, { about: choose.about })
      $('.mp-board').scrollTop = previousTop
      stand()
      lobbyKey = keyOf(room)
      return
    }
    const held =
      host.screen() === 'lobby' &&
      ui.contains(document.activeElement) &&
      document.activeElement.dataset.act
    host.menu(
      page.lobby(room, {
        filtered: Number.isInteger(seeking?.wish),
        reactions: net.can('reactions') && !!room,
        about: choose.about,
        survival: net.can('survival'),
      }),
      'lobby',
      shotOf(list[room?.track] ? room.track : 40),
    )
    lobbyKey = keyOf(room)
    if (room?.match) {
      const board = $('.mp-board')
      if (board) board.scrollTop = previousTop
      if (room.searching) liveRange($('.mp-search'), room, room.queued)
    }
    if (held) $(`[data-act="${held}"]:not(:disabled)`)?.focus()
    choose.outline()
    stand()
  }
  // The clock of the room ticks without drawing the page again: pictures stay and so does the focus.
  let lobbyKey = ''
  const keyOf = room => room && JSON.stringify({ ...room, wait: 0, queued: 0, rtt: 0 })
  function patch(room) {
    if (keyOf(room) !== lobbyKey) return false
    const node = $('#wait')
    if (node) node.textContent = Math.ceil(room.wait ?? 0)
    return true
  }

  // ---- pictures of rovers ----
  const looks = new Map()
  /** A cut-out picture of a rover, made by the garage view of the game. */
  function portrait(look, mine, art, identity = '') {
    if (mine) art = host.paint3d?.worn?.()
    const key = (mine ? 'me:' + host.profile().selected + ':' : identity) + JSON.stringify(look)
    const reusable = !art?.atlas && !Object.keys(art?.pics ?? {}).length
    if (reusable && looks.has(key)) return looks.get(key)
    let url = ''
    try {
      const stage = host.stage()
      stage.pit({ ...host.kit(), ...look }, art, 'home', mine ? host.profile().wear : null)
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
    if (!reusable) return url
    if (looks.size >= 48) looks.delete(looks.keys().next().value)
    looks.set(key, url)
    return url
  }
  /** Put pictures into the empty stands of a page, one per frame. */
  async function stand() {
    const node = $('.stand:not([data-done])')
    if (!node) return
    node.dataset.done = ''
    const room = net.room()
    const member = room?.players.find(r => r.id === +node.dataset.seatPortrait)
    const mine = !!node.closest('.mine') || node.hasAttribute('data-self')
    let art = null,
      identity = ''
    const sheet = member?.sheet
    const shared = node.dataset.stickers
    if (!mine && node.hasAttribute('data-profile-portrait') && card?.root?.contains(node)) {
      art = await driverPaint(host, pack, card).catch(() => null)
      identity = 'card:' + (shared || '') + ':' + (sheet ?? '') + ':'
    } else if (!mine && (Number.isInteger(sheet) || shared)) {
      const data = Number.isInteger(sheet)
        ? await pack.net.paint(sheet)
        : { code: shared, pics: [] }
      if (data) art = await pack.paint3d.receive(data).catch(() => null)
      identity =
        room?.code && sheet != null
          ? room.code + ':' + sheet + ':'
          : 'sticker:' + (shared || '') + ':'
    }
    if (
      node.isConnected &&
      [
        'lobby',
        'player',
        'tables',
        'online',
        'circuit',
        'circuits',
        'award',
        'workshop',
        'built',
      ].includes(host.screen())
    ) {
      const url = portrait(JSON.parse(node.dataset.look), mine, art, identity)
      if (url) node.innerHTML = `<img alt="" src="${url}">`
      if (art) node.dataset.decorated = 'true'
      host.stage().suspend()
    }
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
      standingLine('World', standing(all, 'rating'), points) +
      (own.total > 1 ? standingLine('Friends', standing(own, 'rating'), points) : '')
    const node = $('#rank')
    if (node) node.innerHTML = race.rank
  }
  const charts = tables(host, pack, {
    page,
    net,
    today: todayCard,
    named,
    inspectTrack: (id, span) => {
      circuit(id).tab = span
      screens.track(id)
    },
    chase: (row, day) => {
      const c = challenge()
      if (c.day === day && row.ghost && !row.mine) {
        c.rival = row
        c.want = 'rival'
      }
      show(c)
    },
  })

  // ---- other players ----
  let card = null
  pack.net.on(event => {
    if (event.type !== 'wrap-removed' || !card?.root?.isConnected || card.who?.wrap !== event.stamp)
      return
    card.closeView?.()
    card.photo = null
    delete card.who.wrap
    card.root.querySelector('.pilot-machine')?.replaceChildren()
    refreshDriver(host, pack, card)
    stand()
  })
  function closeCard() {
    if (!card) return false
    const previous = card
    card = null
    const wasOpen = !!previous.root?.isConnected
    previous.observer?.disconnect()
    previous.closeView?.()
    previous.photo = null
    previous.box?.remove()
    if (wasOpen && previous.trigger?.isConnected) previous.trigger.focus({ preventScroll: true })
    return wasOpen
  }
  async function openCard(tag, row) {
    closeCard()
    const box = document.createElement('div')
    const mine = (card = {
      row,
      tag,
      tab: 'overview',
      busy: !!tag,
      trigger: document.activeElement,
      box,
    })
    box.className = 'card-box'
    box.innerHTML = '<div class="card-veil" data-close></div>' + driverFrame(host, pack, mine)
    const root = (mine.root = box.querySelector('.driver-file'))
    root.setAttribute('role', 'dialog')
    root.setAttribute('aria-modal', 'true')
    box.onkeydown = e => {
      if (e.key !== 'Tab') return
      const choices = [...root.querySelectorAll('button:enabled,input:enabled')].filter(
        e => e.offsetWidth,
      )
      const first = choices[0],
        last = choices.at(-1)
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    ui.append(box)
    mine.observer = new MutationObserver(() => {
      if (card === mine && !box.isConnected) closeCard()
    })
    mine.observer.observe(ui, { childList: true })
    refreshDriver(host, pack, mine)
    box.querySelector('[data-act=card-close]').focus({ preventScroll: true })
    stand()
    if (!tag) return
    const who = await net.ask('player', null, tag)
    if (card !== mine || !root.isConnected) return
    Object.assign(mine, { who, busy: false, friend: who?.friend || 'none' })
    refreshDriver(host, pack, mine)
    stand()
  }
  // Rebuild the original standings, including an open driver card, when
  // leaving a public replay. Preserve the chosen period and scroll position.
  pack.returnToRecords = () => {
    const screen = host.screen()
    const times = at
    const table = screen === 'tables' ? charts.revisit() : null
    const selected = card?.root?.isConnected ? card : null
    const active = selected ?? (screen === 'player' ? personal : null)
    const tab = active?.tab
    const scroll = $('#board')?.scrollTop ?? 0
    closeCard()
    return () => {
      host.leaveRace()
      if (table) table()
      else if (screen === 'circuit' && times) {
        show(times)
        if (scroll) {
          const node = $('#board')
          if (node) {
            const observe = new MutationObserver(() => {
              node.scrollTop = scroll
              if (node.scrollTop || !node.isConnected) observe.disconnect()
            })
            observe.observe(node, { childList: true })
            setTimeout(() => observe.disconnect(), 3000)
          }
        }
      } else if (screen === 'player') screens.player()
      else pack.home()
      if (selected) void openCard(selected.tag, selected.row)
      if (tab) acts['pilot-tab'](tab)
    }
  }
  const currentCard = () => (card?.root?.isConnected ? card : personal)
  acts['inspect-rover'] = () => inspectRover(host, pack, currentCard())
  acts['wrap-sharing'] = async () => {
    const state = currentCard()
    if (!state?.self || !state.who || state.changing || !pack.showcase.authorized(state.tag)) return
    const off = !!state.who.wrap
    if (!off && !pack.showcase.custom()) return
    state.changing = true
    refreshDriver(host, pack, state)
    try {
      const done = await pack.showcase.send(off ? 'clear' : 'publish', state.tag)
      if (!done?.ok) throw Error('Could not update this profile.')
      state.who.wrap = done.wrap
      state.message = off
        ? 'Shared wrap removed. Original pictures are private.'
        : 'Only mutual friends can see this wrap. Turn off to delete the shared copy.'
    } catch (e) {
      state.message = e?.message || 'Could not save. Try again.'
    } finally {
      state.changing = false
      refreshDriver(host, pack, state)
      if (state.root?.isConnected)
        state.root.querySelector('[data-act=wrap-sharing]')?.focus({ preventScroll: true })
    }
  }
  acts['pilot-tab'] = key => {
    const state = currentCard()
    if (!state?.root?.isConnected) return
    state.tab = key
    refreshDriver(host, pack, state)
  }
  acts['record-lap'] = key => {
    const source = currentCard()
    if (!source?.root?.isConnected || !canOpenRecord(host, pack)) return
    const id = Number(key)
    if (!Number.isInteger(id) || !host.list[id]) return
    const row = source.who?.records.find(record => record.track === id)
    const mine = source.self || source.row?.mine || source.tag === pack.net?.me?.tag
    const local = mine ? profile.laps[id] : null
    if (!row && !local) return
    const c = circuit(id)
    c.tab = 'all'
    c.rival = null
    c.want = null
    if (local && (!row?.ghost || local < row.time - 0.0005)) c.want = 'best'
    else if (row?.ghost) {
      c.rival = { ...row, tag: source.tag, name: mine ? 'Your best' : source.who.name }
      c.want = 'rival'
    }
    closeCard()
    screens.track(id)
  }
  acts['copy-tag'] = async () => {
    const tag = currentCard()?.tag
    if (!tag) return
    try {
      await navigator.clipboard.writeText('#' + tag)
      host.notice('Tag copied')
    } catch {
      host.notice('#' + tag)
    }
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
  acts.card = tag => {
    const row = ui.querySelector(`[data-act="card:${tag}"]`)
    void openCard(
      tag,
      row?.dataset.name ? { name: row.dataset.name, skin: +row.dataset.skin } : null,
    )
  }
  acts['card-close'] = () => void closeCard()
  acts['chase-rival'] = () => {
    if (!at || !card?.row) return
    at.rival = card.row
    at.want = 'rival'
    closeCard()
    ghostBox(at)
  }
  async function friendship(decline) {
    const state = card
    if (!state?.who || state.sending) return
    const action = decline ? 'decline' : (actionsOf[state.friend] || actionsOf.none)[0]
    if (action === 'remove' && !state.confirmRemove) {
      state.confirmRemove = true
      refreshDriver(host, pack, state)
      setTimeout(() => {
        if (state === card && state.root.isConnected && state.confirmRemove) {
          state.confirmRemove = false
          refreshDriver(host, pack, state)
        }
      }, 3500)
      return
    }
    state.confirmRemove = false
    state.sending = true
    refreshDriver(host, pack, state)
    const response = await net.ask('friendship', null, state.who.tag, action)
    if (state !== card || !state.root.isConnected) return
    state.sending = false
    if (response?.ok) {
      state.friend = response.relation
      host.notice(changedText[action])
      if (action === 'accept') state.who = await net.ask('player', state.who, state.who.tag)
    } else host.notice('Could not update friends. Try again.')
    if (state === card && state.root.isConnected) refreshDriver(host, pack, state)
  }
  acts.friendship = () => void friendship(false)
  acts['decline-request'] = () => void friendship(true)
  ui.addEventListener('click', e => {
    if (e.target.matches?.('[data-close]')) closeCard()
    else if (e.target.closest?.('[data-rover-cutout]')) acts['inspect-rover']()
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
    if (event.type === 'social' && card?.who && !card.sending) {
      const prior = card
      void net.ask('player', null, prior.who.tag).then(who => {
        if (!who || card !== prior || prior.sending || !prior.root.isConnected) return
        Object.assign(prior, { who, friend: who.friend ?? 'none', confirmRemove: false })
        refreshDriver(host, pack, prior)
      })
    }
    if (event?.type === 'me') {
      if (net.me?.tag !== pack.menus.mine?.tag) pack.menus.mine = null
      if (
        personal?.root?.isConnected &&
        personal?.tag &&
        personal.tag === net.me?.tag &&
        personal.who?.country !== net.me.country
      )
        void updateFlag()
      if (host.screen() === 'player' && personal && !personal.tag && net.me?.tag) {
        personal.tag = net.me.tag
        const b = personal.root.querySelector('.pilot-tag')
        b.textContent = '#' + personal.tag
        b.disabled = false
        refreshDriver(host, pack, personal)
      }
    }
    if (event?.type === 'link' && host.screen() === 'circuits' && net.can('tables')) showLeaders()
    if (event?.type === 'late') {
      if (host.screen() !== 'lobby') return
      screens.online()
      return host.notice('Could not start this race. Try again or race bots.')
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
        $(`.finish [data-driver="${event.player}"]`) ??
        ui.querySelectorAll('.slot')[event.player]
      const say = document.createElement('q')
      say.textContent = text
      node?.querySelector('q')?.remove()
      if (node) node.append(say)
      else driverNotice(who, `${who.name} · ${text}`)
      later(() => say.remove(), 3200)
    } else if (event?.type === 'results') {
      const race = host.race()
      const mine = race && event.rows.find(r => r.player === race.me)
      if (!mine?.after && !mine?.noElo) return
      pack.menus.mine = null
      race.rating = mine
      const node = $('#rating')
      if (node) node.innerHTML = page.rating(race.rating)
      climbed(race)
    } else if (event?.type === 'link' || event?.type === 'activity') {
      if (host.screen() === 'online') {
        if (!seeking && drawn !== loungeKey()) return pack.lounge('refresh')
        const line = $('[data-activity]')
        const view = raceState(net.link, net.people, net.activity, net.can('ranked'), net.first)
        if (line) line.textContent = view.online
        const hub = $('.match-hub')
        if (hub) hub.dataset.hot = String(view.hot)
        const hint = $('[data-act="find"] small')
        if (hint && !hint.closest('[data-held]')) hint.textContent = view.hint
        const quick = $('[data-act="quick-play"] small')
        if (quick && net.can('matchSetup'))
          quick.textContent =
            'Unranked' + (net.activity?.casual ? ' · ' + net.activity.casual + ' waiting' : '')
        if (event.type === 'activity' && event.open !== roomCount) openRooms()
      }
      if (host.screen() !== 'home') return
      const node = $('.door[data-act="online"] small')
      if (node) node.textContent = statusLine(net.link, net.people, net.activity)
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
    queueMicrotask(() => animateReceipt(host, race))
    later(edge)
    if (race.net) later(choose.ballot, 0)
    return outcome(race)
  }
  acts['grid-results'] = () => {
    const button = $('.grid-results')
    if (!button) return
    const full = button.getAttribute('aria-expanded') !== 'true'
    button.setAttribute('aria-expanded', String(full))
    button.firstChild.nodeValue = full
      ? 'Show highlights '
      : 'All ' + host.race().results.length + ' results '
    button.scrollIntoView({ block: 'nearest' })
    edge()
  }
  const outcome = race =>
    race.mode === 'test'
      ? null
      : race.plan?.marks
        ? page.lap(race, race.plan.course)
        : page.race(race, {
            reactions: !!race.net && net.can('reactions'),
            room: !!race.net && !!net.room()?.private,
            vote:
              !!race.net &&
              net.can('choice') &&
              !race.plan?.ranked &&
              !race.plan?.quick &&
              !net.room()?.private &&
              !race.watch,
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
  })
  async function share(race) {
    const url = new URL(shareSource(location.href))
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
        driverNotice(lap, `${lap.name} drove ${host.time(lap.time)} here.`, 4500)
        return
      } catch (error) {
        host.notice(error.message, 4500)
      }
    // Naming is only needed before other players can see a driver.
  }
}
