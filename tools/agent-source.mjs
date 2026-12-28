// Check the public compiler path with no parser, emitter or JS front end.
// The selection algorithm now ships inside compiler/veyrac.wasm.
import { readFileSync as read } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { createCompiler } from '@veyra-lang/veyra/compiler'
import { focus, patchFunction } from '@veyra-lang/veyra/context'

const file = new URL('../compiler/veyrac.wasm', import.meta.url)
const module = new WebAssembly.Module(read(file))
const names = WebAssembly.Module.exports(module).map(({ name }) => name)
for (const name of ['agentSet', 'agentFile', 'agentHash', 'agentInfo', 'agentPlan']) {
  assert.ok(names.includes(name), 'Rebuild compiler/veyrac.wasm. Missing ' + name)
}
const compiler = createCompiler(module)
const target = 'bill'
const units = [
  { name: 'fees.vey', source: 'const FEE=5' },
  {
    name: 'orders.vey',
    source: 'pub fn bill(n:int)->int=n*FEE\ntest "unit" {assert bill(1)==5}\n',
  },
]
const source = units.at(-1).source
const options = { file: units.at(-1).name, target, dependencies: units.slice(0, -1), compiler }
const context = await focus(source, { ...options, module: true })
assert.equal(context.ok, true, JSON.stringify(context))
assert.equal(context.kind, 'tested')
const digest = createHash('sha256').update('veyra.focus.1\0' + target + '\0')
for (const unit of units) {
  const length = Buffer.alloc(4)
  length.writeUInt32LE(Buffer.byteLength(unit.source))
  digest.update(unit.name + '\0').update(length)
}
digest.update('\0').update(units.map(u => u.source).join('\n;\n'))
assert.equal(context.revision, digest.digest('hex'))
const checked = await patchFunction(source, {
  ...options,
  revision: context.revision,
  replacement: '= max(0,n)*FEE',
  tests: 'test "credit" {assert bill(-1)==0}',
})
assert.ok(checked.ok, JSON.stringify(checked))
assert.equal(checked.checks.original, 1)
assert.equal(checked.checks.distinguished, 1)
console.log('Direct Veyra context, revision, original and distinguishing tests passed')
