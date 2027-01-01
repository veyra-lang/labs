// The 201-slot solo race. FLEET=1 repeats the complete race on every road.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { botName, loadout, MOST, trial } from '../web/rover-pack/arena.mjs'
import { COURSE_COUNT } from '../web/rover-pack/course/catalog.mjs'
import { live } from '../web/rover-pack/course/live.mjs'
import { pilots } from '../web/rover-pack/course/pilot.mjs'
import { moment } from '../web/rover-pack/drama.mjs'
import { weatherOf } from '../web/rover-pack/forecast.mjs'
import { chassis, kindOf } from '../web/rover-pack/kinds.mjs'
import { between } from '../web/rover-pack/physics.mjs'
import { harm } from '../web/rover-pack/rules.mjs'
import { fieldReview, frameBudget } from '../web/rover-pack/sim/review.mjs'
import { layout, tuned } from '../web/rover-pack/race.mjs'
import { MAX_ROVERS, rover } from '../web/rover-pack/sim/rover.mjs'
import { outfit } from '../web/rover-pack/upgrades.mjs'
import { game } from './rover-online-kit.mjs'

const binary = new WebAssembly.Module(
  readFileSync(new URL('../web/rover-pack/files/rover.wasm', import.meta.url)),
)
const seed = 407131
const skill = 1
const own = loadout({ kind: 'courier', build: { tire: 'road', turbine: 1 } })
const all = Array.from({ length: COURSE_COUNT }, (_, i) => i)

function grid(track, count = MAX_ROVERS) {
  const desc = trial({ track, laps: 1, seed, skill, loadout: own, mode: 'bots' })
  desc.weatherSeed = seed
  desc.players = game.grid({ own, track, seed, skill, count })
  return desc
}

test('the page and server drive the same 201 rovers with the same packed controls in a storm', () => {
  const desc = grid(1)
  desc.weatherSeed = 83
  desc.sky = 'storm'
  const { players, laps } = desc
  const road = game.track(desc)
  // Assemble the page independently, as physics, tracks, garage and RP.wrap do.
  const bare = rover(binary, road, {
    players: players.map(p => ({ ...p, chassis: chassis(p) })),
    laps,
    seed,
    skill,
  })
  const physical = live(bare, road, { seed, skill })
  const page = tuned(physical, road, {
    skill,
    items: layout(road),
    specs: outfit(
      physical,
      players.map(p => p.build),
      players.map(kindOf),
    ),
    weather: weatherOf(road, { mode: 'race', laps, seed: 83, sky: 'storm' }),
    ...harm(road, players, false),
  })
  const checked = game.race(JSON.parse(JSON.stringify(desc)))
  const { Ga, Wa } = game.sim
  assert.deepEqual(page.save(), checked.save())
  let time = 0
  let limited = 0
  const budget = frameBudget(() => time)
  const recording = []
  while (page.tick < 241) {
    const due = budget.begin(8.25, page.tick)
    assert.equal(due % 1, 0.25)
    if (due < 8) limited++
    for (let k = 0; k < Math.floor(due); k++) {
      const tick = page.tick
      const word = Ga({ steer: tick < 130 ? 0.11 : -0.41, throttle: 1, turbo: tick < 90 })
      recording.push(word)
      page.step([Wa(word, {})])
      time += tick < 80 ? 9 : 2
    }
    budget.end(page.tick)
  }
  assert.ok(limited > 0 && !budget.latest, 'a slow display can catch up again')
  assert.equal(page.tick, recording.length)
  for (const word of recording) checked.step([Wa(word, {})])
  assert.equal(page.cars[200].progress, checked.cars[200].progress)
  assert.deepEqual(page.save(), checked.save())
})

