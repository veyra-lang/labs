// Compare values that a scalar result alone would miss, in particular
// scratch variables set under a mask and cells rewritten in place.
import test from 'node:test'
import assert from 'node:assert/strict'
import { load } from '../src/index.mjs'
import { pair } from './reference/pair.mjs'

const seen = vm => vm.manifest.optimizations.some(t => t.kind === 'i32x4-prefix')
const inputs = [0, -1, 1, -2147483648, 2147483647, 3, 200, 9, -2147483647, 0x55555555, 37]
const zeros = new Int32Array(128)
const source = (lines, range = '0..128') => `buffer speeds: int[128]
buffer work: int[128]
buffer out: int[128]
state clock = 0
state last = 0
pub fn run(start: int) -> int {
    var running = start
    var sum = start
    var lastStep = -100
    for i in ${range} {
        ${lines}
    }
    clock = running
    last = lastStep
    return sum
}`

function compare(program, admit = true, current = admit) {
  const ref = load(program, { optimize: false })
  const { current: fast, reference, compare: check } = pair(program)
  const scalar = load(program, { simd: false })
  if (admit !== null) assert.equal(seen(reference), admit, program)
  if (current !== null) assert.equal(seen(fast), current, program)
  assert(!seen(ref) && !seen(scalar))
  for (let n = 0; n < 150; n++) {
    const start = inputs[n % inputs.length]
    for (const vm of [ref, fast, scalar]) {
      const { work, speeds, out } = vm.arrays
      out.set(zeros)
      for (let j = 0; j < work.length; j++) {
        speeds[j] = Math.imul(n + j, 0x2101b7a3) ^ (n * 87 + j)
        work[j] = n <= 128 ? Number(j === n) : inputs[(j * 31 + n * 17) % inputs.length]
      }
    }
    const value = ref.call('run', start)
    for (const vm of [fast, scalar]) {
      assert.equal(vm === fast ? check('run', start) : vm.call('run', start), value)
      assert.equal(vm.exports.clock.value, ref.exports.clock.value)
      assert.equal(vm.exports.last.value, ref.exports.last.value)
      assert.deepEqual(vm.arrays.work, ref.arrays.work)
      assert.deepEqual(vm.arrays.speeds, ref.arrays.speeds)
      assert.deepEqual(vm.arrays.out, ref.arrays.out)
    }
  }
}

test('integer scans keep the last active lane and propagate conditional state across groups', () => {
  compare(
    source(`if work[i] > 0 {
    lastStep = min(9, work[i])
    running += lastStep
    work[i] -= lastStep
    if work[i] == 0 { sum += running }
  }`),
  )
  compare(
    source(
      `if work[i] != 0 {
    running -= speeds[i]
    if speeds[i] >= 0 {
        lastStep = running
        work[i] = lastStep + 50
    }
  } else {
    out[i] = -1
  }
  sum += running
  out[i] += work[i]`,
      '4..124',
    ),
    true,
    false, // Two distinct conditional stores still use the checked loop.
  )
})

test('crossing a moving window boundary never reads before the first element', () => {
  for (const body of [
    `running += speeds[i]
    if i >= 32 { running -= speeds[i - 32] }
    sum += running >> 5`,
    `running -= speeds[i]
    if i < 16 { running += 1 } else { running += speeds[i - 16] }
    work[i] = running
    sum += work[i]`,
    `running = (running + speeds[i]) & 255
    sum += running`,
  ])
    compare(source(body))
  compare(
    source(`running += (speeds[i] + work[i])
    work[i] = running
    sum -= running
    out[i] = sum`),
    true,
    false, // A second running sum cannot share the same prefix register.
  )
})

test('unsafe recurrence, overlapping writes and hidden loads retain the scalar path', () => {
  for (const lines of [
    'running += speeds[i] if work[i] == 1 { running = 9 } sum += running',
    'running += work[i] work[i - 1] = running sum += running',
    'running += work[i - 1] work[i] = running sum += running',
    'running += work[i] sum += running running += 1',
    'sum -= running running += speeds[i] out[i] = running',
    'running += speeds[i] if work[i] > 0 { lastStep = running } sum += lastStep',
    'running += speeds[i] if work[i] == 0 { continue } sum += running',
    'running += speeds[i] if i > 5 { break } sum += running',
    'running += abs(running) sum += running',
  ])
    compare(source(lines, '4..124'), false)
  const bad = source('running += speeds[i] if i >= 16 { running -= speeds[i - 17] } sum += running')
  for (const options of [{}, { optimize: false }, { optimize: 'size' }]) {
    const vm = load(bad, options)
    assert(!seen(vm))
    assert.throws(() => vm.call('run', 0))
  }
})

test('the source budget, debug steps and scalar targets stay intact', () => {
  const text = source('running += speeds[i] sum += running')
  const active = pair(text)
  assert(seen(active.current) && seen(active.reference))
  for (const mode of [
    { fuel: true },
    { simd: false },
    { debug: true },
    { optimize: 'size' },
    { optimize: false },
  ]) {
    const { current, reference } = pair(text, mode)
    assert(!seen(current) && !seen(reference))
  }
})
