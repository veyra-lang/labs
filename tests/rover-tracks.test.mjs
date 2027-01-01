// The circuits: web/rover-pack/course and web/rover-pack/tracks.mjs.
// LONG=1 drives a race of six on all fifty instead of on five.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { build } from '../web/rover-pack/course/build.mjs'
import {
  COURSE_COUNT,
  FIRST_GP,
  FIRST_PASS,
  RACE_METRES,
  distanceOf,
  maxLaps,
  rankedLaps,
  regionOf,
} from '../web/rover-pack/course/catalog.mjs'
import { EVENTS, showLength } from '../web/rover-pack/course/events.mjs'
import { outlineOf } from '../web/rover-pack/course/line.mjs'
import { decode, encode, MAX_SAMPLES } from '../web/rover-pack/duel.mjs'
import { weatherOf } from '../web/rover-pack/forecast.mjs'
import { check } from '../web/rover-pack/course/check.mjs'
import { circuit, entry, version } from '../web/rover-pack/course/index.mjs'
import { KINDS } from '../web/rover-pack/course/kinds.mjs'
import { live } from '../web/rover-pack/course/live.mjs'
import { around, clamp } from '../web/rover-pack/course/math.mjs'
import { known, note, plan } from '../web/rover-pack/course/plans.mjs'
import { rover } from '../web/rover-pack/sim/rover.mjs'
import { renew } from '../web/rover-pack/tracks.mjs'

const ALL = Array.from({ length: 50 }, (_, id) => id)
const NEW = Array.from({ length: COURSE_COUNT - FIRST_GP }, (_, i) => i + FIRST_GP)
const BUILT = [...ALL, ...NEW]
const binary = new WebAssembly.Module(
  readFileSync(new URL('../web/rover-pack/files/rover.wasm', import.meta.url)),
)
const kit = { skin: 0, tires: 0, motor: 0, battery: 0, gear: 0.5, springs: 0.5, bias: 0.5 }
const race = (track, { n = 6, laps = 1, skill = 1, seed = 5, ...more } = {}) =>
  live(rover(binary, track, { players: Array(n).fill(kit), laps, skill, seed }), track, {
    skill,
    seed,
    ...more,
  })

test('all fifty circuits exist and can be driven', () => {
  const names = new Set()
  for (const id of ALL) {
    assert.ok(known(id), `circuit ${id}`)
    const track = circuit(id)
    names.add(track.name)
    assert.ok(track.length > 100 && track.length <= 520, `${track.name}: ${track.length} m`)
    for (const a of check(plan(id), track)) assert.ok(!a.stop, `${track.name}: ${a.text}`)
    for (const a of track.nodes) assert.ok(Number.isFinite(a.x + a.y + a.z + a.width + a.yaw))
    const { idea, hint, laps } = note(id)
    assert.ok(idea && hint && laps > 0, track.name)
  }
  assert.equal(names.size, 50)
})

test('they are different: ways round, heights, bridges, elements', () => {
  let left = 0
  let bridges = 0
  let high = 0
  const used = new Set()
  for (const id of ALL) {
    const { nodes, step, items } = circuit(id)
    if (nodes.reduce((sum, a) => sum + a.curve * step, 0) < -1) left++
    if (nodes.some(a => a.over)) bridges++
    const floor = nodes.map(a => a.floor)
    if (Math.max(...floor) - Math.min(...floor) >= 5.9) high++
    for (const a of items) used.add(a.type)
  }
  assert.ok(left >= 15, `${left} run to the left`)
  assert.ok(bridges >= 6, `${bridges} cross themselves`)
  assert.ok(high >= 10, `${high} are high`)
  for (const type of used) assert.ok(KINDS[type], type)
  assert.ok(used.size >= 25, `${used.size} elements`)
})

test('no two circuits have the same bends', () => {
  // How the direction changes along the lap, at 96 places, for every start and both ways round.
  const N = 96
  const lines = BUILT.map(id => {
    const track = circuit(id)
    const v = Array(N).fill(0)
    for (const a of track.nodes) v[Math.floor((a.s / track.length) * N) % N] += a.curve * track.step
    const soft = v.map((_, k) => v[around(k - 1, N)] + 2 * v[k] + v[(k + 1) % N])
    const mean = soft.reduce((a, b) => a + b) / N
    const flat = soft.map(a => a - mean)
    const size = Math.hypot(...flat)
    return flat.map(a => a / size)
  })
  for (let a = 0; a < BUILT.length; a++)
    for (let b = 0; b < a; b++) {
      let most = 0
      for (let o = 0; o < N; o++) {
        let same = 0
        let back = 0
        for (let k = 0; k < N; k++) {
          same += lines[a][k] * lines[b][(k + o) % N]
          back += lines[a][k] * lines[b][around(o - k, N)]
        }
        most = Math.max(most, Math.abs(same), Math.abs(back))
      }
      assert.ok(
        most < 0.9,
        `${circuit(BUILT[a]).name} and ${circuit(BUILT[b]).name}: ${most.toFixed(2)}`,
      )
    }
})

