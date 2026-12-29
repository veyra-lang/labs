import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { createCompiler, CompilerDiagnostic } from '../compiler/browser.mjs'
import { instantiate, RuntimeFault } from '../src/index.mjs'

const compilerBytes = read(new URL('../compiler/veyrac.wasm', import.meta.url))
const compiler = createCompiler(compilerBytes)
const load = (source, options) => instantiate(compiler.compile(source, options).bytes)
const trace = (source, options = {}) => load(source, { record: true, ...options })
const example = name => read(new URL('../examples/' + name + '.vey', import.meta.url), 'utf8')

function expectFault(vm, name, args, code) {
  let found
  assert.throws(
    () => vm.call(name, ...args),
    error => {
      assert.ok(error instanceof RuntimeFault, String(error))
      assert.equal(error.code, code)
      found = error
      return true
    },
  )
  return found
}

function record(vm, name, ...args) {
  const events = []
  vm.inspector.observe({
    accept: () => true,
    frame(id, step, locals) {
      events.push({ ...vm.manifest.debug.sites[id], step, locals })
    },
  })
  vm.call(name, ...args)
  return events
}

test('standalone debug, frame capture and uninstrumented calls can share one compiler', () => {
  const text = 'pub fn f(x: real) -> real = sin(x) + 1.0'
  const original = compiler.compile(text).bytes
  for (const [mode, callbacks] of [
    [{ debug: true }, ['step', 'value', 'trap']],
    [{ record: true }, ['step', 'value', 'trap', 'frame']],
  ]) {
    const { bytes } = compiler.compile(text, mode)
    const imports = WebAssembly.Module.imports(new WebAssembly.Module(bytes))
    assert.deepEqual(
      imports.filter(x => x.module === 'debug').map(x => x.name),
      callbacks,
    )
    assert.equal(imports.find(x => x.module === 'math').name, 'sin')
    const vm = instantiate(bytes)
    assert.deepEqual(compiler.inspect(text, mode), vm.manifest)
    assert.deepEqual(vm.manifest.optimizations, [])
    vm.inspector.watch({ step: 1 })
    assert.deepEqual(expectFault(vm, 'f', [1.25], 'V0000').locals, { x: 1.25 })
    vm.inspector.watch()
    assert.equal(vm.call('f', 0), 1)
    assert.throws(() => compiler.compile(text + '?', mode), CompilerDiagnostic)
    assert.deepEqual(compiler.compile(text).bytes, original)
  }
  for (const options of [{ record: true, metadata: false }, { debug: 1 }, { record: 'yes' }])
    assert.throws(() => compiler.compile(text, options), TypeError)
  assert.throws(() => compiler.emitC(text, { record: true }), TypeError)
  assert.throws(() => compiler.emitLibrary(text, { debug: true }), TypeError)
  assert.throws(() => compiler.inspect(text, { debug: true, native: true }), TypeError)
  assert.deepEqual(
    WebAssembly.Module.imports(
      new WebAssembly.Module(compiler.compile('pub fn zero()->int=0').bytes),
    ),
    [],
  )
})

