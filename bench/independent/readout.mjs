// This view always includes the earliest compiler. verify.mjs checks every
// number used here against the individual batches and fixed artifacts.
import { writeFileSync as save } from 'node:fs'
import assert from 'node:assert/strict'
import { bytes, inputs } from './fixtures.mjs'

const file = 'measurements.md'
const json = name => JSON.parse(bytes(name))
const series = json('series.json')
const number = value => value.toFixed(3)
const otherNames = { cpp: 'C++', rust: 'Rust', js: 'JavaScript' }
const lines = [
  '# Measured time on sixteen programs',
  '',
  'Divide the median time for Veyra by the other median in each task. A value of 0.80 means 20% less time. The first average is geometric. The second is arithmetic. The one-pass column divides the sum of Veyra times by the other sum. A quick task has less influence on this last comparison.',
  '',
  'The ranges come from resampling 2,000 sets of paired rounds, preserving order positions. They describe variation during the run. They do not cover other programs, machines or builds. The win count uses point estimates. The last column lists every slower task by [protocol ID](protocol.md). An asterisk means the individual interval lies entirely above parity. There is no adjustment for multiple comparisons.',
  '',
]
for (const entry of [...series].reverse()) {
  const folder = 'series/' + entry.id + '/'
  const records = [22, 25].flatMap(major =>
    inputs.map(input => {
      const path = folder + major + '-' + input + '.json'
      return { path, r: json(path) }
    }),
  )
  const first = records[0].r
  lines.push('## [' + entry.id + '](' + folder + 'build.json) on ' + first.cpu, '')
  for (const base of ['veyra', 'checked']) {
    lines.push(
      '### ' + (base === 'veyra' ? 'Ordinary build' : 'Checked arithmetic'),
      '',
      '| Node and input | Compared with | Geometric | 95% interval | Arithmetic | One pass | Wins | Slower tasks |',
      '| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |',
    )
    for (const { path, r } of records) {
      for (const m of r.stats.filter(s => s.base === base)) {
        const losses = m.ratios.flatMap((v, k) =>
          v > 1 ? [String(k) + (m.bands[k][0] > 1 ? '\\*' : '')] : [],
        )
        lines.push(
          '| ' +
            [
              '[' + r.node.slice(1) + ' ' + r.input + '](' + path + ')',
              otherNames[m.other],
              number(m.geometric),
              m.band.map(number).join('–'),
              number(m.arithmetic),
              number(m.whole),
              m.faster + ' / ' + r.tasks.length,
              losses.join(', ') || 'None',
            ].join(' | ') +
            ' |',
        )
      }
    }
    lines.push('')
  }
}
const generated = lines.join('\n')
if (process.argv.includes('--write')) save(new URL(file, import.meta.url), generated)
else assert.ok(bytes(file).toString('utf8') === generated, 'Rebuild ' + file + ' with --write')
console.log('Verified the measurement tables for', series.length, 'compiler versions.')