test('a solo grid fits 200 distinct rivals on a hairpin, a bridge, the small oval and the mountain roads', () => {
  assert.equal(MOST, 30)
  assert.equal(MAX_ROVERS, 201)
  assert.equal(new Set(Array.from({ length: 200 }, (_, i) => botName(seed, i))).size, 200)
  for (const id of process.env.FLEET ? all : [0, 1, 4, 34, 50, 55, 70]) {
    const desc = grid(id)
    assert.equal(desc.players.slice(1).filter(p => p.kind === 'courier').length, 133)
    const race = game.race(desc)
    const { body, shape } = race.data
    assert.equal(race.cars.length, 201)
    assert.equal(new Set(race.cars.map(c => c.place)).size, 201)
    assert.ok(body.place[0] > 1 && body.place[0] < 100)
    assert.ok(body.progress[0] < 0 && body.progress[0] > -18)
    for (let i = 0; i < 201; i++) {
      const radius = Math.hypot(shape.wide[i], shape.long[i])
      for (let j = 0; j < i; j++) {
        const dx = body.x[i] - body.x[j],
          dz = body.z[i] - body.z[j]
        if (Math.abs(dx) > 2 || Math.abs(dz) > 2 || Math.abs(body.y[i] - body.y[j]) > 1.5) continue
        const room = radius + Math.hypot(shape.wide[j], shape.long[j])
        assert.ok(dx * dx + dz * dz > room * room, id + ' overlaps ' + i + '/' + j)
      }
    }
    race.step(Array(201).fill({}))
    assert.ok(
      race.contacts.every(c => c.with === 'road'),
      'contact at lights on ' + id,
    )
  }
})

test('each bank of 32 rovers collects and reclaims coins independently across a rewind', () => {
  const road = game.track({ track: 0 })
  const players = Array(201).fill({})
  const base = rover(binary, road, { players, laps: 2 })
  const race = tuned(base, road, {
    me: 200,
    items: [{ kind: 'cell', s: 12, d: 0, up: 0, row: 0, step: 0, size: 6 }],
  })
  const idle = players
  const group = [0, 31, 32, 63, 64, 95, 96, 127, 128, 159, 160, 191, 192, 200]
  for (let i = 0; i < 201; i++) base.place(i, 12)
  race.step(idle)
  const save = race.save()
  for (let k = 0; k < 6; k++) assert.equal(race.takers(0, k), 0xffffffff)
  assert.equal(race.takers(0, 6), 0x1ff)
  for (const i of group) base.place(i, 70)
  race.step(idle)
  for (let i = 0; i < 201; i++) assert.equal(race.taken(0, i), !group.includes(i))
  // A U-turn replenishes turbo, but it cannot mint another coin.
  assert.equal(race.ready(0), false)
  for (const i of group) base.place(i, 12)
  race.step(idle)
  for (const i of group) assert.equal(race.creditsOf(i), 1)
  race.load(save)
  for (const i of group) {
    base.place(i, 70)
    base.data.body.lap[i] = 1
  }
  race.step(idle)
  assert.equal(race.ready(0), true)
  for (const i of group) base.place(i, 12)
  race.step(idle)
  for (let i = 0; i < 201; i++) assert.equal(race.creditsOf(i), group.includes(i) ? 2 : 1)
  race.load(save)
  assert.deepEqual(race.save(), save)
  assert.equal(race.creditsOf(200), 1)
})

test('nearby bots, jumps and landings use full suspension without a discontinuity at range changes', () => {
  const desc = grid(34, 65)
  const race = game.race(desc)
  const { body, order } = race.data
  const x = body.x.slice(),
    y = body.y.slice(),
    z = body.z.slice()
  const phase = order.far.slice(),
    falls = body.falls.slice()
  let transitions = 0
  let airborne = 0
  const none = []
  for (let t = 0; t < 1500; t++) {
    race.step(none)
    assert.equal(order.far[0], 0)
    for (let k = 1; k < 65; k++) {
      if (phase[k] !== order.far[k] && falls[k] === body.falls[k]) {
        transitions++
        const moved = Math.hypot(body.x[k] - x[k], body.y[k] - y[k], body.z[k] - z[k])
        assert.ok(moved < 0.4, 'rover ' + k + ' moved ' + moved + ' in one tick')
      }
      if (body.air[k] > 0.05 && body.upright[k] > 0.8) {
        airborne++
        assert.equal(order.far[k], 0)
      }
      x[k] = body.x[k]
      y[k] = body.y[k]
      z[k] = body.z[k]
      phase[k] = order.far[k]
      falls[k] = body.falls[k]
    }
  }
  assert.ok(transitions > 0)
  assert.ok(airborne > 0)
})

test('the full grid finishes in order and a replay resumes between two steering decisions', () => {
  for (const track of process.env.FLEET ? all : [55]) {
    const desc = grid(track)
    const race = game.race(desc)
    const none = []
    while (race.tick < 337) race.step(none)
    const replay = game.race(desc)
    replay.load(race.save())
    for (let j = 0; j < 147; j++) {
      race.step(none)
      replay.step(none)
    }
    assert.deepEqual(replay.save(), race.save())
    const { finished } = race.data.body
    while (race.tick < 360 * 120 && !finished.every(v => v > 0)) {
      race.step(none)
      race.harm?.events()
      race.harm?.struck()
    }
    assert.ok(
      race.cars.every(c => c.finished > 0),
      'finish on ' + track,
    )
    const order = race.cars.slice().sort((a, b) => a.finished - b.finished)
    for (const [i, c] of order.entries()) assert.equal(c.place, i + 1)
  }
})

