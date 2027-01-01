// Validate six records against their own compiler and copy the immutable
// series into a new directory. Print its entry for the series manifest.
import assert from 'node:assert/strict'
import { readFileSync as read, copyFileSync, mkdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync, rmSync } from 'node:fs'
import { files, verifyBuild } from './verify.mjs'
import { digest } from './fixtures.mjs'
const [id, build, timings, compiler, ...flags] = process.argv.slice(2)
assert.ok(id && build && timings && compiler && /^[a-z0-9-]+$/.test(id))
const dest = join(import.meta.dirname, 'series', id)
assert.ok(!existsSync(dest))
const temp = mkdtempSync(join(tmpdir(), 'veyra-series-'))
try {
  const hashes = {}
  for (const name of files) {
    const path = join(temp, name)
    copyFileSync(join(/^\d/.test(name) ? timings : build, name), path)
    hashes[name] = digest(read(path))
  }
  const { receipt } = verifyBuild(temp, read(compiler))
  mkdirSync(dest, { recursive: true })
  for (const file of files) copyFileSync(join(temp, file), join(dest, file))
  if (flags.includes('--history')) copyFileSync(compiler, join(dest, 'veyrac.wasm'))
  console.log(
    JSON.stringify({ id, revision: receipt.revision, hash: digest(JSON.stringify(hashes)) }),
  )
} finally {
  rmSync(temp, { recursive: true, force: true })
}
