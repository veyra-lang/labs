import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { createCompiler } from '../compiler/browser.mjs'
import { analyze, compile, instantiate, load, RuntimeFault } from '../src/index.mjs'
import { projectInfo } from '../src/language-service.mjs'
import { compileC } from '../src/native.mjs'

const compiler = createCompiler(read(new URL('../compiler/veyrac.wasm', import.meta.url)))
const encode = text => new TextEncoder().encode(text)
const files = [
  { name: 'first.vey', source: 'fn γδε(n:int)->int=n*2\r' },
  { name: 'πρτυφ.vey', source: '\ufeff// Αβγδε 🌍\r\npub fn f(𐐀αβγ:int)->int = /*🌿*/ 𐐀βαγ' },
]
const start = encode(files[0].source).length + 3
const units = files.map(({ name }, i) => ({ name, start: i ? start : 0 }))
const combined = files.map(file => file.source).join('\n;\n')

test('a single compiler distinguishes status codes from diagnostics and counts UTF-16 spans', () => {
  const { name, source } = files[1]
  const word = '𐐀βαγ'
  const column = source.split('\n')[1].indexOf(word) + 1
  const offset = encode(source.slice(0, source.indexOf(word))).length
  const where = {
    file: name,
    line: 2,
    column,
    offset,
    length: word.length,
    message: 'Unknown name ' + word + '.',
    hint: 'Did you mean 𐐀αβγ?',
  }
  for (const options of [{ metadata: true }, { debug: true }, { record: true }]) {
    assert.throws(() => compiler.compile(combined, { ...options, units }), {
      code: 'V8006',
      sourceCode: 'V2102',
      ...where,
    })
    assert.throws(() => compile(files, options), { code: 'V2102', ...where })
  }
  assert.throws(() => compileC(files, { library: true }), { code: 'V8006', ...where })
  const issue = projectInfo(files).get(name).diagnostics[0]
  assert.equal(issue.code, 'V2102')
  assert.deepEqual(issue.range, {
    start: { line: 1, character: column - 1 },
    end: { line: 1, character: column - 1 + word.length },
  })
  assert.match(issue.message, /Did you mean 𐐀αβγ/)
})

test('suggestions respect scope, named arguments and recovery on the same instance', () => {
  const good = 'pub fn f()->int=4'
  const before = compiler.compile(good).bytes
  assert.throws(() => compiler.compile('pub fn f()->int=γδεε(3) fn γδε(n:int)->int=2*n'), {
    hint: 'Did you mean γδε?',
  })
  assert.throws(() => compiler.compile('fn f(amount:int){} fn g(){ f(amout:1) }'), {
    code: 'V8009',
    hint: 'Did you mean amount?',
  })
  assert.throws(
    () => compiler.compile('fn f(){let privateName=0} pub fn g()->int=privatName'),
    e => e.code === 'V8006' && e.hint === undefined,
  )
  assert.throws(
    () => compiler.compile('list q:int[1] fn f(){q.push()}'),
    e => e.code === 'V8009' && e.length === 4 && e.column === 24 && !e.hint,
  )
  assert.throws(() => compiler.compile('pub fn g()->int=🧶'), { code: 'V8003', length: 2 })
  assert.deepEqual(compiler.compile(good).bytes, before)
})

const mixed = [
  {
    name: 'αβγδε.vey',
    source: 'list αβγδεζη:int[1]\r\nbig ικλμ[1]=9n rng dice=1\r\ntext πρστυφχψω[2]\r',
  },
  {
    name: 'κλμνξο.vey',
    source: [
      'fn κλμνξοπ(n:int){ /* 🌳 */ αβγδεζη.push(n) }',
      'fn roll(n:int)->int=dice.roll(n)',
      'fn digit(){ικλμ+=1}',
      'fn label(){ /* 🌳 */ "πρστυφ" |> πρστυφχψω.set() }',
      'pub fn top(n:int){',
      '    if n==0{ κλμνξοπ(1) }',
      '    if n==1{ κλμνξοπ(roll(0)) }',
      '    if n==2{ digit() }',
      '    if n==3{ label() }',
      '    if n==4{ assert false }',
      '}',
    ].join('\r\n'),
  },
]

