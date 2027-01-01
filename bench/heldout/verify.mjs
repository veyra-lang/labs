// Rebuild the measured program and recheck the raw figures. No clock,
// Rust or C++ toolchain is needed to read the saved results.
import assert from 'node:assert/strict'
import { readFileSync as read, existsSync, realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { compile, instantiate } from '../../src/index.mjs'
import { digest, fixture, inputs, median, ratios, verify } from './fixtures.mjs'
import { names, suite } from './suite.mjs'
import { createCompiler } from '../../compiler/browser.mjs'

// Reports identify the original measured bytes. The published reference
// binaries replace a local directory in debug and panic strings only.
const publicCopy = {
  cpp: {
    measured: '6ee45d3d7a6751fd39bd908a33c55cfca5a05a10eab46707c3abb67dbcd03458',
    published: '383fed118cec541d44bbbc701c179496b1999d5fd1923dd9fa6e0cce3885a2a2',
    gzip: { 'v22.22.0': [6020, 5998], 'v25.9.0': [6135, 6111] },
  },
  rust: {
    measured: 'f0738af83a67a8205c2de8e652260563b83ae944a9896f7bd1f65fd208cb6ec7',
    published: '12cb96c906c240e3778f8597111433fdc92d90f74b7ddceffb199db0cf09cee5',
    gzip: { 'v22.22.0': [9366, 9340], 'v25.9.0': [9446, 9419] },
  },
}
const bytes = name => read(new URL(name, import.meta.url))
export function verifyHeldout(report = JSON.parse(bytes('../../results/heldout.json'))) {
  const lock = JSON.parse(bytes('../../language.lock.json'))
  assert.equal(report.compiler.revision, lock.revision)
  assert.equal(report.compiler.wasm, lock.wasmSha256)
  assert.equal(report.compiler.wasm, digest(bytes('../../compiler/veyrac.wasm')))
  return verifyWorkload(report)
}

// Preserve the intermediate compiler as well. Its workload code informed
// later changes while the comparison binaries and controls stayed fixed.
export function verifySpeedReport(report) {
  const core = bytes('../independent/series/4d7a5ed/veyrac.wasm')
  assert.equal(digest(core), 'e4806be1513451da05d6d77272cf708f46d7c0061f873a8033c4d0d7d1bc5cc1')
  assert.equal(report.compiler.revision, '4d7a5ed49c42ab40350874b8d2007313031a0ae6')
  assert.equal(report.compiler.wasm, digest(core))
  const program = createCompiler(core).compile(bytes('suite.vey').toString('utf8'), {
    metadata: true,
  })
  return verifyWorkload(report, program)
}

// The initial compiler and the last one before speed work emitted exactly
// the same module. Keep both sets of timings, then run the new code against
// the original C++, Rust and JavaScript on all controls.
function verifyFrozen(name, expectedDigest, repeat) {
  const raw = bytes('frozen/' + name)
  assert.equal(digest(raw), expectedDigest)
  const program = { bytes: bytes('frozen/suite.wasm') }
  const report = verifyWorkload(JSON.parse(raw), program)
  const newer = name === 'heldout.json' ? 22 : 25
  const copy = bytes('frozen/f5c1148-' + newer + '.json')
  assert.equal(
    digest(copy),
    newer === 22
      ? '8d2e11e63d6afc0abb79bb534572316aa3d825b8184168c6bda9b94506053441'
      : 'c480451687f67e7f485aef25204bccfada400060617e11fecbb3d7702d596d5c',
  )
  const previous = verifyWorkload(JSON.parse(copy), program)
  assert.equal(previous.compiler.revision, 'f5c1148aa938ee179ecdf6fcbd05c5b5f8009e08')
  assert.equal(
    previous.compiler.wasm,
    '6aaf4d0fe8f410d01482b1dd36aebd0ef501fe28671f8c449f4cd02559501700',
  )
  assert.deepEqual(previous.size, report.size)
  const fast = bytes('frozen/4d7a5ed-' + newer + '.json')
  assert.equal(
    digest(fast),
    newer === 22
      ? '160d9cc0223c844e4e13907ef11b1575ce807ecdb93502b3c3f9e886fa39887c'
      : '076fddf7a8f5a740ec4732f799fe62a782fdadf11d4bb96823563f322e67e8a6',
  )
  const stage = verifySpeedReport(JSON.parse(fast))
  for (const id of ['cpp', 'rust', 'js']) assert.deepEqual(stage.size[id], report.size[id])
  for (const id of ['cpp', 'rust', 'js']) assert.deepEqual(repeat.size[id], report.size[id])
  assert.equal(report.compiler.revision, '249e41e90561cd60e378d6231c4fd875f5b8d3d7')
  assert.equal(
    report.compiler.wasm,
    'a1bef36bbe56af690843d2b18ad58368c86d714a0a4ea8d289c568e6a0c3264b',
  )
  for (const key of [
    'sources',
    'checks',
    'flags',
    'compilers',
    'rounds',
    'warmup',
    'seed',
    'machine',
  ])
    for (const other of [previous, stage, repeat])
      assert.deepEqual(report[key], other[key], name + ' ' + key)
  assert.notDeepEqual(
    previous.tasks.map(t => t.samples),
    repeat.tasks.map(t => t.samples),
  )
  assert.notDeepEqual(
    report.tasks.map(t => t.samples),
    repeat.tasks.map(t => t.samples),
  )
}

function reference(id, data) {
  const { exports } = new WebAssembly.Instance(new WebAssembly.Module(data))
  const arrays = {}
  for (const [k, name] of ['a', 'x', 'y', 't', 'b', 'c', 'z'].entries()) {
    const view = name === 't' ? Uint8Array : 'xyz'.includes(name) ? Float32Array : Int32Array
    arrays[name] = new view(exports.memory.buffer, exports.place(k), 16384)
  }
  return { id, exports, arrays }
}

function verifyWorkload(report, program = compile(bytes('suite.vey').toString('utf8'))) {
  assert.equal(report.format, 'veyra.heldout.2')
  assert.equal(report.edition, 'current')
  assert.deepEqual(
    report.sources,
    inputs(import.meta.dirname),
    'The workload has changed. Preserve the prior set before measuring again.',
  )
  assert.equal(report.warmup, 8)
  assert.ok(
    Number.isInteger(report.rounds) && report.rounds >= 32 && report.rounds % 4 === 0,
    'Use a balanced number of rounds.',
  )
  assert.ok(Number.isSafeInteger(report.seed) && report.seed > 0 && report.seed <= 0xffffffff)
  assert.ok(report.machine.cpu && report.machine.node && report.date)
  for (const id of ['veyra', 'rust', 'cpp']) {
    assert.ok(report.compilers[id] && report.flags[id])
    assert.match(report.size[id].sha256, /^[0-9a-f]{64}$/)
    assert.ok(report.size[id].bytes > 0 && report.size[id].gzip > 0)
  }
  const cpp = bytes('frozen/cpp.wasm')
  const rust = bytes('frozen/rust.wasm')
  const js = bytes('suite.mjs')
  for (const [id, data] of [
    ['veyra', program.bytes],
    ['js', js],
    ['cpp', cpp],
    ['rust', rust],
  ]) {
    const copy = publicCopy[id]
    if (copy) {
      assert.equal(report.size[id].sha256, copy.measured)
      assert.equal(digest(data), copy.published)
      assert.equal(report.size[id].gzip, copy.gzip[report.machine.node][0])
    } else assert.equal(report.size[id].sha256, digest(data))
    assert.equal(report.size[id].bytes, data.length)
    // The compressor changes between Node releases. Always validate the
    // uncompressed byte count and digest. Reproduce the transfer size on
    // the runtime that collected it.
    assert.ok(Number.isInteger(report.size[id].gzip) && report.size[id].gzip > 0)
    const measuredZlib = { 'v22.22.0': '1.2.12', 'v25.9.0': '1.3.1-e00f703' }
    if (
      process.version === report.machine.node &&
      process.versions.zlib === measuredZlib[process.version]
    )
      assert.equal(
        copy ? copy.gzip[process.version][1] : report.size[id].gzip,
        gzipSync(data).length,
      )
  }
  const { exports, arrays } = instantiate(program)
  const script = suite()
  const checks = verify(
    [
      { id: 'veyra', exports, arrays },
      { id: 'js', exports: script, arrays: script.arrays },
      reference('cpp', cpp),
      reference('rust', rust),
    ],
    names,
    fixture(report.seed),
    true,
  )
  assert.deepEqual(report.checks, checks)
  assert.equal(report.tasks.length, names.length)
  for (const [k, task] of report.tasks.entries()) {
    assert.equal(task.name, names[k])
    assert.equal(task.result, checks.find(row => row.k === k && row.id === 'random').expected)
    for (const id of ['veyra', 'cpp', 'rust', 'js']) {
      assert.ok(Number.isSafeInteger(task.calls[id]) && task.calls[id] > 0)
      const samples = task.samples[id]
      assert.equal(samples.length, report.rounds)
      assert.ok(samples.every(t => Number.isFinite(t) && t > 0))
      assert.equal(task[id], median(samples))
    }
  }
  assert.deepEqual(report.timeRatio, ratios(report.tasks))
  return report
}
if (
  process.argv[1] &&
  existsSync(process.argv[1]) &&
  realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const report = verifyHeldout()
  const repeat = verifyHeldout(JSON.parse(bytes('../../results/heldout-node25.json')))
  verifyFrozen(
    'heldout.json',
    '913e5bba9546b40f56a052eab06672d9020c3aaf584c6d12fecfe95ee264776c',
    report,
  )
  verifyFrozen(
    'heldout-node25.json',
    'b6a329347d11576aa9f740fba63253a47e2f973acbedad4ccdc122f736335849',
    repeat,
  )
  assert.deepEqual(repeat.checks, report.checks)
  assert.deepEqual(repeat.sources, report.sources)
  assert.equal(repeat.seed, report.seed)
  assert.notEqual(repeat.machine.node, report.machine.node)
  for (const row of [report, repeat])
    console.log(
      row.machine.node,
      row.checks.length,
      'verified results and memory images.',
      row.timeRatio,
    )
}
