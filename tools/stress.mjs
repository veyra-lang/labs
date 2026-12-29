// Process counters include the driver, VM, compiled code and allocator caches.
// Linear-memory bounds are checked separately from garbage-collected storage.
import { load, compile, instantiate, Timeline, LiveModule } from '../src/index.mjs'
import { readFileSync as read, writeFileSync as write, mkdirSync } from 'node:fs'
import { cpus, platform, arch } from 'node:os'
import { setImmediate as yieldLoop } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { createSheet } from '../packages/tools/index.mjs'
import { Game, arenaProject, arenaRun } from '../packages/engine/play/index.mjs'
import { compareRuns } from '../packages/engine/compare.mjs'
import { rowLayout } from '../packages/react/layout.mjs'

if (!global.gc) throw Error('Use node --expose-gc tools/stress.mjs')
const report = {
  when: new Date().toISOString(),
  os: platform() + ' ' + arch(),
  cpu: cpus()[0].model,
  node: process.version,
  tests: [],
}
const readSource = f => read(f, 'utf8')
const tick = async () => {
  for (let i = 0; i < 3; i++) {
    global.gc()
    await yieldLoop()
  }
  const { rss, heapUsed, external, arrayBuffers } = process.memoryUsage()
  return { rss, heapUsed, external, arrayBuffers }
}
const events = []
async function stress(name, ops, batches, fn, final) {
  for (let j = 0; j < 2; j++) fn(ops)
  const before = await tick(),
    measurements = []
  let total = 0
  for (let i = 0; i < batches; i++) {
    const t = performance.now()
    fn(ops)
    total += performance.now() - t
    measurements.push(await tick())
  }
  const after = measurements.at(-1),
    delta = Object.fromEntries(Object.keys(before).map(k => [k, after[k] - before[k]]))
  const extra = final?.() || {}
  report.tests.push({
    name,
    operations: ops * batches,
    ms: total,
    before,
    after,
    delta,
    measurements,
    ...extra,
  })
  console.log(name, ops * batches, delta)
}
async function fixed(path, name, ops, prepare, action) {
  const vm = load(readSource(path))
  const e = vm.exports,
    mem = e.memory,
    buffer = mem?.buffer
  if (mem) {
    // Meshing is fixed-size. The optional debris system may reserve storage
    // explicitly, so try one page past the declared maximum, never a valid
    // growth request that would detach the host's current view.
    const extra =
      (vm.manifest.growth?.maximumPages ?? buffer.byteLength / 65536) - buffer.byteLength / 65536
    assert.ok(extra >= 0)
    assert.throws(() => mem.grow(extra + 1), RangeError)
    assert.equal(mem.buffer, buffer)
  }
  prepare?.(e)
  await stress(
    name,
    ops,
    12,
    n => {
      action(e, n)
      assert.equal(mem?.buffer, buffer)
      for (const a of Object.values(vm.arrays))
        if (a instanceof Float32Array || a instanceof Float64Array)
          assert.ok(a.every(Number.isFinite), path + ' produced a non-finite value')
    },
    () => ({
      memory: vm.manifest.memory,
      ...vm.manifest.footprint,
      bufferReplaced: false,
      ...(vm.manifest.growth ? { maximumPages: vm.manifest.growth.maximumPages } : {}),
    }),
  )
}
const small = load('pub fn add(a:int,b:int)->int=a+b')
assert.equal(small.exports.memory, undefined)
await stress(
  'No-buffer arithmetic',
  1000000,
  12,
  n => {
    let out = 0
    for (let i = 0; i < n; i++) out = small.exports.add(out, i)
    assert.equal(out, ((n * (n - 1)) / 2) | 0)
  },
  () => ({ memory: small.manifest.memory, ...small.manifest.footprint }),
)
await fixed(
  'bench/kernels.vey',
  '1,048,576 packed predicates',
  2500,
  e => {},
  (e, n) => {
    for (let i = 0; i < n; i++) e.scan()
  },
)
await fixed(
  'gallery/rows/sim.vey',
  'Million-row filter and reductions',
  36,
  e => e.sample(),
  (e, n) => {
    for (let i = 0; i < n; i++) {
      e.filterX(i, 61)
      e.filterY(12, 54)
      e.aggregate()
    }
  },
)
await fixed(
  'gallery/islands/sim.vey',
  'Voxel meshing and invalidation',
  500,
  e => e.init(902, false),
  (e, n) => {
    for (let i = 0; i < n; i++) {
      e.Land_set(32, 64, 32, i & 1)
      e.Land_mesh(i % 500)
    }
  },
)
{
  const { exports: game, manifest: map } = load(readSource('gallery/islands/sim.vey'))
  game.init(902, false)
  const initial = game.memory.buffer.byteLength
  assert.ok(game.beginBlast())
  const pool = game.memory.buffer
  assert.ok(pool.byteLength > initial && pool.byteLength <= map.growth.maximumPages * 65536)
  for (let trial = 0; trial < 32; ++trial) {
    game.endBlast()
    assert.ok(game.beginBlast())
    assert.equal(game.memory.buffer, pool)
  }
  report.debris = {
    initial,
    reserved: pool.byteLength,
    maximum: map.growth.maximumPages * 65536,
    repeats: 32,
  }
}
await fixed(
  'gallery/draw/sim.vey',
  'Local classifier inference',
  8000,
  e => e.train(2800),
  (e, n) => {
    for (let i = 0; i < n; i++) {
      e.sample(i & 3, 0.18)
      assert.equal(e.classify(72), i & 3)
    }
  },
)
await fixed(
  'gallery/wind/sim.vey',
  'Fluid steps',
  350,
  e => e.init(0),
  (e, n) => {
    e.advance(n)
    assert.equal(e.repairs.value, 0)
  },
)
{
  const vm = load(readSource('gallery/silk/sim.vey')),
    e = vm.exports
  const timeline = new Timeline(vm, { steps: 480, maxBytes: 1 << 20 })
  const bytes = timeline.data.byteLength + timeline.values.byteLength
  await stress(
    'Bounded rewind',
    10000,
    12,
    n => {
      for (let i = 0; i < n; i++) {
        if (!(i % 80)) {
          e.reset(0)
          e.grab()
        }
        timeline.save()
        e.step()
        if (i % 10 === 9) timeline.rewind(4)
      }
      assert.ok(timeline.length <= timeline.capacity)
      assert.equal(timeline.data.byteLength + timeline.values.byteLength, bytes)
    },
    () => ({ capacity: timeline.capacity, historyBytes: bytes }),
  )
}
{
  const source = 'state value=0 buffer t:int[128] pub fn step(){value+=1 t[0]=value}'
  const live = new LiveModule(source)
  let steps = 0
  await stress('Edit, execute, undo', 60, 10, n => {
    for (let i = 0; i < n; i++) {
      live.replace(source + '\n// revision ' + i)
      live.call('step')
      steps++
      assert.ok(live.undo())
      assert.equal(live.vm.arrays.t[0], steps)
    }
  })
}
{
  const compiled = compile('buffer a:real[262144] pub fn put(i:int){a[i]=1.0}')
  const module = new WebAssembly.Module(compiled.bytes)
  await stress('Create and release 1 MiB instances', 60, 12, n => {
    for (let i = 0; i < n; i++) {
      const vm = instantiate(module)
      vm.call('put', i)
      assert.equal(vm.arrays.a[i], 1)
    }
  })
}
{
  const sheet = createSheet([3, 5, ['*', 0, 1], ['+', 2, 2]])
  const layout = rowLayout(1000000, 24)
  await stress(
    'Subscribe, update, unsubscribe and locate a row',
    25000,
    12,
    n => {
      let changes = 0
      for (let i = 0; i < n; i++) {
        const off = sheet.subscribe(() => changes++)
        sheet.set(0, i)
        off()
        const index = (i * 9901) % layout.length
        assert.equal(layout.index(layout.offset(index)), index)
      }
      assert.equal(changes, n)
    },
    () => ({ memory: sheet.bytes + layout.bytes }),
  )
}
{
  const fresh = new WebAssembly.Module(compile(readSource('examples/grow.vey')).bytes)
  let peak = 0
  await stress(
    'Empty, grow, reuse and release list storage',
    24,
    12,
    n => {
      for (let i = 0; i < n; i++) {
        const vm = instantiate(fresh)
        assert.equal(vm.exports.memory.buffer.byteLength, 0)
        assert.equal(vm.call('main', 100001), 99999)
        const block = vm.exports.memory.buffer
        peak = Math.max(peak, block.byteLength)
        assert.equal(vm.call('main', 3), 2)
        assert.equal(vm.exports.memory.buffer, block)
        assert.ok(block.byteLength <= vm.manifest.growth.maximumPages * 65536)
      }
    },
    () => ({ initialBytes: 0, peakBytes: peak }),
  )
}
{
  const project = arenaProject()
  const run = arenaRun()
  const replay = new Game(project)
  const loop = replay.loop
  const checkpoints = loop.frameBytes
  let high = 0
  await stress(
    'Rewind an arena and branch the command stream',
    12,
    10,
    n => {
      for (let i = 0; i < n; i++) {
        if (replay.tick + 240 > run.length) replay.reset()
        const start = replay.tick
        for (const word of run.subarray(start, start + 240)) replay.step(word)
        const end = replay.state
        replay.seek(start + 120)
        for (const word of run.subarray(start + 120, start + 240)) replay.step(word)
        assert.deepEqual(replay.state, end)
        high = Math.max(high, loop.historyBytes)
        assert.ok(loop.historyBytes <= 6 * 1024 * 1024 + 36000 * 4)
        assert.equal(loop.frameBytes, checkpoints)
      }
    },
    () => ({ maxRetainedTapeBytes: high, bytesPerCheckpoint: checkpoints }),
  )
  replay.dispose()
}
{
  const module = new WebAssembly.Module(compile('state t=0 pub fn step(i:int){ t+=i }').bytes)
  const commands = Int32Array.from({ length: 3600 }, (_, i) => i & 31)
  const create = () => {
    const vm = instantiate(module)
    return {
      step: n => vm.call('step', n),
      get state() {
        return { t: vm.exports.t.value }
      },
    }
  }
  let bytes
  await stress(
    'Compare and release two recordings',
    10,
    10,
    n => {
      for (let i = 0; i < n; i++) {
        const r = compareRuns(commands, create, create)
        assert.equal(r.count, 0)
        assert.equal(r.bytes, 3601 * 17)
        bytes = r.bytes
      }
    },
    () => ({ fields: 1, comparisonBytes: bytes, ticks: commands.length }),
  )
}
report.processMaxRssKiB = process.resourceUsage().maxRSS
const out = process.argv.includes('--check') ? '.tmp' : 'results'
mkdirSync(out, { recursive: true })
write(out + '/memory.json', JSON.stringify(report, null, 2) + '\n')
