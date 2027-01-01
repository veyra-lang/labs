// Headless balance study. Drive locally with deterministic controls, serialize
// a normal raceProof and verify it through the production career worker.
// node tools/rover-economy.mjs --out=sample.ndjson [--suite=core] [--shard=0/2]
// --until=ISO-date stops before the next attempt, for sharing one test machine.
// --stock runs only the starting car. goldPerLap/oldPerLap count available
// coins; run.count.cell is the verified number collected by this rover.
// Each accepted row includes a server-observed run, never a fabricated result.
// Repeat a command to resume. One local process per shard, distinct files.
// Suites: core (Time Attack + Solo), solo2 (20 hard bots), daily,
// survival, survival-plus, extra
// (matched skills, fields, difficult weather and driving styles), sprint,
// crowd (200 opponents). --tracks=0,14 narrows any suite. For a retry,
// --suite=retry --data=summary.json uses .rows with failed core results.
// Keep the start and weather seeds so only the pilot's recovery changes.
// Credits and XP are the result of a first race, including one-time bonuses.
// For a sequence of races use the saved run with settleRace on a single state.
// The standard controller is the game's racing line without manual turbo.
// Its outcomes are measurements of the simulation, not human telemetry.
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { world } from '../web/rover-server/racer.mjs'
import { PRINT } from '../web/rover-server/game/print.mjs'
import { describe, driveCareer } from '../web/rover-server/progress/replay.mjs'
import { settleRace } from '../web/rover-server/progress/career.mjs'
import { trial, loadout } from '../web/rover-pack/arena.mjs'
import { soloRivals } from '../web/rover-pack/bot-field.mjs'
import { daily, DAILY_GRID, CLOSING, RACES, dayKit } from '../web/rover-pack/calendar.mjs'
import { addVehicle, collection } from '../web/rover-pack/collection.mjs'
import { COURSE_COUNT, regionOf } from '../web/rover-pack/course/catalog.mjs'
import { pilots } from '../web/rover-pack/course/pilot.mjs'
import { blank, DEFAULT_SOLO } from '../web/rover-pack/driver.mjs'
import { weatherOf, worthOf } from '../web/rover-pack/forecast.mjs'
import { career, readCareer } from '../web/rover-pack/progress/model.mjs'
import { raceProof } from '../web/rover-pack/progress/proof.mjs'
import { dice, layout } from '../web/rover-pack/race.mjs'
import { wounds } from '../web/rover-pack/repair.mjs'
import { weather } from '../web/rover-pack/rules.mjs'
import { suited } from '../web/rover-pack/rivals.mjs'
import { nearest, buy, shelf } from '../web/rover-pack/shop.mjs'
import { soloPlan } from '../web/rover-pack/solo.mjs'
import { LINES, full, plain } from '../web/rover-pack/upgrades.mjs'
import { HZ, LIMIT, REST, pack, unpack, fromText } from '../web/rover-pack/wire.mjs'

const game = world()
const time = v => Math.round(v * 1000) / 1000
const built = process.argv.includes('--stock') ? ['stock'] : ['stock', 'upgraded']
const day0 = DAILY_GRID + 70
const argv = key => process.argv.find(a => a.startsWith('--' + key + '='))?.split('=')[1]
const file = argv('out')
const until = argv('until') ? Date.parse(argv('until')) : Infinity
assert.ok(until > 0, 'Use an ISO --until timestamp.')
const suite = argv('suite') ?? 'core'
const groups = argv('groups')?.split(',')
const [index, n] = String(argv('shard') ?? '0/1')
  .split('/')
  .map(Number)
assert.ok(Number.isSafeInteger(index) && Number.isSafeInteger(n) && index >= 0 && index < n)
assert.ok(file, 'Specify --out=sample.ndjson')
const done = new Set()
if (existsSync(file)) {
  for (const line of readFileSync(file, 'utf8').split('\n').filter(Boolean)) {
    const row = JSON.parse(line)
    assert.equal(row.print, PRINT)
    done.add(row.pair + row.build)
  }
}

