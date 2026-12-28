import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { compileImpact, builderImpact, pathImpact, plan } from '../bench/compile/impact.mjs'
import { implementationHash } from '../bench/builder/verify.mjs'
import { sha, timingDigest, measuredPackage } from '../bench/compile/verify.mjs'

const before = JSON.parse(read('results/compilation.json'))
const web = JSON.parse(read('results/builder.json'))
const compile = 'node bench/compile/run.mjs',
  build = 'node bench/builder/run.mjs'
const archived = () =>
  structuredClone({
    measured: before.inputs,
    wasm: before.compiler.files['veyrac.wasm'],
    packaged: before.compiler.files['veyrac.wasm'],
    corpus: {
      reference: before.corpus.reference ?? measuredPackage(before),
      rows: before.corpus.rows,
      inputs: before.corpus.inputs,
    },
  })
const builder = () =>
  structuredClone({
    implementation: web.implementation,
    implementationFiles: web.implementationFiles,
    tools: web.tools,
    inputs: web.inputs,
    projects: web.projects,
  })
test('a change to one demo, a recorded command tape or an exercise needs a refresh only', () => {
  const original = timingDigest(before)
  for (const edit of [
    c => {
      c.rows[0].source = sha('edited program')
    },
    c => {
      c.rows.at(-1).tape = sha('different controls')
    },
    c => {
      c.rows.pop()
    },
    c => {
      c.rows.push({ path: 'game/new', group: 'joined', source: sha('new') })
    },
    c => {
      c.inputs['bench/compile/corpus.mjs'] = sha('changed driver')
    },
  ]) {
    const current = archived()
    edit(current.corpus)
    const result = compileImpact(before, current)
    assert.equal(result.compatibility, 'refresh')
    assert.equal(result.samples, original)
    assert.equal(result.programs.length + result.dependencies.length, 1)
    if (result.timing === 'current')
      assert.deepEqual(plan(result, builderImpact(web, builder())), [
        'node bench/compile/refresh.mjs',
      ])
  }
  assert.equal(timingDigest(before), original)
})
test('a changed timing input takes precedence over a stale program check or package', () => {
  for (const edit of [
    c => {
      c.measured.files['../../compiler/driver.c'] = sha('driver')
    },
    c => {
      c.measured.source = sha('compiler source')
    },
    c => {
      c.wasm = sha('compiler output')
    },
    c => {
      c.measured.sources['native/atlas'].rust.files[0].sha256 = sha('rust input')
    },
  ]) {
    const current = archived()
    current.corpus.rows.pop()
    edit(current)
    const status = compileImpact(before, current)
    assert.equal(status.timing, 'rerun')
    assert.equal(status.compatibility, 'refresh')
    const actions = plan(status, builderImpact(web, builder()))
    assert.equal(actions.at(-1), compile)
    assert(!actions.some(a => a.includes('refresh')))
  }
  const stale = archived()
  stale.packaged = null
  assert.equal(compileImpact(before, stale).package, 'rebuild')
  const broken = structuredClone(before)
  broken.totals.localChecks++
  assert.equal(compileImpact(broken, archived()).timing, 'invalid')
})
test('source snapshots and builder scripts report their independent clocks', () => {
  const current = archived()
  current.corpus.reference.files[before.package ? 'src/index.mjs' : 'index.mjs'] =
    sha('new package')
  current.corpus.reference.id = sha(JSON.stringify(current.corpus.reference.files))
  const status = compileImpact(before, current)
  assert.equal(status.timing, 'historical')
  assert.equal(status.compatibility, 'refresh')
  assert(status.bootstrap.some(change => change.path === 'src/index.mjs'))
  const webNow = builder()
  webNow.inputs['language/index.mjs'] = sha('new package')
  assert.equal(builderImpact(web, webNow).timing, 'historical')
  webNow.implementation = sha('changed bundler')
  const b = builderImpact(web, webNow)
  assert.equal(b.timing, 'rerun')
  assert.deepEqual(plan(status, b), [build, compile])
  if (web.implementationFiles)
    assert.equal(implementationHash(web.implementationFiles), web.implementation)
})
test('optional paths describe potential effects without reading them or writing reports', () => {
  const report = JSON.parse(read('results/compilation.json', 'utf8')),
    raw = read('results/builder.json')
  const cmd = spawnSync(
    process.execPath,
    [
      'bench/compile/impact.mjs',
      '--check',
      '--json',
      'src/index.mjs',
      'bench/compile/run.mjs',
      'bench/builder/run.mjs',
      'gallery/new/sim.vey',
      'packages/engine/play/references.mjs',
      'manual/cli.md',
    ],
    { encoding: 'utf8', timeout: 45000 },
  )
  const result = JSON.parse(cmd.stdout)
  assert.equal(cmd.status, result.current ? 0 : 1, result.error)
  assert.deepEqual(
    result.paths.map(row => row.effects),
    [
      ['package snapshot', 'builder compiler example'],
      ['compiler timings'],
      ['builder timings'],
      ['program inventory'],
      ['compatibility checks'],
      [],
    ],
  )
  assert.deepEqual(JSON.parse(read('results/compilation.json', 'utf8')), report)
  assert.ok(raw.equals(read('results/builder.json')))
  assert.throws(() => pathImpact('../outside', { compiler: {}, builder: {} }), /project root/)
})
