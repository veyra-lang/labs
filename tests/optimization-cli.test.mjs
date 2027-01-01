import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { compile } from '../src/index.mjs'

const cli = resolve('src/cli.mjs')
const lesson = `
pub fn main(n:int=10)->int {
  var sum=0
  for i in 1..=n { sum+=sqr(i) }
  return sum
}
pub fn add(a:int,b:int)->int=a+b
pub fn fail(n:int){assert n>0}
`
function classroom(t, source = lesson) {
  const dir = mkdtempSync(join(tmpdir(), 'veyra-class-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const put = (name, data) => writeFileSync(join(dir, name), data)
  put('lesson.vey', source)
  function run(...args) {
    const value = spawnSync(process.execPath, [cli, ...args], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 10000,
    })
    assert.ifError(value.error)
    return value
  }
  function json(...args) {
    const result = run(...args, '--json')
    assert.equal(result.status, 0, result.stderr)
    return JSON.parse(result.stdout)
  }
  function problem(...args) {
    const result = run(...args, '--json')
    assert.equal(result.status, 1)
    assert.equal(result.stdout, '')
    const data = JSON.parse(result.stderr)
    assert.equal(data.ok, false)
    assert.equal(data.file, 'lesson.vey')
    return data
  }
  return { run, json, problem, put }
}

test('the first run distinguishes function names, arguments, defaults and absent tests', t => {
  const { run, json, problem } = classroom(t)
  assert.deepEqual(json('run', 'lesson.vey'), { ok: true, result: 385 })
  assert.equal(run('run', 'lesson.vey', 'main', '8').stdout, '204\n')
  const missing = problem('run', 'lesson.vey', '8')
  assert.equal(missing.entry, '8')
  assert.match(missing.hint, /main 8/)
  assert.match(run('run', 'lesson.vey', '8').stderr, /main 8/)
  assert.match(problem('run', 'lesson.vey', 'mian').hint, /main, add/)
  assert.match(problem('run', 'lesson.vey', 'main', 'eight').hint, /main\(n: int = 10\)/)
  assert.match(problem('run', 'lesson.vey', 'add', '1').hint, /add\(a: int, b: int\)/)
  assert.match(problem('test', 'lesson.vey').hint, /veyra check/)
  assert.ok(json('check', 'lesson.vey').ok)
  assert.match(classroom(t, 'fn local(){}').problem('run', 'lesson.vey').hint, /pub fn main/)
})

test('run gives a route to the exact debug fault even when two different failures have zero work left', t => {
  const { run, problem } = classroom(t)
  for (const [name, n, budget, code] of [
    ['main', '8', '3', 'V3004'],
    ['fail', '0', '1', 'V3003'],
  ]) {
    const args = ['lesson.vey', name, n, '--budget', budget]
    const stopped = problem('run', ...args)
    assert.equal(stopped.entry, name)
    assert.equal(stopped.remainingBudget, 0)
    assert.match(stopped.hint, /veyra debug/)
    assert.equal(stopped.code, code)
    assert.doesNotMatch(stopped.error, /unreachable/i)
    if (code === 'V3003') assert.doesNotMatch(stopped.error, /budget/i)
    if (code === 'V3004') assert.match(stopped.error, /budget/i)
    const debug = run('debug', ...args, '--json')
    assert.equal(debug.status, 1)
    assert.equal(JSON.parse(debug.stdout).code, code)
  }
  const ordinary = problem('run', 'lesson.vey', 'fail', '0', '--budget', '10')
  assert.equal(ordinary.remainingBudget, 9)
  assert.doesNotMatch(ordinary.hint, /no work units/i)
})

test('inspect reads descriptors without starting a program or requesting its imports', t => {
  const { put, json } = classroom(t)
  const source = compile(lesson)
  put('saved.wasm', source.bytes)
  assert.deepEqual(json('inspect', 'saved.wasm'), json('inspect', 'lesson.vey'))
  // A tiny WebAssembly module re-exports a host function named api.read.
  // Inspection only needs its signatures. No host implementation is supplied.
  const module = Uint8Array.of(
    0,
    97,
    115,
    109,
    1,
    0,
    0,
    0,
    1,
    4,
    1,
    96,
    0,
    0,
    2,
    12,
    1,
    3,
    97,
    112,
    105,
    4,
    114,
    101,
    97,
    100,
    0,
    0,
    7,
    8,
    1,
    4,
    114,
    101,
    97,
    100,
    0,
    0,
  )
  assert.ok(WebAssembly.validate(module))
  put('api.wasm', module)
  assert.deepEqual(json('inspect', 'api.wasm'), [{ name: 'read', kind: 'function' }])
})

test('a stripped Wasm file cannot silently replace missing arguments with zero or NaN', t => {
  const source = `pub fn main(units:int=3)->int=14*units
pub fn discount(amount:double, rate:double=0.1f64)->double=amount*(1.0-rate)
pub fn ready()->bool=true`
  const { run, json, put } = classroom(t, source)
  put('raw.wasm', compile(source, { metadata: false }).bytes)
  put('full.wasm', compile(source).bytes)
  json('build', 'lesson.vey', '--fast', '--strip', '-o', 'quick-raw.wasm')
  json('build', 'lesson.vey', '--fast', '-o', 'quick-full.wasm')
  for (const file of ['raw.wasm', 'quick-raw.wasm']) {
    const result = run('run', file, '--json')
    assert.equal(result.status, 1)
    assert.equal(result.stdout, '')
    const report = JSON.parse(result.stderr)
    assert.equal(report.file, file)
    assert.equal(report.entry, 'main')
    assert.equal(report.expectedArguments, 1)
    assert.equal(report.receivedArguments, 0)
    assert.equal(report.ok, false)
    assert.match(report.error, /1 argument.*received 0/i)
    assert.match(report.hint, /main 4/)
    assert.match(report.hint, /veyrac.*--metadata/)
    assert.match(report.hint, /--strip/)
    assert.match(run('run', file).stderr, /main 4/)
    const partial = run('run', file, 'discount', '10', '--json')
    assert.equal(partial.status, 1)
    assert.match(JSON.parse(partial.stderr).error, /2 arguments.*received 1/i)
    assert.equal(json('run', file, 'main', '4').result, 56)
    assert.equal(json('run', file, 'discount', '10', '0.5').result, 5)
    assert.equal(json('run', file, 'ready').result, 1)
    for (const [entry, args, expected] of [
      ['ready', ['1'], 0],
      ['main', ['2', '4'], 1],
    ]) {
      const extra = run('run', file, entry, ...args, '--json')
      assert.equal(extra.status, 1)
      const issue = JSON.parse(extra.stderr)
      assert.equal(issue.expectedArguments, expected)
      assert.equal(issue.receivedArguments, args.length)
      assert.match(issue.hint, /Remove the extra/)
    }
  }
  for (const file of ['lesson.vey', 'full.wasm', 'quick-full.wasm']) {
    assert.equal(json('run', file).result, 42)
    assert.equal(json('run', file, 'discount', '10').result, 9)
    assert.equal(json('run', file, 'ready').result, true)
  }
})
