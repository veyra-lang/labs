// The survival rule: web/rover-pack/survival. The road, the list of circuits and
// the barriers. Races are in rover-survival-race and rover-survival-same.
import assert from 'node:assert/strict'
import test from 'node:test'
import { arena, loadout, trial } from '../web/rover-pack/arena.mjs'
import { WRAPS, things } from '../web/rover-pack/rules.mjs'
import { rover } from '../web/rover-pack/sim/rover.mjs'
import { LONG } from '../web/rover-pack/survival/barrier.mjs'
import { CIRCUITS } from '../web/rover-pack/survival/list.mjs'
import { LEAST, closing, lapsFor, raceTime } from '../web/rover-pack/survival/road.mjs'
import { POSE, REST, hides, rows } from '../web/rover-pack/survival/row.mjs'
import { survival } from '../web/rover-pack/survival/rule.mjs'
import { HZ, binary, ids, mark, road } from './rover-survival-kit.mjs'

const some = ids.filter((_, i) => i % 6 === 0)

test('the circuits of the list are good for this rule', () => {
  assert.ok(ids.length > 12)
  for (const id of ids) {
    const track = road(id)
    // Circuits change now and then and this must hold all the same. When it does
    // not: node web/rover-pack/survival/pick.mjs writes a new list.
    const laps = Math.min(CIRCUITS[id], lapsFor(track, 6))
    const time = raceTime(track, laps)
    assert.ok(laps >= 5, `circuit ${id}: ${laps} laps`)
    assert.ok(time > 110 && time < 290, `circuit ${id}: about ${time.toFixed(0)} s`)
  }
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

test('nothing stands where the barriers roll', () => {
  for (const id of ids) {
    const track = road(id)
    const { half, nodes, steps, step } = closing(track, CIRCUITS[id] - 1)
    const all = things(track)
    const kept = things(track, 'survival')
    assert.ok(kept.every(p => all.includes(p)))
    for (const p of kept) {
      const i = Math.min(nodes - 1, Math.floor(p.s / step))
      const { width } = track.nodes[i]
      const end = half[steps * nodes + i]
      const d = Math.abs(p.d)
      assert.ok(width - end < 0.13 || d < end || d > width + 0.4, `${p.kind} on circuit ${id}`)
    }
  }
})

test('the server and the page build this race from its description', () => {
  assert.equal(WRAPS.survival, survival)
  const sim = { Ns: rover, So: road }
  const [page, server] = [1, 2].map(() => arena({ sim, wasm: () => binary }))
  const own = loadout({})
  const about = { own, track: 2, skill: 1, seed: 3, count: 4 }
  const desc = {
    ...trial({ track: 2, laps: CIRCUITS[2], rule: 'survival', mode: 'race', seed: 3, skill: 1 }),
    players: page.grid(about),
  }
  const race = page.race(desc)
  const other = server.race(JSON.parse(JSON.stringify(desc)))
  assert.ok(race.survival)
  assert.equal(race.survival.left, 4)
  // Everything to pick up can still be reached when the road is narrow.
  const { half, nodes, steps, step } = race.survival.plan
  assert.ok(race.items.length)
  for (const item of race.items) {
    const room = half[steps * nodes + Math.floor(item.s / step)]
    assert.ok(Math.abs(item.d) < room - 0.3, 'something to pick up stands behind the barriers')
  }
  while (race.tick < 50 * HZ) {
    race.step([])
    other.step([])
  }
  assert.ok(race.survival.step > 0)
  assert.equal(mark(other), mark(race))
  // The first simulation cannot close a road: there the race stays as it is.
  const old = { cars: [{}], data: { body: {}, route: {} } }
  assert.equal(survival(old, road(2), { laps: 5 }), old)
})

test('barriers stand where the simulation has the edge', () => {
  for (const id of some) {
    const track = road(id)
    const plan = closing(track, CIRCUITS[id] - 1)
    const { steps, count, poses, more } = rows(track, plan)
    assert.ok(count > 100 && count < 1400, `${count} barriers on circuit ${id}`)
    const at = (k, i) => {
      const p = poses[k].subarray(i * POSE + 12, i * POSE + 15)
      const go = more[k].subarray(i * REST, i * REST + 3)
      return [p, [p[0] + go[0], p[1] + go[1], p[2] + go[2]]]
    }
    for (let k = 0; k <= steps; k++)
      for (let i = 0; i < count; i += 7) {
        const [from, to] = at(k, i)
        // Where one closing ends the next one begins.
        if (k < steps) {
          const [next] = at(k + 1, i)
          assert.ok(Math.hypot(next[0] - to[0], next[1] - to[1], next[2] - to[2]) < 0.001)
        }
        const s = more[k][i * REST + 5] * 9
        const mid = track.sample(s, 0)
        const u = s / plan.step
        const n = Math.floor(u) % plan.nodes
        const a = plan.half[k * plan.nodes + n]
        const b = plan.half[k * plan.nodes + ((n + 1) % plan.nodes)]
        const room = Math.hypot(to[0] - mid.x, to[2] - mid.z)
        assert.ok(Math.abs(room - (a + (b - a) * (u - Math.floor(u)))) < 0.01)
        assert.ok(Math.hypot(from[0] - mid.x, from[2] - mid.z) > room - 0.01)
        // A real turn, nothing mirrored: up is up.
        assert.ok(poses[k][i * POSE + 5] > 0.8)
      }
  }
  assert.ok(LONG > 1)
})

test('a barrier between the camera and the rover is left out', () => {
  const track = circuit(0)
  const laps = 7
  const { poses, more } = rows(track, closing(track, laps - 1))
  const i = more[1].findIndex((v, k) => k % REST === 7 && v) >> 3
  const [o, r, settled] = [i * POSE, i * REST, 1e4]
  const p = poses[1]
  // Metres along the barrier, away from the road and up, from where it stands now.
  const spot = (along, away, up) => ({
    x: p[o + 12] + more[1][r] + p[o] * along + p[o + 8] * away,
    y: p[o + 13] + more[1][r + 1] + up,
    z: p[o + 14] + more[1][r + 2] + p[o + 2] * along + p[o + 10] * away,
  })
  const over = (eye, who) => hides(p, more[1], i, settled, spot(...eye), spot(...who))
  assert.equal(over([0, 1.5, 0.6], [0, -1, 0]), true, 'eye behind the barrier')
  assert.equal(over([0, -1.5, 0.6], [0, 1, 0]), true, 'and the other way round')
  assert.equal(over([0, 1.5, 4], [0, -1, 0]), false, 'the camera looks over it')
  assert.equal(over([0, -4, 0.6], [0, -1, 0]), false, 'it stands behind the rover')
  assert.equal(over([3, 1.5, 0.6], [3, -1, 0]), false, 'it stands beside the view')
})
