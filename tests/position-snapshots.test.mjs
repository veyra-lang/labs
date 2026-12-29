import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as rd } from 'node:fs'
import { Worker } from 'node:worker_threads'
import { once } from 'node:events'
import { openPool, slots } from '../examples/positions/pool.mjs'
import { bind, instantiateEncoder } from '../examples/positions/binding.mjs'
import {
  CAP,
  ROW,
  SLOT_BYTES,
  fields,
  checkSlots,
  inspect,
  layout,
} from '../examples/positions/layout.mjs'
import {
  FREE,
  FILLING,
  READY,
  RUNNING,
  DONE,
  READING,
  RETIRED,
  LAST,
  tag,
  control,
  claim,
  held,
  phase,
  processBatch,
  transition,
  validateControl,
} from '../examples/positions/state.mjs'

import { compile } from '../src/index.mjs'

function ensure(test, msg) {
  if (!test) throw Error(msg)
}
function rejects(fn) {
  try {
    fn()
  } catch {
    return
  }
  throw Error('Expected stale access to fail')
}
function fill({ x, z, flags }, seed) {
  const count = x.length
  const expected = new Uint8Array(count * ROW)
  const view = new DataView(expected.buffer)
  for (let i = 0; i < count; i++) {
    const a = (((seed * 997 + i * 97) ^ 0x8111) & 65535) - 32768
    const b = (((seed * 499 - i * 119) ^ 0x74ff) & 65535) - 32768
    const f = (seed + i * 173) & 255
    x[i] = a
    z[i] = b
    flags[i] = f
    view.setInt16(i * ROW, a, true)
    view.setInt16(i * ROW + 2, b, true)
    view.setUint8(i * ROW + 4, f)
  }
  return expected
}
function compare(bytes, want) {
  ensure(bytes.length === want.length, 'Wrong length')
  for (let i = 0; i < want.length; i++)
    if (bytes[i] !== want[i]) throw Error('Different output at ' + i)
}
async function exercise(module, { rounds = 20, workers = 2 } = {}) {
  const frames = slots(4)
  const pool = await openPool(module, { frames, workers })
  const base = (1n << 62n) + 1n
  const generations = Array(4).fill(0)
  let checked = 0,
    bytes = 0
  try {
    for (let r = 0; r < rounds; r++) {
      const expected = [],
        jobs = [],
        promises = []
      for (let j = 0; j < 4; j++) {
        const seed = r * 4 + j + 1
        const n = [1, 0, 17, CAP, 257, 31, CAP - 1, 1024, 73][seed % 9]
        const job = pool.reserve(n, base + BigInt(seed))
        ensure(job !== null, 'Reservation failed')
        ensure(job.generation === generations[job.slot] + 1, 'Generation omitted')
        generations[job.slot] = job.generation
        const input = job.input
        ensure(input.x.buffer === frames[job.slot].x.buffer, 'An input was staged')
        expected.push(fill(input, seed))
        jobs.push(job)
        promises.push(job.commit())
        rejects(() => job.input)
        rejects(() => job.commit())
      }
      ensure(pool.reserve(1) === null, 'Queue exceeded its bound')
      ensure(pool.stats.queued === 4 - workers, 'Unexpected queued count')
      const outputs = await Promise.all(promises)
      ensure(pool.reserve(1) === null, 'Unreleased output was reused')
      for (let j = 3; j >= 0; j--) {
        const result = outputs[j]
        ensure(
          result.generation === jobs[j].generation && result.slot === jobs[j].slot,
          'Mismatched physical ticket',
        )
        ensure(result.revision === base + BigInt(r * 4 + j + 1), 'Revision was narrowed')
        const view = result.bytes
        ensure(view.buffer === frames[result.slot].payload.buffer, 'An output was staged')
        compare(view, expected[j])
        checked++
        bytes += view.length
        result.release()
        rejects(() => result.bytes)
        rejects(() => result.release())
      }
    }
    const stats = pool.stats
    ensure(!stats.active && !stats.queued && stats.completed === checked, 'Credits lost')
    ensure(stats.backpressure === rounds * 2 && stats.peak === 4, 'Wrong pressure counters')
    ensure(
      stats.outputBytes === bytes && stats.inputBytes === (bytes / 5) * 9,
      'Incorrect copy accounting',
    )
    return { checked, bytes, generations, workers, stats }
  } finally {
    await pool.close()
  }
}

