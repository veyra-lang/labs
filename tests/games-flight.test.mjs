import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { brain, coach, diagramWeights, train } from '../game/coach.mjs'
import { Flight } from '../game/simulation.mjs'

const sources = Object.fromEntries(
  ['flight', 'profile', 'bridge', 'swarm', 'policy', 'bot', 'demonstrations'].map(id => [
    id,
    read(new URL('../game/' + id + '.vey', import.meta.url), 'utf8'),
  ]),
)
const trained = train(sources)
const partner = brain(sources.policy, trained.weights.int8)

function rig() {
  return new Flight(sources, { density: 16384 })
}
function destination(sim, branch) {
  const gate = sim.state.gate,
    cut = branch && sim.state.cut
  return {
    gate,
    cut,
    x: sim.arrays[cut ? 'ring.cutX' : 'ring.x'][gate],
    y: sim.arrays[cut ? 'ring.cutY' : 'ring.y'][gate],
  }
}
function fly(sim, input, dt = 0.09) {
  for (let i = 0; i < 2000 && !sim.state.outcome; i++) sim.advance(dt, input(sim))
  return sim.state
}

test('Skyline Rush: a second pilot keeps its lane and joint hits open five actual shortcuts', () => {
  const sim = rig()
  sim.reset(101, true)
  const direct = fly(sim, s => ({ partner, destination: destination(s, false) }))
  assert.equal(direct.hits, 24)
  assert.equal(direct.saved, 0)
  assert.equal(direct.partnerHits, 24)
  sim.reset(101, true)
  const paired = fly(sim, s => ({ partner, destination: destination(s, true) }))
  assert.equal(paired.hits, 24)
  assert.equal(paired.partnerHits, 24)
  assert.equal(paired.jointHits, 24)
  assert.equal(paired.shortcuts, 5)
  assert.equal(paired.saved, 450)
  assert.ok(Math.abs(direct.finish - paired.finish - 450) < 0.005)
  assert.ok(paired.clock < direct.clock)
  assert.ok(paired.score > direct.score)
  assert.equal(
    sim.arrays['ring.shortened'].reduce((sum, b) => sum + b, 0),
    5,
  )
  assert.ok(sim.replay())
  const replay = fly(sim, () => ({}), 0.041)
  for (const key of [
    'clock',
    'hits',
    'score',
    'saved',
    'shortcuts',
    'partnerHits',
    'partnerX',
    'partnerY',
    'jointHits',
    'finish',
  ]) {
    assert.equal(paired[key], replay[key], key)
  }
  assert.equal(sim.cursor, sim.tape.length)
})

test('Skyline Rush: the network cannot carry an idle human, and a missed wing gate gives no charge', () => {
  const sim = rig()
  sim.reset(101, true)
  const failed = fly(sim, () => ({ partner }))
  assert.equal(failed.outcome, -1)
  assert.ok(failed.partnerHits > failed.hits)
  sim.reset(101, true)
  const runaway = { steer: () => [1, 1] }
  while (sim.state.gate < 3)
    sim.advance(0.08, { partner: runaway, destination: destination(sim, false) })
  assert.equal(sim.state.hits, 3)
  assert.equal(sim.state.partnerHits, 0)
  assert.equal(sim.state.cut, false)
  assert.equal(sim.state.charge, 0)
})

test('Skyline Rush: a rewind restores the original leg lengths, then the player can choose the other route', () => {
  const sim = rig()
  sim.reset(103, true)
  const full = sim.state.finish
  while (sim.state.gate < 4) sim.advance(0.076, { partner, destination: destination(sim, true) })
  assert.equal(sim.state.shortcuts, 1)
  assert.ok(sim.state.finish < full)
  for (let i = 0; i < 8; i++) sim.advance(0.1, { rewind: true })
  assert.equal(sim.state.gate, 3)
  assert.equal(sim.state.finish, full)
  assert.equal(sim.state.saved, 0)
  assert.equal(sim.state.shortcuts, 0)
  assert.equal(sim.arrays['ring.shortened'][3], 0)
  const ended = fly(sim, s => ({ partner, destination: destination(s, false) }))
  assert.equal(ended.outcome, 1)
  assert.equal(ended.saved, 0)
  assert.equal(ended.hits, 24)
  assert.ok(sim.replay())
  assert.equal(fly(sim, () => ({}), 0.051).score, ended.score)
})

test('Skyline Rush: teacher in the cockpit follows the training controller, not the scenic curve', () => {
  const run = coach(sources),
    sim = rig()
  const expected = run.evaluate(0, 104, 1)
  sim.reset(104)
  const taught = fly(sim, () => ({ teacher: true }))
  assert.equal(taught.hits, expected.hits)
  assert.equal(taught.clean, expected.clean)
  assert.equal(taught.clock, run.e.clock.value)
  assert.equal(taught.x, run.e.x.value)
  assert.ok(sim.replay())
  const replay = fly(sim, () => ({}), 0.04)
  assert.equal(replay.x, taught.x)
  assert.equal(replay.score, taught.score)
  sim.reset(104)
  const scenic = fly(sim, () => ({ auto: true }))
  assert.notEqual(scenic.x, taught.x)
  assert.equal(partner.v.exports.teacherTick, undefined)
})

test('Skyline Rush: each graph uses its own exported weight format and all 17 scales', () => {
  const full = diagramWeights(sources.policy, trained.weights.f32)
  const compact = diagramWeights(sources.policy, trained.weights.int8)
  const a = partner.v.arrays
  assert.equal(compact.length, 80)
  assert.notDeepEqual(full, compact)
  for (let i = 0; i < 80; i++) {
    const scale = a.Pilot_scales[i < 64 ? i >> 2 : 16]
    const q = (a.Pilot_packed[i >>> 2] >>> (8 * (i & 3))) & 255
    assert.equal(compact[i], Math.fround((q > 127 ? q - 256 : q) * scale))
    assert.ok(Math.abs(full[i] - compact[i]) <= scale * 0.501)
  }
  assert.equal(trained.samples, 20832)
  assert.equal(trained.compact.hits, 192)
})
