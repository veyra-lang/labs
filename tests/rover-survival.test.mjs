// The survival rule: web/rover-pack/survival. Bots race on the circuits of the game.
// LONG=1 drives every circuit of the list with every level of bots.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { circuit } from '../web/rover-pack/course/index.mjs'
import { live } from '../web/rover-pack/course/live.mjs'
import { known } from '../web/rover-pack/course/plans.mjs'
import { layout, tuned } from '../web/rover-pack/race.mjs'
import { LAYERS, WRAPS } from '../web/rover-pack/rules.mjs'
import { rover } from '../web/rover-pack/sim/rover.mjs'
import { LONG } from '../web/rover-pack/survival/barrier.mjs'
import { CIRCUITS } from '../web/rover-pack/survival/list.mjs'
import { LEAST, closing, lapsFor, suits } from '../web/rover-pack/survival/road.mjs'
import { rows } from '../web/rover-pack/survival/row.mjs'
import { ALL, WARN, survival } from '../web/rover-pack/survival/rule.mjs'
import { winter, WINTER } from '../web/rover-pack/winter.mjs'

const HZ = 120
const binary = new WebAssembly.Module(
  readFileSync(new URL('../web/rover-pack/files/rover.wasm', import.meta.url)),
)
const roads = new Map()
const road = id => {
  if (!roads.has(id)) roads.set(id, id === WINTER.id ? winter() : circuit(id))
  return roads.get(id)
}
const ids = Object.keys(CIRCUITS).map(Number)
const some = process.env.LONG ? ids : ids.filter((_, i) => i % 4 === 0)
const TIRES = [0, 1, 1, 2, 0, 2]

function start(track, { players = 6, skill = 1, seed = 1, laps = lapsFor(track, players) } = {}) {
  const kits = Array.from({ length: players }, () => ({ tires: TIRES[track.region] }))
  const bare = rover(binary, track, { players: kits, laps, skill, seed })
  const race = survival(track.shapes ? live(bare, track, { skill, seed }) : bare, track, { laps })
  return tuned(race, track, { skill, items: race.survival.goods(layout(track)) })
}
const mark = race => createHash('sha1').update(race.save()).digest('hex')
/** Drive to the end. `each` is called after every tick. */
function drive(race, each, most = 420 * HZ) {
  while (!race.over && race.tick < most) {
    race.step([])
    each?.(race)
  }
  return race
}

test('the list of circuits agrees with the circuits', () => {
  const all = Array.from({ length: 50 }, (_, i) => i).filter(known)
  const now = {}
  for (const id of [...all, WINTER.id]) if (suits(road(id))) now[id] = lapsFor(road(id), 6)
  assert.deepEqual(CIRCUITS, now, 'put this into survival/list.mjs: ' + JSON.stringify(now))
  assert.ok(ids.length > 20)
})

test('the road closes step by step, never too far and never too steep', () => {
  for (const id of ids) {
    const track = road(id)
    const plan = closing(track, CIRCUITS[id] - 1)
    const { half, nodes, steps, step } = plan
    const at = (k, i) => half[k * nodes + ((i + nodes) % nodes)]
    for (let i = 0; i < nodes; i++) {
      const { width } = track.nodes[i]
      assert.ok(Math.abs(at(0, i) - width) < 0.001, 'the first lap has the whole road')
      for (let k = 1; k <= steps; k++) {
        assert.ok(at(k, i) <= at(k - 1, i) + 1e-6, `circuit ${id}: wider again at node ${i}`)
        assert.ok(at(k, i) >= Math.min(width, LEAST) - 1e-3)
        const slope = (at(k, i + 1) - at(k, i)) / step
        const usual = (track.nodes[(i + 1) % nodes].width - width) / step
        // Into a funnel slowly. Out of it the road may open at once.
        if (usual > -0.05) assert.ok(slope > -0.17, `circuit ${id}: a corner to hit at ${i}`)
        assert.ok(slope < Math.max(0.41, usual + 0.01))
      }
    }
    assert.ok(plan.share > 0.3, `circuit ${id} hardly closes`)
  }
})

