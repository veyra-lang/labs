import './lib/studio-source.mjs'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, mkdirSync, rmSync, readFileSync as read } from 'node:fs'
import { resolve, join } from 'node:path'
import { execFileSync as exec } from 'node:child_process'
import { strict as assert } from 'node:assert'
const { buildApplication } = await import('../packages/studio/app/build.mjs')
if (process.platform !== 'darwin') throw Error('Use macOS to test the Studio application.')
mkdirSync('.tmp', { recursive: true })
const test = mkdtempSync(resolve('.tmp/editor-app-'))
console.log(test)
const folder = join(test, 'in a directory with spaces')
mkdirSync(folder)
try {
  const target = join(folder, 'Test Studio.app')
  const binary = buildApplication(target, 'tools/lib')
  assert.throws(() => buildApplication(target), /new .app/)
  console.log('Compiled a test-only Studio host.')
  const store = randomUUID()
  const run = mode =>
    exec(binary, [mode, store, test], { cwd: folder, timeout: 60000, stdio: 'inherit' })
  try {
    run('first')
    assert.equal(JSON.parse(read(join(test, 'game.json'))).format, 'veyra.game.1')
    assert.equal(JSON.parse(read(join(test, 'scene.json'))).format, 'veyra.scene.1')
    run('second')
    const backup = JSON.parse(read(join(test, 'working-copy.json')))
    assert.equal(backup.format, 'veyra.workspace.1')
    assert.deepEqual(backup.data, JSON.parse(read(join(test, 'game.json'))))
    assert.match(backup.draft, /native draft/)
    assert.match(backup.draft, /lit \+= 2/)
    for (const id of ['projects', 'stage', 'board', 'backup', 'lantern']) {
      const png = read(join(test, id + '.png'))
      assert.equal(png.readUInt32BE(), 0x89504e47)
      assert.ok(png.length >= 10000, id + ' is missing visible content')
    }
    for (const entry of ['Fruit.app', 'Lights.app']) {
      const path = join(test, entry)
      exec('/usr/bin/codesign', ['--verify', '--strict', path])
      const payload = JSON.parse(
        exec(join(path, 'Contents/MacOS/Game'), ['--verify'], { encoding: 'utf8', timeout: 12000 }),
      )
      assert.equal(payload.state.tick, 1)
      console.log(entry, payload.state.tick, 'tick from Studio replayed')
    }
    console.log('Both projects opened. The app restored edited source after a process restart.')
  } finally {
    run('cleanup')
  }
} finally {
  if (!process.argv.includes('--keep')) rmSync(test, { force: true, recursive: true })
}
