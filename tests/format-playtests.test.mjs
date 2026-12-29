import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { verifyPlaytestSources } from '../tools/lib/format-playtests.mjs'
import { displaySource } from '../tools/style.mjs'

const root = 'bench/playtest/games/'
const files = readdirSync(root, { recursive: true })
  .filter(name => name.endsWith('.vey'))
  .map(name => root + name.replaceAll('\\', '/'))
const check = (overrides = {}, layout = displaySource, paths = files) =>
  verifyPlaytestSources(paths, path => overrides[path] ?? readFileSync(path), layout)
function change(path, edit) {
  const data = JSON.parse(readFileSync(path))
  edit(data)
  return { [path]: Buffer.from(JSON.stringify(data)) }
}

test('all recorded units are checked together and match the original files byte for byte', () => {
  const formatted = new Set()
  const verified = check({}, (text, path) => {
    formatted.add(path)
    return displaySource(text, path)
  })
  assert.deepEqual(verified, new Set(files))
  assert.deepEqual(formatted, verified)
  for (const relative of ['bells/bindings.vey', 'salvage/cargo.vey', 'stairs/rules.vey']) {
    const path = root + relative
    const changed = Buffer.concat([readFileSync(path), Buffer.from(' ')])
    assert.throws(() => check({ [path]: changed }), /Refresh the recorded unit/)
  }
})

test('a different module order, extra source, changed executable or stale tape fails closed', () => {
  const cases = 'bench/playtest/cases.json'
  assert.throws(() => check(change(cases, entries => entries[0].unitNames.reverse())), /unit order/)
  assert.throws(() => check(change(cases, entries => entries.push(entries[0]))), /Duplicate/)
  assert.throws(() => check({}, displaySource, [...files, root + 'extra.vey']), /Every playtest/)
  assert.throws(
    () =>
      check({}, (text, path) =>
        path === root + 'bells/rules.vey' ? text.replace('? 5 : 2', '? 6 : 2') : text,
      ),
    /Formatting changed the game/,
  )
  for (const role of ['win', 'miss']) {
    const file = root + 'bells/' + role + '.json'
    assert.throws(
      () =>
        check(
          change(file, tape => {
            tape.project.source += ' '
          }),
        ),
      /Source differs/,
    )
    assert.throws(
      () =>
        check(
          change(file, tape => {
            tape.state.score += 1
          }),
        ),
      /Refresh the recording/,
    )
    assert.throws(
      () =>
        check(
          change(cases, entries => {
            entries[0][role].hash = '0'.repeat(64)
          }),
        ),
      /recorded frame/,
    )
  }
})
