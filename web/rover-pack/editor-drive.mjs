// Driving a circuit of the editor: the race, the bot that tries it first, the result.
//
// Two ways to drive: from any place, without a clock, to feel a jump; or from the start
// line, which is a timed lap. A lap of the author makes the medals of the circuit.
import { live } from './course/live.mjs'
import { HZ } from './race.mjs'
import { MEDALS, medal, medals, ms, signed, splitsFrom, splitsOf } from './attack.mjs'
import { clock } from './splits.mjs'
import { goals, targetLine } from './community/goals.mjs'
import { author } from './rivals.mjs'
import { esc } from './hud.mjs'
import { receipt as payLine } from './tally.mjs'
import { medalArt } from './decals.mjs'

const ITEMS = { cells: true, nuts: true }
const MODE = 'build'

export function drives(host, pack, shelf) {
  pack.net?.on?.(event => {
    if (event.type !== 'map-finish') return
    const race = host.race()
    const result = event.answer.mapFinish
    const same =
      race?.plan?.ride?.map === result.track &&
      race.run?.finished &&
      Math.abs(race.run.finished - result.time) < 0.0006
    if (same && event.retry && host.screen() === 'award') {
      const place = host.ui.querySelector('#built-place')
      if (place) place.textContent = 'Place ' + result.rank
    }
    pack.onMapFinish?.(event.answer, same ? race : null)
  })
  let ride = null // { record, track, from, back } of the race that runs or was the last one

  /**
   * Drive a built circuit. `from` metres after the line; 0 is a timed lap.
   * `record` is its entry on the shelf, `back` is where the player goes afterwards,
   * `enter` sends a lap to the table of a published circuit.
   */
  function go({
    record,
    track,
    from = 0,
    back,
    count = 1,
    enter = null,
    goal = null,
    map = 0,
    best = 0,
  }) {
    ride = { record, track, from, back, count, enter, id: track.id, goal, map, best }
    const plan = standing()
    if (plan) again(plan)
    else host.start(MODE)
  }

  // The race whose island still stands, and what it was built for.
  let stood = null
  const looks = () => JSON.stringify([host.kit(), host.settings().quality])
  const begin = pack.begin
  pack.begin = race => {
    if (race !== stood?.race)
      stood =
        race.mode === MODE && !race.net
          ? { race, looks: looks(), marks: race.plan.marks, laps: race.laps }
          : null
    return begin(race)
  }
  /** The plan of this ride when the island that stands can serve it, else null. */
  function standing() {
    const stage = host.stage()
    if (!stood || stage?.current !== 'track' || stood.looks !== looks()) return null
    const { track } = stood.race
    const next = ride.track
    // Track IDs identify timed conditions, not scenery. Changing the
    // backdrop or the hour must rebuild the visual world on the next Drive.
    const same =
      track.id === next.id &&
      track.region === next.region &&
      track.theme === next.theme &&
      (track.plan.sky ?? null) === (next.plan.sky ?? null) &&
      (track.plan.weather ?? null) === (next.plan.weather ?? null)
    if (!same) return null
    const plan = pack.plans[MODE]()
    // The weather is made for a number of laps, and the marks are painted on the road.
    if (track.plan.weather && plan.laps !== stood.laps) return null
    return plan.marks.every(m => stood.marks.includes(m)) ? plan : null
  }
  /** The same road once more, perhaps from another place: nothing to load. */
  async function again({ from, laps, marks, reference }) {
    const mine = ride
    const at = stood
    const { race } = at
    Object.assign(race.plan, { ride: mine, course: mine, from, laps, marks, reference })
    Object.assign(race, { laps, run: null, settled: null, link: null, rank: '', next: undefined })
    const line = await pack.ghost(race).catch(() => null)
    // Somebody pressed something else meanwhile.
    if (stood !== at || ride !== mine) return
    host.resume(race)
    host.stage().setGhost(line)
    host.again(race, mine.count)
  }

  pack.plans[MODE] = () => {
    const { record, track, from } = ride
    const marks = splitsOf(track, 1).filter(m => m > from + 3)
    return {
      ...rules(track),
      ride,
      course: ride, // the restart key compares the ghost on the screen with this
      track: track.id,
      road: track,
      count: 1,
      // Without a clock one can go on as long as one likes.
      laps: from ? 9 : 1,
      skill: 2,
      seed: 7,
      from,
      flight: false,
      reference: from ? 0 : shelf.author(record, track.id),
      marks,
      display,
    }
  }
  /** What is the same for everybody on this circuit, and for the bot. */
  const rules = track => ({
    mode: MODE,
    turbo: true,
    rule: null,
    sky: track.plan.sky ?? null,
    weather: track.plan.weather ? { kind: track.plan.weather, seed: 1 } : null,
    items: ITEMS,
  })
  const count = pack.count
  pack.count = mode => (mode === MODE ? ride.count : count(mode))
  pack.exits[MODE] = () => ride.back()

  // Things that move, water and the place of the start come from the circuit itself.
  const wrap = pack.wrap
  let inner = null
  pack.wrap = (race, track, plan, ...rest) => {
    if (plan?.mode === MODE && !race.fallen) {
      const drivers = plan.bot ? { skill: 2, seed: 7 } : { pilots: false }
      race = live(race, track, { from: plan.from, ...drivers })
    }
    inner = race
    return wrap(race, track, plan, ...rest)
  }

  // ---- on the road ----
  function display(host, race, pack) {
    const own = clock(host, race, pack)
    const root = host.ui.querySelector('.pack-hud')
    if (!root) return own
    root.classList.add('test-drive')
    root.classList.toggle('untimed', !!race.plan.from)
    if (!race.plan.reference) root.querySelector('.next').hidden = true
    const back = document.createElement('button')
    back.className = 'to-desk'
    back.dataset.act = 'desk'
    back.innerHTML = `${ride.record.mine ? pen : host.icon('back')}<span>${ride.record.mine ? 'Edit' : 'Back'}</span><kbd>Tab</kbd>`
    root.append(back)
    return own
  }
  const leave = () => {
    host.leaveRace()
    ride.back()
  }
  pack.acts.desk = (_, __, race) => {
    if (race?.mode !== MODE) return false
    leave()
  }
  addEventListener(
    'keydown',
    e => {
      if (e.code !== 'Tab' || host.race()?.mode !== MODE) return
      if (!['race', 'pause', 'award'].includes(host.screen())) return
      e.preventDefault()
      e.stopImmediatePropagation()
      leave()
    },
    true,
  )

  // ---- the end ----
  const ghost = pack.ghost
  pack.ghost = async race => {
    if (race.mode !== MODE) return ghost(race)
    race.chase = await chase(race.plan)
    ride.shown = race.chase?.line
    return race.chase?.line
  }
  async function chase(plan) {
    if (plan.from) return null
    const { map, goal } = plan.ride
    if (goal?.id === 'none') return null
    if (map && goal?.ghost) {
      const got = await pack.menus.net.ask('ghost', null, goal.ghost)
      const target = targetLine(goal, got, map, plan.marks)
      if (!target) host.notice('Ghost unavailable. This lap still counts.')
      return target
    }
    const best = shelf.best(plan.ride.record, plan.track)
    if (!best) return null
    const line = await host.store('ghost-c' + plan.track)
    if (!line?.length) return null
    return { id: 'best', name: 'Your best', time: best, line, splits: splitsFrom(line, plan.marks) }
  }
  const reward = pack.reward
  pack.reward = (race, car, base) => {
    if (race.mode !== MODE) return reward(race, car, base)
    // A local preview cannot pay itself. Only the verified receipt can reach the account.
    const { record } = race.plan.ride
    const time = ms(car.finished || 0)
    const id = race.track.id
    const local = shelf.best(record, id)
    const before =
      local && race.plan.ride.best
        ? Math.min(local, race.plan.ride.best)
        : local || race.plan.ride.best || 0
    const fresh = !!time && !race.plan.from && (!before || time < before)
    race.run = { mode: MODE, track: id, finished: time, bestLap: car.bestLap, before, fresh }
    const enter = !!time && !race.plan.from && race.plan.ride.enter
    const stamp = race.run
    if (fresh || enter) {
      const { actual, inputs } = race.local
      const lap = {
        track: id,
        laps: 1,
        loadout: race.players[0].loadout,
        inputs: inputs.slice(0, actual.tick),
        time,
        bestLap: car.bestLap,
      }
      if (enter)
        void enter(lap).then(async got => {
          if (host.race() !== race || race.run !== stamp) return
          const node = host.ui.querySelector('#built-place')
          if (node) node.textContent = got.ok ? 'Place ' + got.rank : got.text
          if (!got.ok || !fresh || !pack.menus.net.can('community')) return
          const map = race.plan.ride.map
          const details = await pack.menus.net.ask('community', null, {
            action: 'targets',
            circuit: map,
          })
          if (host.race() !== race || race.run !== stamp) return
          const pick = goals(details, time).pick
          if (!pick.ghost) return
          const ghost = await pack.menus.net.ask('ghost', null, pick.ghost)
          const rival = targetLine(pick, ghost, map, race.plan.marks)
          if (rival && host.race() === race && race.run === stamp) race.next = rival
        })
      if (!fresh) return { stars: 0, credits: 0, improved: false }
      shelf.finish(record, id, time, lap)
      host.store('run-c' + id, lap)
      if (race.line?.length) host.store('ghost-c' + id, race.line)
      race.next = {
        id: 'best',
        name: 'Your best',
        time,
        line: race.line,
        splits: splitsFrom(race.line ?? [], race.plan.marks),
      }
    }
    race.plan.reference = shelf.author(record, id)
    return { stars: 0, credits: 0, improved: false }
  }
  const result = pack.result
  pack.result = race => (race.mode === MODE ? done(race) : result?.(race))

  const { icon, time } = host
  const art = m => medalArt(m)
  const button = (act, html, cls = 'tab', more = '') =>
    `<button class="${cls}" data-act="${act}" ${more}>${html}</button>`
  function done(race) {
    const { run, plan } = race
    const { record } = plan.ride
    const t = run.finished
    const mine = record.mine
    const at = medals(plan.reference)
    const best = Math.min(t || Infinity, run.before || Infinity)
    const has = mine ? null : medal(t, plan.reference)
    const gap = run.before && t ? t - run.before : null
    const ladder = plan.reference
      ? `<ol class="medal-row">${[...MEDALS]
          .reverse()
          .map(
            m =>
              `<li class="${best <= at[m] ? 'has' : ''}"><i class="medal-art">${art(best <= at[m] ? m : 'none')}</i><span>${time(at[m])}</span></li>`,
          )
          .join('')}</ol>`
      : ''
    return `<div class="outcome lap built-lap"><p class="kicker">${esc(record.sketch.name)}</p>
      <h1 class="lap-time">${t ? time(t) : 'No time'}</h1>
      ${gap === null ? '' : `<p class="delta ${gap < 0 ? 'ahead' : 'behind'}">${signed(gap)}<small>Your best</small></p>`}
      ${mine ? (run.fresh ? '<p class="stamp">Author time</p>' : '') : has ? `<p class="stamp medal-won"><i class="medal-art">${art(has)}</i>${has[0].toUpperCase() + has.slice(1)} medal</p>` : ''}
      ${plan.ride.enter && t ? `<p class="quiet" id="built-place">Checking time…</p><div data-map-pay>${payLine(race.reward)}</div>` : ''}
      ${ladder}</div>
      <div class="footer"><div class="footer-group">${button('leave', mine ? pen + 'Edit' : icon('back') + 'Circuit')}${button('replay', 'Replay')}${t ? button('share-built', shareIcon + 'Share') : ''}</div>
      <div class="footer-group">${button('restart', icon('rematch') + 'Again' + (host.settings().touch ? '' : '<kbd>R</kbd>'), 'action', 'data-first')}</div></div>`
  }

  // ---- the bot that tries a circuit ----
  let job = 0
  /**
   * Drive one lap in small pieces while the page stays quick. `tell` gets
   * { time, line } or { stuck: metres } or, while it drives, { at: metres }.
   */
  function test(track, tell) {
    const mine = ++job
    const kit = { ...host.kit(), build: author(track) }
    const base = pack.sim(host.wasm(), track, { players: [kit], laps: 1, skill: 2, seed: 7 })
    // The same rules as for the player, but the rover drives itself.
    const race = pack.wrap(base, track, { ...rules(track), bot: true }, false, 2, [kit], 7, 1)
    const water = inner
    const [car] = race.cars
    const line = []
    let far = car.progress
    let since = 0
    const wet = []
    let under = false
    const work = () => {
      if (mine !== job) return
      if (host.race()) return setTimeout(work, 400)
      const until = performance.now() + 5
      while (performance.now() < until) {
        race.step([null])
        if (race.tick % 4 === 0)
          line.push([car.x, car.y, car.z, car.yaw, car.pitch, car.roll, car.progress])
        if (car.finished) return tell({ time: car.finished, line, wet })
        if (water.fallen(0) && !under) wet.push(car.s)
        under = water.fallen(0)
        if (car.progress > far + 1) {
          far = car.progress
          since = race.tick
        }
        if (race.tick - since > 9 * HZ) return tell({ stuck: car.s, wet, line })
      }
      setTimeout(work, 0)
    }
    setTimeout(work, 0)
  }
  const stop = () => void job++

  return {
    go,
    test,
    stop,
    get ride() {
      return ride
    },
  }
}

const line = d =>
  `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" d="${d}"/></svg>`
export const pen = line('M4 20l1.2-4.6L16.6 4l3.4 3.4L8.6 18.8zM14 6.6l3.4 3.4')
export const shareIcon = line('M12 15V4M7.5 8L12 3.5 16.5 8M5 12.5V20h14v-7.5')
