import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync as read } from 'node:fs'
import { format, load } from '../src/index.mjs'
import { documentInfo } from '../src/language-service.mjs'
import { session } from '../src/lsp.mjs'
const source =
  '// A comment\npub fn f(x:int=-2)->int{let a= -x return a>0?a:-a}\n' +
  'test "f" { /* multi\n line /* nested */ */ assert f()==2 }\n' +
  'fn g(){return\n g()}\n'
test('formatting preserves comments, explicit returns and unary expressions', () => {
  const text = format(source)
  assert.equal(format(text), text)
  assert.match(text, /let a = -x\n    return a > 0 \? a : -a/)
  assert.ok(text.includes('/* multi\n line /* nested */ */'))
  assert.ok(text.includes('return\n    g()'))
  assert.equal(load(source).call('f'), load(text).call('f'))
  assert.equal(format(''), '')
  assert.throws(() => format('fn z( {'))
})
test('formatter converges in a single pass on all shipped modules', () => {
  let count = 0
  for (const root of ['examples', 'game', 'gallery', 'brand', 'packages', 'web', 'bench']) {
    for (const path of readdirSync(root, { recursive: true }).filter(p => p.endsWith('.vey'))) {
      const file = root + '/' + path
      const first = format(read(file, 'utf8'), { file })
      assert.equal(format(first, { file }), first, file)
      count++
    }
  }
  assert.ok(count >= 60)
})
test('formatter is available via CLI, language service and stdio protocol', () => {
  function cli(input, ...args) {
    return spawnSync(process.execPath, ['src/cli.mjs', 'fmt', '-', ...args], {
      input,
      encoding: 'utf8',
    })
  }
  const text = cli(source)
  assert.equal(text.status, 0)
  assert.equal(text.stdout, format(source))
  assert.equal(cli(source, '--check').status, 1)
  assert.equal(cli(text.stdout, '--check').status, 0)
  const info = documentInfo('state a=3\r\nstate b=5')
  assert.deepEqual(info.formatting()[0].range.end, { line: 1, character: 9 })
  assert.deepEqual(documentInfo('fn broken(').formatting(), [])
  const messages = [],
    handle = session(x => messages.push(x))
  const textDocument = { uri: 'untitled:script.vey', text: source, version: 2 }
  handle({ method: 'initialize', id: 1 })
  handle({ method: 'textDocument/didOpen', params: { textDocument } })
  handle({ method: 'textDocument/formatting', id: 2, params: { textDocument } })
  assert.equal(messages[0].result.capabilities.documentFormattingProvider, true)
  assert.equal(messages.at(-1).result[0].newText, text.stdout)
})

test('formatter and editor service read records, enums, modules, slices and wrapping sums', () => {
  const source = [
    'module Store{pub enum Item{None,Coin(worth:int)}',
    'fn half(n:int)->int=n/2',
    'pub fn price(n:int)->int{return half(n)*%3}}',
    'import Store{price as cost,Item}',
    'struct Ball{height:real,speed:real}',
    'field balls:Ball[4]',
    'buffer marks:int[4]',
    'fn fall(b:Ball,dt:real)->Ball{return Ball(height:b.height+b.speed*dt,speed:b.speed)}',
    'fn fill(dst:mut int[],by:int){for i in 0..dst.len{dst[i]+%=by}}',
    'fn worth(item:Item)->int=match item{Item.Coin(worth)=>worth,else=>0}',
    'pub fn main()->int{fill(marks[1..3],cost(5))',
    'var kind=0',
    'match worth(Item.Coin(7)){7=>{kind=1}',
    'else=>{kind=2',
    'kind+=1}}',
    'balls[0]=fall(balls[0],0.5)',
    'return marks[1]+kind}',
  ].join('\n')
  const text = format(source)
  assert.equal(format(text), text)
  assert.ok(text.startsWith('module Store {\n    pub enum Item { None, Coin(worth: int) }\n'))
  assert.ok(text.includes('\nimport Store { price as cost, Item }\n'))
  assert.ok(text.includes('fn fill(dst: mut int[], by: int) {\n    for i in 0..dst.len {'))
  assert.ok(text.includes('dst[i] +%= by'))
  assert.ok(text.includes('    match worth(Item.Coin(7)) {\n        7 => { kind = 1 }\n'))
  assert.ok(text.includes('        else => {\n            kind = 2\n'))
  assert.equal(load(source).call('main'), load(text).call('main'))

  const info = documentInfo(text)
  assert.deepEqual(info.diagnostics, [])
  assert.ok(
    ['Store', 'price', 'Ball', 'balls', 'fall'].every(name =>
      info.symbols.some(s => s.name === name),
    ),
  )
  const lines = text.split('\n')
  const line = lines.findIndex(row => row.startsWith('fn worth'))
  const arm = lines.findIndex((row, i) => i >= line && row.includes('=> worth'))
  const character = lines[arm].indexOf('=> worth') + 3
  assert.equal(info.lookup({ line: arm, character }).detail, 'let worth')
})

test('multiline branches keep their indentation while an optional type ends its own line', () => {
  const text = format(`fn next(i:int)->int?
{ return i == 3 ?
none :
i+1 }
pub fn score(i:int)->int =
i==0?1:
i==1?
2:3`)
  assert.equal(
    text,
    `fn next(i: int) -> int?
{
    return i == 3 ?
        none :
        i + 1
}
pub fn score(i: int) -> int =
    i == 0 ? 1 :
    i == 1 ?
    2 : 3
`,
  )
  assert.equal(format(text), text)
  assert.equal(load(text).call('score', 1), 2)
})
