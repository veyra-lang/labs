import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { createHash } from 'node:crypto'
import { median, compareRows } from './stats.mjs'

const readReport = name => JSON.parse(read('results/' + name + '.json'))
const integrity = name =>
  'sha512-' +
  createHash('sha512')
    .update(read('web/static/downloads/veyra-lang-' + name + '.tgz'))
    .digest('base64')
const keys = ['Veyra', 'React', 'TypeScript', 'Rows', 'ClassicTS', 'Previous']
const compare = [
  ['Veyra', 'Previous'],
  ['Veyra', 'React'],
  ['Veyra', 'TypeScript'],
  ['Rows', 'TypeScript'],
  ['Rows', 'React'],
]
function metadata(data) {
  assert.equal(data.veyra, '0.2.0')
  assert.equal(data.previous, '0.1.3')
  assert.equal(data.baseline, integrity('react-0.1.3'))
  assert.equal(data.previousCore, integrity('veyra-0.1.3'))
  assert.deepEqual(
    data.engines.map(e => e.name),
    ['chromium', 'webkit'],
  )
  assert.equal(data.rounds, 36)
  assert.equal(data.warmups, 4)
  assert.equal(data.unit, 'ms')
  // Balanced order makes each implementation follow every other one once
  // per rotation, avoiding a fixed warm-cache advantage.
  const n = data.rotation.length
  assert.deepEqual(
    [...data.rotation].sort(),
    Array.from({ length: n }, (_, i) => i),
  )
  const pairs = new Set()
  for (let turn = 0; turn < n; turn++) {
    const order = data.rotation.map(k => (k + turn) % n)
    for (let i = 1; i < n; i++) pairs.add(order[i - 1] + ' ' + order[i])
  }
  assert.equal(pairs.size, n * (n - 1))
  assert.equal(data.rounds % n, 0)
}
function timings(data, v) {
  assert.equal(v.ms.length, data.rounds)
  assert.equal(v.commit.length, data.rounds)
  for (let j = 0; j < data.rounds; j++)
    assert.ok(v.ms[j] >= v.commit[j] && Number.isFinite(v.ms[j]) && v.commit[j] >= 0)
}
function summary(title, rows, comparisons) {
  for (const [a, b] of comparisons) {
    const { pair, ...counts } = compareRows(rows, 'ms', a, b)
    const valid = pair.filter(t => t.status !== 'short')
    const ratio = valid.length ? median(valid.map(t => t.right / t.left)).toFixed(3) : 'below timer'
    console.log(title, a, 'vs', b, counts, 'median ratio', ratio)
  }
}
function minimumMoves(n) {
  // Independent quadratic LIS calculation for the seeded permutation.
  const shuffled = Array.from({ length: n }, (_, i) => i),
    length = new Int32Array(n)
  let seed = 32791
  for (let i = n - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const j = Math.floor((seed * (i + 1)) / 2 ** 32)
    ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }
  for (let i = 0; i < n; i++) {
    length[i] = 1
    for (let j = 0; j < i; j++)
      if (shuffled[j] < shuffled[i]) length[i] = Math.max(length[i], 1 + length[j])
  }
  return [0, 0, 0, 1, 1, 2, n - Math.max(...length), n - 1, 0]
}
const archived = readReport('dom-0.1.2')
assert.equal(archived.baseline, integrity('react-0.1.1'))
const data = readReport('dom-0.2.0')
metadata(data)
assert.equal(data.frames, 21)
assert.equal(data.seed, 32791)
assert.deepEqual(data.rotation, [0, 1, 5, 2, 4, 3])
assert.deepEqual(data.threshold, { minimumFraction: 0.75, minimumGap: 0.05 })
let samples = 0
const all = []
for (const browser of data.engines) {
  assert.deepEqual(
    browser.tests.map(r => r.n),
    [120, 1200],
  )
  for (const test of browser.tests) {
    const n = test.n
    assert.deepEqual(
      test.results.map(r => r.name),
      archived.engines[0].tests[0].results.map(r => r.name),
    )
    assert.equal(test.batch * n, 4800)
    const min = minimumMoves(n)
    for (const [i, row] of test.results.entries()) {
      assert.deepEqual(Object.keys(row.versions), keys)
      all.push(row)
      for (const key of keys) {
        const v = row.versions[key]
        timings(data, v)
        if (key !== 'React') assert.equal(v.moves, min[i])
        else assert.ok(v.moves >= min[i] && v.moves <= n)
        samples += data.rounds
      }
    }
    if (n === 1200)
      for (const key of keys) {
        assert.equal(test.nextFrame[key].length, data.frames)
        for (const [ms, next] of test.nextFrame[key])
          assert.ok(ms >= 0 && next >= ms && Number.isFinite(next))
      }
    else assert.deepEqual(test.nextFrame, {})
  }
}
assert.equal(samples, 7776)
summary('Lists', all, compare)
console.log(samples, 'timed list batches, all minimum-move checks passed')
if (!process.argv.includes('--lists-only')) {
  const editor = readReport('dom-editor-0.2.0')
  metadata(editor)
  assert.deepEqual(editor.rotation, [0, 1, 3, 2])
  assert.equal(editor.batch, 96)
  const rows = []
  for (const browser of editor.engines) {
    assert.deepEqual(
      browser.results.map(row => row.name),
      ['Passengers', 'Meals'],
    )
    assert.ok(browser.height > 0)
    for (const row of browser.results) {
      rows.push(row)
      assert.deepEqual(Object.keys(row.versions), ['Veyra', 'React', 'TypeScript', 'Previous'])
      for (const [key, v] of Object.entries(row.versions)) {
        timings(editor, v)
        assert.equal(v.chartRenders.length, editor.rounds)
        assert.ok(v.chartRenders.every(n => n === (key === 'Previous' ? editor.batch : 0)))
      }
    }
  }
  summary('Editor', rows, compare.slice(0, 3))
  console.log(rows.length * 4 * editor.rounds * editor.batch, 'validated editor changes')
}
