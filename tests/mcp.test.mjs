import test from 'node:test'
import assert from 'node:assert/strict'
import { Readable, Writable } from 'node:stream'
import { spawnSync } from 'node:child_process'
import { definitions, inspect } from '../packages/mcp/index.mjs'
import { lines, maxMessage, serve } from '../packages/mcp/transport.mjs'

const prefix = 'io.modelcontextprotocol/'
const meta = { [prefix + 'protocolVersion']: '2026-07-28', [prefix + 'clientCapabilities']: {} }
const req = (id, method, params = {}) => ({ jsonrpc: '2.0', id, method, params })
const ask = (id, method, params = {}) => req(id, method, { ...params, _meta: meta })
const tool = (id, name, args) => ask(id, 'tools/call', { name, arguments: args })
async function run(...payloads) {
  const payload =
    payloads.map(v => (typeof v === 'string' ? v : JSON.stringify(v))).join('\n') + '\n'
  const out = []
  await serve(
    Readable.from([Buffer.from(payload)]),
    new Writable({
      write(data, _enc, done) {
        out.push(JSON.parse(data))
        done()
      },
    }),
  )
  return out
}
test('per-request and initialization-based clients can both request the nine tools', async () => {
  assert.equal(definitions.length, 9)
  const [discovery, list, legacy, legacyList, pong] = await run(
    ask('d', 'server/discover'),
    ask('list', 'tools/list'),
    req(0, 'initialize', {
      capabilities: {},
      protocolVersion: '2025-11-25',
      clientInfo: { name: 'example', version: '1' },
    }),
    req(undefined, 'notifications/initialized'),
    req(1, 'tools/list'),
    req(2, 'ping'),
  )
  assert.deepEqual(discovery.result.supportedVersions, ['2026-07-28', '2025-11-25', '2025-06-18'])
  assert.deepEqual(discovery.result.capabilities, { tools: {} })
  assert.equal(list.result.resultType, 'complete')
  assert.equal(list.result.cacheScope, 'public')
  assert.ok(list.result.ttlMs >= 0)
  assert.equal(list.result._meta[prefix + 'serverInfo'].name, 'veyra')
  assert.equal(legacy.result.protocolVersion, '2025-11-25')
  assert.deepEqual(list.result.tools, legacyList.result.tools)
  assert.deepEqual(pong.result, {})
  for (const tool of definitions)
    assert.ok(tool.annotations.readOnlyHint && !tool.annotations.openWorldHint)
})
test('metadata, argument errors and malformed input are isolated from the next line', async () => {
  const results = await run(
    '{',
    [],
    req(1, 'tools/list'),
    req(2, 'ping', { _meta: { [prefix + 'protocolVersion']: '2026-07-28' } }),
    req(3, 'server/discover', { _meta: { ...meta, [prefix + 'protocolVersion']: '2030-01-01' } }),
    ask(4, 'unknown'),
    tool(5, 'missing', {}),
    tool(6, 'veyra_check', { source: 'fn a() {}', path: 'x.vey' }),
    ask(7, 'ping'),
  )
  const byID = id => results.find(r => r.id === id)
  assert.deepEqual(
    results.slice(0, 7).map(r => r.error.code),
    [-32700, -32600, -32602, -32602, -32022, -32601, -32602],
  )
  assert.equal(byID(6).result.isError, true)
  assert.match(byID(6).result.structuredContent.diagnostic.message, /listed parameters/)
  assert.equal(byID(7).result.resultType, 'complete')
})
test('streaming framing handles split UTF-8, oversized input and recovery', async () => {
  const valid = Buffer.from('{"name":"Русский"}\n')
  const rows = []
  for await (const data of lines(
    Readable.from([
      valid.slice(0, 10),
      valid.slice(10),
      Buffer.alloc(maxMessage),
      Buffer.from('x\n1\n{}'),
    ]),
  ))
    rows.push(data?.toString() ?? null)
  assert.deepEqual(rows, ['{"name":"Русский"}', null, '1', null])
})
test('cancellation stops work, bounds outstanding jobs and never answers notifications', async () => {
  const r = await run(
    tool(7, 'veyra_check', { source: 'test "run" { repeat 200000 { assert true } }' }),
    req(undefined, 'notifications/cancelled', { requestId: 7 }),
    tool(8, 'veyra_guide', { topic: 'motion' }),
    tool(9, 'veyra_examples', { id: 'model' }),
    ask(10, 'ping'),
  )
  assert.ok(!r.some(row => row.id === 7))
  assert.equal(r.find(row => row.id === 10).result.resultType, 'complete')
  assert.ok(r.filter(row => row.result?.isError === true).length <= 1)
  assert.ok(r.some(row => row.result?.structuredContent?.ok))
})
test('the tool server accepts source and closed arguments only', async () => {
  await assert.rejects(
    inspect('veyra_examples', { id: '../project.vey', filename: 'file' }),
    /Unknown tool argument/,
  )
  const rejected = await inspect('veyra_examples', { id: '../project.vey' })
  assert.equal(rejected.ok, false)
  assert.doesNotMatch(JSON.stringify(rejected), /at file:|\.mjs:\d+|node:internal/)
  await assert.rejects(inspect('veyra_check', { source: 'x'.repeat(65537) }), RangeError)
  await assert.rejects(inspect('veyra_trace', { source: 'fn foo() {}', frames: 1 }), RangeError)
  await assert.rejects(
    inspect('veyra_trace', { source: 'fn foo() {}', entry: 'foo', test: 'x' }),
    TypeError,
  )
  await assert.rejects(
    inspect('veyra_compare', { entry: 'step', inputs: [[null]], original: 'x', proposed: 'y' }),
    TypeError,
  )
  await assert.rejects(inspect('veyra_guide', {}, { timeout: 1 }), /wall-clock/)
  const cancel = new AbortController()
  const pending = inspect('veyra_guide', {}, { signal: cancel.signal })
  cancel.abort()
  await assert.rejects(pending, /cancelled/)
})
test('a regression can hide in a buffer before the observable return changes', async () => {
  const original = 'buffer output:int[3] pub fn put(i:int) { output[2]+=i }'
  const proposed = original.replace('+=i', '+=min(2,i)')
  const compare = extra =>
    inspect('veyra_compare', {
      original,
      proposed,
      entry: 'put',
      inputs: [[1], [2], [3]],
      ...extra,
    })
  const result = await compare({})
  assert.ok(result.ok && !result.matched)
  assert.deepEqual(result.first, {
    index: 3,
    phase: 'call',
    args: [3],
    field: 'output',
    element: 2,
    before: 6,
    after: 5,
  })
  assert.equal((await compare({ proposed: original })).matched, true)
  assert.equal((await compare({ fields: ['missing'] })).ok, false)
  const start = 'state a=0 pub fn init(){a=12} pub fn step(){}'
  const record = await compare({
    original: start,
    proposed: start.replace('12', '15'),
    entry: 'step',
    inputs: [[]],
    setup: 'init',
  })
  assert.equal(record.first.index, 0)
  assert.equal(record.first.before, 12)
})
test('source checks provide a smaller counterexample and precise failure coordinates', async () => {
  const source =
    'pub fn p(n:int)->int=clamp(n,0,256)\ntest "byte" for x in samples(200,seed:4){ assert p(x)<=255 }'
  const check = await inspect('veyra_check', { source })
  assert.equal(check.ok, false)
  assert.equal(check.diagnostic.line, 2)
  assert.equal(check.tests[0].replay.values.x, 256)
  const corrected = source.replace('0,256', '0,255')
  const proposed = corrected.split('\n')[0]
  const reviewed = await inspect('veyra_review', { original: source, proposed })
  assert.equal(reviewed.ok, true)
  assert.equal(reviewed.tests.restored, 1)
  assert.ok(reviewed.candidate.includes('test "byte"'))
  const trial = await inspect('veyra_trace', { source: corrected, entry: 'p', args: [302] })
  assert.equal(trial.result, 255)
  const memory = await inspect('veyra_check', { source: 'buffer z:int[65536]', memoryKiB: 8 })
  assert.equal(memory.ok, false)
})
test('the public executable handles a newline transcript, version reporting and its own end-to-end check', () => {
  const send = (args, input) =>
    spawnSync(process.execPath, ['packages/mcp/cli.mjs', ...args], {
      input,
      encoding: 'utf8',
      timeout: 15000,
    })
  const line = JSON.stringify(tool('m', 'veyra_guide', { topic: 'volume' }))
  const result = send([], line + '\n')
  assert.equal(result.status, 0)
  assert.equal(result.stderr, '')
  const output = JSON.parse(result.stdout)
  assert.equal(output.id, 'm')
  assert.equal(output.result.isError, false)
  assert.deepEqual(output.result.structuredContent, JSON.parse(output.result.content[0].text))
  assert.match(send(['--self-test']).stdout, /first changed score at input 3/)
})

