import { cpus, arch, platform, release } from 'node:os'
import { fileURLToPath } from 'node:url'
import { join, resolve } from 'node:path'
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, renameSync } from 'node:fs'
import assert from 'node:assert/strict'
import { capturePackage, verifySnapshot, referenceIdentity } from './snapshot.mjs'
import { version } from '../../src/index.mjs'
import { buildCompiler, buildCompilerWasm } from '../../compiler/build.mjs'
import { compilerSource } from '../../compiler/source.mjs'
import { corpus } from './corpus.mjs'
import { browserRuns } from './browsers.mjs'
import { localRuns } from './local.mjs'
import { rounds, verifyCompilation, totals, evidenceIdentity, sha } from './verify.mjs'

process.chdir(fileURLToPath(new URL('../../', import.meta.url)))
const options = process.argv.slice(2)
if (
  options.length > 1 ||
  options.some(k => !['--quick', '--local', '--resume-browser'].includes(k))
)
  throw Error(
    'Run without flags for a full measurement, or choose --quick, --local or --resume-browser.',
  )
const quick = options.includes('--quick')
const scratch = resolve('.tmp')
mkdirSync(scratch, { recursive: true })
const checkpoint = resolve('.tmp/compile-local.json')
function measureLocal() {
  const report = {
    schema: 'veyra-compilation/2',
    started: new Date().toISOString(),
    machine: {
      cpu: cpus()[0]?.model,
      platform: platform(),
      arch: arch(),
      system: release(),
      node: process.version,
      v8: process.versions.v8,
      veyra: version,
    },
    inputs: evidenceIdentity(),
    package: capturePackage(scratch),
    rounds: quick ? { wasm: 1, native: 1, browser: 1 } : rounds,
    method: {
      local:
        'Wall time from spawning a new process through its successful exit. The output path is absent before each invocation. Source generation and result checks are outside the clock.',
      cold: 'First process in an empty build and cache directory. No operating-system cache flush.',
      warm: 'New process in the same directory with the original inputs and any compiler cache retained.',
      edit: 'New process after rewriting exactly one source file. Each local round uses a new value.',
      browserCold:
        'New worker with assets in memory through receipt of its first module. Includes worker startup and compiler initialization. No network.',
      browserWarm:
        'Worker clock divided by batch size, including encoding, compiler work, copying and module validation. The edit batch changes one file for every build. No messaging, instantiation or program execution in this timer.',
      validation:
        'Every artifact is executed outside its timer. Integers must match exactly. Atlas doubles use 1e-8 times max(1, abs(expected)). Four atlas fixtures in Wasm and the two deterministic non-random fixtures in native executables.',
      cache:
        'Veyrac reuses one native object when the preprocessed unit including compiler and target macros is identical. Every hit relinks. On a source miss preprocessing and object compilation can overlap in two cc processes. rustc has a separate -Cincremental series on both targets.',
      scope:
        'The native command and package use the same Veyra compiler, targeting stripped Wasm or C11 compiled with -O3. Browser package compile() also returns an interface description. Rust uses its own optimization pipeline. Program execution is excluded.',
    },
  }
  const root = mkdtempSync(join(scratch, 'compile-run-'))
  try {
    const { directory, receipt } = buildCompiler(join(root, 'bin'))
    assert.equal(
      report.package.files['compiler/veyrac.wasm'],
      receipt.files['veyrac.wasm'],
      'Rebuild the packaged Wasm before timing.',
    )
    report.compiler = { ...receipt, sourceBytes: Buffer.byteLength(compilerSource()) }
    report.local = localRuns(
      root,
      join(directory, 'veyrac'),
      report.rounds,
      verifySnapshot(scratch, report.package),
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
  assert.deepEqual(report.inputs, evidenceIdentity())
  verifySnapshot(scratch, report.package)
  if (!quick) writeFileSync(checkpoint, JSON.stringify(report))
  return report
}

const report = options.includes('--resume-browser')
  ? JSON.parse(readFileSync(checkpoint))
  : measureLocal()
if (options.includes('--local')) {
  console.log(
    'Verified local results saved. Continue with node bench/compile/run.mjs --resume-browser.',
  )
} else {
  assert.deepEqual(report.inputs, evidenceIdentity())
  assert.equal(
    report.schema,
    'veyra-compilation/2',
    'Repeat the local measurements for the current host format.',
  )
  assert.deepEqual(
    report.package,
    referenceIdentity(),
    'Package inputs changed during measurement.',
  )
  const bytes = buildCompilerWasm()
  assert.equal(sha(bytes), report.compiler.files['veyrac.wasm'])
  report.browser = await browserRuns(
    bytes,
    report.rounds.browser,
    verifySnapshot(scratch, report.package),
  )
  // Correctness only. These calls run after the last timed browser batch.
  report.corpus = corpus(bytes, { native: !quick })
  verifySnapshot(scratch, report.package)
  assert.deepEqual(
    report.package,
    referenceIdentity(),
    'Package inputs changed during measurement.',
  )
  report.finished = new Date().toISOString()
  report.totals = totals(report)
  verifyCompilation(report, { quick })
  const file = quick ? '.tmp/compile-smoke.json' : 'results/compilation.json'
  const stage = resolve('.tmp/compile-report-' + process.pid + '.json')
  writeFileSync(stage, JSON.stringify(report, null, 2) + '\n')
  renameSync(stage, file)
  console.log(file, report.totals)
}