test('jumps, lanes and bridges keep their road and the way to them', () => {
  const whole = new Set(['gap', 'drawbridge', 'split', 'narrow', 'deck', 'gate', 'tram', 'swing'])
  let seen = 0
  for (const id of ids) {
    const track = road(id)
    const { half, nodes, steps, step, length } = closing(track, CIRCUITS[id] - 1)
    for (const item of track.items ?? []) {
      if (!whole.has(item.type)) continue
      const run = item.type === 'gap' || item.type === 'drawbridge' ? 14 : 4
      for (let s = item.s - run; s <= item.s + item.length; s += 0.4) {
        const i = Math.floor((((s % length) + length) % length) / step) % nodes
        const most = track.nodes[i].width
        assert.ok(half[steps * nodes + i] > most - 0.02, `${item.type} at ${item.s} on ${id}`)
      }
      seen++
    }
  }
  assert.ok(seen > 10)
})

test('one rover leaves with every lap, the last one, and one is left', () => {
  for (const id of some)
    for (const skill of process.env.LONG ? [0, 1, 2] : [1]) {
      const track = road(id)
      const race = start(track, { skill, seed: id + 1 })
      const { survival: rule } = race
      const outs = []
      const closings = []
      const before = Array(6).fill(0)
      let left = 6
      let step = 0
      drive(race, () => {
        const { cars } = race
        if (rule.step !== step) {
          step = rule.step
          closings.push(race.tick)
          assert.equal(rule.closedAt(step), race.tick)
        }
        if (rule.left < left) {
          // Two may go at once, when the leader is far ahead of both.
          const go = [0, 1, 2, 3, 4, 5].filter(i => rule.outAt(i) === race.tick)
          for (const i of go.sort((a, b) => rule.placeOf(b) - rule.placeOf(a))) {
            if (outs.includes(i)) continue
            const others = cars.flatMap((_, k) => (k !== i && !outs.includes(k) ? [k] : []))
            for (const k of others)
              if (rule.outAt(k) !== race.tick)
                assert.ok(before[k] >= before[i] - 0.3, `circuit ${id}: not the last one is out`)
            // Everybody else has finished the lap, or this one is far behind.
            const lap = rule.lapOf(i)
            assert.ok(lap >= 1)
            assert.equal(rule.placeOf(i), 6 - outs.length)
            assert.equal(cars[i].place, 6 - outs.length)
            outs.push(i)
          }
          left = rule.left
        }
        cars.forEach((c, i) => (before[i] = c.progress))
        // Nobody who still drives is behind the barriers for long.
        if (race.tick % 60 === 0)
          cars.forEach((c, i) => {
            if (rule.outAt(i) || c.off > 0 || c.hop > 0 || !c.grounded) return
            assert.ok(
              Math.abs(c.d) < rule.open(c.s) + 0.32,
              `circuit ${id}: rover ${i} is outside at ${c.s.toFixed(1)}`,
            )
          })
      })
      const time = race.tick / HZ
      assert.ok(race.over, `circuit ${id} did not end`)
      assert.equal(outs.length, 5)
      assert.equal(new Set(outs).size, 5)
      const winner = [0, 1, 2, 3, 4, 5].find(i => !outs.includes(i))
      assert.ok(race.cars[winner].finished > 0)
      assert.equal(race.cars[winner].place, 1)
      assert.ok(race.cars.every((c, i) => i === winner || !c.finished))
      assert.ok(time > 120 && time < 290, `circuit ${id}: ${time.toFixed(0)} s`)
      assert.ok(closings.length >= 4)
      // A closing is over before the next one starts.
      closings.forEach((t, k) => k && assert.ok(t - closings[k - 1] > ALL))
      // The first lap that costs a rover its race is never the first lap alone.
      assert.ok(Math.min(...outs.map(i => rule.outAt(i))) > 20 * HZ)
    }
})

test('the lamps blink for three seconds before anything moves', () => {
  const race = start(road(5))
  const { survival: rule } = race
  let was = null
  drive(
    race,
    () => {
      if (!rule.step) return
      const since = race.tick - rule.since
      if (since > WARN) return
      const now = [0, 40, 90, 130, 200].map(s => rule.open(s))
      if (was) assert.deepEqual(now, was)
      was = since === WARN ? null : now
    },
    100 * HZ,
  )
  assert.ok(rule.step > 0)
})

