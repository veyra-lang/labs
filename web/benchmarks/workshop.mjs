import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { unzipSync } from 'fflate'
import { file, html, page, number, repo } from '../site/base.mjs'
import { text } from '../../tools/build.mjs'
import { entries, route } from '../workshop/entries.mjs'

const fmt = value => String(+value.toPrecision(4))
function tableRow(id, label, row) {
  const ratio = row.typescript.median / row.veyra.median
  assert.ok(Math.abs(ratio - row.ratio) < 1e-10)
  const scale = Math.max(row.veyra.median, row.typescript.median)
  const column = key =>
    `<td><span>${fmt(row[key].median)}</span><i class="${key}" style="width:${((100 * row[key].median) / scale).toFixed(4)}%"></i></td>`
  return `<tr data-phase="${id}">
    <th scope="row">${html(label)}</th>${column('veyra')}${column('typescript')}
    <td>${fmt(ratio)}×</td>
   </tr>`
}

function numbers(metric) {
  return ['veyra', 'typescript']
    .map(key => {
      const numbers = metric[key].raw
      return `<p><b>${key === 'veyra' ? 'Veyra' : 'TypeScript'}</b><samp>${numbers.map(fmt).join(' · ')}</samp></p>`
    })
    .join('')
}

function work(id, name, row) {
  return `<section class="task-cost" id="${id}">
    <div><h2><a href="../workshop/${route(id)}">${html(name)}</a></h2>
      <p>${html(row.operation)}</p>
      <details>
        <summary>What does each version do?</summary>
        <p>${html(row.baseline)}</p><p><strong>Checked before and after timing</strong><br>${html(row.check)}</p>
        <p>${number(row.bytes)} bytes of Wasm linear memory. This excludes the host.</p>
      </details>
    </div>
    <div class="readings">
      <table aria-label="${html(name)} median times in microseconds">
      <thead><tr><th>Median µs</th><th>Veyra</th><th>TypeScript</th><th><abbr title="TypeScript time divided by Veyra time">TS / V</abbr></th></tr></thead>
      <tbody>${tableRow('operation', 'Use', row.time)}${row.build ? tableRow('setup', 'Build', row.build) : ''}</tbody>
      </table>
      <details><summary>All rounds</summary>
        <p>${number(row.time.batch)} calls per batch. Times per call in microseconds.</p>
        ${numbers(row.time)}
        ${row.build ? `<p>Build · ${number(row.build.batch)} new instances per batch.</p>${numbers(row.build)}` : ''}
      </details>
    </div>
  </section>`
}
function archived() {
  const path = 'bench/workshop/history/sheet/'
  const data = unzipSync(read(path + 'series.zip'), {
    filter: entry => entry.name === 'review/evidence.json',
  })
  const json = data['review/evidence.json']
  const history = JSON.parse(new TextDecoder().decode(json))
  const [a, b] = history.series.map(item => item.scenarios)
  assert.equal(Object.keys(a).length, 17)
  assert.deepEqual(Object.keys(a), Object.keys(b))
  file('benchmarks/workshop-history.json', json)
  const rows = Object.keys(a)
    .map(key => {
      const cells = group => {
        const sample = group[key].stages.update
        const { base, candidate } = sample.medians
        return `<td>${fmt(base)}</td><td>${fmt(candidate)}</td>`
      }
      return `<tr><th scope="row">${html(a[key].label)}</th><td>${number(a[key].leaves)}</td><td>${number(a[key].edits)}</td>${cells(a)}${cells(b)}</tr>`
    })
    .join('')
  return `<section class="tree-study">
    <h2>When does a tree pay for itself?</h2>
    <p>A quote shared by several products needs a graph. A subtotal with one parent can use a direct link. For a tree that fits, Veyra can store siblings side by side and compute a parent’s position from its children.</p>
    <p>Two separate series compare the earlier and packed implementations on 17 workloads. Times cover all edits in each row, including a root read after each edit. Compare within each pair. The long chain took more time in both series. The shared graph switched order.</p>
    <div class="wide" role="region" aria-label="Tree timing results" tabindex="0">
      <table><thead><tr>
        <th scope="col">Workload</th><th scope="col">Leaves</th><th scope="col">Edits</th>
        <th colspan="2" scope="colgroup">Series A · µs</th><th colspan="2" scope="colgroup">Series B · µs</th>
      </tr><tr><th colspan="3"></th>${'<th scope="col">Earlier</th><th scope="col">Packed</th>'.repeat(2)}</tr></thead>
      <tbody>${rows}</tbody></table>
    </div>
    <p>The extra setup work for the 32,768-input sum tree paid back after roughly ${number(a.workshop.breakEvenEditsIgnoringOtherCosts)} and ${number(b.workshop.breakEvenEditsIgnoringOtherCosts)} edits. This estimate uses median setup and update times and excludes listener work and copying. The quickest specialized TypeScript loop still used less time per update in each series.</p>
    <p><a href="${repo}/tree/main/${path}">Protocol and full controls</a> · <a href="workshop-history.json" download>All shape comparisons</a></p>
  </section>`
}
export function buildToolStudy() {
  const samples = text('results/workshop.json')
  const report = JSON.parse(samples)
  const tools = entries.filter(([key]) => key !== 'renderer')
  assert.deepEqual(
    tools.map(row => row[0]),
    Object.keys(report.cases),
  )
  file('benchmarks/workshop.json', samples)
  page('benchmarks/workshop.html', {
    title: 'Workshop costs',
    active: 'Benchmarks',
    description:
      'Inspect all ten API measurements, setup costs, raw timings and two studies of formula updates.',
    styles: text('web/benchmarks/workshop.css'),
    body: `<article class="frame package-study">
      <a href="index.html">Benchmarks</a>
      <h1>Workshop costs</h1>
      <p>Compare the cost of building an index and using it. Shorter bars mean less time. Each row has its own scale.</p>
      <p class="meta">${html(report.cpu)} · ${html(report.os)} · Node ${html(report.node)} · ${html(report.when.slice(0, 10))} UTC</p>
      <details><summary>How to read the numbers</summary><p>The ratio divides the TypeScript median by the Veyra median. Above one, Veyra took less time. Below one, TypeScript took less time. Each operation has ${report.rounds} paired rounds. The public Veyra API includes its host wrapper. Standalone TypeScript uses the same inputs. Construction, when applicable, is measured separately with modules already loaded.</p></details>
      <p><a href="workshop.json" download>All ten results</a> · <a href="${repo}/tree/main/bench/workshop">Run locally</a> · <a href="#trees">Tree updates</a></p>
      ${tools.map(([id, name]) => work(id, name, report.cases[id])).join('')}
      <div id="trees">${archived()}</div>
    </article>`,
  })
}