test('MCP keeps numeric defaults intact across both result formats and review', async () => {
  const source = 'pub fn f(a:real=-0.0,b:real=1.0/0.0,c:double=-1.0/0.0,d:double=0.0/0.0)->real=a'
  const [checked] = await run(tool(1, 'veyra_check', { source }))
  const result = checked.result.structuredContent
  assert.ok(result.ok)
  assert.deepEqual(result, JSON.parse(checked.result.content[0].text))
  assert.deepEqual(
    result.exports[0].params.map(x => x.default),
    ['-0', 'Infinity', '-Infinity', 'NaN'],
  )
  const [reviewed] = await run(
    tool(2, 'veyra_review', {
      original: source,
      proposed: source.replace('b:real=1.0', 'b:real=-1.0'),
    }),
  )
  assert.equal(reviewed.result.isError, true)
  const report = reviewed.result.structuredContent
  assert.deepEqual(report, JSON.parse(reviewed.result.content[0].text))
  assert.equal(report.phase, 'public interface')
  assert.equal(report.changes[0].before.params[1].default, 'Infinity')
  assert.equal(report.changes[0].after.params[1].default, '-Infinity')
})

test('MCP reports existing GPU entries and a candidate dropping one', async () => {
  const source = 'field p[4]{x:real} pub kernel fn move(){each item in p {item.x+=1.0}}'
  const checked = await inspect('veyra_check', { source })
  assert.deepEqual(checked.compute, [{ name: 'move', kind: 'each' }])
  const reviewed = await inspect('veyra_review', {
    original: source,
    proposed: source.replace('kernel fn', 'fn'),
  })
  assert.equal(reviewed.ok, false)
  assert.equal(reviewed.changes[0].kind, 'compute')
})

test('MCP returns view descriptors and rejects a change to an existing chart', async () => {
  const source = 'buffer price:int[6] view "Orders" = heatmap(price,2,3)'
  const checked = await inspect('veyra_check', { source })
  assert.equal(checked.views[0].title, 'Orders')
  assert.equal(checked.views[0].height, 3)
  const report = await inspect('veyra_review', {
    original: source,
    proposed: source.replace('2,3', '3,2'),
  })
  assert.equal(report.ok, false)
  assert.equal(report.changes[0].kind, 'views')
  assert.equal(report.changes[0].name, 'Orders')
})
