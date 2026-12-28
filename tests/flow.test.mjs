import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { instantiate, prepareFlow } from '../src/index.mjs'
import { createCompiler } from '../compiler/browser.mjs'
const compiler = createCompiler(read('compiler/veyrac.wasm'))
const source = read('examples/flow.vey', 'utf8')
const vm = (text = source, opts = {}) =>
  instantiate(compiler.compile(text, { metadata: true, ...opts }))
const memory = v => new Uint8Array(v.exports.memory.buffer)
const step = `
field n[5003] { x: real, y: real }
buffer tail:real[5017]
state strength = .5
kernel fn edit(dx:real,dy:real=0.25){
    each p in n{
        p.y = p.y * strength + dy
        p.x += dx + p.y
        tail[p.index] = p.x
    }
}
flow apply(step:real=.125) {
    edit(step)
    edit(dx: -0.5, dy: step)
}
`

test('flow keeps repeated stage arguments separate, copies only its own rows and reuses workers', async t => {
  const one = vm(step),
    many = vm(step)
  for (const v of [one, many]) {
    v.arrays.tail.fill(93)
    v.arrays['n.x'].fill(17)
  }
  const engine = await prepareFlow(many, 'apply', { backend: 'workers', workers: 3 })
  t.after(() => engine.dispose())
  assert.deepEqual(engine.stages, ['edit', 'edit'])
  assert.equal(engine.backend, 'workers')
  for (const [x, count] of [
    [undefined, 3],
    [0.75, 7],
    [-0.25, 2],
  ]) {
    one.exports.strength.value = 1 / count
    many.exports.strength.value = 1 / count
    for (let i = 0; i < count; i++) one.call('apply', x)
    const result = await engine.repeat(count, x)
    assert.equal(result.workers, 3)
    assert.equal(result.passes, count * 2)
    assert.equal(result.outputBytes, 5003 * 4 * 3)
    assert.equal(many.arrays.tail.at(-1), 93)
    assert.deepEqual(memory(one), memory(many))
  }
  assert.ok(engine.last.extraBytes > many.manifest.memory)
  await assert.rejects(engine.run(NaN), /finite/)
  await assert.rejects(engine.repeat(5000), /iterations/)
  await assert.rejects(engine.run(1, 2), /Too many/)
  engine.dispose()
  engine.dispose()
  await assert.rejects(engine.run(), /disposed/)
})
test('overlapping dispatches on one instance fail before any second write', async t => {
  const app = vm()
  const a = await prepareFlow(app, 'frame', { backend: 'workers', workers: 2 })
  const b = await prepareFlow(app, 'slide', { backend: 'wasm' })
  t.after(() => {
    a.dispose()
    b.dispose()
  })
  const pending = a.repeat(65)
  await assert.rejects(b.run(1), /previous/)
  await assert.rejects(a.run(), /previous/)
  await pending
  await b.run(2)
})
test('worker memory limits, abort and late messages preserve the previous frame', async () => {
  const app = vm()
  app.arrays['lamp.speed'].fill(3)
  const before = memory(app).slice()
  const opts = { backend: 'workers', workers: 2 }
  await assert.rejects(prepareFlow(app, 'frame', { ...opts, maxWorkerBytes: 100 }), /memory/)
  await assert.rejects(prepareFlow(app, 'frame', { ...opts, workers: 0 }), /workers/)
  await assert.rejects(prepareFlow(app, 'main'), /kernel/)
  const ctl = new AbortController()
  const team = await prepareFlow(app, 'frame', { ...opts, signal: ctl.signal })
  const pending = team.repeat(1200)
  ctl.abort()
  await assert.rejects(pending, /closed/)
  await assert.rejects(team.run(), /disposed/)
  assert.deepEqual(memory(app), before)
  await assert.rejects(prepareFlow(app, 'frame', { signal: ctl.signal }), /abort/i)
})
test('auto reports unavailable backends and metering stays on the checked path', async () => {
  const v = vm(source, { budget: 12 })
  await assert.rejects(prepareFlow(v, 'frame', { backend: 'workers' }), /metered/)
  const job = await prepareFlow(v, 'frame')
  assert.equal(job.backend, 'wasm')
  await assert.rejects(job.run(), WebAssembly.RuntimeError)
  assert.equal(v.exports.$fuel.value, 0)
  job.dispose()
  const low = await prepareFlow(vm(), 'frame', { workers: 2, maxWorkerBytes: 3 })
  assert.equal(low.backend, 'wasm')
  assert.match(low.reason, /maxWorkerBytes/)
  low.dispose()
})
test('matrix chains write the proper rectangular slices', async t => {
  const text = `tensor a[137,3] tensor b[3,5] tensor c[137,5] tensor d[5,7] tensor e[137,7]
  kernel fn first(){matmul(a,b,c)}
  kernel fn second(){matmul(c,d,e)}
  flow predict(){first() second()}`
  const s = vm(text),
    p = vm(text)
  for (const item of [s, p])
    for (const field of Object.values(item.arrays))
      for (let i = 0; i < field.length; i++) field[i] = ((i % 13) - 6) / 8
  const f = await prepareFlow(p, 'predict', { backend: 'workers', workers: 4 })
  t.after(() => f.dispose())
  s.call('predict')
  await f.run()
  assert.deepEqual(memory(s), memory(p))
})
test('a malformed or incompatible sequence cannot silently run one stage', async () => {
  for (const [extra, code] of [
    ['flow bad(y:int){slide(1.0)}', 'V2510'],
    ['flow bad(){main()}', 'V2511'],
    ['flow bad(y:real){slide(y * 2.0)}', 'V2512'],
    ['flow bad(){}', 'V2513'],
  ]) {
    assert.throws(() => vm(source + extra), { code })
    assert.equal(vm().manifest.flows.length, 1)
  }
  const planes = vm(
    source +
      'field tiny[7]{x:real} kernel fn f(){each p in tiny {p.x=2.0}} flow work(){slide(.1) f()}',
  )
  await assert.rejects(prepareFlow(planes, 'work', { backend: 'workers' }), /equal row/)
  const fallback = await prepareFlow(planes, 'work', { backend: 'wasm' })
  await fallback.run()
  assert.equal(planes.arrays['tiny.x'].at(-1), 2)
  fallback.dispose()
})