test('breakpoints use lexical scope, typed variables and the original file coordinates', () => {
  const helper = 'fn αβγδεζηθι(x:int)->int=x+1\r\n'
  const main = [
    'pub fn main(n:int)->int{',
    '  var sum=0',
    '  for i in 0..n {',
    '    let local=αβγδεζηθι(i)',
    '    sum+=local',
    '  }',
    '  return sum',
    '}',
  ].join('\r\n')
  const source = helper + '\n;\n' + main
  const units = [
    { name: 'a"\\ζικλμν.vey', start: 0 },
    { name: 'b.vey', start: Buffer.byteLength(helper) + 3 },
  ]
  const vm = trace(source, { units })
  assert.deepEqual(
    vm.manifest.debug.files,
    units.map(u => u.name),
  )
  vm.inspector.watch({ file: 'b.vey', line: 4, skip: 4, trace: 3 })
  const event = expectFault(vm, 'main', [4], 'V0000')
  assert.equal(event.line, 4)
  assert.equal(event.column, 5)
  assert.equal(event.excerpt, '    let local=αβγδεζηθι(i)')
  assert.deepEqual(event.locals, { n: 4, sum: 1, i: 1 })
  assert.equal(vm.inspector.history().length, 3)
  vm.inspector.watch({ coverage: true })
  assert.equal(vm.call('main', 4), 10)
  assert.equal(vm.inspector.coverage().find(x => x.fn === 'αβγδεζηθι').hits, 4)
  vm.inspector.watch({ file: 'b.vey', line: 7 })
  assert.deepEqual(expectFault(vm, 'main', [4], 'V0000').locals, { n: 4, sum: 10 })
  const shadow = trace('pub fn main(x:int){if x>0 {let x=true let y=2.5f64 let z=0.25 assert !x}}')
  assert.deepEqual(expectFault(shadow, 'main', [4], 'V3003').locals, { x: true, y: 2.5, z: 0.25 })
  const bad = source.replace('sum+=local', 'sum+=missing')
  assert.throws(
    () => trace(bad, { units }),
    error => error.file === 'b.vey' && error.line === 5 && error.column === 10,
  )
  const long = 'pub fn main() { assert false } // ' + '🐈'.repeat(240)
  const excerpt = expectFault(trace(long), 'main', [], 'V3003').excerpt
  assert.ok(excerpt.length <= 320 && long.startsWith(excerpt) && !excerpt.includes('\ufffd'))
})

test('debug assertions and integer arithmetic evaluate side effects exactly once', () => {
  const code = `state calls=0
fn next()->int{calls+=1 return calls}
test "one evaluation" {
    let a=next()
    if a==1 {
        let local=next()
        assert next()+local == 9
    }
}`
  const vm = trace(code, { tests: true, file: 'story.vey' })
  const f = expectFault(vm, '$test0', [], 'V3003')
  assert.deepEqual(f.locals, { a: 1, local: 2 })
  assert.deepEqual(
    [f.actual, f.expected, f.line, f.file, vm.exports.calls.value],
    [5, 9, 7, 'story.vey', 3],
  )
  const m = trace(`state calls=0
 fn operand(n:int)->int{calls+=1 return n}
 pub fn div(a:int,b:int)->int=operand(a)/operand(b)
 pub fn update(a:int,b:int)->int{var x=a x%=operand(b) return x}`)
  for (const [a, b] of [
    [4, 0],
    [-2147483648, -1],
  ]) {
    const f = expectFault(m, 'div', [a, b], 'V3002')
    assert.deepEqual([f.left, f.right, f.operator], [a, b, '/'])
  }
  assert.equal(m.exports.calls.value, 4)
  const g = expectFault(m, 'update', [10, 0], 'V3002')
  assert.deepEqual([g.left, g.right, g.operator], [10, 0, '%'])
  assert.equal(m.call('update', -2147483648, -1), 0)
  assert.equal(m.exports.calls.value, 6)
})

