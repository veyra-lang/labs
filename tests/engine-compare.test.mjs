import test from 'node:test'
import assert from 'node:assert/strict'
import { Stage } from '../packages/engine/runtime.mjs'
import { sampleScene } from '../packages/engine/templates.mjs'
import { expandInputs } from '../packages/engine/scene.mjs'
import { compareRuns, comparisonState, summarizeRuns } from '../packages/engine/compare.mjs'

const examples = expandInputs([
  [2, 89],
  [18, 100],
  [2, 177],
])

test('a different award changes the first pickup, then every score from that tick on', () => {
  const a = sampleScene('orchard')
  const b = { ...a, script: a.script.replace('score += 100', 'score += 250') }
  const original = () => new Stage(a),
    proposed = () => new Stage(b)
  const r = compareRuns(examples, original, proposed)
  const proof = original()
  try {
    for (const command of examples) {
      proof.step(command)
      if (proof.state.score) break
    }
    assert.equal(r.first, proof.state.tick)
    assert.equal(r.count, r.ticks - r.first + 1)
    assert.equal(r.changes[r.first], 1)
    assert.equal(r.changes[r.first - 1], 0)
    assert.equal(comparisonState(r, 'before', r.first).score, 100)
    assert.equal(comparisonState(r, 'after', r.first).score, 250)
    assert.equal(comparisonState(r, 'before', r.ticks).score, 500)
    assert.equal(comparisonState(r, 'after', r.ticks).score, 950)
    assert.equal(comparisonState(r, 'before', r.ticks).won, true)
    assert.equal(r.tracks.find(row => row.key === 'score').peak, 450)
    assert.equal(r.tracks.find(row => row.key === 'playerY').count, 0)
    assert.equal(
      r.bytes,
      r.changes.byteLength +
        r.tracks.reduce((t, v) => t + v.before.byteLength + v.after.byteLength, 0),
    )
    assert.equal(
      compareRuns(examples, original, proposed, { fields: ['playerY', 'won'] }).first,
      null,
    )
  } finally {
    proof.dispose()
  }
})
test('comparing observes initial differences, temporary differences and a shorter game', () => {
  let disposed = 0
  const race = (start, last, d) => () => {
    let n = 0
    return {
      get state() {
        return { score: n === 0 ? start : n === 2 ? d : 0, go: n === 0 }
      },
      step() {
        if (n === last) return false
        n++
      },
      dispose() {
        disposed++
      },
    }
  }
  const a = race(2, 3, 7),
    b = race(3, 5, 8)
  const r = compareRuns([0, -1, -2147483648, 2147483647, 3], a, b)
  assert.equal(r.first, 0)
  assert.equal(r.stopA, 3)
  assert.equal(r.stopB, null)
  assert.equal(r.count, 4)
  assert.equal(disposed, 2)
  assert.equal(comparisonState(r, 'before', 0).go, true)
  assert.deepEqual([...r.changes], [1, 0, 1, 0, 0, 0])
  assert.equal(compareRuns([1], a, a).first, null)
  assert.throws(() => compareRuns([2 ** 32], a, a), /32-bit/)
  assert.throws(() => compareRuns(new Int32Array(36001), a, a), /36,000/)
  assert.throws(() => comparisonState(r, 'before', -1), RangeError)
  assert.throws(() => compareRuns([], a, b, { fields: ['oops'] }), TypeError)
  assert.throws(
    () =>
      compareRuns([], a, () => {
        throw Error('script')
      }),
    /script/,
  )
  assert.throws(() => compareRuns([0, 1], a, race(0, 3, NaN)), /Invalid score at tick 2/)
  assert.equal(disposed, 9)
})

test('a summary matches the complete history for every field without retaining the trace', () => {
  for (let seed = 0; seed < 64; seed++) {
    const commands = Int32Array.from({ length: seed * 3 }, (_, i) => (i % 5) - 2)
    const create = changed => () => {
      let tick = 0
      const state = { amount: seed, upper: true, delta: changed && seed % 4 === 1 ? -0 : 0 }
      return {
        state,
        step(n) {
          if (seed % 7 === 0 && tick === (changed ? 13 : 7)) return false
          tick++
          state.amount = tick * 2 + n + (changed && tick === seed ? 5 : 0)
          state.delta = tick % 2 ? -0 : changed && tick % 17 === 0 ? -0 : 0
          state.upper = changed && tick % 9 === 0 ? false : true
        },
      }
    }
    const before = create(false)
    const after = create(seed % 5 !== 0)
    const full = compareRuns(commands, before, after)
    const summary = summarizeRuns(commands, before, after)
    for (const key of ['ticks', 'first', 'count', 'stopA', 'stopB'])
      assert.equal(summary[key], full[key], key)
    const frame = i =>
      i === null
        ? null
        : {
            tick: i,
            before: comparisonState(full, 'before', i),
            after: comparisonState(full, 'after', i),
          }
    assert.deepEqual(summary.firstFrame, frame(full.first))
    assert.deepEqual(summary.finalFrame, frame(full.ticks))
    assert.ok(!('changes' in summary))
    for (const [j, row] of summary.tracks.entries()) {
      const expected = full.tracks[j]
      for (const key of ['key', 'type', 'first', 'count', 'peak'])
        assert.equal(row[key], expected[key])
      const pair = i => {
        const f = frame(i)
        return f ? [f.before[row.key], f.after[row.key]] : null
      }
      assert.deepEqual(row.firstValues, pair(row.first))
      assert.deepEqual(row.final, pair(summary.ticks))
      assert.ok(!('before' in row) && !('after' in row))
    }
  }
})

test('the 36,000-tick summary observes all 64 fields in a single pass', () => {
  const commands = new Int32Array(36000)
  const fields = Array.from({ length: 64 }, (_, i) => 'n' + i)
  let made = 0,
    steps = 0,
    disposed = 0
  const side = edited => () => {
    made++
    let tick = 0
    const state = Object.fromEntries(fields.map(key => [key, 0]))
    return {
      step() {
        tick++
        steps++
        state.n0 = tick
        state.n63 = edited && tick === 35999 ? 7 : 0
      },
      read: () => state,
      dispose() {
        disposed++
      },
    }
  }
  const opts = { observe: game => game.read() }
  const summary = summarizeRuns(commands, side(false), side(true), opts)
  assert.equal(steps, 72000)
  assert.equal(made, 2)
  assert.equal(disposed, 2)
  assert.equal(summary.count, 1)
  assert.equal(summary.first, 35999)
  assert.equal(summary.firstFrame.after.n63, 7)
  assert.equal(summary.finalFrame.after.n63, 0)
  assert.equal(summary.finalFrame.before.n0, 36000)
  assert.equal(summary.tracks.length, 64)
  assert.deepEqual(summary.tracks[63].firstValues, [0, 7])
  assert.deepEqual(summary.tracks[63].final, [0, 0])
  assert.throws(() => compareRuns(commands, side(false), side(true), opts), /16 MiB/)
  assert.equal(disposed, 4)
  assert.throws(
    () => summarizeRuns(commands, side(false), side(true), { observe: () => ({ bad: Infinity }) }),
    /Invalid bad/,
  )
  assert.equal(disposed, 6)
})
