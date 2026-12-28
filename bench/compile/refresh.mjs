// Refresh correctness evidence after a demo, fixture or library changed.
// A timing result is immutable. No build time is measured or rewritten here.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { corpus } from './corpus.mjs'
import {
  sha,
  verifyCompilation,
  verifyMeasuredSources,
  compatibilityIdentity,
  timingDigest,
} from './verify.mjs'

const file = fileURLToPath(new URL('../../results/compilation.json', import.meta.url))
const original = readFileSync(file)
const report = JSON.parse(original)
verifyCompilation(report, { fresh: false })
const binary = verifyMeasuredSources(report)
const before = compatibilityIdentity()
const digest = timingDigest(report)
const updated = corpus(binary, { native: true })
assert.deepEqual(
  compatibilityIdentity(),
  before,
  'Inputs changed during verification. Run refresh again.',
)
report.corpus = {
  ...updated,
  checkedAt: new Date().toISOString(),
  reference: before.reference,
  measurements: digest,
}
const bytes = Buffer.from(JSON.stringify(report, null, 2) + '\n')
const saved = JSON.parse(bytes)
verifyCompilation(saved)
assert.equal(timingDigest(saved), digest)
const root = fileURLToPath(new URL('../../.tmp/', import.meta.url))
mkdirSync(root, { recursive: true })
const temporary = mkdtempSync(join(root, 'compile-verify-'))
try {
  const stage = join(temporary, 'compilation.json')
  writeFileSync(stage, bytes, { flag: 'wx' })
  assert.equal(
    sha(readFileSync(file)),
    sha(original),
    'Measurement file changed. Run refresh again.',
  )
  renameSync(stage, file)
} finally {
  rmSync(temporary, { recursive: true, force: true })
}
console.log('Verified all listed programs on both targets.', updated.summary)
console.log('Measurement data unchanged (SHA-256)', digest)
