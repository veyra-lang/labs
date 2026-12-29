import { inputs, forTiming } from './inputs.mjs'
import { hash } from './baseline.mjs'
import { execFileSync } from 'node:child_process'
import { readFileSync as read, writeFileSync as write } from 'node:fs'
import { resolve } from 'node:path'
import { cpus, platform, arch, release } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { instantiate } from '../../src/index.mjs'
import { candidate, wasmCandidate, webSuite } from './wasm-run.mjs'
import { identify, splitPrevious } from './changes.mjs'
import { WASI } from 'node:wasi'
import assert from 'node:assert/strict'
process.chdir(fileURLToPath(new URL('.', import.meta.url)))
const folder = resolve('../../.tmp/atlas')
const file = key => folder + '/' + key
const quick = process.argv.includes('--quick')
const ms = quick ? 0.64 : 7,
  rounds = quick ? 5 : 21
const tasks = JSON.parse(read('generated/tasks.json'))
const sample = inputs.find(d => d.id === process.argv[2])
const stage = process.argv[3]
if (!sample || !/^series-[a-zA-Z0-9]+$/.test(stage)) throw Error('Use node bench/atlas/run.mjs')
const initial = JSON.parse(read('generated/fixtures.json'))
const fixtures = forTiming(initial, sample.id)
console.log(
  'Timing',
  sample.title,
  'seed',
  sample.seed,
  'after verifying',
  fixtures.map(f => f.seed).join(', '),
)
const tools = JSON.parse(read(file('tools.json')))
const suffix = process.platform === 'darwin' ? '.dylib' : '.so'
function median(a) {
  const values = [...a].sort((a, b) => a - b),
    mid = values.length >> 1
  return values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2
}
assert.deepEqual(identify(tools.artifacts), tools.artifacts, 'The built binaries have changed')
const languages = ['veyra', 'rust', 'cpp', 'go']
const modules = languages.map(key => read(file(key + '.wasm')))
const wasi = new WASI({ version: 'preview1', args: [], env: {}, preopens: {} })
const candidates = [candidate('Veyra', instantiate(modules[0]))]
for (const [i, name] of ['Rust', 'C++', 'Go'].entries()) {
  const m = new WebAssembly.Module(modules[i + 1]),
    go = name === 'Go'
  const instance = new WebAssembly.Instance(m, go ? wasi.getImportObject() : {})
  if (go) wasi.initialize(instance)
  candidates.push(wasmCandidate(name, instance.exports))
}
candidates.push(
  candidate('TypeScript', await import(pathToFileURL(resolve('generated/suite.ts')).href)),
)
candidates.push(candidate('Previous', instantiate(read(file('before.wasm')))))
function run(exe, args, input) {
  const output = execFileSync(exe, args.map(String), {
    input,
    encoding: 'utf8',
    maxBuffer: 8 << 20,
  })
  return output
    .trim()
    .split('\n')
    .map(l => {
      const [index, key, ...rest] = l.split('\t')
      const [batch, attempts, ...values] = rest.map(Number)
      assert.ok(Number.isInteger(attempts) && attempts >= 1 && attempts <= 8)
      assert.equal(values.length, rounds + attempts * 4)
      const probes = Array.from({ length: attempts }, (_, i) => values.slice(i * 4, i * 4 + 4))
      const elapsed = values.slice(4 * attempts)
      return {
        i: Number(index),
        key,
        batch,
        probes,
        elapsed,
        samples: elapsed.map(time => time / batch),
      }
    })
}
console.log('WebAssembly and TypeScript', rounds, 'rounds ×', ms, 'ms')
const web = webSuite(tasks, fixtures, candidates, rounds, ms, i => {
  if (i % 5 === 0) console.log('Round', i)
})
const block = f =>
  Buffer.concat([
    Buffer.from(f.a),
    Buffer.from(f.b),
    Buffer.from(new Float64Array(f.results).buffer),
  ])
