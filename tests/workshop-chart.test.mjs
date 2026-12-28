import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compareTimings, measurements } from '../web/workshop/measurements.mjs'

test('times share a unit on either side of one millisecond', () => {
  const pair = (a, b) => ({
    veyra: { median: a, raw: [a, a, a, a] },
    typescript: { median: b, raw: [b, b, b, b] },
  })
  const slow = compareTimings(pair(1060, 937.2))
  assert.deepEqual(
    slow.cells.map(cell => cell.text),
    ['1060 µs', '937.2 µs'],
  )
  assert.match(slow.lead, /TypeScript was 1.13× faster/)
  assert.match(compareTimings(pair(1010, 1040)).lead, /No clear/)
  const noisy = pair(880, 1100)
  noisy.veyra.raw = [860, 870, 1200, 1210]
  assert.match(compareTimings(noisy).lead, /No clear/)
  assert.match(compareTimings(pair(0.5, 1.4)).lead, /Veyra was 2.80× faster/)
  assert.throws(() => compareTimings(pair(0, 0)))
})
test('workshop examples show complete cases with confirmed wins and link the full series', () => {
  const report = JSON.parse(read('results/workshop.json'))
  for (const [id, entry] of Object.entries(report.cases)) {
    const html = measurements(id, report)
    const groups = [entry.time, entry.build].filter(Boolean)
    const shown = groups.every(
      ({ veyra: a, typescript: b }) =>
        b.median - a.median >= b.median * 0.05 &&
        a.raw.filter((t, i) => t < b.raw[i]).length * 4 >= a.raw.length * 3,
    )
    if (!shown) {
      assert.equal(html, '', id + ' is a partial win, a tie or a loss')
      continue
    }
    assert.ok(html.includes('Full results for all ten tools'))
    for (const group of groups) {
      const row = compareTimings(group)
      for (const cell of row.cells) assert.ok(html.includes(cell.text))
      assert.ok(html.includes(row.lead))
      assert.ok(html.includes(row.detail))
    }
    assert.ok(html.includes(entry.check))
  }
})
