import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync as read, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { recordTrace, traceHTML } from '../src/trace.mjs'
import { compile, load } from '../src/index.mjs'
import { withBrand } from '../tools/brand.mjs'
const source = id => read('examples/' + id + '.vey', 'utf8')
test('the recorder is opt-in and reports exact pre-write locals and last valid data', () => {
  const text = source('debug')
  for (const opts of [{}, { debug: true }]) {
    const imports = compile(text, opts).manifest.imports
    assert.ok(!imports.includes('debug.frame'))
    if (!opts.debug) assert.equal(imports.length, 0)
  }
  const r = recordTrace(text, { entry: 'walk', args: [9] })
  assert.equal(r.ok, false)
  assert.equal(r.fault.code, 'V3001')
  assert.equal(r.frames.length, r.events + 1)
  assert.deepEqual(r.frames.at(-1).locals, { count: 9, i: 8, step: 9 })
  assert.equal(r.frames.at(-1).globals.total, 36)
  assert.deepEqual(r.frames.at(-1).panels[0].values, [1, 2, 3, 4, 5, 6, 7, 8])
  assert.deepEqual(r.frames[0].panels[0].values, [0, 0, 0, 0, 0, 0, 0, 0])
  const s = recordTrace(text, { entry: 'walk', args: [5], line: r.fault.line })
  assert.equal(s.result, 15)
  assert.deepEqual(
    s.frames.slice(0, -1).map(f => f.globals.total),
    [0, 1, 3, 6, 10],
  )
  assert.equal(recordTrace(text, { test: 'three steps' }).ok, true)
  assert.throws(() => recordTrace(text, { test: 'missing' }), /No test/)
})
test('real training snapshots capture loss and weights in output-major order, without stratification bias', () => {
  const report = recordTrace(source('xor'))
  assert.equal(report.counts.train, 6400)
  const updates = report.frames.filter(f => f.op === 'train')
  assert.ok(updates.length > 150)
  assert.equal(new Set(updates.map(f => f.panels[0].nodes[0].values.join())).size, 4)
  assert.match(updates[0].where.excerpt, /Gate.train/)
  assert.ok(updates[0].locals.loss > updates.at(-1).locals.loss)
  const m = load(source('xor'))
  m.call('Gate_seed', 42)
  m.call('Gate_train', 0.12, 0.6)
  assert.deepEqual(
    updates[0].panels[0].nodes.slice(1).flatMap(l => l.weights),
    [...m.arrays.Gate_weights],
  )
  assert.deepEqual(
    updates[0].panels[0].nodes
      .slice(1)
      .flatMap(l => l.gradient)
      .map(Number),
    [...m.arrays.Gate_grad],
  )
  const amp = load(source('xor'))
  assert.equal(report.result, amp.call('main'))
  assert.deepEqual(
    updates
      .at(-1)
      .panels[0].nodes.slice(1)
      .flatMap(l => l.weights),
    [...amp.arrays.Gate_weights],
  )
})
test('the wire view and the actual packet agree, including rejected frames', () => {
  const report = recordTrace(source('packet'))
  const frames = report.frames
  assert.deepEqual(
    frames.map(f => f.op),
    ['before', 'pack', 'before', 'unpack', 'before', 'return'],
  )
  const bytes = frames[1].panels[0].values
  assert.deepEqual(bytes.slice(0, 6), [86, 89, 1, 7, 20, 0])
  assert.equal(new DataView(Uint8Array.from(bytes).buffer).getFloat32(10, true), 12.5)
  assert.equal(frames[1].globals.Move_x, 0)
  assert.equal(frames[3].globals.Move_x, 12.5)
  const stopped = recordTrace(source('packet'), { test: 'wrong length does not commit' })
  assert.equal(stopped.counts.unpack, 2)
  assert.equal(stopped.frames.find(f => f.op === 'unpack').globals.Move_seq, 0)
})
test('sparse scene samples are at the displayed coordinates, reserve changes and big integers survive replay', () => {
  const arch = source('arch')
  const s = load(arch)
  const report = recordTrace(arch)
  assert.equal(report.result, s.call('main'))
  assert.equal(report.counts.mesh, 96)
  const [cut] = report.frames.at(-1).panels
  for (const [i, cell] of cut.values.entries()) {
    const x = Math.floor(((i % cut.columns) * cut.width) / cut.columns)
    const y = cut.height - 1 - Math.floor((Math.floor(i / cut.columns) * cut.height) / 24)
    assert.equal(cell, s.call('Reef_material', x, y, cut.plane))
  }
  const tape = recordTrace(source('grow'), { frames: 80, traceBytes: 65536, focus: 'report' })
  assert.equal(tape.frames[0].bytes, 0)
  assert.equal(tape.frames.at(-1).panels[0].text, 'Samples 20000')
  assert.ok(Buffer.byteLength(JSON.stringify(tape)) <= 65536)
  const n = recordTrace(source('factorial'), { frames: 13 })
  assert.equal(n.frames.at(-1).panels[0].digits, 2568)
  assert.ok(n.frames.length <= 13)
})
test('program boundaries, focus, worksheet limits, negative zero and reproducing faults', () => {
  assert.equal(recordTrace('pub fn main() -> real = -0.0').result, '-0')
  const stop = recordTrace('pub fn main(){ while true {} }', { budget: 4 })
  assert.equal(stop.fault.code, 'V3004')
  assert.throws(() => recordTrace(source('hello'), { focus: 'missing' }), /No state/)
  for (const opts of [
    { frames: 0 },
    { frames: 2049 },
    { budget: 0 },
    { traceBytes: 20 },
    { line: 0 },
  ])
    assert.throws(() => recordTrace(source('hello'), opts), RangeError)
  const files = [
    { name: 'a.vey', source: 'fn doubleIt(n:int)->int = n+n' },
    { name: 'b.vey', source: 'pub fn main()->int = doubleIt(6)' },
  ]
  const trace = recordTrace(files, { lineFile: 'a.vey', line: 1 })
  assert.equal(trace.frames[0].where.file, 'a.vey')
  assert.equal(trace.result, 12)
  const sourceText = 'state total = 0 pub fn main(){ repeat 9000 { total += 1 } }'
  const first = recordTrace(sourceText, { frames: 13 })
  assert.deepEqual(first, recordTrace(sourceText, { frames: 13 }))
  assert.equal(first.frames.at(-1).globals.total, 9000)
  assert.equal(first.frames.at(-2).globals.total, 8999)
})
test('CLI replays faults into valid JSON and a standalone, hash-protected local report', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'veyra-trace-'))
  try {
    const out = join(dir, 'bug.html')
    const cli = (...extra) =>
      spawnSync(
        process.execPath,
        ['src/cli.mjs', 'trace', 'examples/debug.vey', 'walk', '9', '--json', ...extra],
        { encoding: 'utf8' },
      )
    const failed = cli('-o', out)
    assert.equal(failed.status, 1)
    const report = JSON.parse(failed.stdout)
    assert.equal(report.fault.index, 8)
    const markup = read(out, 'utf8')
    assert.match(markup, /script-src 'sha256-/)
    assert.doesNotMatch(markup, /unsafe-eval|<script src=/)
    assert.deepEqual(JSON.parse(markup.match(/id="data">([^<]+)<\/script>/)[1]), report)
    assert.match(cli('-o', 'examples/debug.vey').stderr, /replace an input/)
    const never = await traceHTML(
      recordTrace('pub fn main() {} // </script><img src=x onerror=alert(1)>'),
    )
    assert.ok(!never.includes('<img'))
    assert.match(
      withBrand('<html><body><script>const text="</body>"</script></body></html>'),
      /const text="<\/body>"<\/script><script>/,
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
