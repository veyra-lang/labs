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
test('every measured workshop chart identifies a result and explains the comparison', () => {
  const report = JSON.parse(read('results/workshop.json'))
  for (const [id, entry] of Object.entries(report.cases)) {
    const html = measurements(id, report)
    for (const group of [entry.time, entry.build].filter(Boolean)) {
      const row = compareTimings(group)
      for (const cell of row.cells) assert.ok(html.includes(cell.text))
      assert.ok(html.includes(row.lead))
      assert.ok(html.includes(row.detail))
    }
    assert.ok(html.includes(entry.check))
  }
})
