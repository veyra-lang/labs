// Interrupt the actual recordings at every possible charge, including reset.
// Compare all global values and the entire memory, including unexposed padding.
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { createCompiler } from '../../labs/compiler/browser.mjs'
import { emitUnits } from '../../labs/src/units.mjs'
import { units, traces, digest } from './fixtures.mjs'

const binary = read(process.argv[2] ?? new URL('../../labs/compiler/veyrac.wasm', import.meta.url))
const cc = createCompiler(binary)
const max = 2147483647
function build(checked, optimize) {
  const opts = { metadata: true, simd: false, fuel: true, checked, optimize }
  const { bytes } = emitUnits(cc, units, opts)
  const module = new WebAssembly.Module(bytes)
  const vm = new WebAssembly.Instance(module).exports
  const info = JSON.parse(Buffer.from(WebAssembly.Module.customSections(module, 'veyra')[0]))
  const keys = Object.keys(vm).filter(k => vm[k] instanceof WebAssembly.Global)
  const globals = keys.map(k => vm[k])
  const mem = Buffer.from(vm.memory.buffer)
  return {
    bytes: bytes.length,
    hash: digest(bytes),
    info,
    keys,
    mem,
    snapshot() {
      return { globals: globals.map(g => g.value), mem: Buffer.from(mem) }
    },
    restore(image) {
      mem.set(image.mem)
      for (let i = 0; i < globals.length; i++) globals[i].value = image.globals[i]
    },
    call(fn, cmd, fuel) {
      vm.$fuel.value = fuel
      try {
        vm[fn](cmd)
      } catch (err) {
        if (!(err instanceof WebAssembly.RuntimeError) || !err.message.includes('unreachable')) throw err
        return false
      }
      return true
    },
    globals,
    fuel: vm.$fuel,
  }
}
const all = await traces()
const rows = []
for (const checked of [false, true]) {
  const a = build(checked, false)
  const b = build(checked, 'speed')
  assert.equal(build(checked, true).hash, a.hash)
  assert.notEqual(b.hash, a.hash)
  assert.deepEqual(a.keys, b.keys)
  assert.deepEqual(a.snapshot(), b.snapshot())
  const compatible = ({ optimizations, ...layout }) => layout
  assert.deepEqual(compatible(a.info), compatible(b.info))
  const initial = a.snapshot()
  const row = {
    checked, baseline: a.hash, optimized: b.hash, bytes: [a.bytes,b.bytes], traces: [],
  }
  for (const item of all) {
    a.restore(initial)
    b.restore(initial)
    const counts = { key:item.info.key, frames:0, runs:0, stops:0, maxCost:0, memoryBytes:0 }
    for (let i = -1; i < item.commands.length; i++) {
      const cmd = i < 0 ? 0 : item.commands[i]
      const fn = i < 0 ? 'playReset' : 'playStep'
      const start = a.snapshot()
      assert.ok(a.call(fn, cmd, max))
      const cost = max - a.fuel.value
      assert.ok(cost > 0 && cost < 100000)
      counts.frames++
      counts.maxCost = Math.max(counts.maxCost, cost)
      for (let trial = -2; trial <= cost + 1; trial++) {
        const budget = trial === -2 ? -2147483648 : trial
        a.restore(start)
        b.restore(start)
        const expected = budget >= cost
        if (a.call(fn, cmd, budget) !== expected || b.call(fn, cmd, budget) !== expected)
          assert.fail([checked, item.info.key, i, budget, cost, 'termination'].join(' '))
        assert.equal(a.fuel.value, budget < 0 ? budget : Math.max(0, budget-cost))
        for (let j=0;j<a.globals.length;j++) {
          if (!Object.is(a.globals[j].value,b.globals[j].value))
            assert.fail([checked,item.info.key,i,budget,a.keys[j],a.globals[j].value,b.globals[j].value].join(' '))
        }
        if (!a.mem.equals(b.mem)) assert.fail([checked,item.info.key,i,budget,'memory'].join(' '))
        counts.runs++
        counts.stops += Number(!expected)
        counts.memoryBytes += a.mem.length
      }
    }
    row.traces.push(counts)
  }
  rows.push(row)
}
console.log(JSON.stringify({ compiler:digest(binary),rows }, null, 2))
