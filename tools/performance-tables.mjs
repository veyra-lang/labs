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
