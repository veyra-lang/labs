// Count complete wins, not winning inputs. Use the same per-task intervals
// as the detail page and keep all 120 tasks in the denominator.
import assert from 'node:assert/strict'
import { evidence } from '../benchmarks/standings.mjs'
import { classify } from '../benchmarks/series.mjs'
import { html } from './base.mjs'
import { inputs } from '../../bench/atlas/inputs.mjs'

const rivals = [
  ['Rust', 'C++', 'Go', 'TypeScript', 'Python'],
  ['Rust', 'C++', 'Go'],
]
export function countWins(runs, mode, opponent) {
  return runs.filter(row => classify(row, mode, opponent) === 'wins').length
}
export function reach(reports) {
  assert.equal(reports.length, 4)
  const base = reports[0]
  assert.equal(base.rows.length, 120)
  for (const [j, report] of reports.entries()) {
    assert.equal(report.timedInput, inputs[j].id)
    assert.equal(report.timedSeed, inputs[j].seed)
    assert.equal(report.rounds, 21)
    assert.deepEqual(
      report.rows.map(r => r.id),
      base.rows.map(r => r.id),
    )
    for (const field of ['cpu', 'protocol', 'tools', 'artifacts'])
      assert.deepEqual(report[field], base[field])
  }
  const compact = (rec, mode) => ({ ...rec, standings: evidence(rec, mode) })
  const rows = base.rows.map((_, i) =>
    reports.map(data => ({
      web: compact(data.rows[i].web, 'web'),
      native: compact(data.rows[i].native, 'native'),
    })),
  )
  return Object.fromEntries(
    ['web', 'native'].map((mode, i) => [
      mode,
      Object.fromEntries(rivals[i].map(opponent => [opponent, countWins(rows, mode, opponent)])),
    ]),
  )
}

export function winTable(reports) {
  const wins = reach(reports)
  const key = 'Faster on all four inputs'
  const cell = (opponent, mode) => {
    const count = wins[mode][opponent]
    if (count === undefined)
      return '<td class="na"><span aria-hidden="true">—</span><span class="chart-reader">No native comparison</span></td>'
    const route =
      'benchmarks/index.html?target=' +
      mode +
      '&compare=' +
      encodeURIComponent(opponent) +
      '&across=wins'
    const label =
      'See ' +
      count +
      ' of 120 tasks where Veyra was faster than ' +
      opponent +
      ' on all inputs, ' +
      (mode === 'native' ? 'native' : 'WebAssembly')
    return `<td><a data-total="${count}" data-target="${mode}" data-rival="${opponent}" href="${html(route)}" aria-label="${html(label)}"><span class="meter" aria-hidden="true"><i style="width:${((count * 100) / 120).toFixed(3)}%"></i></span><b>${count}</b></a></td>`
  }
  return `<table class="score-grid">
    <caption>${key} <span>out of 120 tasks</span></caption>
    <thead><tr><th scope="col">Compared to</th><th scope="col">WebAssembly</th><th scope="col">Native</th></tr></thead>
    <tbody>${rivals[0].map(name => `<tr><th scope="row">${html(name)}</th>${cell(name, 'web')}${cell(name, 'native')}</tr>`).join('')}</tbody>
  </table>`
}
