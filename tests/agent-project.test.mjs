import test from 'node:test'
import assert from 'node:assert/strict'
import {
  mkdtempSync,
  mkdirSync,
  readFileSync as read,
  writeFileSync as write,
  rmSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { review, task } from '../src/review.mjs'

const files = [
  { name: 'file:///private-game/state.vey', source: 'const BASE=7\nstate total=BASE' },
  {
    name: 'C:\\private-game\\move.vey',
    source: 'fn move(dx:int)->int{total+=dx return total}\ntest "arrival" {assert tick(5)==12}',
  },
]
const original = 'pub fn tick(dx:int)->int = move(dx)\ntest "rest" {assert tick(0)==7}\n'
test('a task includes ordered source dependencies, strips local folders and labels test origins', () => {
  const packet = task(original, { file: '/private-game/main.vey', dependencies: files })
  assert.equal(packet.diagnostic, undefined)
  assert.deepEqual(
    packet.tests.map(t => [t.file, t.title]),
    [
      ['move.vey', 'arrival'],
      ['main.vey', 'rest'],
    ],
  )
  assert.deepEqual(
    packet.dependencies.map(x => x.name),
    ['state.vey', 'move.vey'],
  )
  assert.equal(packet.dependencies[0].source, files[0].source)
  assert.equal(packet.exports[0].name, 'tick')
  assert.match(packet.prompt, /--with FILE/)
  assert.match(packet.prompt, /read-only/)
  assert(!JSON.stringify(packet).includes('private-game'))
  assert.ok(packet.prompt.endsWith(original))
  const broken = task(original, {
    dependencies: [files[0], { ...files[1], source: 'fn move(dx:int)->int=nowhere' }],
  })
  assert.equal(broken.diagnostic.file, 'move.vey')
  assert.equal(broken.diagnostic.code, 'V2102')
  assert(!JSON.stringify(broken).includes('private-game'))
})
test('dependency assertions stay locked in review, including a repaired or empty original file', () => {
  const correct = original.replace('move(dx)', 'move(dx+0)')
  const removed = correct.split('\n')[0]
  const shared = { dependencies: files }
  const full = review(original, correct, shared)
  assert.equal(full.ok, true)
  assert.deepEqual(
    full.dependencies,
    files.map(f => f.name),
  )
  assert.deepEqual(full.tests, { original: 2, proposed: 2, shared: 1, restored: 0, missing: [] })
  assert.deepEqual(
    full.checks.map(t => t.title),
    ['arrival', 'rest', 'arrival', 'rest'],
  )
  const bad = removed.replace('dx+0', 'dx+1')
  const changed = review(original, bad, shared)
  assert.equal(changed.phase, 'original tests')
  assert.equal(changed.checks[0].diagnostic.actual, 13)
  assert.equal(changed.checks[0].diagnostic.file, files[1].name)
  const missing = review(original, removed, { ...shared, keepTests: true })
  assert.equal(missing.ok, true)
  assert.deepEqual(missing.tests.missing, ['rest'])
  assert.match(missing.candidate, /test "rest"/)
  assert.doesNotMatch(missing.candidate, /arrival|state total/)
  const external = review(removed, bad, shared)
  assert.equal(external.tests.shared, 1)
  assert.equal(external.phase, 'original tests')
  const repair = review('pub fn (', bad, { ...shared, repair: true })
  assert.equal(repair.phase, 'original tests')
  assert.equal(repair.repair.retainedTests, 1)
  assert.equal(repair.repair.parsed, false)
  assert.equal(repair.ok, false)
  assert.match(repair.repair.note, /shared dependencies/)
  const malformed = review(original, correct, {
    repair: true,
    dependencies: [{ name: 'bad.vey', source: 'pub fn (' }],
  })
  assert.equal(malformed.phase, 'dependencies')
  assert.equal(malformed.diagnostic.file, 'bad.vey')
  assert.equal(malformed.repair, undefined)
})
test('the total text budget and distinct file labels are checked before running a project', () => {
  const first = { name: 'lib.vey', source: ' '.repeat(1024 * 1024 - 10) }
  assert.throws(() => task(original, { dependencies: [first] }), /1,048,576/)
  assert.match(
    review(original, original, { dependencies: [first] }).diagnostic.message,
    /1,048,576/,
  )
  assert.throws(
    () => task(original, { dependencies: [{ ...files[0], name: 'other/main.vey' }] }),
    /Duplicate/,
  )
  assert.throws(
    () => task(original, { dependencies: [files[0], { ...files[1], name: 'second/state.vey' }] }),
    /Duplicate/,
  )
  assert.throws(() => task(original, { dependencies: [{ name: 'lib.vey' }] }), RangeError)
  assert.throws(() => task(original, { dependencies: 'folder' }), TypeError)
  assert.equal(review(original, original, { dependencies: [files[0], files[0]] }).ok, false)
})
test('the CLI checks a separate proposal against the same earlier units and writes only the edited file', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'veyra-project-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const put = (name, data) => write(join(cwd, name), data)
  mkdirSync(join(cwd, 'private-game'))
  put('private-game/main.vey', original)
  put('private-game/state.vey', files[0].source)
  put('private-game/move.vey', files[1].source)
  const candidate = original.split('\n')[0]
  put('next.vey', candidate)
  const cli = (args, input = '') => {
    const result = spawnSync(process.execPath, [resolve('src/cli.mjs'), ...args, '--json'], {
      encoding: 'utf8',
      cwd,
      input,
    })
    return { status: result.status, data: JSON.parse(result.stdout || result.stderr) }
  }
  const flags = ['--with', 'private-game/state.vey', '--with', 'private-game/move.vey']
  const packet = cli([
    'task',
    'private-game/main.vey',
    ...flags,
    '--goal',
    'Keep backwards movement.',
  ])
  assert.equal(packet.status, 0)
  assert.equal(packet.data.tests.length, 2)
  assert.doesNotMatch(packet.data.prompt, /private-game/)
  const stdin = cli(['task', '-', ...flags], original)
  assert.equal(stdin.data.tests.length, 2)
  const bad = cli(
    ['review', 'private-game/main.vey', '-', ...flags],
    candidate.replace('move(dx)', 'move(dx+1)'),
  )
  assert.equal(bad.status, 1)
  assert.equal(bad.data.phase, 'original tests')
  assert.equal(bad.data.checks[0].file, 'private-game/move.vey')
  const safe = cli(['review', 'private-game/main.vey', 'next.vey', ...flags, '-o', 'verified.vey'])
  assert.equal(safe.status, 0)
  assert.equal(safe.data.tests.restored, 1)
  assert.equal(read(join(cwd, 'verified.vey'), 'utf8'), safe.data.candidate)
  assert.equal(read(join(cwd, 'private-game/move.vey'), 'utf8'), files[1].source)
  assert.equal(cli(['test', 'verified.vey', ...flags, '--both']).status, 0)
  for (const args of [
    ['review', '-', '-'],
    ['task', '-', '--with', '-'],
  ]) {
    const refused = cli(args, original)
    assert.equal(refused.status, 1)
    assert.match(refused.data.error, /standard input only once/)
  }
})
