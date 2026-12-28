import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { describe, observations } from '../web/benchmarks/work.mjs'
import { splitPrevious } from '../bench/atlas/changes.mjs'
const json = path => JSON.parse(read(new URL('../' + path, import.meta.url)))
const data = json('results/atlas.json')
const counters = json('results/atlas-counts.json')
const earlier = json('bench/atlas/history/measurements.json')
const fixtures = json('bench/atlas/generated/fixtures.json')
test('all algorithms have a question, a cost, both timings and matching input counters', () => {
  const stories = describe(data, counters, earlier, fixtures)
  assert.equal(stories.length, 120)
  assert.equal(new Set(stories.map(s => s.details[0])).size, 120)
  const review = []
  for (const [i, s] of stories.entries()) {
    if (s.slow !== -1) {
      review.push(s.slow)
      assert(observations[data.rows[i].id].length > 60)
    }
    assert(s.details[0].endsWith('?'))
    assert(s.details.every(t => t.length >= 15))
    for (const [side, key] of ['web', 'native'].entries()) {
      const { results, previous } = data.rows[i][key]
      assert.deepEqual(splitPrevious({ ...results, Previous: previous }), { results, previous })
      assert.equal(previous.raw.length, data.rounds)
      assert.equal(s.original[side][0], earlier.rows[i][key].results.Veyra.median)
    }
    assert(s.counts.length === 4)
    for (const input of s.counts) {
      assert.equal(input.length, 6)
      for (const row of input)
        assert(row.length === 4 && row.every(n => Number.isSafeInteger(n) && n >= 0))
    }
  }
  assert.deepEqual(
    review.sort((a, b) => a - b),
    Array.from({ length: 12 }, (_, k) => k),
  )
})
test('a different instrumented program cannot borrow these timings', () => {
  const bad = structuredClone(counters)
  bad.wasm.after = 'unrelated'
  assert.throws(() => describe(data, bad, earlier, fixtures))
})