test('a live interpolated grid matches the plain replay poses across the line, including a loose lid', () => {
  const road = game.track({ track: 0 })
  const race = game.race(grid(0))
  const { ps, Fs, Xf } = game.sim
  const pose =
    'x y z vx vy vz pitch roll yawRate pitchRate rollRate speed steer brake throttle d progress slip boost bump lidAngle lidRate drive charge mastX mastZ'.split(
      ' ',
    )
  const angle = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t
  for (let j = 0; j < 6; j++) race.step([])
  race.data.body.lid[200] = 2
  const before = ps(race)
  const expected = ps(race),
    fast = ps(race)
  for (let j = 0; j < 8; j++) race.step([])
  race.data.body.lid[199] = 2
  race.data.body.s[0] = 0.01
  const after = ps(race)
  for (let i = 0; i < 201; i++) Fs(fast.cars[i], race.cars[i])
  assert.deepEqual(fast.cars, after.cars)
  for (const fraction of [0.01, 0.47, 0.999]) {
    for (const [i, car] of race.cars.entries()) {
      Xf(expected.cars[i], before.cars[i], after.cars[i], fraction, road.length)
      car.mixFrame(fast.cars[i], before.cars[i], fraction, road.length, between, pose, angle)
    }
    assert.deepEqual(fast.cars, expected.cars)
  }
})

test('the player receives one result at the line while the rest finish in small batches', async () => {
  const desc = grid(0, 33)
  const road = game.track(desc)
  const { ps, Ga, Wa, Fs, Xf } = game.sim
  const tasks = []
  let time = 0,
    builds = 0
  // Start in the last sector with a gap behind the leader. The full
  // 201-driver race above covers the long way to this point.
  function make() {
    builds++
    const race = game.race(desc)
    const { body } = race.data
    for (let i = 0; i < desc.players.length; i++) {
      body.progress[i] += road.length - (i ? 24 : 0)
      body.next[i] = 16
    }
    return race
  }
  const actual = make()
  const drive = pilots(road, actual, { skill: 2, seed })
  const shown = ps(actual)
  const words = new Uint32Array(2400)
  const copy = (to, from) => {
    from.cars.forEach((car, i) => Fs(to.cars[i], car))
    to.tick = from.tick
  }
  const blend = (to, a, b, t, length) => {
    b.cars.forEach((car, i) => Xf(to.cars[i], a.cars[i], car, t, length))
    to.tick = a.tick + t
    return to
  }
  const classify = cars =>
    cars
      .map((c, index) => ({ index, place: c.place, finished: c.finished, dnf: !c.finished }))
      .sort((a, b) => a.place - b.place)
  let extent = 0
  const review = fieldReview({
    actual,
    shown,
    before: ps(actual),
    players: desc.players,
    words,
    stop: Ga({ brake: 1 }),
    limit: words.length,
    length: road.length,
    start: actual.save(),
    make,
    unpack: Wa,
    classify,
    copy,
    blend,
    snapshot: ps,
    active: () => true,
    extend: (from, to) => {
      assert.equal(from, extent)
      extent = to
    },
    timer: () => ++time,
    schedule: run => ({ post: () => tasks.push(run), close() {} }),
  })
  let crossing = 0
  while (!crossing || actual.tick < crossing + 190) {
    assert.ok(actual.tick < 1200)
    const word = Ga(crossing ? { brake: 1 } : drive(0))
    words[actual.tick] = word
    actual.step([Wa(word, {})])
    review.sample()
    if (!crossing && actual.cars[0].finished) crossing = actual.tick
  }
  copy(shown, actual)
  const atLine = actual.tick
  const inputs = words.slice(0, atLine)
  const outcome = review.finish(crossing, [])
  const { results, replay } = outcome
  const player = results.find(r => r.index === 0)
  assert.equal(review.finish(crossing, []), outcome)
  assert.equal(tasks.length, 1)
  assert.equal(replay.pending, results.filter(r => r.pending).length)
  assert.ok(replay.pending > 0)
  assert.ok(results.every(r => r.finished || !r.dnf))
  extent = replay.shown
  assert.equal(actual.tick, atLine)
  const close = moment(outcome)
  assert.equal(builds, 1, 'finding a pass did not run a second simulation')
  assert.deepEqual(close, moment({ ...outcome, replay: { seek: replay.seek } }))
  assert.equal(builds, 2)
  const before = structuredClone(replay.seek(91.25))
  let updates = 0
  replay.onResults = () => updates++
  while (tasks.length) {
    const old = actual.tick
    tasks.shift()()
    assert.ok(actual.tick - old <= 24)
  }
  assert.equal(await replay.settled, true)
  assert.ok(updates > 0)
  assert.equal(replay.pending, 0)
  assert.equal(replay.tick, extent)
  assert.equal(actual.tick, replay.tick)
  assert.equal(outcome.results, results)
  assert.deepEqual(
    results.find(r => r.index === 0),
    player,
  )
  assert.ok(results.every(r => r.finished && !r.pending && !r.dnf))
  assert.deepEqual(words.slice(0, atLine), inputs)
  assert.deepEqual(classify(replay.seek(extent).cars), results)
  assert.deepEqual(replay.seek(91.25), before)
})