test('the same seed gives the same race, also from a snapshot', () => {
  const track = road(ids[1])
  const a = start(track, { seed: 9 })
  const b = start(track, { seed: 9 })
  const saves = []
  const marks = []
  drive(a, () => {
    if (a.tick % 1200 === 0) saves.push(a.save())
    if (a.tick % 1200 === 600) marks.push(mark(a))
  })
  let k = 0
  drive(b, () => {
    if (b.tick % 1200 === 600) assert.equal(mark(b), marks[k++], 'tick ' + b.tick)
  })
  assert.equal(b.tick, a.tick)
  // Jump about in the race, back and forth, as a replay and a correction do.
  for (const from of [saves.length - 2, 1, saves.length >> 1, 3]) {
    b.load(saves[from])
    while (b.tick % 1200 !== 600) b.step([])
    assert.equal(mark(b), marks[from + 1], 'from ' + from)
  }
  // The history of the whole race answers for every moment of it.
  const { survival: rule } = a
  for (let i = 1; i <= rule.step; i++) {
    assert.equal(rule.stepAt(rule.closedAt(i)), i)
    assert.equal(rule.stepAt(rule.closedAt(i) - 1), i - 1)
  }
})

test('a rover that stands still is out without holding up the others', () => {
  const track = road(ids[0])
  const race = start(track)
  const parked = [{ steer: 0, throttle: 0, brake: 1, recover: false }]
  while (!race.over && race.tick < 300 * HZ) race.step(parked)
  assert.ok(race.over)
  assert.equal(race.survival.placeOf(0), 6)
})

test('two or three rovers have a shorter race', () => {
  for (const players of [2, 3]) {
    const race = drive(start(road(2), { players, laps: CIRCUITS[2] }))
    assert.ok(race.over)
    assert.ok(race.survival.laps < CIRCUITS[2])
    assert.ok(race.tick < 150 * HZ, `${race.tick / HZ} s`)
  }
})

test('the server and the page build this race from its description', () => {
  assert.equal(WRAPS.survival, survival)
  const track = road(2)
  const bare = rover(binary, track, { players: [{}, {}, {}], laps: 5, skill: 1, seed: 3 })
  const race = WRAPS.survival(bare, track, { laps: 5, rule: 'survival' })
  const desc = {
    mode: 'race',
    laps: 5,
    seed: 3,
    rule: 'survival',
    items: { cells: true, nuts: true },
    players: [{}, {}, {}],
  }
  const { items } = Object.assign({}, ...LAYERS.map(layer => layer(race, track, desc)))
  const { half, nodes, steps, step } = race.survival.plan
  assert.ok(items.length)
  for (const item of items) {
    const room = half[steps * nodes + Math.floor(item.s / step)]
    assert.ok(Math.abs(item.d) < room - 0.3, 'something to pick up stands behind the barriers')
  }
  // The first simulation cannot close a road: there the race stays as it is.
  const old = { cars: [{}], data: { body: {}, route: {} } }
  assert.equal(survival(old, track, { laps: 5 }), old)
})

test('barriers stand where the simulation has the edge', () => {
  for (const id of some) {
    const track = road(id)
    const plan = closing(track, CIRCUITS[id] - 1)
    const { cells, steps, count } = rows(track, plan)
    assert.ok(count > 100 && count < 1400, `${count} barriers on circuit ${id}`)
    assert.ok(cells.length <= track.length / 24 + 1)
    for (const cell of cells)
      for (let k = 0; k <= steps; k++)
        for (let i = 0; i < cell.count; i += 7) {
          const at = k => {
            const p = cell.poses[k].subarray(i * 16 + 12, i * 16 + 15)
            const go = cell.more[k].subarray(i * 8, i * 8 + 3)
            return [p, [p[0] + go[0], p[1] + go[1], p[2] + go[2]]]
          }
          const [from, to] = at(k)
          // Where one closing ends the next one begins.
          if (k < steps) {
            const [next] = at(k + 1)
            assert.ok(Math.hypot(next[0] - to[0], next[1] - to[1], next[2] - to[2]) < 0.001)
          }
          const s = cell.more[k][i * 8 + 5] * 9
          const mid = track.sample(s, 0)
          const u = s / plan.step
          const n = Math.floor(u) % plan.nodes
          const a = plan.half[k * plan.nodes + n]
          const b = plan.half[k * plan.nodes + ((n + 1) % plan.nodes)]
          const room = Math.hypot(to[0] - mid.x, to[2] - mid.z)
          assert.ok(Math.abs(room - (a + (b - a) * (u - Math.floor(u)))) < 0.01)
          assert.ok(Math.hypot(from[0] - mid.x, from[2] - mid.z) > room - 0.01)
          // A real turn, nothing mirrored: up is up.
          assert.ok(cell.poses[k][i * 16 + 5] > 0.8)
        }
  }
  assert.ok(LONG > 1)
})
