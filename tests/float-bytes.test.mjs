import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { readFileSync as read } from 'node:fs'
import { canonicalFloatBytes, load, Timeline } from '../src/index.mjs'

function check(bits, values) {
  const width = bits / 8
  const words = bits === 32 ? new Uint32Array(values.map(Number)) : new BigUint64Array(values)
  const view = bits === 32 ? new Float32Array(words.buffer) : new Float64Array(words.buffer)
  const before = words.slice()
  const bytes = canonicalFloatBytes(view)
  assert.notEqual(bytes.buffer, words.buffer)
  assert.deepEqual(before, words)
  const wire = new DataView(bytes.buffer)
  assert.equal(bytes.length, words.length * width)
  for (let i = 0; i < words.length; i++) {
    const actual =
      bits === 32 ? BigInt(wire.getUint32(i * 4, true)) : wire.getBigUint64(i * 8, true)
    const canonical = bits === 32 ? 0x7fc00000n : 0x7ff8000000000000n
    assert.equal(actual, Number.isNaN(view[i]) ? canonical : BigInt(words[i]))
  }
  return Buffer.from(bytes).toString('hex')
}

test('canonical float bytes preserve non-NaN bits and every source bit', () => {
  const floats = [
    0n,
    1n,
    0x7fffffn,
    0x800000n,
    0x3f800000n,
    0x7f7fffffn,
    0x7f800000n,
    0x7f800001n,
    0x7fffffffn,
  ]
  check(32, [...floats, ...floats.map(n => n | 0x80000000n)])
  const doubles = [
    0n,
    1n,
    0xfffffffffffffn,
    0x10000000000000n,
    0x3ff0000000000000n,
    0x7fefffffffffffffn,
    0x7ff0000000000000n,
    0x7ff0000000000001n,
    0x7ff0000100000000n,
    0x7fffffffffffffffn,
  ]
  for (let i = 0n; i < 52n; i++) doubles.push(0x7ff0000000000000n | (1n << i))
  check(64, [...doubles, ...doubles.map(n => n | 0x8000000000000000n)])
  assert.equal(check(32, [0x80000000n, 0x7fa00000n]), '000000800000c07f')
  assert.equal(
    check(64, [0x8000000000000000n, 0xfff0000000000001n]),
    '0000000000000080000000000000f87f',
  )
})
test('the wire encoding agrees for every recorded arithmetic NaN witness', () => {
  const report = file =>
    JSON.parse(read(new URL('../results/atlas-review/' + file + '.json', import.meta.url)))
  let count = 0
  function same(a, b, width) {
    assert.notEqual(a, b)
    const result = check(width, [a, b])
    const canonical = width === 32 ? '0000c07f' : '000000000000f87f'
    assert.equal(result, canonical + canonical)
    count++
  }
  for (const program of report('numeric').programs)
    for (const row of program.checks)
      for (const e of row.examples) {
        assert.equal(e.kind, 'nanOperand')
        same(BigInt(e.expected), BigInt(e.observed), (e.expected.length - 2) * 4)
      }
  const bits = s => BigInt('0x' + Buffer.from(s, 'hex').reverse().toString('hex'))
  for (const seed of [1579204061, 20948194])
    for (const row of report('optimizer-' + seed).differences)
      for (const e of row.examples) {
        assert.equal(e.bothNan, true)
        same(bits(e.expectedLE), bits(e.actualLE), e.actualLE.length * 4)
      }
  assert.ok(count >= 80)
})
test('explicit serialization keeps simulation and Timeline raw, including subviews', () => {
  const vm = load('buffer u: real[4] buffer v: double[4] pub fn clear() { u[1]=0.0 v[1]=0.0 }')
  const { u, v } = vm.arrays
  const bits = new Uint32Array(u.buffer, u.byteOffset, u.length)
  const wide = new BigUint64Array(v.buffer, v.byteOffset, v.length)
  bits[1] = 0xff800031
  wide[1] = 0xfff0000000000007n
  const history = new Timeline(vm, { steps: 2 })
  history.save()
  assert.equal(Buffer.from(canonicalFloatBytes(u.subarray(1, 2))).toString('hex'), '0000c07f')
  assert.equal(
    Buffer.from(canonicalFloatBytes(v.subarray(1, 2))).toString('hex'),
    '000000000000f87f',
  )
  assert.equal(bits[1], 0xff800031)
  assert.equal(wide[1], 0xfff0000000000007n)
  vm.call('clear')
  assert.equal(bits[1], 0)
  assert.equal(wide[1], 0n)
  assert.equal(history.rewind(1), 1)
  assert.equal(bits[1], 0xff800031)
  assert.equal(wide[1], 0xfff0000000000007n)
})
test('accept real typed arrays across realms, refuse unrelated and detached views', () => {
  const floats = runInNewContext('Float32Array.of(1, NaN)')
  assert.equal(Buffer.from(canonicalFloatBytes(floats)).toString('hex'), '0000803f0000c07f')
  assert.equal(canonicalFloatBytes(new Float64Array()).length, 0)
  const detached = Float32Array.of(0)
  structuredClone(detached.buffer, { transfer: [detached.buffer] })
  for (const wrong of [
    undefined,
    null,
    [],
    0,
    new Uint32Array(1),
    new DataView(new ArrayBuffer(8)),
    detached,
    { [Symbol.toStringTag]: 'Float32Array' },
  ])
    assert.throws(() => canonicalFloatBytes(wrong), TypeError)
})
