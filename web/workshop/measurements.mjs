import { html, repo, size, number } from '../site/base.mjs'

const fmt = value => String(+value.toPrecision(4))

// Use the SAME unit on both sides, including across 1 ms. The raw samples
// are in microseconds. A call to an index is separate from index creation.
export function compareTimings(group) {
  const { veyra: a, typescript: b } = group
  if (!(a.median > 0 && b.median > 0 && a.raw.length && a.raw.length === b.raw.length))
    throw Error('A comparison requires positive times and paired rounds.')
  const low = Math.min(a.median, b.median)
  const high = Math.max(a.median, b.median)
  const multiplier = low >= 1000 ? 0.001 : low < 1 ? 1000 : 1
  const unit = multiplier === 0.001 ? 'ms' : multiplier === 1000 ? 'ns' : 'µs'
  const first = a.median < b.median
  const wins = a.raw.filter((t, i) => (first ? t < b.raw[i] : t > b.raw[i])).length
  const decisive = high - low >= high * 0.05 && wins * 4 >= a.raw.length * 3
  const name = first ? 'Veyra' : 'TypeScript'
  const ratio = high / low
  const lead = decisive ? name + ' was ' + ratio.toFixed(2) + '× faster' : 'No clear winner'
  const detail = decisive
    ? name + ' took less time in ' + wins + ' of ' + a.raw.length + ' rounds.'
    : 'The gap was small or the lead changed between rounds.'
  return {
    unit,
    winner: decisive ? (first ? 'veyra' : 'typescript') : null,
    lead,
    detail,
    cells: [a.median, b.median].map(n => ({
      text: fmt(n * multiplier) + ' ' + unit,
      width: ((100 * n) / high).toFixed(2),
      best: decisive && n === low,
    })),
  }
}

function timing(label, row) {
  const cells = row.cells.map(
    ({ text, width, best }) =>
      `<td${best ? ' class="faster"' : ''}>${text}<i style="width:${width}%" aria-hidden="true"></i></td>`,
  )
  return `<tr><th scope="row">${label}</th>${cells.join('')}</tr>`
}

export function measurements(id, report) {
  const record = report.cases[id]
  if (!record) {
    if (id === 'renderer') return ''
    throw Error('Missing measurements for ' + id)
  }
  const { operation, baseline, check, bytes, build, time: cost } = record
  const operationTime = compareTimings(cost)
  const setup = build && compareTimings(build)
  // An operation and its setup are a single case. Never select one winning phase.
  if (operationTime.winner !== 'veyra' || (setup && setup.winner !== 'veyra')) return ''
  return `<section class="tool-results">
    <p class="note">Selected speedup · All measured phases favour Veyra. <a href="../benchmarks/workshop.json" download>Full results for all ten tools</a></p>
    <h2>${operationTime.lead}${setup ? ' per operation' : ''}</h2>
    <p>${html(operation)} ${operationTime.detail}</p>
    <table><thead><tr><th scope="col">Median time</th><th scope="col">Veyra</th><th scope="col">TypeScript</th></tr></thead>
    <tbody>${timing('Operation', operationTime)}${setup ? timing('Build index', setup) : ''}</tbody></table>
    ${setup ? '<p><b>Building the index</b> · ' + setup.lead + '. ' + setup.detail + '</p>' : ''}
    <p class="note">Shorter is faster. ${setup ? 'Compare bars within one row. ' : ''}${operationTime.unit === 'µs' ? '1,000 microseconds (µs) make one millisecond. ' : ''}The Veyra module reserved ${size(bytes)} of linear memory. This excludes the host and the browser.</p>
    <details><summary>Inputs and verification</summary>
      <p>${html(baseline)}</p><p><strong>Checked before and after timing</strong><br>${html(check)}</p>
      <p>We timed the public package API of Veyra ${html(report.version)} and an independent TypeScript function on identical data. Both ran in Node ${html(report.node)} on ${html(report.cpu)}. Order alternated across ${report.rounds} rounds. Each operation batch had ${number(cost.batch)} ${cost.batch === 1 ? 'call' : 'calls'}.${build ? ' Each index batch had ' + number(build.batch) + ' ' + (build.batch === 1 ? 'call' : 'calls') + '.' : ''} Module loading and the page interface are outside the timer.</p>
      <p>We name a leader only if the median difference is at least 5% of the longer time and at least three quarters of the paired rounds agree. The multiplier divides the longer median by the shorter one.</p>
      <p><a href="../benchmarks/workshop.json" download>All ten measurements (.json)</a> · <a href="${repo}/tree/main/bench/workshop">Read both tests</a></p>
    </details>
  </section>`
}
