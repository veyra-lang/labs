import test from 'node:test'
import assert from 'node:assert/strict'
import { Stage } from '../packages/engine/runtime.mjs'
import { sampleScene } from '../packages/engine/templates.mjs'
import { expandInputs } from '../packages/engine/scene.mjs'
import { compareRuns, comparisonState } from '../packages/engine/compare.mjs'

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
