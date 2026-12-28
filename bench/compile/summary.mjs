// Compare medians within a single target, workload and edit phase.
// Do not pool process launches with in-worker compilation batches.
import { readFileSync as read } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { cases } from './cases.mjs'
import { phases } from './local.mjs'
import { verifyCompilation } from './verify.mjs'

const median = values => {
  const sorted = values.toSorted((a, b) => a - b)
  return (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2
}
const round = n => Number(n.toPrecision(5))
const average = values => values.reduce((sum, n) => sum + n, 0) / values.length
export function comparisons(report) {
  const local = ['wasm', 'native']
  const packageName = report.package ? 'package' : 'bootstrap'
  const rows = []
  for (const target of [...local, ...Object.keys(report.browser.versions)]) {
    const isLocal = local.includes(target)
    const source = (isLocal ? report.local : report.browser).samples.filter(
      row => (isLocal ? row.target : row.browser) === target,
    )
    const peers = isLocal
      ? [
          ['veyrac', 'rustc'],
          ['veyrac', packageName],
          [target === 'native' ? 'cached' : 'veyrac', 'incremental'],
        ]
      : [['veyrac', packageName]]
    for (const { id } of cases)
      for (const phase of phases) {
        const samples = source.filter(row => row.phase === phase && row.id === id)
        const times = key => samples.filter(row => row.compiler === key).map(row => row.ms)
        for (const [implementation, reference] of peers) {
          const a = times(implementation),
            b = times(reference)
          const left = median(a),
            right = median(b)
          rows.push({
            target,
            id,
            phase,
            implementation,
            reference,
            n: a.length,
            directMs: round(left),
            referenceMs: round(right),
            ratio: round(right / left),
            faster: left < right,
            directMeanMs: round(average(a)),
            referenceMeanMs: round(average(b)),
            longestDirectMs: round(Math.max(...a)),
            fasterOnAverage: average(a) < average(b),
          })
        }
      }
  }
  return rows
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const report = JSON.parse(read(new URL('../../results/compilation.json', import.meta.url)))
  verifyCompilation(report, { fresh: false })
  const rows = comparisons(report)
  console.log('Reference time divided by direct time. A ratio above one favours the direct path.')
  console.table(rows, [
    'target',
    'id',
    'phase',
    'implementation',
    'reference',
    'n',
    'directMs',
    'referenceMs',
    'ratio',
    'faster',
  ])
  console.log('Medians where the comparison implementation was at least as fast')
  console.table(rows.filter(row => !row.faster))
  console.log('Comparisons where the arithmetic means and medians favour different implementations')
  console.table(rows.filter(row => row.faster !== row.fasterOnAverage))
}
