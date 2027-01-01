// Rebuild a paid local race. Only the controls and the choices available in
// Setup come from the client. Gold, position, medals, laps and damage are
// observed on the server. This generator runs on the existing check worker.
import { createHash } from 'node:crypto'
import { PRINT } from '../game/print.mjs'
import { matchesRecording, playback } from '../recording.mjs'
import { soloRivals } from '../../rover-pack/bot-field.mjs'
import { RULES, loadout, trial } from '../../rover-pack/arena.mjs'
import { medal, ms, splitsOf, splitsFrom, watch } from '../../rover-pack/attack.mjs'
import { SKIES, CLOSING, LOANERS, RACES, daily, dayKit, loan } from '../../rover-pack/calendar.mjs'
import { COURSE_COUNT, maxLaps } from '../../rover-pack/course/catalog.mjs'
import { CLOSE, moment } from '../../rover-pack/drama.mjs'
import { moduleOf, withoutModule } from '../../rover-pack/modules.mjs'
import { equal, plain, cleanDamage as marks } from '../../rover-pack/progress/model.mjs'
import { moves } from '../../rover-pack/moves.mjs'
import { weather } from '../../rover-pack/rules.mjs'
import { author } from '../../rover-pack/rivals.mjs'
import { nearest, open } from '../../rover-pack/shop.mjs'
import { MAX_ROVERS } from '../../rover-pack/sim/rover.mjs'
import { tidy } from '../../rover-pack/upgrades.mjs'
import { BOT, HZ, LIMIT, takeDrive, unpack, putPath, takePath } from '../../rover-pack/wire.mjs'

const int = (n, min, max) => Number.isInteger(n) && n >= min && n <= max
const ALLOWED = new Set([null, 'endless', 'nobrake', 'survival'])
const TYPES = new Set(['daily', 'trial', 'bots'])

// Select by instance, not model. A paid module on one Courier doesn't give
// another Courier that module. Applying the current purchases to the *starting*
// tune also permits offline races to arrive after an unrelated change of tyres.
export function describe(state, op, today, ghost) {
  if (!plain(op) || op.type !== 'finish' || !TYPES.has(op.mode)) return null
  const { track, mode, kit, id, time } = op
  if (
    !int(track, 0, COURSE_COUNT - 1) ||
    !plain(kit) ||
    !Number.isFinite(time) ||
    time < 0 ||
    time > LIMIT / HZ
  )
    return null
  if (typeof id !== 'string' || !Object.hasOwn(state.garage.fleet, id)) return null
  const g = state.garage.fleet[id]
  if (!int(kit.skin, 0, 7) || !plain(kit.build)) return null
  const dailyRun = mode === 'daily'
  if (dailyRun && !int(op.day, today - 30, today)) return null
  const event = dailyRun ? daily(op.day, COURSE_COUNT) : null
  if (event && event.track !== track) return null
  const rule = event?.rule ?? (mode === 'bots' ? op.rule : null)
  if (!time && rule !== 'survival') return null
  const loaner = LOANERS[event?.loaner]
  let b = tidy(kit.build)
  if (!equal(b, kit.build)) return null
  if (loaner) {
    if (kit.kind !== loaner.kind || !equal(b, loaner.build)) return null
  } else {
    if (kit.kind !== g.kind) return null
    const own = open({ ...g, build: b }).build
    // In Endless a rover without a turbine borrows the first one. During
    // a Daily the free turbine is only on camera. dayKit sets the physics.
    if (rule === 'endless' && !own.turbine) {
      if (mode === 'bots') own.turbine = 1
      else if (b.turbine === 1) b = { ...b, turbine: 0 }
    }
    if (!equal(b, own)) return null
    const m = moduleOf(own.module)
    if (m && !(m.price ? g.modules : state.book.modules)[m.id]) return null
  }
  // A second device might already have repaired (or damaged) this rover.
  // Settle combines both versions without replacing paid repairs by a claim.
  const damage = mode === 'bots' ? marks(kit.damage) : null
  if (mode === 'bots' && kit.damage != null && !equal(kit.damage, damage)) return null
  const hero = loadout({ ...nearest(b), kind: kit.kind, build: b, skin: kit.skin, damage })
  const standard = { track, mode, loadout: hero, vehicle: id }
  if (mode === 'bots') {
    const { count, laps, seed, weatherSeed, skill, sky } = op
    if (
      !int(count, 2, MAX_ROVERS) ||
      !int(laps, 1, maxLaps(track)) ||
      !int(skill, 0, 2) ||
      !int(seed, 1, 1e9) ||
      !int(weatherSeed, 0, 2147483647) ||
      !ALLOWED.has(rule) ||
      (sky !== null && (typeof sky !== 'string' || !Object.hasOwn(SKIES, sky)))
    )
      return null
    if (rule === 'survival' && (count !== 6 || laps !== CLOSING[track])) return null
    return { ...standard, laps, skill, seed, weatherSeed, rule, sky, count }
  }
  if (mode === 'trial') {
    const lap = { ...standard, laps: 1, count: 1 }
    if (op.chase === 'author') lap.chase = 'author'
    else if (op.chase === 'best') {
      // This map only grows in settleRace, never from a first import.
      const best = state.sections?.[track]
      if (best && best.time === state.book.laps[track]) lap.chase = { id: 'best', ...best }
    } else if (int(op.chase, 1, 2 ** 48)) {
      try {
        const row = ghost?.(op.chase)
        if (
          row &&
          row.rules === RULES &&
          row.track === track &&
          !row.how &&
          !row.rule &&
          row.laps === 1
        )
          lap.chase = {
            id: 'rival',
            time: row.time,
            loadout: JSON.parse(row.loadout),
            inputs: row.inputs,
            earlier: row.print !== PRINT,
          }
      } catch {
        // A missing opponent or an unreadable older ghost never invalidates a lap.
      }
    }
    return lap
  }
  const { day, laps, sky } = event
  const count = RACES[rule]?.field ?? 1
  return {
    ...standard,
    day,
    laps,
    rule,
    sky,
    count,
    ...(count > 1 ? { skill: 1.2, seed: day } : {}),
  }
}