assert.deepEqual(Buffer.concat(initial.map(block)), read(file('data.bin')))
const raw = Buffer.concat(fixtures.map(block))
console.log('Native')
const native = run(
  file('nativebench'),
  [rounds, ms, ...languages.slice(0, 3).map(k => file(k + suffix)), file('before' + suffix)],
  raw,
)
native.push(...run(file('gobench'), [rounds, ms], raw))
console.log('CPython')
const python = run(process.env.PYTHON || 'python3', [
  '-B',
  'python_time.py',
  rounds,
  ms,
  sample.seed,
])
function summarize(entries) {
  let state = 421,
    seed = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  const map = {}
  for (const r of entries) {
    assert.equal(r.samples.length, rounds)
    assert.ok(r.samples.every(x => Number.isFinite(x) && x > 0))
    assert.ok(!map[r.key])
    const raw = r.elapsed.map(ns => {
        const numerator = ns * 1000 + Math.floor(r.batch / 2)
        assert.ok(Number.isSafeInteger(numerator))
        return Math.floor(numerator / r.batch) / 1000
      }),
      sort = [...raw].sort((a, b) => a - b)
    map[r.key] = {
      median: median(raw),
      lo: sort[Math.floor(0.05 * rounds)],
      hi: sort[Math.floor(0.95 * rounds)],
      batch: r.batch,
      probes: r.probes,
      elapsedNs: r.elapsed,
      sufficient: median(r.elapsed) >= (quick ? 80000 : 1000000),
      raw,
    }
  }
  const { Rust: rust, Veyra: v } = map
  const boots = []
  for (let j = 0; j < 800; j++) {
    const indices = Array.from({ length: rounds }, () => Math.floor(seed() * rounds))
    boots.push(median(indices.map(i => rust.raw[i])) / median(indices.map(i => v.raw[i])))
  }
  boots.sort((a, b) => a - b)
  const pairedMedian = median(v.raw.map((n, i) => rust.raw[i] / n))
  return {
    ...splitPrevious(map),
    ratio: rust.median / v.median,
    pairedMedian,
    ci: [boots[20], boots[779]],
  }
}
const results = tasks.map(({ code, ...m }, i) => {
  const w = summarize([...web.filter(r => r.i === i), python[i]]),
    n = summarize(native.filter(r => r.i === i))
  assert.equal(Object.keys(w.results).length, 6)
  assert.equal(Object.keys(n.results).length, 4)
  return { ...m, web: w, native: n }
})
const info = {
  when: new Date().toISOString(),
  protocol: 'atlas/2',
  calibration: {
    targetNs: Math.round(ms * 1e6),
    floorNs: quick ? 80000 : 1000000,
    probes: 3,
    attempts: 8,
    maximum: 500000,
    growth: 64,
    lowPercent: 85,
    highPercent: 135,
    clocks: {
      web: 'performance.now',
      native: 'CLOCK_MONOTONIC',
      Go: 'time.Since',
      Python: 'perf_counter_ns',
    },
  },
  cpu: cpus()[0]?.model,
  os: [platform(), arch(), release()].join(' '),
  rounds,
  ms,
  unit: 'ns',
  order: {
    task: '(47*position + 17*round) % 120',
    first: '(task + round) % group.length',
    step: 'Descending on zero-based even rounds, ascending on odd rounds',
    groups: [
      ['Veyra', 'Rust', 'C++', 'Go', 'TypeScript', 'Previous'],
      ['Veyra', 'Rust', 'C++', 'Previous'],
    ],
    separate: ['CPython', 'native Go'],
  },
  seeds: initial.map(f => f.seed),
  checked: fixtures.map(f => f.seed),
  supplied: hash(raw),
  timedInput: sample.id,
  timedSeed: fixtures.at(-1).seed,
  ...tools,
  wasmBytes: Object.fromEntries(languages.map((key, i) => [key, modules[i].length])),
  rows: results,
}
assert.deepEqual(
  identify(tools.artifacts),
  tools.artifacts,
  'The built binaries changed during the run',
)
write(file(stage + '/' + sample.file), JSON.stringify(info, null, 2) + '\n')
for (const mode of ['web', 'native']) {
  const rows = results.map(r => [r.id, r[mode].ratio, r[mode].ci]).sort((a, b) => a[1] - b[1])
  console.log(
    mode,
    rows.length,
    'Median ratio',
    median(rows.map(r => r[1])).toFixed(3),
    'Faster by median',
    rows.filter(r => r[1] > 1).length,
    'Clear wins',
    rows.filter(r => r[2][0] > 1).length,
    'Clear losses',
    rows.filter(r => r[2][1] < 1).length,
  )
  console.log(
    rows
      .slice(0, 10)
      .map(([k, x]) => k + ' ' + x.toFixed(2))
      .join(', '),
  )
  console.log(
    rows
      .slice(-5)
      .map(([k, x]) => k + ' ' + x.toFixed(2))
      .join(', '),
  )
}