test('the same plan gives the same road, and a number for it', () => {
  for (const id of [3, 17, 28, 39, 48, 53, 60, 70]) {
    const again = build(JSON.parse(JSON.stringify(plan(id))))
    assert.equal(again.rev, circuit(id).rev)
    assert.deepEqual(again.grid.heights, circuit(id).grid.heights)
    assert.deepEqual(again.goods, circuit(id).goods)
  }
  assert.equal(new Set(BUILT.map(version)).size, BUILT.length)
  for (const id of BUILT) assert.ok(version(id) > 0 && version(id) < 1e9)
  assert.equal(version(50), 0)
})

test('coins lie on the road or hang over it, and none lies in a hole', () => {
  for (const id of BUILT) {
    const track = circuit(id)
    assert.equal(track.goods.filter(i => i.kind === 'nut').length, 3, track.name)
    assert.ok(track.goods.filter(i => i.kind === 'cell').length >= 12, track.name)
    for (const { s, d, up } of track.goods) {
      const p = track.sample(s, d)
      const a = track.nodes[Math.floor(s / track.step) % track.nodes.length]
      assert.ok(Math.abs(d) < a.width, track.name)
      assert.ok(p.y + up > a.floor + a.slope * d - 0.4, `${track.name} at ${s.toFixed(0)} m`)
    }
  }
})

test('six rovers without players come to the finish, slow ones and fast ones', () => {
  for (const id of process.env.LONG ? ALL : [2, 17, 23, 34, 48]) {
    const track = circuit(id)
    const mean = [0, 2].map(skill => {
      const it = race(track, { skill })
      const none = Array(6).fill(null)
      while (it.cars.some(c => !c.finished) && it.tick < 120 * 150) it.step(none)
      for (const c of it.cars) assert.ok(c.finished, `${track.name}: stands at ${c.s.toFixed(0)} m`)
      return it.cars.reduce((sum, c) => sum + c.finished, 0) / 6
    })
    assert.ok(mean[1] < mean[0], `${track.name}: ${mean}`)
  }
})

test('a race that goes back to an old tick repeats itself, also over water and moving things', () => {
  for (const id of [10, 40, 48, 54, 59, 66]) {
    const it = race(circuit(id), { n: 3 })
    const none = Array(3).fill(null)
    while (it.tick < 120 * 9) it.step(none)
    const old = structuredClone(it.save())
    const run = () => {
      for (let k = 0; k < 700; k++) it.step(none)
      return it.cars.map(c => [c.s, c.d, c.y, c.speed, it.fallen(it.cars.indexOf(c))])
    }
    const one = run()
    it.load(old)
    assert.deepEqual(run(), one, circuit(id).name)
  }
})

test('best times stay with the road they were driven on', () => {
  const book = {
    laps: { 3: 40.5, 7: 33, 50: 60 },
    times: { 3: [40.5, 41], 50: [60] },
    by: { 3: [0, 0] },
    tops: { 3: 2 },
    roads: {},
    past: {},
  }
  const save = { pace: { 3: 40.2, 9: 51 }, records: { 3: 99 }, awards: { 3: 3 } }
  const first = id => (id < 50 ? id + 100 : 0)
  assert.deepEqual(
    renew(book, save, first).map(a => a.id),
    [3, 7, 9],
  )
  assert.deepEqual(book.laps, { 50: 60 })
  assert.deepEqual(book.times, { 50: [60] })
  assert.deepEqual([save.pace, save.records], [{}, {}])
  assert.equal(book.past['3@0'], 40.2)
  assert.equal(book.past['r3@0'], 99)
  assert.equal(book.tops[3], 2)
  assert.equal(save.awards[3], 3)
  // Times on the new road stay, until it changes again.
  book.laps[3] = 35
  assert.deepEqual(renew(book, save, first), [])
  assert.equal(book.laps[3], 35)
  assert.equal(renew(book, save, id => first(id) + (id === 3)).length, 1)
  assert.equal(book.past['3@103'], 35)
})

