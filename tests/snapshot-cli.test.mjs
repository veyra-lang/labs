import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync, readFileSync, writeFileSync, existsSync, symlinkSync, rmSync } from 'node:fs'
import { compile } from '../src/index.mjs'

function project(t) {
  const root = mkdtempSync(join(tmpdir(), 'veyra-check-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const main = join(root, 'prices.vey')
  const dest = join(root, 'checked.vey')
  const invoke = (...args) => {
    const result = spawnSync(process.execPath, ['src/cli.mjs', ...args, '--json'], {
      encoding: 'utf8',
      timeout: 30000,
    })
    assert.ifError(result.error)
    const report = JSON.parse(result.stdout || result.stderr)
    return { report, status: result.status }
  }
  return { root, main, dest, invoke }
}

test('test --update previews exact byte ranges, rechecks the copy and never overwrites', t => {
  const { root, main, dest, invoke } = project(t)
  const dep = join(root, 'market.vey')
  const library = 'module Market { pub fn cost(n:int) -> int = 3 * n }'
  writeFileSync(dep, library)
  const source = [
    'import Market from "market.vey" { cost }',
    'state calls = 0',
    'fn once() -> int { calls += 1 return cost(3) }',
    'test "🌿 prices" {',
    '    expect once() // keep this comment',
    '    assert calls == 1',
    '    expect cost(4) == 11',
    '    expect false == true',
    '    expect -2147483648',
    '    expect 9 == 0x09',
    '}',
  ].join('\r\n')
  writeFileSync(main, source)
  const preview = invoke('test', main, '--update')
  assert.equal(preview.status, 0, JSON.stringify(preview.report))
  assert.equal(preview.report.file, main)
  assert.equal(preview.report.written, false)
  const { changes } = preview.report
  assert.deepEqual(
    changes.map(e => [e.line, e.before, e.text]),
    [
      [5, '', ' == 9'],
      [7, '11', '12'],
      [8, 'true', 'false'],
      [9, '', ' == -2147483648'],
    ],
  )
  for (const { start, end, before } of changes)
    assert.equal(Buffer.from(source).subarray(start, end).toString(), before)
  const copy = invoke('test', main, '--update', '-o', dest)
  assert.deepEqual(copy.report, { ...preview.report, written: true })
  const expected = source
    .replace('once() //', 'once() == 9 //')
    .replace('== 11', '== 12')
    .replace('false == true', 'false == false')
    .replace('expect -2147483648', 'expect -2147483648 == -2147483648')
  assert.equal(invoke('test', dest).status, 0)
  assert.deepEqual(invoke('test', dest, '--update').report.changes, [])
  assert.equal(invoke('test', main, '--update', '-o', dest).status, 1)
  assert.equal(readFileSync(dest, 'utf8'), expected)
  assert.equal(readFileSync(main, 'utf8'), source)
  assert.equal(readFileSync(dep, 'utf8'), library)
})

test('updates require a literal, a single visit and successful surrounding tests', t => {
  const { main, dest, invoke } = project(t)
  for (const body of [
    'expect 33 == 1 + 2',
    'expect 1.2',
    'repeat 2 { expect 1 }',
    'expect 2 assert false',
    'if false { expect 1 }',
    'expect 2147483647 + value()',
  ]) {
    const original = 'fn value() -> int = 1\ntest "reject" { ' + body + ' }'
    writeFileSync(main, original)
    const result = invoke('test', main, '--update', '-o', dest)
    assert.equal(result.status, 1, body)
    assert.ok(!existsSync(dest))
    assert.equal(readFileSync(main, 'utf8'), original)
  }
  assert.throws(() => compile('test "new" { expect 0 }', { tests: true, checked: true }), {
    code: 'V2617',
  })
  assert.doesNotThrow(() => compile('test "kept" { expect 0 == 0 }', { tests: true }))
})

test('file discovery rejects cycles and symbolic links at an import', t => {
  const { root, main, invoke } = project(t)
  const dep = join(root, 'dep.vey')
  writeFileSync(main, 'import Dep from "dep.vey" { twice }\npub fn main() -> int = twice(2)')
  writeFileSync(
    dep,
    'import Other from "prices.vey" { echo }\nmodule Dep { pub fn twice(x:int) -> int = x+x }',
  )
  assert.equal(invoke('check', main).status, 1)
  if (process.platform === 'win32') return
  writeFileSync(dep, 'module Dep { pub fn twice(x:int) -> int = x+x }')
  assert.equal(invoke('check', main).status, 0)
  symlinkSync(dep, join(root, 'alias.vey'))
  writeFileSync(main, readFileSync(main, 'utf8').replace('dep.vey', 'alias.vey'))
  assert.equal(invoke('check', main).status, 1)
})

test('automatic imports participate in editor receipts and invalidate stale patches', t => {
  const { root, main, dest, invoke } = project(t)
  const dep = join(root, 'rate.vey'),
    body = join(root, 'change.vey')
  const rate = 'module Rate { pub fn cost(n:int) -> int = n*3 }'
  writeFileSync(dep, rate)
  writeFileSync(
    main,
    'import Rate from "rate.vey" { cost }\npub fn main(n:int)->int=cost(n)\ntest "cost" {assert main(3)==9}',
  )
  writeFileSync(body, '= cost(n) + 0')
  const { report } = invoke('focus', main, 'main')
  assert.equal(report.ok, true, JSON.stringify(report))
  assert.equal(report.revision, invoke('focus', main, 'main', '--with', dep).report.revision)
  const patch = [
    'patch',
    main,
    'main',
    '--base',
    report.revision,
    '--replacement',
    body,
    '-o',
    dest,
  ]
  writeFileSync(dep, rate + '\n// changed')
  assert.equal(invoke(...patch).status, 1)
  assert.equal(existsSync(dest), false)
  writeFileSync(dep, rate)
  assert.equal(invoke(...patch).status, 0)
  assert.equal(invoke('test', dest).status, 0)
})

test('a candidate cannot rely on accidental wrapping to satisfy an existing test', t => {
  const { root, main, dest, invoke } = project(t)
  const body = join(root, 'change.vey')
  writeFileSync(
    main,
    'pub fn main(n:int)->int=n +% 1\ntest "wrap" { assert main(2147483647)==-2147483648 }',
  )
  writeFileSync(body, '= n + 1')
  const { revision } = invoke('focus', main, 'main').report
  const result = invoke(
    'patch',
    main,
    'main',
    '--base',
    revision,
    '--replacement',
    body,
    '-o',
    dest,
  )
  assert.equal(result.status, 1)
  assert.equal(result.report.diagnostic.code, 'V3009')
  assert.equal(existsSync(dest), false)
})