async function exerciseTransfer(module, rounds = 20) {
  const { packetViews, openTransfer } = await import('../examples/positions/transfer.mjs')
  const port = await openTransfer(module)
  let frame = packetViews(),
    checked = 0,
    bytes = 0
  try {
    for (let i = 0; i < rounds; i++) {
      const n = [1, 0, 17, CAP, 1024, 73][i % 6]
      const expected = fill({ x: frame.x.subarray(0, n), z: frame.z, flags: frame.flags }, i + 43)
      const pending = port.trySend(frame.x.buffer, n)
      ensure(frame.x.byteLength === 0, 'Sender retained its buffer')
      ensure(port.trySend(frame.x.buffer, n) === null, 'Transfer queue grew')
      const result = await pending
      compare(result.bytes, expected)
      checked++
      bytes += result.bytes.length
      frame = result.frame
    }
    return { checked, bytes }
  } finally {
    await port.close()
  }
}

const source = rd(new URL('../examples/positions/snapshot.vey', import.meta.url), 'utf8')
const base = new WebAssembly.Module(compile(source).bytes)
const grow = new WebAssembly.Module(
  compile(
    source.replace(
      'pub fn encode(n: int) -> int {',
      'list history: int[] limit 50000\npub fn encode(n: int) -> int {\n    if n > 1 && !history.reserve(25000) { return -1 }',
    ),
  ).bytes,
)
test('host columns have exact, disjoint types, lengths, offsets and backing stores', () => {
  const valid = slots(3)
  assert.equal(checkSlots(valid).length, 3)
  for (const [key, value] of [
    ['x', valid[0].x.subarray(1)],
    ['z', new Uint32Array(valid[0].z.buffer, 0, CAP)],
    ['flags', new Int8Array(valid[0].flags.buffer, 0, CAP)],
    ['flags', new Uint8Array(CAP)],
    ['payload', new Uint8Array(new SharedArrayBuffer(CAP * ROW))],
    ['x', valid[0].z],
    ['z', valid[1].z],
  ]) {
    const changed = [{ ...valid[0], [key]: value }, valid[1]]
    assert.throws(() => checkSlots(changed))
  }
  assert.throws(() => checkSlots([valid[0], valid[0]]), /overlap/)
  assert.throws(() => checkSlots([valid[0], structuredClone(valid[1])]), /one fixed/)
  assert.throws(() => slots(0), RangeError)
  assert.throws(() => slots(65), RangeError)
  assert.throws(() => validateControl(new Int32Array(16), 1))
  assert.throws(() => validateControl(control(2), 1))
  const store = new SharedArrayBuffer(SLOT_BYTES + 80)
  const frame = {}
  let offset = 64
  for (const [name, T, n] of fields) {
    frame[name] = new T(store, offset, n)
    offset += frame[name].byteLength
  }
  const [clean] = checkSlots([frame])
  const expected = fill(clean, 54)
  const kernel = instantiateEncoder(base)
  assert.throws(() => kernel.encode(frame, CAP), /validated/)
  assert.equal(kernel.encode(clean, CAP), CAP * ROW)
  compare(clean.payload, expected)
  const whole = new Uint8Array(store)
  assert(whole.slice(0, 64).every(x => x === 0) && whole.slice(-16).every(x => x === 0))
  if (typeof store.grow === 'function') {
    const grow = new SharedArrayBuffer(SLOT_BYTES, { maxByteLength: SLOT_BYTES * 2 })
    assert.throws(() => checkSlots([{ ...valid[0], x: new Int32Array(grow, 0, CAP) }]), /fixed/)
  }
})
test('metadata cannot reinterpret a byte column or exceed the static prefix', () => {
  const m = inspect(base)
  const change = fn => {
    const f = structuredClone(m)
    fn(
      f,
      f.arrays.find(d => d.name === 'flags'),
      f.arrays.find(d => d.name === 'x'),
    )
    assert.throws(() => layout(f, 65536))
  }
  for (const patch of [
    { ty: 'byte' },
    { storage: 'int' },
    { size: CAP - 1 },
    { stride: 4 },
    { bytes: CAP + 1 },
    { offset: 0 },
    { offset: -1 },
    { offset: NaN },
    { offset: 65536 },
    { kind: 'mask' },
    { shape: [CAP] },
    { flex: {} },
  ])
    change((m, a) => Object.assign(a, patch))
  change((m, a) => {
    delete a.storage
  })
  change((m, a, x) => {
    x.offset = 1
  })
  change((m, a, x) => {
    x.stride = 8
  })
  change((m, a, x) => {
    x.storage = 'real'
  })
  change((m, a, x) => {
    x.ty = 'bool'
    x.storage = 'int'
  })
  change(m => {
    m.arrays.pop()
  })
  change((m, a) => m.arrays.push(a))
  change(m => {
    m.memory = 4096
  })
  change(m => {
    m.functions[0].result = 'double'
  })
  change(m => {
    m.growth = { start: 32768, maximum: 90000, maximumPages: 2 }
  })
  const empty = new WebAssembly.Module(Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0))
  assert.throws(() => inspect(empty), /metadata/)
})
test('a stale or duplicate worker command cannot mutate a new generation', async () => {
  const frames = checkSlots(slots(1)),
    words = control(1)
  const worker = new Worker(new URL('../examples/positions/worker.mjs', import.meta.url), {
    type: 'module',
  })
  async function send(data) {
    const ready = once(worker, 'message')
    worker.postMessage(data)
    return (await ready)[0]
  }
  try {
    assert.equal((await send({ type: 'init', frames, words, module: base })).type, 'ready')
    for (let i = 1; i <= 200; i++) {
      const g = claim(words, 0)
      assert.equal(g, i)
      assert.equal(claim(words, 0), 0)
      const want = fill(
        { x: frames[0].x.subarray(0, 1), z: frames[0].z, flags: frames[0].flags },
        g,
      )
      frames[0].payload.fill(0x33, 0, 6)
      const message = { type: 'encode', slot: 0, generation: g, rows: 1 }
      assert(transition(words, 0, g, FILLING, READY))
      assert.equal((await send({ ...message, generation: g - 1 })).type, 'stale')
      assert(held(words, 0, g, READY))
      assert.equal(frames[0].payload[0], 0x33)
      assert.equal((await send(message)).type, 'result')
      assert(held(words, 0, g, DONE))
      assert.equal((await send(message)).type, 'stale')
      assert(transition(words, 0, g, DONE, READING))
      compare(frames[0].payload.subarray(0, 5), want)
      assert.equal(frames[0].payload[5], 0x33)
      assert(!transition(words, 0, g - 1, READING, FREE))
      assert(transition(words, 0, g, READING, FREE))
    }
  } finally {
    await worker.terminate()
  }
})
test('generation rollover retires instead of returning to zero', () => {
  const words = control(1)
  Atomics.store(words, 0, tag(LAST - 1, FREE))
  const g = claim(words, 0)
  assert.equal(g, LAST)
  assert.equal(transition(words, 0, g, FILLING, FREE), true)
  assert.equal(claim(words, 0), 0)
  assert.equal(phase(words, 0), RETIRED)
  assert.equal(claim(words, 0), 0)
  assert.throws(() => claim(words, 1))
  assert.throws(() => held(words, 0, LAST + 1, RUNNING))
  assert.throws(() => tag(-1, READY))
})
test('worker failures retire storage before stale output can become visible', () => {
  for (const action of [
    () => -55,
    () => 6,
    () => {
      throw Error('kernel failed')
    },
  ]) {
    const words = control(1),
      frames = checkSlots(slots(1)),
      generation = claim(words, 0)
    assert(transition(words, 0, generation, FILLING, READY))
    assert.throws(() =>
      processBatch(words, frames, { encode: action }, { slot: 0, generation, rows: 1 }),
    )
    assert.equal(phase(words, 0), RETIRED)
  }
})
test('reject invalid operands before starting. Cancel only work not yet dispatched', async () => {
  const frames = slots(3)
  const pool = await openPool(base, { frames, workers: 1 })
  try {
    await assert.rejects(openPool(base, { frames }), /in use/)
    for (const n of [-1, 0.5, CAP + 1, NaN, Infinity, '2']) assert.throws(() => pool.reserve(n))
    for (const revision of [-1n, 1n << 64n, 3, '4']) assert.throws(() => pool.reserve(1, revision))
    const a = pool.reserve(1),
      b = pool.reserve(2),
      c = pool.reserve(3)
    const expected = fill(a.input, 1)
    const running = a.commit()
    assert.equal(a.cancel(), false)
    const waiting = b.commit()
    assert.equal(pool.stats.queued, 1)
    assert.equal(b.cancel(), true)
    assert.equal(c.cancel(), true)
    assert.equal(b.cancel(), false)
    assert.equal(c.cancel(), false)
    assert.throws(() => c.input)
    await assert.rejects(waiting, /Cancelled/)
    const reply = await running
    compare(reply.bytes, expected)
    const held = reply.bytes.slice()
    for (let i = 0; i < 30; i++) {
      const next = pool.reserve(i)
      assert.notEqual(next.slot, reply.slot)
      const data = fill(next.input, i)
      const out = await next.commit()
      compare(out.bytes, data)
      out.release()
      compare(reply.bytes, held)
      assert.throws(() => out.bytes)
    }
    reply.release()
    assert.throws(() => reply.release())
    assert.equal(pool.stats.active, 0)
    assert.equal(pool.stats.cancelled, 2)
  } finally {
    await pool.close()
  }
  assert.throws(() => pool.reserve(1), /closed/)
  const fresh = await openPool(base, { frames })
  await fresh.close()
})
test('no packet is published after a late invalid row. The next valid batch succeeds', async () => {
  const frames = slots(1),
    pool = await openPool(base, { frames })
  try {
    for (const key of ['x', 'z'])
      for (const x of [32768, -32769, 2147483647, -2147483648]) {
        const job = pool.reserve(10)
        frames[0].payload.fill(0xab, 0, 50)
        fill(job.input, 1)
        job.input[key][9] = x
        await assert.rejects(job.commit(), RangeError)
        assert(frames[0].payload.subarray(0, 50).every(x => x === 0xab))
      }
    const good = pool.reserve(2, 0xffffffffffffffffn)
    good.input.x.set([-32768, 32767])
    good.input.z.set([0, -1])
    good.input.flags.set([255, 0])
    const result = await good.commit()
    assert.equal(result.revision, 0xffffffffffffffffn)
    compare(result.bytes, [0, 128, 0, 0, 255, 255, 127, 255, 255, 0])
    assert.equal(pool.stats.outputBytes, 10)
    assert.equal(pool.stats.rejected, 8)
    result.release()
  } finally {
    await pool.close()
  }
})
test('closing a pool rejects queued work and quarantines an abandoned frame', async () => {
  const frames = slots(4)
  const pool = await openPool(base, { frames })
  const tickets = Array.from({ length: 4 }, () => pool.reserve(1))
  const claims = tickets.slice(0, 3).map(t => assert.rejects(t.commit(), /closed/))
  await pool.close()
  await Promise.all(claims)
  assert.equal(pool.stats.closed, true)
  assert.throws(() => tickets[3].commit(), /Expired/)
  await assert.rejects(openPool(base, { frames }), /retired/)
  await pool.close()
})
test('a Wasm trap closes the pool with no replay', async () => {
  const src = source.replace(
    'pub fn encode(n: int) -> int {',
    'pub fn encode(n: int) -> int {\n    if n == 1 { return 1 / (n - 1) }',
  )
  const module = new WebAssembly.Module(compile(src).bytes)
  const frames = slots(2),
    pool = await openPool(module, { frames, workers: 1 })
  frames[0].payload.fill(99)
  const jobs = [pool.reserve(1), pool.reserve(2)]
  const outcomes = await Promise.allSettled(jobs.map(x => x.commit()))
  assert(outcomes.every(s => s.status === 'rejected'))
  assert(frames[0].payload.every(v => v === 99))
  assert(pool.stats.closed)
  await pool.close()
  await assert.rejects(openPool(module, { frames }), /retired/)
})
for (const [name, module] of [
  ['fixed', base],
  ['growing', grow],
]) {
  test(name + ' rebinds after repeated memory changes', async () => {
    const { exports } = new WebAssembly.Instance(module)
    const bound = bind(exports, inspect(module))
    const [frame] = checkSlots(slots(1))
    for (let i = 0; i < 128; i++) {
      const n = (i * 31) % CAP
      const want = fill({ x: frame.x.subarray(0, n), z: frame.z, flags: frame.flags }, i)
      const last = exports.memory.buffer
      if (i % 5 === 0) exports.memory.grow(0)
      assert.equal(bound.encode(frame, n), n * 5)
      compare(frame.payload.subarray(0, n * 5), want)
      if (i % 5 === 0) assert.equal(last.byteLength, 0)
    }
    assert.equal(bound.epoch, module === grow ? 28 : 27)
  })
  test(name + ' transfers and returns ownership of an ordinary buffer', async () => {
    assert.equal((await exerciseTransfer(module, 48)).checked, 48)
  })
  test(name + ' processes four slots on two independent worker threads', async () => {
    assert.equal((await exercise(module, { rounds: 100, workers: 2 })).checked, 400)
  })
}
test('transfer rejects a detached input, invalid rows and reuse after shutdown', async () => {
  const { packetViews, openTransfer } = await import('../examples/positions/transfer.mjs')
  const port = await openTransfer(base)
  const frame = packetViews()
  try {
    assert.throws(() => port.trySend(new ArrayBuffer(7), 1), /fixed/)
    assert.throws(() => port.trySend(frame.x.buffer, -1), /row count/)
    frame.z[0] = 32768
    await assert.rejects(port.trySend(frame.x.buffer, 1), RangeError)
    assert.throws(() => port.trySend(frame.x.buffer, 1), /fixed/)
    const ready = packetViews()
    const result = await port.trySend(ready.x.buffer, 0)
    assert.equal(result.bytes.length, 0)
  } finally {
    await port.close()
  }
  assert.throws(() => port.trySend(frame.x.buffer, 1), /closed/)
})

