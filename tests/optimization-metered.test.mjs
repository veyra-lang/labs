import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compile, LiveModule } from '../src/index.mjs'

const program = `buffer out: int[10]
state total = 0
fn credit(i: int) -> int {
    total += 1
    return i + total
}
pub fn run(n: int) -> int {
    for i in 0..4 {
        if i == n { continue }
        out[i] = credit(i)
        if n == -1 { break }
    }
    return total
}`

test('speed preserves every debit and the reported trap, including partial writes', () => {
  for (const checked of [false, true]) {
    const options = { checked, simd: false, fuel: 32 }
    const slow = compile(program, { ...options, optimize: false })
    const fast = compile(program, { ...options, optimize: 'speed' })
    assert.ok(fast.manifest.optimizations.some(o => o.kind === 'inlined-call'))
    assert.deepEqual(fast.manifest.runtimeFaults, slow.manifest.runtimeFaults)
    assert.deepEqual(compile(program, options).bytes, slow.bytes)
    const modules = [slow, fast].map(x => new WebAssembly.Module(x.bytes))
    for (const arg of [-1, 0, 2, 4])
      for (let fuel = -1; fuel <= 11; fuel++) {
        const observations = modules.map(module => {
          const vm = new WebAssembly.Instance(module).exports
          vm.$fuel.value = fuel
          let result
          try {
            result = vm.run(arg)
          } catch (error) {
            assert.ok(error instanceof WebAssembly.RuntimeError)
            result = 'trap'
          }
          return {
            result,
            remaining: vm.$fuel.value,
            fault: vm.$runtimeFault?.value,
            total: vm.total.value,
            bytes: Buffer.from(vm.memory.buffer),
          }
        })
        assert.deepEqual(observations[0], observations[1], 'input ' + arg + ' with fuel ' + fuel)
      }
  }
})

test('live replacement keeps the metered profile and the per-call limit', () => {
  const live = new LiveModule(program, { budget: 9, simd: false, optimize: 'speed' })
  assert.equal(live.call('run', 4), 4)
  assert.equal(live.vm.exports.$fuel.value, 0)
  live.replace(program + '\n')
  assert.equal(live.call('run', 2), 7)
  assert.equal(live.vm.exports.$fuel.value, 1)
  assert.ok(live.vm.manifest.optimizations.some(o => o.kind === 'inlined-call'))
  assert.throws(() => compile(program, { optimize: 'typo' }), TypeError)
})