function carState(build) {
  const garage = collection()
  const id = addVehicle(garage, 'courier')
  const g = garage.fleet[id]
  if (build === 'upgraded') {
    for (const item of ['electric', ...LINES.map(l => l.id)])
      for (const key of shelf(item).slice(1)) assert.ok(buy(g, key, 1e8), key)
  }
  const state = readCareer(career({ credits: 60 }, blank(), garage))
  assert.deepEqual(state.garage.fleet[id].build, build === 'stock' ? plain() : full())
  return state
}
const initial = Object.fromEntries(built.map(key => [key, carState(key)]))
function setup(spec, build) {
  const state = structuredClone(initial[build])
  const { track, mode, group, day } = spec
  const id = state.garage.current
  const g = state.garage.fleet[id]
  const stock = loadout({ ...nearest(g.build), kind: g.kind, skin: g.skin, build: g.build })
  const road = game.track({ track, day })
  const rot = dice(71953 + track * 7901)
  const setup = soloPlan({ count: DEFAULT_SOLO, laps: 0, rule: 'classic', skill: 1 }, road, 1, rot)
  const event = day ? daily(day, COURSE_COUNT) : null
  const laps = event?.laps ?? (mode === 'trial' ? 1 : (spec.laps ?? setup.laps))
  const rule = event?.rule ?? spec.rule ?? null
  const count = event
    ? (RACES[event.rule]?.field ?? 1)
    : mode === 'trial'
      ? 1
      : (spec.count ?? setup.count)
  const skill = count === 1 ? 2 : event ? 1.2 : (spec.skill ?? setup.skill)
  const seed = count === 1 ? 7 : event ? day : (spec.seed ?? setup.seed)
  const sky = event
    ? event.sky
    : mode === 'trial'
      ? null
      : spec.sky === undefined
        ? setup.sky
        : spec.sky
  const weatherSeed = mode === 'bots' ? (spec.weatherSeed ?? Math.floor(rot() * 2147483647)) : 0
  if (spec.pilot === 'tuned' && build === 'upgraded') {
    const skyModel = weather(road, { mode, seed, weatherSeed, laps, sky })
    const tire = suited(road, skyModel && !skyModel.idle ? t => worthOf(skyModel, t) : null)[0]
    if (tire !== 'road') assert.ok(buy(g, 'tires:' + tire, 1e8), tire)
    const kit = loadout({ ...nearest(g.build), kind: g.kind, skin: g.skin, build: g.build })
    Object.assign(stock, kit)
  }
  const dailyRide = event ? loadout(dayKit(event, stock, road)) : null
  const shown = event?.loaner >= 0 ? structuredClone(dailyRide) : structuredClone(stock)
  if (rule === 'endless' && !shown.build.turbine) shown.build.turbine = 1
  const hero = dailyRide ?? shown
  const desc = trial({ track, day, mode, laps, loadout: hero, rule, sky, seed, skill })
  if (mode === 'bots') {
    desc.weatherSeed = weatherSeed
    desc.players.push(...soloRivals(count - 1, skill, seed, shown, road, weather(road, desc)))
  } else if (event && count > 1)
    desc.players = game.grid({ track, day, own: hero, seed, skill, count })
  const sim = game.race(desc)
  const meta = {
    print: PRINT,
    pair: spec.pair,
    group,
    track,
    name: road.name,
    goldPerLap: sim.items.filter(p => p.kind === 'cell').length,
    oldPerLap: layout(road, { legacy: true, nuts: false }).length,
    region: regionOf(track),
    distance: time(road.length),
    laps,
    mode,
    rule,
    day: day ?? null,
    build,
    physical: hero.kind,
    tire: hero.build.tire,
    pilot: spec.pilot ?? 'standard',
    skill: count > 1 ? skill : null,
    opponents: count - 1,
    seed,
    weatherSeed,
    sky,
    weather: sim.weather?.fronts.map(q => q.kind) ?? [],
  }
  return { meta, state, road, id, hero, shown, dailyRide, sim }
}