function hostArena() {
  // A pre-existing game can store each quantity in its own region.
  const pad = 64
  const buffer = new SharedArrayBuffer(2 * SLOT_BYTES + 8 * pad)
  const views = [{}, {}]
  new Uint8Array(buffer).fill(0xc3)
  const guards = []
  let offset = 0
  for (const [name, T, count] of [
    ['z', Int32Array, CAP],
    ['x', Int32Array, CAP],
    ['payload', Uint8Array, CAP * ROW],
    ['flags', Uint8Array, CAP],
  ]) {
    for (let i = 0; i < 2; i++) {
      guards.push(new Uint8Array(buffer, offset, pad))
      offset += pad
      views[i][name] = new T(buffer, offset, count)
      offset += views[i][name].byteLength
    }
  }
  assert.equal(offset, buffer.byteLength)
  return { views, guards }
}
test('app-owned columns with gaps preserve guard bytes and the active prefix', async () => {
  const { views, guards } = hostArena()
  const pool = await openPool(base, { frames: views, workers: 2 })
  try {
    const first = pool.reserve(7, 9007199254740993n)
    const second = pool.reserve(513, 9007199254740994n)
    const e1 = fill(first.input, 7),
      e2 = fill(second.input, 513)
    assert.equal(first.input.x.byteOffset, views[0].x.byteOffset)
    assert.equal(first.input.flags.buffer, views[0].flags.buffer)
    const replies = await Promise.all([first.commit(), second.commit()])
    let last = 0n,
      seen = 0
    // Deliver the later frame first. The consumer owns the ordering policy.
    for (const result of replies.reverse()) {
      try {
        const data = result.bytes
        compare(data, result.slot === 0 ? e1 : e2)
        assert.equal(data.byteOffset, views[result.slot].payload.byteOffset)
        if (result.revision > last) {
          last = result.revision
          seen++
        }
      } finally {
        result.release()
      }
    }
    assert.equal(seen, 1)
    assert.equal(last, 9007199254740994n)
    assert(guards.every(g => g.every(b => b === 0xc3)))
    assert(views[0].payload.subarray(7 * ROW).every(x => x === 0xc3))
    assert(views[1].payload.subarray(513 * ROW).every(x => x === 0xc3))
    assert.equal(pool.stats.inputBytes, (7 + 513) * 9)
    assert.equal(pool.stats.outputBytes, (7 + 513) * 5)
  } finally {
    await pool.close()
  }
})
test('input getters and returned handles are invalid across several physical slot reuses', async () => {
  const arena = slots(1)
  const pool = await openPool(base, { frames: arena })
  const first = pool.reserve(1)
  fill(first.input, 1)
  const original = await first.commit()
  original.release()
  for (let i = 0; i < 32; i++) {
    const current = pool.reserve(1)
    assert.equal(current.generation, i + 2)
    assert.throws(() => first.commit(), /Expired/)
    assert.equal(first.cancel(), false)
    assert.throws(() => original.release(), /Expired/)
    const want = fill(current.input, i)
    const result = await current.commit()
    assert.throws(() => original.bytes, /Expired/)
    compare(result.bytes, want)
    result.release()
  }
  await pool.close()
  const fresh = await openPool(base, { frames: arena })
  try {
    const current = fresh.reserve(1)
    assert.throws(() => original.release(), /Expired/)
    assert.equal(current.cancel(), true)
  } finally {
    await fresh.close()
  }
})
test('missing metadata is rejected during worker startup', async () => {
  const stripped = new WebAssembly.Module(compile(source, { metadata: false }).bytes)
  assert.equal(WebAssembly.Module.customSections(stripped, 'veyra').length, 0)
  await assert.rejects(openPool(stripped, { frames: slots(1) }), /metadata/)
})
test('invalid queue settings fail before claiming storage', async () => {
  const frames = slots(2)
  for (const workers of [0, 3, -1, 1.5, NaN])
    await assert.rejects(openPool(base, { frames, workers }), RangeError)
  for (const timeout of [0, -1, 1.1, 2 ** 31])
    await assert.rejects(openPool(base, { frames, timeout }), RangeError)
  const pool = await openPool(base, { frames, workers: 1 })
  await pool.close()
})
