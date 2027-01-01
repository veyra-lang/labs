// Builds the same programs with Veyra, Rust and Clang and times them in Node,
// next to a JavaScript version.
//   node bench/heldout/run.mjs --veyra=../veyra/build/veyra [--set=first|second] [--rounds=60] [--out=results/heldout.json]
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { cpus, tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'
import { compile } from '../../src/index.mjs'
import { fixture, inputs, median, verify, ratios, digest } from './fixtures.mjs'
import assert from 'node:assert/strict'

const option = (name, value) =>
  process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? value
const veyra = option('veyra', 'veyra')
const rounds = Number(option('rounds', 60))
const out = option('out')
const edition = option('set', 'current')
const seed = Number(option('seed', 1))
const checkOnly = process.argv.includes('--check')
const zig = option('zig')
assert.ok(['first', 'second', 'current'].includes(edition), 'Select first, second or current')
assert.ok(
  Number.isSafeInteger(seed) && seed > 0 && seed <= 0xffffffff,
  'Use a positive 32-bit seed',
)
assert.ok(Number.isInteger(rounds) && rounds >= 1 && rounds <= 10000, 'Choose 1 to 10000 rounds')
assert.ok(!(checkOnly && out), 'Use --check without writing a timed report')
const full = edition === 'current'
const here = join(import.meta.dirname, full ? '.' : edition)
const sources = inputs(here)
const { names, suite } = await import(pathToFileURL(join(here, 'suite.mjs')))
const folder = mkdtempSync(join(tmpdir(), 'heldout-'))
process.once('exit', () => rmSync(folder, { recursive: true, force: true }))
const version = (command, ...args) =>
  execFileSync(command, args, { encoding: 'utf8' }).split('\n')[0]
const file = name => join(folder, name + '.wasm')
const flags = {
  veyra: ['build', join(here, 'suite.vey'), '--metadata', '-o', file('veyra')],
  rust: [
    '--edition=2021',
    '-Copt-level=3',
    '-Cpanic=abort',
    '-Cstrip=symbols',
    '-Ctarget-feature=+simd128',
    '--target',
    'wasm32-unknown-unknown',
    '--crate-type=cdylib',
    join(here, 'suite.rs'),
    '-o',
    file('rust'),
  ],
  cpp: [
    ...(zig ? ['c++', '-target', 'wasm32-freestanding'] : ['--target=wasm32']),
    '-O3',
    '-msimd128',
    '-mbulk-memory',
    '-ffp-contract=off',
    '-fno-math-errno',
    '-std=c++17',
    '-nostdlib',
    '-Wl,--no-entry,--export-memory,--export=place',
    ...names.map((_, i) => '-Wl,--export=task' + i),
    join(here, 'suite.cpp'),
    '-o',
    file('cpp'),
  ],
}
execFileSync(veyra, flags.veyra)
execFileSync('rustc', flags.rust, { stdio: ['ignore', 'ignore', 'pipe'] })
execFileSync(zig || 'clang++', flags.cpp, { stdio: ['ignore', 'ignore', 'pipe'] })

const measured = fixture(seed)
const lock = JSON.parse(readFileSync(new URL('../../language.lock.json', import.meta.url)))
const compiler = readFileSync(new URL('../../compiler/veyrac.wasm', import.meta.url))
assert.equal(digest(compiler), lock.wasmSha256)
const packaged = compile(readFileSync(join(here, 'suite.vey'), 'utf8'))
assert.ok(
  readFileSync(file('veyra')).equals(packaged.bytes),
  'Veyra CLI and packaged compiler disagree',
)
const engines = Object.keys(flags).map(id => {
  const module = new WebAssembly.Module(readFileSync(file(id)))
  const instance = new WebAssembly.Instance(module)
  const section = WebAssembly.Module.customSections(module, 'veyra')[0]
  const info = section && JSON.parse(new TextDecoder().decode(section))
  const at = (name, k) =>
    info ? info.arrays.find(v => v.name === name).offset : instance.exports.place(k)
  const memory = instance.exports.memory.buffer
  const channels = full ? ['a', 'x', 'y', 't', 'b', 'c', 'z'] : ['a', 'x', 'y', 't']
  const views = channels.map((name, k) => {
    const View = name === 't' ? Uint8Array : 'xyz'.includes(name) ? Float32Array : Int32Array
    return [name, new View(memory, at(name, k), 16384)]
  })
  return {
    arrays: Object.fromEntries(views),
    sha256: digest(readFileSync(file(id))),
    id,
    exports: instance.exports,
    bytes: statSync(file(id)).size,
    gzip: gzipSync(readFileSync(file(id))).length,
  }
})

const script = suite()
const text = readFileSync(join(here, 'suite.mjs'))
engines.push({
  id: 'js',
  exports: script,
  arrays: script.arrays,
  sha256: digest(text),
  bytes: text.length,
  gzip: gzipSync(text).length,
})
const checks = verify(engines, names, measured, full)
console.log('Verified', checks.length, 'cases in all four languages.')
if (checkOnly) process.exit(0)
const warmup = 8
const tasks = names.map((name, k) => {
  const runs = engines.map(e => e.exports['task' + k])
  const expected = checks.find(row => row.k === k && row.id === 'random').expected
  runs.forEach((run, i) => {
    const got = run()
    const near =
      !full && engines[i].id === 'js' && Math.abs(got - expected) <= Math.abs(expected) * 1e-3
    if (got !== expected && !near)
      throw Error(`${name}: ${engines[i].id} returns ${got}, Veyra ${expected}`)
  })
  // Select a batch of at least 4 ms, then balance warmup and timed position.
  const calls = runs.map(run => {
    for (let n = 1; n <= 16777216; n *= 2) {
      const t = performance.now()
      for (let i = 0; i < n; i++) run()
      if (performance.now() - t > 4) return n
    }
    throw Error('Could not calibrate ' + name)
  })
  const samples = runs.map(() => [])
  for (let r = -warmup; r < rounds; r++)
    for (let j = 0; j < runs.length; j++) {
      const i = (j + r + warmup) % runs.length
      const t = performance.now()
      let value
      for (let n = calls[i]; n--;) value = runs[i]()
      const elapsed = performance.now() - t
      if (full || engines[i].id !== 'js')
        assert.equal(value, expected, name + ' changed between batches')
      if (r >= 0) samples[i].push((elapsed / calls[i]) * 1000)
    }
  const row = {
    name,
    result: expected,
    calls: Object.fromEntries(engines.map((e, i) => [e.id, calls[i]])),
  }
  engines.forEach((e, i) => (row[e.id] = median(samples[i])))
  row.samples = Object.fromEntries(engines.map((e, i) => [e.id, samples[i]]))
  console.log(
    name.padEnd(17),
    engines.map(e => `${e.id} ${row[e.id].toFixed(2)}`).join('  '),
    ` ${(row.rust / row.veyra).toFixed(2)}× Rust  ${(row.cpp / row.veyra).toFixed(2)}× C++  ${(row.js / row.veyra).toFixed(2)}× JavaScript`,
  )
  return row
})
const mean = (a, b) => Math.exp(tasks.reduce((n, t) => n + Math.log(t[b] / t[a]), 0) / tasks.length)
console.log(
  `Geometric mean: ${mean('veyra', 'rust').toFixed(3)}× Rust, ${mean('veyra', 'cpp').toFixed(3)}× C++, ${mean('veyra', 'js').toFixed(3)}× JavaScript`,
)
assert.deepEqual(inputs(here), sources)
if (out)
  writeFileSync(
    out,
    JSON.stringify(
      {
        format: 'veyra.heldout.2',
        edition,
        seed,
        warmup,
        sources,
        checks,
        compiler: { revision: lock.revision, wasm: lock.wasmSha256 },
        timeRatio: ratios(tasks),
        note: 'Median microseconds of one call. Read bench/heldout/README.md for what each set shows.',
        date: new Date().toISOString().slice(0, 10),
        machine: { cpu: cpus()[0].model, node: process.version },
        compilers: {
          veyra: version(veyra, '--version'),
          rust: version('rustc', '--version'),
          cpp: zig ? 'zig c++ ' + version(zig, 'version') : version('clang++', '--version'),
        },
        flags: Object.fromEntries(
          Object.entries(flags).map(([k, v]) => [
            k,
            v.filter(a => !a.startsWith('/') && a !== '-o').join(' '),
          ]),
        ),
        size: Object.fromEntries(
          engines.map(e => [e.id, { bytes: e.bytes, gzip: e.gzip, sha256: e.sha256 }]),
        ),
        rounds,
        tasks,
      },
      null,
      1,
    ) + '\n',
  )