test('the lists of the game show the new names, and a road of today stays as it is', () => {
  const old = { id: 4, name: 'Old', par: 77, laps: 9 }
  assert.equal(entry(4, old).name, note(4).name)
  assert.equal(entry(50, old), old)
  for (const id of ALL) assert.ok(clamp(entry(id, { par: 60 }).par, 20, 400) > 20)
})

test('Grand Prix and High Pass are real roads with fair starts and bounded distances', () => {
  assert.equal(regionOf(50), 5)
  assert.equal(known(COURSE_COUNT), false)
  assert.equal(new Set(NEW.map(id => EVENTS[id].show)).size, NEW.length)
  assert.equal(NEW.length, 20)
  let long = 0
  let rise = 0
  for (const id of NEW) {
    const road = circuit(id)
    const card = entry(id)
    assert.equal(card.region, id < FIRST_PASS ? 6 : 7)
    assert.equal(road.region, card.region)
    assert.equal(Math.round(road.length), distanceOf(id))
    assert.equal(card.distance, distanceOf(id))
    assert.ok(card.laps <= maxLaps(id) && rankedLaps(id) <= maxLaps(id))
    assert.ok(road.length * maxLaps(id) <= RACE_METRES)
    assert.ok(road.nodes.length <= 1530)
    assert.deepEqual(
      check(plan(id), road).filter(issue => issue.stop),
      [],
      card.name,
    )
    if (road.length > 1000) long++
    const heights = road.nodes.map(n => n.floor)
    rise = Math.max(rise, Math.max(...heights) - Math.min(...heights))
    const { nodes } = outlineOf(note(id))
    assert.ok(nodes.length > 10 && nodes.length < 3000)
    assert.ok(nodes.every(n => Number.isFinite(n.x + n.z)))
    const grid = race(road, { n: 31 }).cars
    for (let i = 0; i < grid.length; i++) {
      const a = grid[i]
      assert.ok(a.progress < 0 && a.progress > -20)
      assert.ok(Math.abs(a.d) + 0.5 < road.sample(a.s).width)
      for (const b of grid.slice(0, i)) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 1.2, card.name)
    }
  }
  assert.ok(long >= 4)
  assert.ok(Math.round(rise) >= 34)
  // A player-provided plan cannot claim the endurance allowance by ID.
  assert.ok(check(structuredClone(plan(60))).some(a => a.what === 'length' && a.stop))
})

test('events fit the first lap, survive replay and respect a fixed room sky', () => {
  const kinds = new Set()
  for (const id of NEW) {
    const road = circuit(id)
    const trial = weatherOf(road, { laps: 1, seed: 17, mode: 'trial' })
    const again = weatherOf(road, { laps: 1, seed: 93, mode: 'trial' })
    const online = weatherOf(road, { laps: maxLaps(id), seed: 83, mode: 'race' })
    assert.equal(trial.event, EVENTS[id].show)
    assert.deepEqual(trial.fronts, online.fronts)
    assert.deepEqual(trial.bolts, again.bolts)
    assert.ok(trial.forecast.length >= 3)
    for (const { kind, t } of trial.forecast) {
      kinds.add(kind)
      assert.ok(t < showLength(road.length))
      assert.deepEqual(trial.levels(t), again.levels(t))
      assert.deepEqual(trial.wind(t + 1), again.wind(t + 1))
      assert.deepEqual(
        trial.road(0.57 * road.length, 1, t + 3),
        online.road(0.57 * road.length, 1, t + 3),
      )
    }
    assert.equal(weatherOf(road, { sky: 'mist' }).main, 'fog')
    assert.equal(weatherOf(road, { sky: 'storm' }).main, 'storm')
    assert.equal(weatherOf(road, { kind: 'clear' }).main, 'clear')
  }
  for (const kind of ['rain', 'wind', 'snow', 'fog', 'blizzard', 'dust', 'storm', 'clear'])
    assert.ok(kinds.has(kind))
})

test('a ghost link fits a full endurance run and rejects data outside its window', () => {
  const track = circuit(70)
  const path = Array.from({ length: MAX_SAMPLES }, (_, k) => ({
    s: (k * track.length) / MAX_SAMPLES,
    d: 0,
    yaw: 0,
  }))
  const text = encode({ track, path, name: 'Summit', time: 480 })
  const ghost = decode(text, circuit)
  assert.equal(ghost.track, 70)
  assert.equal(ghost.path.length, MAX_SAMPLES)
  assert.throws(() => decode(text + 'x'.repeat(100), circuit), /damaged/)
})