test('room-size starting grids clear the road, other rovers and the Leaf Exchange divider', () => {
  for (const track of process.env.FLEET ? all : [0, 4, 32, 55]) {
    const road = game.track({ track })
    for (const n of [2, 6, 21, 30, 31]) {
      const desc = { ...grid(track, n), mode: 'race' }
      const race = game.race(desc)
      const { cars } = race
      const where = road.name + ' with ' + n + ' rovers'
      assert.equal(cars[0].place, n)
      for (let i = 0; i < n; i++) {
        const c = cars[i],
          p = road.sample(c.s, c.d)
        assert.ok(Math.abs(c.y - p.y) < 0.08, where + ' ground at ' + i)
        assert.ok(Math.abs(c.d) < p.width - 0.4, where + ' edge at ' + i)
        if (track === 4 && c.progress < -5 && c.progress > -30)
          assert.ok(c.d < -1.2 || c.d > 2.4, where + ' splitter at ' + i)
        for (let j = 0; j < i; j++)
          assert.ok(Math.hypot(c.x - cars[j].x, c.z - cars[j].z) > 1, where + ' overlap')
      }
      const idle = Array(n).fill({})
      for (let j = 0; j < 12; j++) {
        race.step(idle)
        assert.ok(
          race.contacts.every(c => c.with === 'road'),
          where + ' struck something at rest',
        )
      }
      assert.ok(
        cars.every(c => c.upright > 0.85 && !c.tipped),
        where + ' tipped on the grid',
      )
    }
  }
})

test('a flip at the old Leaf Exchange start lands on an open lane and survives a rewind', () => {
  const track = 4
  const road = game.track({ track })
  const s = road.length - 18.4
  for (const d of [-0.67, 0.67]) {
    const desc = { ...grid(track, 2), mode: 'race' }
    const race = game.race(desc)
    const { body } = race.data
    const outside = () => body.d[0] < -1 || body.d[0] > 2.2
    race.base.place(0, s, d)
    assert.ok(outside(), 'a reset cannot put the rover on the concrete island')
    // Reproduce a rover wedged on its side at one of the old starting spots.
    const p = road.sample(s, d)
    body.gx[0] = p.x
    body.gy[0] = p.y + 0.32
    body.gz[0] = p.z
    body.qx[0] = body.qy[0] = 0
    body.qz[0] = Math.sign(d) * Math.SQRT1_2
    body.qw[0] = Math.SQRT1_2
    body.down[0] = 0.45
    body.tipped[0] = 1
    body.ghost[0] = 0
    race.base.reset()
    race.step([{ recover: true }, {}])
    assert.ok(body.hop[0] > 0)
    const saved = race.save()
    const second = game.race(desc)
    second.load(saved)
    const idle = [{}, {}]
    for (let j = 0; j < 200; j++) {
      race.step(idle)
      second.step(idle)
      if (j > 120) assert.ok(!race.contacts.some(hit => hit.rover === 0 && hit.with === 'thing'))
    }
    assert.ok(outside())
    assert.ok(body.upright[0] > 0.97)
    assert.equal(body.tipped[0], 0)
    assert.deepEqual(race.save(), second.save())
  }
})
