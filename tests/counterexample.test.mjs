import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spawnSync } from 'node:child_process'
import { load } from '../src/index.mjs'
import { counterexample, sampleInput } from '../src/counterexample.mjs'
import { review, task } from '../src/review.mjs'
import { recordTrace } from '../src/trace.mjs'
const source = `pub fn cap(n: int) -> int = clamp(n, 0, 256)
test "range" for n in samples(512, seed:37) {
    let v = cap(n)
    assert v >= 0
    assert v <= 255
}`
function failure(input, i = 0) {
  const vm = load(input, { tests: true, debug: true, fuel: 100000 })
  const t = vm.manifest.tests[i]
  let error
  try {
    vm.call(t.name)
  } catch (e) {
    error = e
  }
  assert.ok(error, 'The fixture must exercise an error')
  return { error, replay: counterexample(input, t, error) }
}
test('a regression can shrink an integer boundary, replay the same assertion and pass with the implementation fixed', () => {
  const { error, replay } = failure(source)
  assert.equal(error.trial, 3)
  assert.deepEqual(replay.original, { n: 2147483647 })
  assert.deepEqual(replay.values, { n: 256 })
  assert.ok(replay.probes <= 128)
  assert.equal(replay.isolated, true)
  assert.equal(replay.reduced, true)
  assert.equal(replay.result.expected, 255)
  assert.match(replay.source, /let n: int = 256/)
  assert.doesNotMatch(replay.source, /repeat/)
  const full = source + '\n' + replay.source
  const trace = recordTrace(full, { test: replay.title })
  assert.equal(trace.ok, false)
  assert.equal(trace.fault.code, 'V3003')
  for (const settings of [{ debug: true }, { simd: false }, { simd: true }]) {
    const vm = load(full.replace('0, 256', '0, 255'), { ...settings, tests: true })
    for (const test of vm.manifest.tests) vm.call(test.name)
  }
  const request = task(source, { goal: 'Find the failing input.' })
  assert.equal(request.tests[0].replay.values.n, 256)
  const checked = review(source.replace('0, 256', '0, 255'), source.split('\n')[0])
  assert.equal(checked.phase, 'original tests')
  assert.equal(checked.checks[0].replay.values.n, 256)
})
test('the trial index follows a nested call even if no sampled input is visible there', () => {
  const input = `buffer d: int[16]
    fn readAt(i: int) -> int = d[i]
    test "read index" for a,b in samples(40) {
        if a < 0 || b < 0 { continue }
        assert readAt(b) == 0
    }
 `
  const { error, replay } = failure(input)
  assert.equal(error.fn, 'readAt')
  assert.ok(!Object.hasOwn(error.locals, '$sample'))
  assert.equal(replay.trial, 5)
  assert.deepEqual(replay.values, { a: 0, b: 16 })
  assert.match(replay.source, /repeat 1/)
  assert.equal(replay.result.index, 16)
  assert.equal(replay.result.buffer, 'd')
})
test('a failure dependent on an earlier iteration keeps the necessary prefix and seed', () => {
  const input = `state counter=0
 test "accumulator" for a in samples(128,seed:901){
    counter+=1
    assert counter<9
 }`
  const { replay } = failure(input)
  assert.equal(replay.trial, 8)
  assert.equal(replay.isolated, false)
  assert.equal(replay.reduced, false)
  assert.match(replay.source, /samples\(9, seed: 901\)/)
  assert.equal(replay.result.actual, 9)
  assert.match(replay.summary, /first 9 trials/)
})
test('edge and generated inputs are identical to the program for all 16 slots', () => {
  const names = Array.from({ length: 16 }, (_, i) => 'n' + i)
  const source = `buffer observed: int[16384]
   state row=0
   test "inputs" for ${names.join(',')} in samples(1024,seed:2147483647) {
    ${names.map((n, i) => 'observed[row+' + i + ']=' + n).join('\n')}
    row+=16
   }`
  const vm = load(source, { tests: true })
  vm.call('$test0')
  for (let row = 0; row < 1024; row++)
    for (let i = 0; i < 16; i++)
      assert.equal(sampleInput(row, 2147483647, i), vm.arrays.observed[row * 16 + i])
})
test('shrinking keeps the failure site, handles negative limits, Unicode and CRLF, and leaves original checks untouched', () => {
  const input = `pub fn cap(x: int) -> int = x
 test "prior" { assert true }
 test "unicode { }" for αβγδεζηθ in samples(20) {
    if αβγδεζηθ > -1 { continue }
    assert αβγδεζηθ != -100
    assert cap(αβγδεζηθ) > -101
 }`.replaceAll('\n', '\r\n')
  const { replay } = failure(input, 1)
  assert.equal(replay.trial, 4)
  assert.equal(replay.values.αβγδεζηθ, -101)
  assert.equal(replay.result.operator, '>')
  const files = [
    { name: 'a.vey', source: 'test "ok" { assert true }' },
    { name: 'b.vey', source: input },
  ]
  assert.equal(failure(files, 2).replay.source, replay.source)
  const legacy = load('test "infinite" for x in samples(10){while true{}}', {
    fuel: 40,
    tests: true,
    debug: true,
  })
  let e
  try {
    legacy.call('$test0')
  } catch (f) {
    e = f
  }
  assert.equal(counterexample(input, legacy.manifest.tests[0], e), undefined)
})
test('CLI retains the original failure and accepts --no-shrink for a single pass', () => {
  for (const shrink of [true, false]) {
    const result = spawnSync(
      process.execPath,
      ['src/cli.mjs', 'test', '-', '--json', ...(shrink ? [] : ['--no-shrink'])],
      { input: source, encoding: 'utf8' },
    )
    assert.equal(result.status, 1)
    const {
      records: [first],
    } = JSON.parse(result.stdout)
    assert.equal(first.trial, 3)
    assert.equal(first.locals.n, 2147483647)
    assert.equal(first.replay?.values.n, shrink ? 256 : undefined)
  }
})