// Frost Fair has a legacy generator and no course.shapes or pilot lanes.
// Follow the centre with the same steering law as the online acceptance test.
function legacyPilot(road, car) {
  const p = road.sample(car.s + 1.5 + Math.max(0, car.speed) * 0.4, 0)
  const angle = Math.atan2(p.x - car.x, car.z - p.z) - car.yaw
  const want = Math.atan2(Math.sin(angle), Math.cos(angle))
  return {
    steer: Math.max(-1, Math.min(1, want * 2.2)),
    throttle: car.speed > 7 && Math.abs(want) > 0.3 ? 0.3 : 1,
    brake: 0,
    recover: car.stuck > 1.2 || !!car.tipped,
  }
}
function measure(spec, build) {
  const start = performance.now()
  const { meta, state, road, id, shown, dailyRide, sim } = setup(spec, build)
  const { track, mode, day, laps, seed, skill, sky, rule, weatherSeed, pilot } = meta
  const at = sim.cars[0]
  const memo = new Float64Array(8)
  let help = false
  const driver = !road.shapes
    ? () => legacyPilot(road, at)
    : pilots(road, sim, {
        skill: 2,
        ...(pilot === 'recovery'
          ? {
              memo: (_, k, v) => (v === undefined ? memo[k] : (memo[k] = v)),
              help: () => {
                help = true
              },
            }
          : {}),
      })
  const words = new Uint32Array(LIMIT)
  const list = sim.cars.map(() => null)
  const pad = {}
  let speed = 0,
    previous = 0
  const stamps = []
  while (!at.finished && !at.out && sim.tick < LIMIT) {
    const action = driver(0)
    if (pilot === 'cautious' && at.speed > 6.7) action.throttle = 0
    if (pilot === 'recovery' && help) {
      action.recover = true
      help = false
    }
    if (
      pilot === 'tuned' &&
      build === 'upgraded' &&
      action.throttle > 0.55 &&
      Math.abs(action.steer) < 0.28 &&
      (driver.pace?.(0, 10) ?? 9) > at.speed + 0.8
    )
      action.turbo = true
    const word = pilot === 'cautious' && sim.tick < 72 ? REST : pack(action)
    list[0] = unpack(word, pad)
    words[sim.tick] = word
    sim.step(list)
    sim.harm?.events()
    sim.harm?.struck()
    speed += Math.abs(at.speed)
    if (at.lap > previous) {
      stamps.push(time(sim.tick / HZ))
      previous = at.lap
    }
  }
  const elapsed = at.finished || sim.tick / HZ
  const row = {
    ...meta,
    elapsed: time(elapsed),
    speedKmh: time((speed * 3.6) / sim.tick),
    paceKmh: time((3.6 * Math.max(0, at.progress)) / elapsed),
    completionPct: at.finished
      ? 100
      : time(Math.max(0, Math.min(100, (100 * at.progress) / (road.length * laps)))),
    valid: false,
    finish: !!at.finished,
    out: !!at.out,
    place: at.place,
    lap: at.bestLap > 0 ? time(at.bestLap) : null,
    firstLap: stamps[0] ?? (at.finished ? time(elapsed) : null),
    coins: sim.creditsOf(0),
    repair: 0,
    credits: 0,
    xp: 0,
  }
  const bad = reason => ({ ...row, reason })
  if (!at.finished && !at.out) return bad('timeout')
  const op = raceProof(
    {
      mode,
      me: 0,
      track: road,
      seed,
      skill,
      laps,
      players: [{ loadout: shown }, ...list.slice(1)],
      local: { actual: sim, inputs: words },
      results: [{ index: 0, finished: at.finished || 0, out: at.out }],
      plan: { dailyRide, course: { day }, rule, sky, weather: { seed: weatherSeed } },
    },
    id,
  )
  if (!op) return bad('proof')
  const today = day ?? day0
  const run = describe(state, op, today)
  if (!run) return bad('setup')
  const proof = driveCareer(game, { run, bytes: fromText(op.data), time: op.time })
  let next = proof.next()
  while (!next.done) next = proof.next()
  const verified = next.value?.run
  if (!verified) return bad('replay')
  const receipt = settleRace(state, verified, today)
  if (!receipt.ok) return bad('settle')
  const { wear, ...details } = verified
  // Cosmetic mud and per-wheel snow have no effect on XP, repair or currency.
  void wear
  return {
    ...row,
    valid: true,
    place: verified.place,
    coins: verified.count.cell,
    repair: wounds(verified.damage).credits,
    credits: receipt.earned,
    xp: state.book.xp,
    run: details,
    wallMs: Math.round(performance.now() - start),
  }
}

// Match a dry and a difficult weather sample by selecting ordinary seeds,
// without forcing a sky forbidden by Solo Setup.
function weatherSeed(track, kind) {
  const course = game.track({ track })
  for (let seed = 1003; seed < 1503; seed++) {
    const list = weatherOf(course, { mode: 'race', laps: course.laps, seed }).fronts
    if (kind === 'dry' ? !list.length : list.some(f => f.kind === kind)) return seed
  }
  throw Error('No ' + kind + ' weather for ' + track)
}

