import { saved } from './game-tour-files.mjs'
import assert from 'node:assert/strict'
import { load } from '../../src/index.mjs'

// Restore a real browser download into a fresh game after two rejected
// inputs. Inspect the artifact only after the player has finished the run.
export async function inspectRecording(
  ui,
  { dialog, button, limit, proofKey, verify, reset = true },
) {
  const { page, el, tap, match, shot } = ui
  const prefix = '#' + dialog + ' '
  const input = async bytes => {
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      tap(prefix + '[data-open]'),
    ])
    await chooser.setFiles({ name: 'run.json', mimeType: 'application/json', buffer: bytes })
  }
  const bytes = async () => (await saved(ui, prefix + '[data-save]', 'json')).bytes
  const initial = await bytes()
  assert.ok(initial.length <= limit)
  const data = JSON.parse(initial)
  const proof = await saved(ui, prefix + '[data-proof]', 'vey')
  const vm = load(proof.bytes.toString(), { tests: true, fuel: 100000000 })
  vm.call(vm.manifest.tests.at(-1).name)
  assert.equal(vm.exports[proofKey].value, data.result[proofKey])
  verify(data, vm)
  const bad = structuredClone(data)
  bad.result[proofKey]++
  await input(Buffer.from(JSON.stringify(bad)))
  const alert = el(prefix + '[data-problem]')
  await alert.waitFor()
  await match(prefix + '[data-problem]', /failed|прошла/)
  await shot('rejected')
  assert.deepEqual(await bytes(), initial)
  await tap(prefix + '[data-close]')
  await tap('#' + button)
  assert.ok(await alert.isHidden())
  const reopened = await bytes()
  // The keyboard trial can still be running while the panel is closed.
  if (!('frames' in data) || data.result.result !== 0) assert.deepEqual(reopened, initial)
  else {
    const resumed = JSON.parse(reopened)
    assert.ok(resumed.frames >= data.frames)
    assert.deepEqual({ ...resumed, frames: data.frames }, data)
  }
  await input(Buffer.alloc(limit + 1))
  await alert.waitFor()
  await match(prefix + '[data-problem]', /too large|большой/)
  assert.deepEqual(await bytes(), reopened)
  if (reset) {
    await tap(prefix + '[data-close]')
    await tap('#restart')
    await tap('#' + button)
  }
  await input(initial)
  await el(prefix + '[data-match]').waitFor()
  assert.equal(await alert.isHidden(), true)
  const restored = await bytes()
  assert.deepEqual(restored, initial)
  await shot('restored')
  await tap(prefix + '[data-close]')
  return { bytes: initial.length, program: proof.bytes.length, matched: true }
}