test('compiler reports actual indices, capacities, stream bounds, decimal errors and fuel', () => {
  const vm = trace(
    `tensor t[2,3]
 field s[2]{x:real}
 mask flags[7]
 list items:int[2]
 text word[3]
 rng r=42
 big sum[4]=100n
 pub fn axis(n:int)->real=t[0,n]
 pub fn row(n:int)->real=s[n].x
 pub fn bit(n:int)->bool=flags[n]
 pub fn take(n:int)->int{items.push(42) return items[n]}
 pub fn clear(){items.clear()}
 pub fn pop()->int=items.pop()
 pub fn overflow(){word.set("abcd")}
 pub fn roll(n:int)->int=r.roll(n)
 pub fn span(l:int,h:int)->int=r.int(l,h)
 pub fn exact(x:int){sum*=x}
 pub fn spin(){while true{}}
 `,
    { fuel: 10000 },
  )
  for (const [name, index, buffer, size] of [
    ['axis', -1, 't axis 1', 3],
    ['row', 2, 's.x', 2],
    ['bit', 7, 'flags', 7],
  ]) {
    const f = expectFault(vm, name, [index], 'V3001')
    assert.deepEqual([f.buffer, f.index, f.length], [buffer, index, size])
  }
  let f = expectFault(vm, 'take', [1], 'V3005')
  assert.deepEqual([f.collection, f.index, f.length, f.locals.n], ['items', 1, 1, 1])
  vm.call('clear')
  assert.equal(expectFault(vm, 'pop', [], 'V3005').operation, 'pop')
  f = expectFault(vm, 'overflow', [], 'V3005')
  assert.deepEqual([f.collection, f.capacity, f.operation], ['word', 3, 'set'])
  f = expectFault(vm, 'span', [3, 1], 'V3006')
  assert.deepEqual([f.stream, f.operation, f.actual, f.expected], ['r', 'int', 3, 1])
  assert.equal(expectFault(vm, 'roll', [0], 'V3006').operation, 'roll')
  assert.equal(vm.exports.r.value, 42)
  f = expectFault(vm, 'exact', [1000], 'V3007')
  assert.deepEqual([f.big, f.precision, f.operation, f.locals.x], ['sum', 4, 'mul', 1000])
  expectFault(vm, 'spin', [], 'V3004')
  assert.equal(vm.exports.$fuel.value, 0)
})

test('samples, generated network and packet effects, and pointwise WGSL remain observable', () => {
  const sample = trace('test "limit" for a in samples(20){assert a<2147483647}', { tests: true })
  const stopped = expectFault(sample, '$test0', [], 'V3003')
  assert.deepEqual([stopped.locals.$sample, stopped.locals.a, stopped.trial], [3, 2147483647, 3])
  const gate = trace(example('xor'))
  const events = record(gate, 'main').filter(x => x.generated && x.fn.endsWith('_train'))
  assert.equal(events.length, 6400)
  assert.ok(events[0].locals.loss > events.at(-1).locals.loss)
  const packets = record(trace(example('packet')), 'main')
  assert.deepEqual(
    packets.filter(x => x.generated).map(x => x.fn),
    ['Move_pack', 'Move_unpack'],
  )
  const kernel = trace('field a[4]{x:real} kernel fn f(){each p in a{p.x+=1.0}}')
  assert.match(kernel.manifest.compute[0].wgsl, /@compute/)
  const frames = record(kernel, 'f')
  assert.deepEqual(
    frames.slice(1).map(x => x.locals['p.index']),
    [0, 1, 2, 3],
  )
  assert.deepEqual([...kernel.arrays['a.x']], [1, 1, 1, 1])
})

test('invalid file tables and compiler capacity failures do not contaminate the next compilation', () => {
  const src = 'pub fn main()->int=3'
  const good = compiler.compile(src, { record: true }).bytes
  for (const units of [
    [],
    [{ name: 'bad', start: 1 }],
    [
      { name: 'x', start: 0 },
      { name: 'y', start: 0 },
    ],
    [{ name: 'x'.repeat(65537), start: 0 }],
  ]) {
    assert.throws(() => compiler.compile(src, { record: true, units }))
    assert.deepEqual(compiler.compile(src, { record: true }).bytes, good)
  }
  assert.throws(
    () =>
      compiler.compile(
        'pub fn f(){let ' + 'x'.repeat(100000) + '=1 ' + 'assert true '.repeat(130) + '}',
        { record: true },
      ),
    { code: 'V8002' },
  )
  assert.deepEqual(compiler.compile(src, { record: true }).bytes, good)
  assert.equal(load(src).call('main'), 3)
})