function scenarios() {
  const tasks = []
  const add = (group, track, spec = {}, tag = group) =>
    tasks.push({ pair: tag + '-' + track, mode: 'bots', group, track, ...spec })
  if (suite === 'quick') {
    add('trial', 0, { mode: 'trial' })
    add('race', 0)
    add('race', 52)
    add('survival', 0, { count: 6, rule: 'survival', laps: CLOSING[0] })
  } else if (suite === 'core') {
    for (let track = 0; track < COURSE_COUNT; track++) {
      add('trial', track, { mode: 'trial' })
      add('race', track)
    }
  } else if (suite === 'solo2') {
    for (let i = 0; i < COURSE_COUNT; i++) add('solo2', i, { skill: 2 })
  } else if (suite === 'daily') {
    for (let day = DAILY_GRID - 29; day < DAILY_GRID + COURSE_COUNT; day++) {
      const { track, rule } = daily(day, COURSE_COUNT)
      if (day < DAILY_GRID && rule !== 'survival' && day !== DAILY_GRID - 1) continue
      add(
        day < DAILY_GRID ? 'legacy-daily' : 'daily',
        track,
        { mode: 'daily', day },
        'daily-' + day,
      )
    }
  } else if (suite === 'extra') {
    const test = [0, 7, 14, 22, 35, 44, 50, 51, 61, 66]
    for (const track of test) {
      for (const skill of [0, 2]) add('skill', track, { skill }, 'skill' + skill)
      for (const count of [2, 6, 31]) add('field', track, { count }, 'field' + count)
      add('pace', track, { pilot: 'cautious' })
      add('tireBoost', track, { pilot: 'tuned' })
      if (track < 51) {
        for (const kind of [
          'dry',
          track === 14 ? 'dust' : track === 35 || track === 50 ? 'blizzard' : 'storm',
        ])
          add('weather', track, { weatherSeed: weatherSeed(track, kind) }, kind)
        for (const rule of ['nobrake', 'endless']) add('rule', track, { rule }, rule)
      }
    }
  } else if (suite === 'sprint') {
    // Count and laps are real Setup choices. Compare the repeatable
    // short-loop pace with the same field on a longer run.
    for (const track of [0, 2, 22, 40]) {
      for (const laps of [1, 3]) {
        const scenario = { count: 2, skill: 0, laps }
        add('sprint', track, scenario, 'duel' + laps)
      }
      add('sprint', track, { count: 21, skill: 1, laps: 1 }, 'classic1')
    }
  } else if (suite === 'retry') {
    const catalog = JSON.parse(readFileSync(argv('data'), 'utf8'))
    for (const entry of catalog.rows.filter(
      r => r.valid === false && ['race', 'trial'].includes(r.group),
    )) {
      if (tasks.find(t => t.track === entry.track && t.mode === entry.mode)) continue
      const tag = 'retry-' + entry.group
      add(
        tag,
        entry.track,
        {
          mode: entry.mode,
          pilot: 'recovery',
          seed: entry.seed ?? 19771 + entry.track,
          weatherSeed: entry.weatherSeed,
        },
        tag,
      )
    }
  } else if (suite === 'survival') {
    for (const track of Object.keys(CLOSING).map(Number))
      add('survival', track, { count: 6, laps: CLOSING[track], rule: 'survival' })
  } else if (suite === 'survival-plus') {
    // Keep harder and easier grid controls outside the single-skill baseline.
    for (const track of [0, 5, 14, 22, 35, 40, 44, 47]) {
      for (const skill of [0, 2])
        add(
          'survivalSkill',
          track,
          {
            count: 6,
            laps: CLOSING[track],
            rule: 'survival',
            skill,
            pilot: 'tuned',
            seed: 77017 + track,
          },
          'survival' + skill,
        )
    }
  } else if (suite === 'crowd') {
    for (const track of [0, 14, 35, 51]) add('field', track, { count: 201 }, 'field201')
  } else
    throw Error(
      'Choose core, solo2, daily, extra, survival, survival-plus, crowd, retry, sprint or quick',
    )
  const requested = argv('tracks')?.split(',').map(Number)
  return tasks.filter(
    spec =>
      spec.track % n === index &&
      (!requested || requested.includes(spec.track)) &&
      (!groups || groups.includes(spec.group)),
  )
}

const start = performance.now()
const cases = scenarios()
let rows = 0
for (const spec of cases)
  for (const build of built) {
    if (done.has(spec.pair + build)) continue
    if (Date.now() >= until) {
      console.log('Stopped at the requested time. Repeat without --until to resume.')
      process.exit(0)
    }
    const row = measure(spec, build)
    appendFileSync(file, JSON.stringify(row) + '\n')
    if (suite === 'quick' || !row.valid || ++rows % 8 === 0)
      console.log(
        suite,
        spec.pair,
        build,
        row.reason ?? 'ok',
        row.elapsed,
        row.place,
        row.coins,
        row.repair,
        row.credits,
        row.xp,
        row.wallMs ?? '-',
      )
  }
console.log(suite, 'done', Math.round((performance.now() - start) / 1000) + ' seconds')
