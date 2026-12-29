// Keep the table in the guide in sync with all four approved measurement
// reports. The site reads the same data, including unresolved comparisons.
import { readFileSync as read, writeFileSync as write } from 'node:fs'
import { inputs } from '../bench/atlas/inputs.mjs'
import assert from 'node:assert/strict'
const data = inputs.map(v => ({ ...v, ...JSON.parse(read('results/' + v.file)) }))
const out = []
for (const [i, record] of data.entries()) {
  assert.equal(record.rows.length, 120)
  assert.equal(record.timedSeed, inputs[i].seed)
  for (const [key, name] of [
    ['web', 'WebAssembly'],
    ['native', 'Native'],
  ]) {
    const rows = record.rows.map(item => item[key])
    const values = rows.map(d => d.ratio).sort((a, b) => a - b)
    const wins = rows.filter(d => d.ci[0] > 1).length
    const losses = rows.filter(d => d.ci[1] < 1).length
    const ratio = (values[59] + values[60]) * 0.5
    out.push(
      '| ' +
        [record.title, name, wins, 120 - wins - losses, losses, ratio.toFixed(3) + '×'].join(
          ' | ',
        ) +
        ' |',
    )
  }
}
const header = '| Input | Target | Veyra faster | Unclear | Rust faster | Median ratio |'
const table = header + '\n| --- | --- | ---: | ---: | ---: | ---: |\n' + out.join('\n')
const stamp = 'manual/performance.md'
const old = read(stamp, 'utf8')
const start = old.indexOf(header)
const stop = old.indexOf('\n\n', start)
assert.ok(start > 0 && stop > start)
const next = old.slice(0, start) + table + old.slice(stop)
if (process.argv.includes('--write')) write(stamp, next)
else assert.equal(old === next, true, 'Run node tools/performance-tables.mjs --write')
console.log(table)

// Keep the release discussion and its negative controls next to the raw data.
const review = 'results/atlas-review/'
const summary = JSON.parse(read(review + 'summary.json'))
const pinned = ['web', 'native']
const pairs = key => pinned.map(t => summary[t][key]).join(' and ')
const rows = pinned.flatMap(target =>
  summary[target].inputCounts.map((rec, i) => {
    const fixture = inputs[i]
    assert.equal(fixture.id, rec.input)
    const title = '[' + fixture.title + '](../' + fixture.file + ')'
    const columns = [
      title,
      target === 'web' ? 'WebAssembly' : 'Native',
      rec.clearVeyra,
      rec.unresolved,
      rec.clearRust,
      rec.medianRatio.toFixed(3),
    ]
    assert.ok(
      out.some(
        line =>
          line.replace(fixture.title, title).replace('×', '') === '| ' + columns.join(' | ') + ' |',
      ),
    )
    return '| ' + columns.join(' | ') + ' |'
  }),
)
assert.ok(rows.length === 8)
const totals = pinned.map(t => {
  const s = summary[t]
  assert.equal(s.lowerBoundAboveOneCells + s.inconclusiveCells + s.upperBoundBelowOneCells, 480)
  return [s.lowerBoundAboveOneCells, s.inconclusiveCells, s.upperBoundBelowOneCells].join(' / ')
})
const section =
  table.slice(0, table.indexOf(out[0])) +
  rows.join('\n') +
  `

Across 480 task and input pairs, the totals are **${totals[0]}** in WebAssembly and **${totals[1]}** in native code (Veyra faster / unclear / Rust faster).

A stricter question is whether a result holds in **all four runs**. Veyra has the lower median in ${summary.web.ratioAboveOneOnAllFour} WebAssembly tasks and ${summary.native.ratioAboveOneOnAllFour} native tasks on every input. Requiring all four intervals to exclude parity reduces those counts to **${pairs('lowerBoundAboveOneOnAllFour')}**. The four-input geometric mean favours Veyra on ${pairs('meanAboveOne')} tasks. Relying on that last statistic alone would hide some losses. The intervals are individual and unadjusted for multiple comparisons.

Across the four reports the median of the individual round ratios and the ratio of medians disagree on direction in ${summary.web.ratioOfMediansVsMedianOfRatiosChangesSide} web and ${summary.native.ratioOfMediansVsMedianOfRatiosChangesSide} native comparisons. [The summary](summary.json) retains these sensitivities.`
const seeds = [1579204061, 20948194]
let comparisons = 0
const reports = seeds.map(id => {
  const file = 'optimizer-' + id + '.json'
  const r = JSON.parse(read(review + file))
  assert.equal(r.byteExact, false)
  comparisons += r.checks.wasm + r.checks.native
  return '[' + id + '](' + file + ') had ' + r.differences.length + ' failing comparisons'
})
const record = review + 'README.md'
const before = read(record, 'utf8')
function replaceBetween(str, startToken, endToken, value) {
  const first = str.indexOf(startToken)
  const end = str.indexOf(endToken, first + 1)
  assert.ok(first > 0 && end > first)
  return str.slice(0, first) + value + str.slice(end)
}
const rebuilt = replaceBetween(
  before,
  header,
  '\n\n## Check for benchmark-specific behaviour',
  section,
)
const text =
  'Generated test ' +
  reports.join('. Generated test ') +
  '. Together they made ' +
  comparisons.toLocaleString('en-US') +
  ' comparisons.'
const updated = replaceBetween(rebuilt, 'Generated test [', ' Every observed differing value', text)
if (process.argv.includes('--write')) write(record, updated)
else
  assert.ok(
    before === updated,
    'Refresh the Atlas review with node tools/performance-tables.mjs --write',
  )
