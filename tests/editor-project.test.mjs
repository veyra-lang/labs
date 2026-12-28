import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { projectInfo } from '../src/language-service.mjs'
import { session } from '../src/lsp.mjs'

const library = 'file:///work%20area/price.vey',
  main = 'untitled:engine.vey',
  other = 'file:///unrelated.vey'
const libText =
  'const bonus=7\r\nstate x=19\r\nlist levels:double[8]\r\nfn цена(n:int)->int=n+bonus'
const mainText =
  'field pos[3]{x:int}\npub fn main()->int{let bonus=4 return цена(bonus)+x}\nfn read(){for i,v in levels { let a=v }}'
const files = [
  { name: library, source: libText },
  { name: main, source: mainText },
]
const position = (text, n, word, last = false) => {
  const line = text.split(/\r\n?|\n/)[n]
  const index = last ? line.lastIndexOf(word) : line.indexOf(word)
  assert.ok(index >= 0, word)
  return { line: n, character: index }
}
test('cross-file definitions, completions, references and inferred element types use the original source locations', () => {
  const docs = projectInfo(files)
  const a = docs.get(library),
    b = docs.get(main)
  assert.deepEqual(a.diagnostics, [])
  assert.deepEqual(b.diagnostics, [])
  const use = position(mainText, 1, 'цена')
  const definition = position(libText, 3, 'цена')
  assert.equal(b.lookup(use).uri, library)
  assert.deepEqual(b.lookup(use).selectionRange.start, definition)
  assert.match(b.hover(use), /fn цена\(n: int\) -> int/)
  assert.equal(b.lookup(position(mainText, 2, 'v', true)).detail, 'for v: double')
  assert(b.complete().some(c => c.label === 'цена'))
  assert(!b.symbols.some(s => s.name === 'цена'))
  assert.deepEqual(
    a.findReferences(definition).map(o => [o.uri, o.range.start]),
    [
      [library, definition],
      [main, use],
    ],
  )
  const local = position(mainText, 1, 'bonus', true)
  assert.equal(b.lookup(local).uri, main)
  assert.deepEqual(
    b.findReferences(local).map(r => r.uri),
    [main, main],
  )
  assert.deepEqual(
    a.findReferences(position(libText, 0, 'bonus')).map(r => r.uri),
    [library, library],
  )
  assert.equal(b.lookup(position(mainText, 0, 'x')), undefined)
  assert.deepEqual(
    a.findReferences(position(libText, 1, 'x')).map(r => r.uri),
    [library, main],
  )
  assert.throws(() => projectInfo([...files, files[0]]), /distinct/)
  const large = projectInfo([{ name: main, source: ' '.repeat(512000) }, files[0]])
  for (const doc of large.values()) assert.match(doc.diagnostics[0].message, /512,000/)
})
test('LSP projects are opt-in, use only open text, invalidate all affected files, and ignore stale versions', () => {
  const packets = [],
    sent = []
  const local = session(data => sent.push(data))
  const msg = (method, params = {}, id) => {
    const raw = { jsonrpc: '2.0', method, params, ...(id ? { id } : {}) }
    const text = JSON.stringify(raw)
    packets.push('Content-Length: ' + Buffer.byteLength(text) + '\r\n\r\n' + text)
    local(raw)
  }
  const open = (uri, text, version = 1) =>
    msg('textDocument/didOpen', { textDocument: { uri, text, version } })
  const edit = (uri, text, version) =>
    msg('textDocument/didChange', { textDocument: { uri, version }, contentChanges: [{ text }] })
  const latest = uri => sent.findLast(p => p.params?.uri === uri).params
  const project = [[library, main]]
  msg('initialize', { initializationOptions: { veyraProjects: project } }, 1)
  assert.equal(sent.at(-1).result.capabilities.referencesProvider, true)
  open(main, mainText)
  assert.equal(latest(main).diagnostics[0].severity, 3)
  open(other, libText)
  assert.equal(latest(main).diagnostics[0].severity, 3)
  open(library, libText)
  assert.deepEqual(latest(main).diagnostics, [])
  assert.deepEqual(latest(library).diagnostics, [])
  const at = { textDocument: { uri: main }, position: position(mainText, 1, 'цена') }
  msg('textDocument/definition', at, 2)
  assert.equal(sent.at(-1).result.uri, library)
  msg('textDocument/references', { ...at, context: { includeDeclaration: false } }, 3)
  assert.deepEqual(
    sent.at(-1).result.map(x => x.uri),
    [main],
  )
  msg('textDocument/hover', at, 4)
  assert.match(sent.at(-1).result.contents.value, /цена/)
  edit(library, libText.replace('цена', 'amount'), 3)
  assert.equal(latest(main).diagnostics[0].code, 'V2102')
  assert.deepEqual(latest(library).diagnostics, [])
  edit(library, libText, 2)
  assert.equal(latest(main).diagnostics[0].code, 'V2102')
  edit(library, libText.replace('n+bonus', 'n+wrong'), 4)
  assert.equal(latest(library).diagnostics[0].code, 'V2102')
  assert.equal(latest(library).version, 4)
  assert.equal(latest(main).version, 1)
  edit(library, libText, 5)
  msg('workspace/didChangeConfiguration', { settings: { veyraProjects: [[main, main]] } })
  assert.equal(sent.at(-1).method, 'window/showMessage')
  msg('textDocument/definition', at, 5)
  assert.equal(sent.at(-1).result.uri, library)
  msg('workspace/didChangeConfiguration', { settings: { veyraProjects: [] } })
  assert.equal(latest(main).diagnostics[0].severity, 1)
  msg('workspace/didChangeConfiguration', { settings: { veyraProjects: project } })
  assert.deepEqual(latest(main).diagnostics, [])
  msg('textDocument/didClose', { textDocument: { uri: library } })
  assert.equal(latest(main).diagnostics[0].severity, 3)
  msg('textDocument/definition', at, 6)
  assert.equal(sent.at(-1).result, null)
  msg('shutdown', {}, 7)
  msg('exit')
  const actual = spawnSync(process.execPath, ['src/lsp.mjs'], {
    input: packets.join(''),
    encoding: 'utf8',
  })
  assert.equal(actual.status, 0, actual.stderr)
  const replies = actual.stdout
    .split(/Content-Length: \d+\r\n\r\n/)
    .slice(1)
    .map(s => JSON.parse(s))
  assert.deepEqual(replies, JSON.parse(JSON.stringify(sent)))
})

test('labels on a named call do not reference an unrelated state declaration', () => {
  const docs = projectInfo([
    { name: 'lib', source: 'state n=4 fn scale(n:int)->int=n*3' },
    { name: 'use', source: 'pub fn total()->int=scale(n:n)' },
  ])
  const use = docs.get('use')
  assert.deepEqual(use.diagnostics, [])
  const list = use.findReferences({ line: 0, character: 28 })
  assert.deepEqual(
    list.map(r => r.uri),
    ['lib', 'use'],
  )
  assert.equal(use.lookup({ line: 0, character: 26 }), undefined)
})