test('nested release traps identify the failing operation and the real function, never the outer call', () => {
  const lines = mixed[1].source.split('\n')
  for (const options of [{}, { optimize: false }, { debug: true }, { record: true }]) {
    const artifact = compile(mixed, options)
    const vm = instantiate(artifact.bytes)
    assert.deepEqual(analyze(mixed, options).manifest, vm.manifest)
    if (!options.debug && !options.record) {
      assert.deepEqual(WebAssembly.Module.imports(vm.module), [])
      assert.equal(vm.manifest.debug, undefined)
      assert.ok(!new TextDecoder().decode(artifact.bytes).includes('🌳'))
    }
    vm.call('top', 0)
    for (const [i, code, fn, word, operation] of [
      [0, 'V3005', 'κλμνξοπ', 'αβγδεζη', 'push'],
      [1, 'V3006', 'roll', 'dice', 'roll'],
      [2, 'V3007', 'digit', 'ικλμ', 'add'],
      [3, 'V3005', 'label', 'πρστυφχψω', 'set'],
    ]) {
      assert.throws(() => vm.call('top', i), {
        code,
        fn,
        file: mixed[1].name,
        line: i + 1,
        column: lines[i].indexOf(word) + 1,
        operation,
      })
      for (const key of ['$collectionFault', '$bigFault', '$randomFault'])
        if (vm.exports[key]) assert.equal(vm.exports[key].value, 0)
    }
    assert.throws(
      () => vm.call('top', 4),
      e =>
        vm.inspector
          ? e.code === 'V3003'
          : e instanceof WebAssembly.RuntimeError && !(e instanceof RuntimeFault),
    )
    assert.equal(vm.exports.dice.value, 1)
  }
  const stripped = compile(mixed, { metadata: false })
  const raw = instantiate(stripped.bytes)
  assert.equal(raw.manifest, null)
  assert.equal(stripped.manifest.faults, undefined)
  for (const { name } of stripped.manifest.globals)
    assert.ok(Object.hasOwn(raw.exports, name), 'Missing stripped export ' + name)
  const detached = compiler.compileDetached(mixed.map(v => v.source).join('\n;\n'))
  assert.deepEqual(detached.bytes, stripped.bytes)
  assert.deepEqual(detached.manifest, stripped.manifest)
  assert.throws(() => compiler.copyManifest(), /immediately/)
  for (const key of ['$collectionFault', '$bigFault', '$randomFault'])
    assert.equal(raw.exports[key], undefined)
})

test('fuel traps inside a checked helper never claim an invalid operation', () => {
  const source = 'list jobs:int[1] big b[4] pub fn put(){jobs.push(1)} pub fn add(){b+=1}'
  const vm = load(source, { fuel: 1 })
  for (const fn of ['put', 'add']) {
    vm.exports.$fuel.value = 1
    assert.throws(
      () => vm.call(fn),
      e => e instanceof WebAssembly.RuntimeError && !(e instanceof RuntimeFault),
    )
    assert.equal(vm.exports.$fuel.value, 0)
  }
  vm.exports.$fuel.value = 10000
  vm.call('add')
  vm.call('put')
  assert.throws(() => vm.call('put'), { code: 'V3005', operation: 'push' })
})

test('release test discovery uses file-local lines without enabling debugger imports', () => {
  const sources = [
    { name: 'a.vey', source: 'test "one" {assert true}\r' },
    { name: 'b.vey', source: '// 🌳\r\ntest "two" {assert true}' },
  ]
  const artifact = compile(sources, { tests: true })
  const vm = instantiate(artifact.bytes)
  assert.deepEqual(WebAssembly.Module.imports(vm.module), [])
  assert.deepEqual(
    vm.manifest.tests.map(t => [t.file, t.line]),
    [
      ['a.vey', 1],
      ['b.vey', 2],
    ],
  )
})

test('file-local transport preserves the right excerpt, including late Unicode errors', () => {
  const marker = '🪐'.repeat(170)
  const bad = 'pub fn f(ιζηθ:int)->int=/* ' + marker + ' */ ιζθη'
  const project = [
    { name: 'same.vey', source: '// earlier\r' },
    { name: 'same.vey', source: bad },
  ]
  for (const options of [{}, { record: true }, { metadata: false }]) {
    assert.throws(() => compile(project, options), {
      file: 'same.vey',
      excerpt: bad,
      line: 1,
      column: bad.indexOf('ιζθη') + 1,
      offset: encode(bad.slice(0, bad.indexOf('ιζθη'))).length,
      length: 4,
      hint: 'Did you mean ιζηθ?',
    })
  }
  assert.throws(
    () =>
      compile([
        { name: 'first', source: '// preceding\r' },
        { name: 'bad', source: 'pub fn out(){ /*\ud800*/ }' },
      ]),
    {
      file: 'bad',
      line: 1,
      column: 17,
      code: 'V8001',
    },
  )
})

test('the editor and compiler use the same source diagnostic before navigation indexing', () => {
  const source = 'tensor data[3] fn f(data:int){}'
  let issue
  assert.throws(
    () => analyze(source),
    error => {
      issue = error
      return error.code === 'V8005' && error.message.includes('shadows')
    },
  )
  const info = projectInfo([{ name: 'one.vey', source }]).get('one.vey')
  assert.equal(info.diagnostics.length, 1)
  assert.equal(info.diagnostics[0].code, issue.code)
  assert.equal(info.diagnostics[0].message, issue.message)
  assert.equal(info.diagnostics[0].range.start.character, source.lastIndexOf('data'))
})

test('an unrelated assertion, failed compile and subsequent clean build never reuse a fault site', () => {
  const clean = 'pub fn main()->int=7'
  const before = compiler.compile(clean, { metadata: true }).bytes
  const artifact = compiler.compile(
    'list q:int[1] pub fn boom()->int=q.pop() pub fn bad(){assert false}',
    { metadata: true },
  )
  const vm = instantiate(artifact.bytes)
  assert.throws(() => vm.call('boom'), { code: 'V3005', operation: 'pop' })
  assert.throws(
    () => vm.call('bad'),
    e => e instanceof WebAssembly.RuntimeError && !(e instanceof RuntimeFault),
  )
  assert.throws(() => compiler.compile('pub fn x()->int = missing', { metadata: true }), {
    code: 'V8006',
  })
  assert.deepEqual(compiler.compile(clean, { metadata: true }).bytes, before)
})