const references = new Map()
// Same author as pack.author: clear mechanical state, no pickups for the
// author, correct weather and a fixed seed. Do not trust a sent medal tier.
function* target(game, run, road) {
  const key = run.day ? 'd' + run.day : 't' + run.track
  if (references.has(key)) return references.get(key)
  const event = run.day ? daily(run.day, COURSE_COUNT) : null
  const loaner = LOANERS[event?.loaner]
  const body = loan(loaner ?? { kind: 'courier', build: author(road) }, {})
  const kit = { ...body, build: withoutModule(body.build) }
  const race = game.reference(road, kit, run)
  const line = watch(splitsOf(road, run.laps), HZ / 4)
  while (!race.cars[0].finished && race.tick < 180 * HZ) {
    race.step([null])
    if (race.tick % 4 === 0) line.step(race.cars[0].progress, race.tick / 4)
    if (race.tick % 120 === 0) yield
  }
  const result = {
    id: 'author',
    time: ms(race.cars[0].finished || 60 * run.laps),
    splits: line.times,
  }
  if (references.size >= 110) references.delete(references.keys().next().value)
  references.set(key, result)
  return result
}

// A public ghost may have expired or now use older physics. The finish
// still earns its normal rewards even if that comparison can no longer be
// reproduced. Recreate the exact same quantized path as the ghost packet.
function* compare(game, run, reference, time, marks, times) {
  const chase = run.chase === 'author' ? reference : run.chase
  if (!chase || ms(time) >= chase.time || times.length !== marks.length) return null
  let splits = chase.splits
  if (chase.id === 'rival') {
    try {
      const inputs = takeDrive(chase.inputs)
      const rival = { track: run.track, laps: 1, loadout: chase.loadout, inputs }
      for (const choice of playback(rival, chase.earlier)) {
        const other = yield* game.driving(choice, { path: true })
        if (!matchesRecording(other, chase.time)) continue
        splits = splitsFrom(takePath(putPath(other.path)), marks)
        break
      }
    } catch {
      return null
    }
  }
  if (splits?.length !== marks.length) return null
  return { id: chase.id, time: chase.time, gaps: times.map((t, i) => ms(t - splits[i])) }
}

// The chassis and dirt visible on the finish screen are sampled after the
// short roll-out. No online results or client-supplied screenshots are used.
function wearOf(car) {
  return {
    lid: Math.min(1, car.lid),
    wheels: car.wheels.map(({ mud, snow, wet, archMud, archSnow }) => ({
      mud,
      snow,
      wet,
      archMud,
      archSnow,
    })),
  }
}

// Keep the same three-second window as drama.mjs. The exact fractional
// crossing is known only after replay, so include one tick on either side.
function lastMetres(race, count, time) {
  if (count === 1 || !time) return null
  const first = Math.max(0, Math.ceil(time * HZ) - CLOSE.back * HZ - 1)
  const end = Math.ceil(time * HZ) + 1
  const history = new Float64Array(count * (end - first + 1))
  return {
    sample() {
      const t = race.tick
      if (t < first || t > end) return
      let at = (t - first) * count
      for (const car of race.cars) history[at++] = car.progress
    },
    progressAt(t) {
      if (t < first || t > end) return null
      const at = (t - first) * count
      return history.subarray(at, at + count)
    },
  }
}

