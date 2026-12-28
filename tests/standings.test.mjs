import test from 'node:test'
import assert from 'node:assert/strict'
import {
  evidence,
  interval,
  multiplier,
  pace,
  resultsTable,
  verdict,
} from '../web/benchmarks/standings.mjs'

const repeat = n => [n, n, n, n, n]
const report = samples => {
  const results = Object.fromEntries(
    Object.entries(samples).map(([name, raw]) => [
      name,
      { raw, median: raw.toSorted((a, b) => a - b)[2] },
    ]),
  )
  return { results, standings: evidence({ results }, 'web') }
}
test('report a win over Rust separately from first place across the field', () => {
  const r = report({ Veyra: repeat(12), Rust: repeat(48), 'C++': repeat(10), Go: repeat(20) })
  const { winner, runners, pair, rank } = resultsTable(r, 'Rust')
  assert.equal(winner, 'C++')
  assert.deepEqual(runners, [])
  assert.deepEqual(
    rank.map(r => r.name),
    ['C++', 'Veyra', 'Go', 'Rust'],
  )
  assert.deepEqual(
    rank.map(r => r.rank),
    [1, 2, 3, 4],
  )
  assert.equal(rank[0].rate, 1)
  assert.equal(rank[1].ratio, 1.2)
  assert.equal(verdict(r.results, pair, 'Rust'), 'Rust took 4× as long as Veyra.')
})
test('exact ties and uncertain leads stay distinct', () => {
  const equal = resultsTable(report({ Veyra: repeat(3), Rust: repeat(3), Go: repeat(6) }), 'Rust')
  assert.deepEqual(equal.tied, ['Veyra', 'Rust'])
  assert.deepEqual(
    equal.rank.map(r => r.rank),
    [1, 1, 3],
  )
  const data = report({ Veyra: repeat(4), Rust: [2, 3, 5, 6, 7], Go: repeat(20) })
  const narrow = resultsTable(data, 'Rust')
  assert.deepEqual(narrow.tied, ['Veyra'])
  assert.deepEqual(narrow.runners, ['Rust'])
  assert.equal(verdict(data.results, narrow.pair, 'Rust'), 'Veyra and Rust are too close to call.')
})
test('pairing is deterministic and independent processes do not borrow paired samples', () => {
  const a = [30, 44, 81, 91, 525],
    b = a.map(n => n * 2)
  assert.deepEqual(interval(a, b, true), [2, 2])
  const bounds = interval(a, b, false)
  assert(bounds[0] < 2 && bounds[1] > 2)
  assert.deepEqual(bounds, interval(a, b, false))
  assert.throws(() => interval([], [], true))
  assert.throws(() => interval([1, 2, 3], [1, 2], true))
  assert.throws(() => interval([1, 2, 3, 4], [1, 2, 3, 4], true))
  assert.equal(multiplier(1), '1×')
  assert.equal(pace(1.002), '0.2% longer')
})
test('a slower Veyra always uses the larger duration as numerator in the sentence', () => {
  const data = report({ Veyra: repeat(4.66), Rust: repeat(2.37) })
  const v = resultsTable(data, 'Rust')
  assert.equal(v.winner, 'Rust')
  assert.deepEqual(v.runners, [])
  assert.equal(verdict(data.results, v.pair, 'Rust'), 'Veyra took 1.97× as long as Rust.')
})
