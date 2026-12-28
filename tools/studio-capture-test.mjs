// Check the timing file and all paired screenshots produced by a new app.
// Usage: node tools/studio-capture-test.mjs Recorded.app [fresh-directory]
import { execFileSync as exec, spawnSync } from 'node:child_process'
import { readFileSync as read, readdirSync as ls, mkdtempSync, rmSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { strict as assert } from 'node:assert'
import { parseProfile } from '../web/benchmarks/profile.mjs'
import { indexPictures, pictureBlob } from '../web/benchmarks/pictures.mjs'
const app = process.argv[2]
if (!app) throw Error('Choose a Mac app built with a recording.')
const player = resolve(app, 'Contents/MacOS/Game')
const keep = process.argv[3]
mkdirSync('.tmp', { recursive: true })
const scratch = keep ? null : mkdtempSync(resolve('.tmp/native-capture-'))
const folder = keep ? resolve(keep) : join(scratch, 'take')
const call = (...args) => exec(player, args, { encoding: 'utf8', timeout: 180000 })
try {
  const tape = JSON.parse(call('--verify'))
  call('--capture', folder)
  const file = join(folder, 'run.json')
  const raw = read(file, 'utf8')
  const report = parseProfile(JSON.parse(raw))
  assert.deepEqual(report.state, tape.state)
  assert.deepEqual(report, JSON.parse(raw))
  assert.equal(report.images.length, report.samples.length)
  const names = ls(folder)
    .filter(n => n.endsWith('.png'))
    .sort()
  assert.equal(names.length, report.samples.length)
  assert(report.storage.simulation > 0 && report.storage.board > 0)
  for (const [i, sample] of report.samples.entries()) {
    const name = String(sample.tick).padStart(6, '0') + '.png'
    assert.equal(names[i], name)
    const png = new File([read(join(folder, name))], name)
    const data = await pictureBlob(report, indexPictures(report, [png]), i)
    assert(data.type === 'image/png' && data.size === png.size)
  }
  assert.equal(spawnSync(player, ['--capture', folder], { timeout: 180000 }).status, 5)
  assert.equal(read(file, 'utf8'), raw)
  console.log(
    report.renderer,
    report.samples.length,
    'verified images',
    report.storage,
    'existing output preserved',
  )
} finally {
  if (scratch) rmSync(scratch, { recursive: true, force: true })
}
