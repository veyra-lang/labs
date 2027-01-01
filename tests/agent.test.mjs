import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read, writeFileSync as write, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { review, task } from '../src/review.mjs'
import { create } from '../src/create.mjs'
import { load } from '../src/index.mjs'

// The property samples every signed int. Its identity is modulo 2^32.
const original = `pub fn main(n: int) -> int = n *% 3

// Ignore } and other delimiters outside the test.
test "three { books }" {
    if main(0) == 0 { assert main(4) == 12 }
}
test "samples" for x in samples(16) {
    assert main(x) == x *% 3
}
`
test('a change cannot validate itself by deleting, weakening or rewriting the old test', () => {
  const bad = 'pub fn main(n: int) -> int = n * 2'
  for (const proposal of [
    bad,
    bad + ' test "wrong" { assert main(4) == 8 }',
    bad + ' test "three { books }" { assert true }',
  ]) {
    const r = review(original, proposal)
    assert.equal(r.ok, false)
    assert.equal(r.phase, 'original tests')
    assert.equal(r.checks[0].diagnostic.expected, 12)
    assert.equal(r.checks[0].diagnostic.actual, 8)
    assert.equal(r.checks[0].diagnostic.file, 'original.vey')
  }
  const good = review(original, original.replace('n *% 3', 'n +% n +% n'))
  assert.equal(good.ok, true)
  assert.equal(good.checks.length, 4)
  assert.equal(good.checks[1].invocations, 16)
})
test('review reports new failures, incompatible signatures and data layouts', () => {
  assert.equal(
    review(original, original + '\ntest "new" { assert false }').phase,
    'candidate tests',
  )
  const shared = 'buffer scores: int[10] pub fn main(n:int=2)->int = n'
  const changed = shared.replace('10', '30').replace('=2', '=3')
  const r = review(shared, changed)
  assert.equal(r.phase, 'public interface')
  assert.equal(r.ok, false)
  assert.deepEqual(
    r.changes.map(c => c.name),
    ['main', 'scores'],
  )
  assert.equal(r.storage.candidate, 120)
  assert.ok(review(shared, changed, { allowChanges: true }).ok)
  assert.ok(!review(shared, changed, { allowChanges: true, maxBytes: 80 }).ok)
})
test('failed actions are metered and return a reproducible diagnostic', () => {
  const r = review(original, 'pub fn main(n:int) -> int {while true {} return 0}', { budget: 60 })
  assert.equal(r.ok, false)
  assert.equal(r.checks[0].diagnostic.code, 'V3004')
  const packet = task(original.replace('main(4) == 12', 'main(4) == 11'), {
    file: 'quote.vey',
    goal: 'Explain the error.',
  })
  assert.equal(packet.diagnostic.code, 'V3003')
  assert.equal(packet.diagnostic.file, 'quote.vey')
  assert.equal(packet.diagnostic.expected, 11)
  assert.match(packet.prompt, /Explain the error/)
  assert.match(task('pub fn main()->int = unknown').diagnostic.message, /unknown/)
  assert.throws(() => task('', { budget: 0 }), RangeError)
})
test('all starters are complete before installation and preserve existing folders', () => {
  const dir = mkdtempSync(join(tmpdir(), 'veyra-new-'))
  try {
    let list
    create(['--list'], v => (list = v.templates))
    assert.equal(list.length, 34)
    for (const t of list) {
      const root = join(dir, t.id)
      let info
      create([root, '--template', t.id], v => (info = v))
      const value = load(read(join(root, 'main.vey'), 'utf8')).call('main')
      const module = new WebAssembly.Module(read(join(root, 'app.wasm')))
      assert.equal(
        new WebAssembly.Instance(module, { math: Math }).exports.main(info.input),
        info.result,
      )
      assert.equal(value, info.result)
      assert.equal(read(join(root, 'reference.vey'), 'utf8'), read(join(root, 'main.vey'), 'utf8'))
      assert.ok(read(join(root, 'TASK.md'), 'utf8').includes('Original source follows'))
      assert.throws(() => create([root], () => {}), /new folder/)
    }
    assert.throws(
      () => create([join(dir, 'bad'), '--template', '../bad'], () => {}),
      /Unknown template/,
    )
    const game = join(dir, 'game')
    const cmd = (...args) =>
      spawnSync(process.execPath, [resolve('src/cli.mjs'), ...args, '--json'], {
        encoding: 'utf8',
        cwd: game,
      })
    const packet = JSON.parse(cmd('task', 'main.vey', '--goal', 'Add a missed gate.').stdout)
    assert.equal(packet.tests.length, 2)
    write(
      join(game, 'candidate.vey'),
      read(join(game, 'main.vey'), 'utf8').replace('hits += 1', 'hits += 2'),
    )
    const checked = cmd('review', 'reference.vey', 'candidate.vey')
    assert.equal(checked.status, 1)
    assert.equal(JSON.parse(checked.stdout).phase, 'original tests')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('review compares original assertions across mixed line endings including Windows CRLF', () => {
  for (const a of ['\n', '\r\n', '\r']) {
    const reference = original.replaceAll('\n', a)
    for (const b of ['\n', '\r\n', '\r']) {
      const proposed = original.replaceAll('\n', b)
      assert.equal(review(reference, proposed).ok, true)
      const bad = review(reference, proposed.replaceAll('*% 3', '*% 2').replaceAll('12', '8'))
      assert.equal(bad.ok, false)
      assert.equal(bad.phase, 'original tests')
    }
  }
})

test('repairs keep parseable original tests, report unavailable checks and never downgrade a valid baseline', () => {
  const broken = 'pub fn main()->int=missing\ntest "answer" { assert main()==42 }\n'
  const repaired = 'pub fn main()->int=42'
  assert.equal(review(broken, repaired).phase, 'original')
  const good = review(broken, repaired, { repair: true })
  assert.equal(good.ok, true)
  assert.equal(good.repair.retainedTests, 1)
  assert.equal(good.repair.comparedInterface, false)
  assert.equal(good.repair.original.code, 'V2102')
  assert.equal(good.checks[0].group, 'original')
  const bad = review(broken, 'pub fn main()->int=41 test "new" {assert main()==41}', {
    repair: true,
  })
  assert.equal(bad.ok, false)
  assert.equal(bad.phase, 'original tests')
  assert.equal(bad.checks[0].diagnostic.actual, 41)
  const candidateOnly = review('fn main(', repaired, { repair: true })
  assert.equal(candidateOnly.ok, true)
  assert.equal(candidateOnly.repair.parsed, false)
  assert.equal(candidateOnly.checks.length, 0)
  assert.match(candidateOnly.repair.note, /only the proposal/i)
  assert.equal(review('fn main(', 'pub fn main()->int=missing', { repair: true }).ok, false)
  const strict = review(repaired, 'pub fn other()->int=42', { repair: true })
  assert.equal(strict.ok, false)
  assert.equal(strict.repair, undefined)
  assert.equal(strict.phase, 'public interface')
  assert.throws(() => task('fn a(){}', { budget: 0 }), RangeError)
})
test('assistant requests exclude local folder names from the prompt and diagnostics', () => {
  for (const file of ['workbench/team-notes/demo.vey', 'C:\\workbench\\team-notes\\demo.vey']) {
    const t = task('pub fn main()->int=missing', { file })
    assert.equal(t.file, 'demo.vey')
    assert.equal(t.diagnostic.file, 'demo.vey')
    assert.ok(!t.prompt.includes('team-notes'))
    assert.match(t.prompt, /--repair/)
  }
})

test('proposals preserve omitted assertions and keep changed tests separate from their original', () => {
  const base =
    'pub fn main()->int=42\ntest "value" { assert main() == 42 }\ntest "range" { assert main()>0 }\n'
  const edit = 'pub fn main()->int=42\r\ntest "value"{assert main()==42}'
  assert.deepEqual(review(base, edit).tests.missing, ['range'])
  const saved = review(base, edit, { keepTests: true })
  assert.equal(saved.ok, true)
  assert.equal(saved.tests.restored, 1)
  assert.ok(saved.candidate.includes('\r\ntest "range"'))
  assert.equal(saved.checks.length, 4)
  assert.equal(review(base, saved.candidate, { keepTests: true }).tests.restored, 0)
  const renamed = review(base, edit.replace('==42', '> 1'), { keepTests: true })
  assert.equal(renamed.ok, true)
  assert.equal(renamed.tests.restored, 2)
  assert.match(renamed.candidate, /Original · value/)
  assert.equal(review(base, renamed.candidate, { keepTests: true }).tests.restored, 0)
  assert.equal(review(base, 'pub fn main()->int=41', { keepTests: true }).candidate, undefined)
  const folder = mkdtempSync(join(tmpdir(), 'veyra-keep-'))
  try {
    write(join(folder, 'ref.vey'), base)
    write(join(folder, 'change.vey'), edit)
    const cli = () =>
      spawnSync(
        process.execPath,
        [resolve('src/cli.mjs'), 'review', 'ref.vey', 'change.vey', '-o', 'verified.vey', '--json'],
        { encoding: 'utf8', cwd: folder },
      )
    assert.equal(cli().status, 0)
    assert.equal(read(join(folder, 'verified.vey'), 'utf8'), saved.candidate)
    assert.equal(cli().status, 1)
    assert.equal(read(join(folder, 'ref.vey'), 'utf8'), base)
    assert.equal(read(join(folder, 'change.vey'), 'utf8'), edit)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('a change in a non-finite or signed-zero default is an API change in both precisions', () => {
  const literals = ['-0.0', '0.0', '1.0/0.0', '-1.0/0.0', '0.0/0.0', '1.25']
  const encoded = ['"-0"', '0', '"Infinity"', '"-Infinity"', '"NaN"', '1.25']
  for (const ty of ['real', 'double']) {
    const program = value => `pub fn main(x: ${ty}=${value}) -> ${ty} = x`
    for (const [i, left] of literals.entries()) {
      const source = program(left)
      assert.ok(task(source).prompt.includes('"default": ' + encoded[i]))
      for (const right of literals) {
        const r = review(source, program(right))
        assert.equal(r.ok, left === right, ty + ' ' + left + ' to ' + right)
        if (left !== right) {
          assert.equal(r.phase, 'public interface')
          assert.equal(r.changes[0].name, 'main')
          assert.equal(r.changes[0].kind, 'functions')
        }
      }
    }
  }
})

test('an unchanged CPU signature cannot hide the loss of its GPU kernel', () => {
  const source = read('examples/compute.vey', 'utf8')
  const candidate = source.replace('pub kernel fn', 'pub fn')
  const r = review(source, candidate)
  assert.equal(r.ok, false)
  assert.equal(r.phase, 'public interface')
  assert.deepEqual(r.changes, [
    {
      kind: 'compute',
      name: 'advance',
      reason: 'removed',
      before: { name: 'advance', kind: 'each' },
      after: null,
    },
  ])
  assert.deepEqual(task(source).compute, [r.changes[0].before])
  assert.equal(review(source, candidate, { allowChanges: true }).ok, true)
  assert.equal(review(source, source.replace('0.25', '0.5')).ok, true)
})

test('a compatible moved buffer warns about raw offsets without rejecting named access', () => {
  const before = 'buffer amount: real[4] pub fn main()->real=amount[0]'
  const after = 'buffer scratch: int[2] ' + before
  const report = review(before, after)
  assert.equal(report.ok, true)
  assert.deepEqual(report.changes, [])
  assert.deepEqual(report.storage.moved, [{ name: 'amount', before: 0, after: 16 }])
  assert.equal(review(before, before + ' buffer scratch:int[4]').storage.moved, undefined)
  const dir = mkdtempSync(join(tmpdir(), 'veyra-offset-'))
  try {
    write(join(dir, 'a.vey'), before)
    write(join(dir, 'b.vey'), after)
    const cli = (...extra) =>
      spawnSync(process.execPath, [resolve('src/cli.mjs'), 'review', 'a.vey', 'b.vey', ...extra], {
        cwd: dir,
        encoding: 'utf8',
      })
    const message = cli()
    assert.equal(message.status, 0)
    assert.match(message.stdout, /Buffer offsets changed: amount \(0 → 16\)/)
    assert.deepEqual(JSON.parse(cli('--json').stdout).storage.moved, report.storage.moved)
    write(join(dir, 'a.vey'), 'pub fn f(x:real=1.0/0.0)->real=x')
    write(join(dir, 'b.vey'), 'pub fn f(x:real=-1.0/0.0)->real=x')
    const changed = cli('--json')
    assert.equal(changed.status, 1)
    const [item] = JSON.parse(changed.stdout).changes
    assert.equal(item.before.params[0].default, 'Infinity')
    assert.equal(item.after.params[0].default, '-Infinity')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('views expose their labels, channels and shape to an assistant and to interface review', () => {
  const setup = 'buffer price:double[6] buffer amount:int[6] '
  const chart = 'view "Orders" = heatmap(price,2,3)'
  const old = setup + chart
  const p = task(old)
  assert.deepEqual(p.views, load(old).manifest.views)
  assert.match(p.prompt, /"title": "Orders"/)
  for (const [next, reason] of [
    ['', 'removed'],
    [chart.replace('Orders', 'Prices'), 'removed'],
    [chart.replace('price', 'amount'), 'changed'],
    [chart.replace('2,3', '3,2'), 'changed'],
    [chart.replace('heatmap(price,2,3)', 'bars(price)'), 'changed'],
  ]) {
    const changes = review(old, setup + next)
    assert.equal(changes.phase, 'public interface')
    assert.equal(changes.ok, false)
    assert.equal(changes.changes.length, 1)
    assert.equal(changes.changes[0].kind, 'views')
    assert.equal(changes.changes[0].name, 'Orders')
    assert.equal(changes.changes[0].reason, reason)
    const accept = review(old, setup + next, { allowChanges: true })
    assert.equal(accept.ok, true)
    assert.deepEqual(accept.changes, changes.changes)
  }
  assert.equal(review(old, old + ' view "Volume" = bars(amount)').ok, true)
})
