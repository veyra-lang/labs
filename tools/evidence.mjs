import { writeFileSync as write } from 'node:fs'
import { cpus, platform, arch } from 'node:os'
import assert from 'node:assert/strict'
import { instantiate } from '../src/index.mjs'
import { catalog } from '../gallery/catalog.mjs'
import { workload } from './lib/demo-work.mjs'
import { demoMethod, demoRounds, prepareDemo, verifyDemoEvidence } from './demo-evidence.mjs'
import { describeTrial, timeLabel } from '../gallery/measure.mjs'
import { studies } from '../gallery/studies.mjs'
function build(meta) {
  const builds = prepareDemo(meta.id)
  function program(artifact) {
    const vm = instantiate(artifact),
      run = workload(meta.id, vm)
    const memory = vm.exports.memory ? new Uint8Array(vm.exports.memory.buffer) : new Uint8Array()
    const initial = memory.slice()
    const globals = artifact.manifest.globals.map(s => vm.exports[s.name])
    const values = globals.map(k => k.value)
    function reset() {
      memory.set(initial)
      globals.forEach((v, j) => (v.value = values[j]))
    }
    return { run, memory, reset, globals, times: [] }
  }
  const main = program(builds.optimized),
    baseline = program(builds.scalar)
  function check() {
    const a = main.run(),
      b = baseline.run()
    assert.ok(Object.is(a, b) && Number.isFinite(a), meta.id + ' result ' + a + ' / ' + b)
    assert.ok(
      Buffer.from(main.memory.buffer).equals(Buffer.from(baseline.memory.buffer)),
      meta.id + ' memory',
    )
    assert.deepEqual(
      main.globals.map(v => v.value),
      baseline.globals.map(v => v.value),
    )
    return a
  }
  const value = check()
  function measure(program, n) {
    program.reset()
    let last
    const start = performance.now()
    for (let i = 0; i < n; i++) last = program.run()
    const time = ((performance.now() - start) * 1000) / n
    assert.ok(Number.isFinite(last))
    return time
  }
  for (let i = 0; i < 5; i++) {
    measure(main, 1)
    measure(baseline, 1)
  }
  let n = 1
  while (measure(main, n) * n < 1300 && n < 8192) n *= 2
  for (let i = 0; i < 3; i++) {
    measure(main, n)
    measure(baseline, n)
  }
  for (let j = 0; j < demoRounds; j++) {
    for (const candidate of j % 2 ? [main, baseline] : [baseline, main])
      candidate.times.push(+measure(candidate, n).toFixed(4))
  }
  // Check the state left behind by the final timed batch, before any reset.
  assert.ok(
    Buffer.from(main.memory.buffer).equals(Buffer.from(baseline.memory.buffer)),
    meta.id + ' batch memory',
  )
  assert.deepEqual(
    main.globals.map(v => v.value),
    baseline.globals.map(v => v.value),
  )
  check()
  const median = values => values.toSorted((a, b) => a - b)[demoRounds >> 1]
  const optimized = median(main.times),
    scalar = median(baseline.times)
  const { work, unit } = builds.evidence
  const [entry, design, alternative, experiment, limit] = studies[meta.id]
  const trial = describeTrial(meta.id, {
    work,
    unit,
    value,
    optimized,
    scalar,
    samples: main.times,
    scalarSamples: baseline.times,
  })
  const panel = [
    ['Why Veyra fits', design],
    ['Try it', experiment],
    [trial.title, trial.task + ' ' + trial.outcome],
    [
      trial.label,
      'The same Veyra code took ' +
        timeLabel(optimized) +
        ' with compiler optimisations and ' +
        timeLabel(scalar) +
        ' with them disabled. ' +
        trial.reading +
        ' Only the calculation is timed.',
    ],
    ['When to use another approach', alternative],
    ['Limits', limit],
  ]
  console.log(meta.id, optimized, scalar, 'µs ×', n, value)
  return {
    ...builds.evidence,
    value,
    batch: n,
    optimized,
    scalar,
    samples: main.times,
    scalarSamples: baseline.times,
    panel,
  }
}
const result = {
  _meta: {
    when: new Date().toISOString(),
    cpu: cpus()[0].model,
    node: process.version,
    platform: platform() + ' ' + arch(),
    ...demoMethod(),
  },
}
for (const meta of catalog) result[meta.id] = build(meta)
verifyDemoEvidence(result)
write('results/proof.json', JSON.stringify(result, null, 2) + '\n')
