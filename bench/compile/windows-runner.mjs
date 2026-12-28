// Copied beside the Windows binaries. No Veyra package is required to run it.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, readFileSync as read, rmSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

const root = fileURLToPath(new URL('.', import.meta.url))
const list = JSON.parse(read(join(root, 'expected.json')))
const tool = process.argv[2]
if (process.platform !== 'win32' || process.argv.length > 3)
  throw Error('On Windows run node verify.mjs [path-to-cc.exe]. For Wine use sh run.sh.')
for (const { name, sha256 } of list.executables)
  assert.equal(
    createHash('sha256')
      .update(read(join(root, name)))
      .digest('hex'),
    sha256,
    name,
  )
const temp = mkdtempSync(join(root, 'trial-'))
function run(name, args, input) {
  const result = spawnSync(join(root, name), args, {
    cwd: temp,
    timeout: 180000,
    input: input ? read(join(root, input)) : undefined,
    encoding: 'utf8',
  })
  if (result.error) throw result.error
  return result
}
try {
  for (const name of readdirSync(root))
    if (name.endsWith('.vey')) copyFileSync(join(root, name), join(temp, name))
  copyFileSync(join(root, 'invoice.wasm'), join(temp, 'saved.wasm'))
  for (const { id, exe, args, stdin, status, stdout, error, file, expected } of list.tests) {
    const r = run(exe, args, stdin)
    assert.equal(r.status, status, id + ' ' + r.stderr)
    if (stdout !== undefined) assert.equal(r.stdout.trim(), stdout, id)
    if (error) assert.ok(r.stderr.includes(error), id + ' ' + r.stderr)
    if (file)
      assert.ok(read(join(root, expected)).equals(read(join(temp, file))), id + ' output differs')
    console.log('ok', id)
  }
  if (tool) {
    const app = 'test invoice.exe'
    const r = run('veyrac.exe', [
      'build',
      'invoice.vey',
      '--native',
      '--cc',
      resolve(tool),
      '-o',
      app,
    ])
    assert.equal(r.status, 0, r.stderr)
    const result = spawnSync(join(temp, app), ['7'], { encoding: 'utf8', timeout: 30000 })
    assert.equal(result.status, 0, result.stderr)
    assert.equal(result.stdout.trim(), '98')
    console.log('ok local native toolchain')
  }
  assert.ok(!readdirSync(temp).some(n => n.includes('.veyrac.')), 'Unfinished stage file')
  console.log(list.tests.length, 'Windows checks passed on', process.arch)
} finally {
  rmSync(temp, { recursive: true, force: true })
}
