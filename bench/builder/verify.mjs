import assert from 'node:assert/strict'
import { readFileSync as read, readdirSync, existsSync, realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { cases, digest } from './cases.mjs'
import { names, pinned } from './versions.mjs'

const project = fileURLToPath(new URL('../../', import.meta.url))
export function implementationFiles() {
  const sources = [
    ...readdirSync(join(project, 'packages/build'), { recursive: true }).map(
      path => 'packages/build/' + path,
    ),
    ...['run', 'cases', 'measure', 'driver', 'live', 'versions'].map(
      name => 'bench/builder/' + name + '.mjs',
    ),
  ]
    .filter(path => /\.(?:mjs|vey|wasm)$/.test(path))
    .sort()
  return Object.fromEntries(sources.map(file => [file, digest(read(join(project, file)))]))
}
export function implementationHash(files = implementationFiles()) {
  return digest(JSON.stringify(Object.entries(files)))
}

export function counts(report) {
  const measured = report.builds.filter(row => row.phase !== 'prime')
  return {
    builds: report.builds.length,
    timed: measured.length,
    primes: report.builds.length - measured.length,
    numbers: report.builds.reduce((sum, row) => sum + row.checks, 0),
    edits: report.live.length,
  }
}

export function verifyBuilder(report, { quick = false, fresh = true } = {}) {
  assert.equal(report.schema, 'veyra-build/1')
  assert.equal(report.rounds, quick ? 1 : 6)
  assert.equal(report.editRounds, quick ? 4 : 24)
  for (const [name, version] of Object.entries(pinned)) assert.equal(report.tools[name], version)
  assert.equal(report.projects.length, cases.length)
  assert.match(report.inputs['language/index.mjs'], /^[a-f0-9]{64}$/)
  for (const hash of Object.values(report.inputs)) assert.match(hash, /^[a-f0-9]{64}$/)
  assert.equal(
    report.projects.find(project => project.id === 'compiler').modules,
    Object.keys(report.inputs).length + 2,
  )
  assert.ok(Date.parse(report.finished) >= Date.parse(report.started))
  if (report.implementationFiles) {
    for (const value of Object.values(report.implementationFiles))
      assert.match(value, /^[a-f0-9]{64}$/)
    assert.equal(report.implementation, implementationHash(report.implementationFiles))
  }
  if (fresh) {
    const files = implementationFiles()
    assert.equal(
      report.implementation,
      implementationHash(files),
      'Re-run node bench/builder/run.mjs after changing the implementation or driver',
    )
    assert.deepEqual(report.implementationFiles, files)
  }
  let count = 0
  for (const task of cases) {
    const fixture = report.projects.find(info => info.id === task.id)
    assert.ok(fixture.modules >= 3 && fixture.bytes > 0 && fixture.changed)
    assert.match(fixture.sha256, /^[a-f0-9]{64}$/)
    for (const mode of ['production', 'context']) {
      const keys = mode === 'production' ? names : ['veyra', 'esbuild']
      const phases =
        mode === 'production' ? ['cold', 'prime', 'warm', 'edit'] : ['prime', 'warm', 'edit']
      const rows = report.builds.filter(row => row.id === task.id && row.mode === mode)
      assert.equal(rows.length, keys.length * phases.length * report.rounds)
      for (const tool of keys) {
        const byTool = rows.filter(row => row.tool === tool)
        for (const phase of phases) {
          const selected = byTool.filter(row => row.phase === phase)
          assert.equal(selected.length, report.rounds)
          for (let round = 0; round < report.rounds; round++) {
            const item = selected.find(row => row.round === round)
            assert.equal(item.revision, phase === 'edit' ? round + 1 : 0)
            assert.ok(Number.isFinite(item.ms) && item.ms > 0)
            assert.ok(Number.isSafeInteger(item.bytes) && item.bytes > 0)
            assert.equal(item.checks, fixture.checks)
            assert.match(item.sha256, /^[a-f0-9]{64}$/)
            if (phase === 'edit')
              assert.notEqual(
                item.sha256,
                byTool.find(row => row.round === round && row.phase === 'warm').sha256,
              )
            ++count
          }
          if (!quick)
            for (let p = 0; p < keys.length; p++)
              assert.equal(
                selected.filter(r => r.position === p).length,
                report.rounds / keys.length,
              )
        }
      }
    }
  }
  assert.equal(count, report.builds.length)
  assert.equal(report.live.length, report.editRounds * 4)
  for (const [series, cadence] of ['rapid', 'paced'].entries())
    for (let round = 0; round < report.editRounds; round++)
      for (const [i, tool] of ['veyra', 'vite'].entries()) {
        const item = report.live.find(
          row => row.tool === tool && row.round === round && row.cadence === cadence,
        )
        assert.equal(item.position, (round + i) % 2)
        assert.equal(item.clicks, 1)
        assert.equal(item.rate, round + 3 + series * report.editRounds)
        assert.equal(item.points, item.rate)
        assert.ok(Number.isFinite(item.ms) && item.ms > 0)
      }
  assert.deepEqual(report.counts, counts(report))
  assert.doesNotMatch(JSON.stringify(report), /\/Users\/|\/home\/|file:\/\//)
  return report.counts
}

if (
  process.argv[1] &&
  existsSync(process.argv[1]) &&
  realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
)
  console.log(verifyBuilder(JSON.parse(read(join(project, 'results/builder.json')))))
