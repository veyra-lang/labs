import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, load, format } from '../src/index.mjs'
import { parseTokens, lex, parse, syntaxTokens } from '../src/parser.mjs'
import { references } from '../src/reference.mjs'
import { documentInfo } from '../src/language-service.mjs'
import { compileC } from '../src/native.mjs'

const game = read('examples/targets.vey', 'utf8')
const variants = [
  {},
  { debug: true },
  { optimize: false },
  { metadata: false },
  { optimize: 'size' },
]

test('moving an array across the function boundary changes lifetime but keeps ordinary syntax', () => {
  for (const option of variants) {
    const local = load(game, option)
    const kept = load(
      'buffer hit: bool[4]\n' + game.replace('    buffer hit: bool[4]\n', ''),
      option,
    )
    assert.deepEqual([local.call('main'), local.call('main')], [3, 3])
    assert.deepEqual([kept.call('main'), kept.call('main')], [3, 0])
    assert.equal(local.manifest.footprint.scratch, 16)
    assert.equal(kept.manifest.footprint.scratch, undefined)
    assert.equal(local.arrays.hit, undefined)
    assert.deepEqual([...kept.arrays.hit], [1, 1, 1, 0])
    local.arrays.shots[5] = 3
    kept.arrays.shots[5] = 3
    assert.deepEqual([local.call('main'), kept.call('main')], [4, 1])
  }
})
test('uninitialized local array and zero repeat compile to identical instructions', () => {
  const base = game.replace('buffer hit: bool[4]', 'scratch hit: bool[4]')
  const initialized = game.replace('buffer hit: bool[4]', 'buffer hit = [false; 4]')
  const stripped = s => compile(s, { metadata: false }).bytes
  assert.deepEqual(stripped(base), stripped(game))
  assert.deepEqual(stripped(base), stripped(initialized))
  assert.equal(compileC(base).code, compileC(game).code)
  assert.equal(compileC(base).code, compileC(initialized).code)
})
test('constant repeats use bounded code and no second block of linear memory', () => {
  const source = `pub fn main(i:int)->int {
   buffer weights = [3; 1000000]
   let old=weights[i]
   weights[i]=11
   return old
 }`
  const built = compile(source, { metadata: false, maxBytes: 4000000 })
  assert.ok(built.bytes.length < 1024)
  const vm = load(source)
  assert.equal(vm.manifest.footprint.scratch, 4000000)
  assert.equal(vm.call('main', 999999), 3)
  assert.equal(vm.call('main', 999999), 3)
  assert.throws(() => compile(source, { maxBytes: 3999999 }), { code: 'V8013' })
})
test('nonzero constants, signed zero, nested calls and errors preserve live data', () => {
  const s = `buffer marks = [10, 9]
 big amount[35] = 123456789012345678901n
 fn sub(k:int)->int {
   buffer marks=[1, 7]
   scratch tmp:int[2]
   buffer items:byte[]=[257, 2]
   buffer scale:real[2]=[-0.0,1.0]
   buffer precision=[1.5f64; 12]
   assert floatBits(scale[0]) == -2147483648
   let x = marks[1] + tmp[1] + items[0] + int(precision[11])
   marks[1] = k
   return x + items[k]
 }
 pub fn main(k:int)->int {
   buffer row=[4,5]
   buffer retained:int[row.len]=[-2,7]
   return sub(k) + row[1] + retained[1] + marks[1]
 }`
  for (const option of variants) {
    const vm = load(s, option)
    assert.throws(() => vm.call('main', 4))
    assert.equal(vm.call('main', 0), 31)
    assert.equal(vm.call('main', 1), 32)
    assert.deepEqual([...vm.arrays.marks], [10, 9])
  }
})
test('the editor understands names, hints, comments, incomplete code and repeated tokens', () => {
  const source = game.replace('buffer hit: bool[4]', 'buffer /* scope */ hit = [false; 4]')
  const tokens = lex(source, 'tasks.vey', true)
  const before = structuredClone(tokens)
  const withComments = syntaxTokens(tokens)
  assert.deepEqual(parseTokens(withComments), parse(source, 'tasks.vey'))
  assert.deepEqual(tokens, before)
  assert.strictEqual(syntaxTokens(withComments), withComments)
  assert.deepEqual(references(source), references(source, { tokens }))
  const inspect = documentInfo(source)
  assert.deepEqual(inspect.diagnostics, [])
  const position = { line: 4, character: 7 }
  assert.match(inspect.hover(position), /local array/i)
  assert.match(inspect.hover({ line: 1, character: 3 }), /persist/i)
  assert.equal(inspect.lookup({ line: 4, character: 3 }), undefined)
  assert.equal(inspect.lookup({ line: 4, character: 110 }), undefined)
  assert.equal(inspect.hover({ line: 4, character: 16 }), undefined)
  assert.equal(inspect.findReferences({ line: 4, character: 24 }).length, 3)
  assert.equal(format(format(source)), format(source))
  const incomplete = documentInfo('pub fn main() -> int { buffer hp: int[')
  assert.ok(incomplete.diagnostics.length)
  assert.ok(incomplete.hover({ line: 0, character: 1 }))
})
test('location diagnostics reject bad array lengths, cycles and escapes', () => {
  for (const [text, code] of [
    ['fn f(k:int){buffer a:int[k]}', 'V2613'],
    ['fn f(){buffer a: int[2] = [1,2,3]}', 'V2602'],
    ['fn f(){buffer a=[1, 2] buffer a:byte[2]}', 'V8005'],
    ['fn f(){buffer a:int[2] f()}', 'V2611'],
    ['fn f(){let x=2 buffer a:int[2]}', 'V2610'],
    ['fn f(){ if true {buffer a: int[2]}}', 'V2610'],
    ['fn f(){ buffer a:int[2]} fn g()->int=a[0]', 'V2102'],
  ]) {
    assert.throws(() => compile(text), { code }, text)
  }
})
