// An independent baseline for stateful numerical programs. Keep the two
// manifests separate: a recorded optimization is meaningful only on the
// backend that actually emitted it. No test can substitute reference bytes
// for the production module or silently skip a trap.
import assert from 'node:assert/strict'
import { load } from '../../src/index.mjs'
import { load as loadReference } from './index.mjs'

function invoke(vm, method, args) {
  try {
    return { value: vm.call(method, ...args) }
  } catch (error) {
    if (error instanceof WebAssembly.RuntimeError || /^V3\d{3}$/.test(error.code)) return { error }
    throw error
  }
}

export function pair(source, options = {}) {
  const current = load(source, options)
  const reference = loadReference(source, options)
  const arrays = Object.keys(current.arrays).sort()
  const globals = vm => vm.manifest.globals.map(g => g.name).sort()
  const names = globals(current)
  assert.deepEqual(arrays, Object.keys(reference.arrays).sort())
  assert.deepEqual(names, globals(reference))
  for (const key of arrays) {
    const a = current.arrays[key],
      b = reference.arrays[key]
    assert.equal(a.constructor, b.constructor, key)
    assert.equal(a.byteOffset, b.byteOffset, key)
    assert.equal(a.byteLength, b.byteLength, key)
  }
  const bytes = vm => Buffer.from(vm.exports.memory.buffer)
  function compare(method, ...args) {
    // Tests fill the inputs of current, including NaN bit patterns and
    // negative zero. Copy the exact initial bytes to the second instance.
    if (current.exports.memory) {
      const input = bytes(current),
        copy = bytes(reference)
      assert.equal(input.length, copy.length)
      input.copy(copy)
    }
    for (const key of names) reference.exports[key].value = current.exports[key].value
    const a = invoke(current, method, args),
      b = invoke(reference, method, args)
    assert.equal(Boolean(a.error), Boolean(b.error), method + ' trap')
    assert.equal(a.error?.code, b.error?.code, method + ' code')
    assert.equal(a.value, b.value, method + ' result')
    if (current.exports.memory)
      assert.deepEqual(bytes(current), bytes(reference), method + ' memory')
    for (const key of names)
      assert.equal(current.exports[key].value, reference.exports[key].value, method + ' ' + key)
    if (a.error) throw a.error
    return a.value
  }
  return { current, reference, compare }
}
