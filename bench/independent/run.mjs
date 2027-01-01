// All timers run locally, one engine at a time. The caller supplies an
// existing build and one new results path. Nothing here runs a compiler.
import assert from 'node:assert/strict'
import { readFileSync as read, existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { cpus, loadavg } from 'node:os'
import { hrtime } from 'node:process'
import {
  check,
  digest,
  engines,
  fixture,
  ids,
  inputs,
  reset,
  rounds,
  sources,
  warmup,
} from './fixtures.mjs'
import { names } from './suite.mjs'
import { median, summarize } from './stats.mjs'

const [directory, input, output] = process.argv.slice(2)
assert.ok(
  directory && inputs.includes(input) && output && !existsSync(output),
  'Pass a build folder, input (random, ramp, runs) and new file',
)
const payload = read(join(directory, 'build.json'))
const receipt = JSON.parse(payload)
assert.deepEqual(sources(), receipt.sources)
const all = engines(directory, receipt.artifacts)
const tests = check(all)
assert.deepEqual(tests, receipt.checks)
const expected = tests.find(t => t.kind === input).results
const data = fixture(input)
for (const vm of all) reset(vm, data)
const cpu = cpus()[0].model
const at = new Date().toISOString()
const loadBefore = loadavg()[0]
function batch(fn, n, want) {
  let total = 0
  const start = hrtime.bigint()
  for (let j = 0; j < n; j++) total += fn()
  const elapsed = Number(hrtime.bigint() - start)
  // A batch has at most 2^20 identical 32-bit results, exact in binary64.
  assert.equal(total, want * n)
  assert.ok(Number.isSafeInteger(elapsed) && elapsed > 0)
  return elapsed
}
const threshold = 2000000
const tasks = names.map((name, k) => {
  const row = { name, calls: {}, probes: {}, samples: {} }
  for (let sequence = 0; sequence < ids.length; sequence++) {
    const { id, tasks: f } = all[(sequence + k) % ids.length]
    const probe = []
    for (let n = 1; n <= 1048576; n *= 2) {
      const times = Array.from({ length: 3 }, () => batch(f[k], n, expected[k].value))
      probe.push(times)
      if (median(times) >= threshold) {
        row.calls[id] = n
        row.probes[id] = probe
        row.samples[id] = []
        break
      }
    }
    assert.ok(row.calls[id], name + ' could not be calibrated')
  }
  return row
})
const phases = []
for (let round = -warmup; round < rounds; round++) {
  const start = hrtime.bigint()
  const order = (round + warmup) % 10
  const step = order < 5 ? 1 : -1
  for (let j = 0; j < names.length; j++) {
    const k = (5 * j + 7 * (round + warmup)) % names.length
    const row = tasks[k]
    for (let p = 0; p < ids.length; p++) {
      const { id, tasks: f } = all[(k + order + step * p + ids.length) % ids.length]
      const time = batch(f[k], row.calls[id], expected[k].value)
      if (round >= 0) row.samples[id].push(time)
    }
  }
  phases.push(Number(hrtime.bigint() - start))
}
const loadAfter = loadavg()[0]
const done = new Date().toISOString()
assert.deepEqual(check(all), tests)
const summary = summarize(tasks)
const record = {
  format: 'veyra.independent.timing.1',
  input,
  cpu,
  arch: process.arch,
  os: process.platform,
  node: process.version,
  v8: process.versions.v8,
  revision: receipt.revision,
  receipt: digest(payload),
  at,
  done,
  loadBefore,
  loadAfter,
  warmup,
  rounds,
  threshold,
  unit: 'nanoseconds per batch',
  summaryUnit: 'microseconds per call',
  phases,
  tasks,
  ...summary,
}
writeFileSync(output, JSON.stringify(record, null, 2) + '\n', { flag: 'wx' })
for (const r of summary.stats)
  console.log(
    process.version,
    input,
    r.base,
    r.other,
    ...[r.geometric, r.arithmetic, r.whole, ...r.band].map(x => x.toFixed(4)),
    r.lower,
    r.higher,
  )