export function* driveCareer(game, { run, bytes, time }) {
  const { track, mode, day, count, laps, seed, skill, weatherSeed, rule, vehicle } = run
  if (
    !Number.isFinite(time) ||
    time < 0 ||
    time > LIMIT / HZ ||
    (!time && rule !== 'survival') ||
    !int(count, 1, MAX_ROVERS) ||
    !int(laps, 1, maxLaps(track)) ||
    !TYPES.has(mode) ||
    !(bytes instanceof Uint8Array) ||
    !bytes.length ||
    bytes.length > LIMIT * 6 + 16
  )
    return null
  const controls = takeDrive(bytes, LIMIT)
  const at = Math.ceil(time * HZ)
  if (!controls.length || (time && (controls.length < at - 1 || controls.length > at + 3)))
    return null
  // Only legal, manually generated words. 2047 is outside the steering
  // range of pack(), including the all-ones bot sentinel.
  let firstPedal = -1
  for (let i = 0; i < controls.length; i++) {
    const word = controls[i]
    if (word === BOT || (word & 2047) === 2047) return null
    if (firstPedal < 0 && (word >>> 11) & 1023) firstPedal = i
  }
  if (firstPedal < 0) return null

  const road = game.track(run)
  const desc = trial(run)
  if (mode === 'daily') {
    const own = loadout(dayKit(daily(day, COURSE_COUNT), run.loadout, road))
    desc.players = count > 1 ? game.grid({ track, day, own, count, seed, skill }) : [own]
  }
  if (mode === 'bots') {
    desc.weatherSeed = weatherSeed
    desc.players.push(...soloRivals(count - 1, skill, seed, run.loadout, road, weather(road, desc)))
  }
  const race = game.race(desc)
  const car = race.cars[0],
    list = desc.players.map(() => null),
    pad = {}
  const marksAt = mode === 'trial' ? splitsOf(road, 1) : null
  const clock = marksAt ? watch(marksAt, HZ) : null
  const line = marksAt ? watch(marksAt, HZ / 4) : null
  const motion = moves()
  race.hear(motion.hear)
  const replay = lastMetres(race, count, time)
  let lastPlace
  const quantum = Math.max(4, Math.floor(200 / (1 + count / 5)))
  const step = () => {
    race.step(list)
    race.harm?.events()
    race.harm?.struck()
  }
  replay?.sample()
  while (!car.finished && !car.out && race.tick < controls.length) {
    list[0] = unpack(controls[race.tick], pad)
    step()
    replay?.sample()
    if (clock) {
      clock.step(car.progress, race.tick)
      if (race.tick % 4 === 0) line.step(car.progress, race.tick / 4)
    }
    motion.step(race)
    if (car.lap === laps - 1 && lastPlace === undefined) lastPlace = car.place
    if (race.tick % quantum === 0) yield
  }
  if (!car.finished && !car.out) return null
  if (Math.abs((car.finished || 0) - time) > 0.0006) return null
  if (car.out && (!(car.progress > 0) || firstPedal >= race.tick)) return null
  const ticks = race.tick
  // Ignore nonces, the reported clock, trailing frames and the encoding of
  // the input stream. They must never turn one drive into two payouts.
  const proof = createHash('sha256')
    .update(JSON.stringify([track, laps]))
    .update(new Uint8Array(controls.buffer, controls.byteOffset, ticks * 4))
    .digest()
  const flags = {
    vehicle,
    kind: desc.players[0].kind,
    track,
    mode,
    skill: skill ?? 1,
    field: count,
    players: 0,
    laps,
    finished: car.finished || 0,
    out: car.out ? (race.survival?.lapOf(0) ?? 1) : 0,
    metres: car.progress,
    bestLap: car.bestLap,
    count: { ...motion.count, cell: race.creditsOf(0) },
    nuts: race.found(),
    comeback: laps > 1 && count > 3 && lastPlace === count,
    margin: 0,
    close: null,
  }
  if (car.finished) {
    // The client drives on for 52 ticks alone and 190 in a field. This is
    // enough for a photo finish or a late pass even on a 201-rover grid.
    list[0] = { brake: 1, throttle: 0, steer: 0 }
    const end = Math.min(ticks + (count > 1 ? 190 : 52), LIMIT)
    while (race.tick < end && !race.over) {
      step()
      if (race.tick % quantum === 0) yield
    }
    if (replay) {
      const results = race.cars
        .map((c, index) => ({ index, place: c.place, finished: c.finished }))
        .sort((a, b) => a.place - b.place)
      const second = results.find(r => r.place === 2)
      flags.margin = car.place === 1 && second?.finished ? second.finished - car.finished : 0
      flags.close = moment({ results, replay, me: 0 })
    }
  }
  flags.wear = wearOf(car)
  flags.place = car.place
  if (mode === 'bots') {
    flags.startDamage = run.loadout.damage ?? null
    flags.damage = marks(race.harm?.data(0))
  } else {
    flags.day = day ?? 0
    if (count > 1) flags.medal = [null, 'gold', 'silver', 'bronze'][car.place] ?? null
    else {
      const reference = yield* target(game, run, road)
      flags.medal = medal(car.finished, reference.time)
      if (clock) {
        flags.chase = yield* compare(game, run, reference, car.finished, marksAt, clock.times)
        flags.splits = line.times
      }
    }
  }
  return { proof, ticks, run: flags }
}

// Yield to ordinary leaderboard checks between short chunks. Large grids
// never run on the WebSocket thread, nor the workers driving live rooms.
const idle = () => new Promise(setImmediate)
export async function checkCareer(game, input, pause = idle) {
  try {
    const work = driveCareer(game, input)
    let at = performance.now(),
      next = work.next()
    while (!next.done) {
      if (performance.now() - at > 9) {
        await pause()
        at = performance.now()
      }
      next = work.next()
    }
    return next.value
  } catch {
    return null
  }
}
