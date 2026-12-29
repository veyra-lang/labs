// Build a receipt from the original per-frame samples. Timing is always
// sequential and never installs the slower WebGL readback instrumentation.
import { readFileSync as read, writeFileSync as write, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const args = process.argv.slice(2)
const root = args.find(arg => arg.startsWith('http')) ?? 'http://127.0.0.1:42173/'
const out = args.find(arg => arg.startsWith('--out='))?.slice(6) ?? '.tmp/blast-proof'
const timing = args.includes('--timing')
const memory = args.includes('--memory')
const verify = args.includes('--check') || (!timing && !memory)
const hash = data => createHash('sha256').update(data).digest('hex')
const html = read('docs/d/islands/index.html')
const pageSha256 = hash(html)
const engines = [
  ['chromium', [], 4],
  ['webkit', ['--webkit'], 2],
  ['software', ['--software'], 2],
]
const measures = engines.flatMap(([key, options, cases]) =>
  [false, true].map(aerial => ({
    file: key + (aerial ? '-aerial' : '-close') + '.json',
    options: [
      ...options,
      key === 'chromium' ? '--retina' : '--wide',
      ...(aerial ? ['--aerial'] : []),
    ],
    cases,
    aerial,
  })),
)
const accuracy = engines.map(([key, options]) => ({ file: key + '-memory.json', options }))
const failures = []
function run(script, tasks) {
  const local = new URL(root)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(local.hostname), 'Use a local game server')
  mkdirSync(out, { recursive: true })
  for (const { file, options } of tasks) {
    console.log(new Date().toISOString(), file)
    const result = spawnSync(
      process.execPath,
      ['tools/' + script + '.mjs', root, ...options, '--file=' + join(out, file)],
      { stdio: 'inherit' },
    )
    if (result.status !== 0) failures.push(file)
  }
}
if (timing) run('blast-frames', measures)
if (memory) run('blast-memory', accuracy)
assert.deepEqual(failures, [], 'Every requested profile must pass independently')

const files = {}
function receipt(file) {
  const bytes = read(join(out, file))
  files[file] = { sha256: hash(bytes), bytes: bytes.byteLength }
  return JSON.parse(bytes)
}
function calculate(frames, index = 0) {
  const ms = frames.map(row => row[index]).sort((a, b) => a - b)
  const total = ms.reduce((a, b) => a + b, 0)
  assert.ok(ms.length && ms[0] >= 0 && total > 0)
  const q = p => +ms[Math.ceil(p * ms.length) - 1].toFixed(2)
  return {
    frames: ms.length,
    fps: +((1000 * ms.length) / total).toFixed(2),
    p50: q(0.5),
    p95: q(0.95),
    p99: q(0.99),
    max: q(1),
    over25: ms.filter(v => v > 25).length,
    over50: ms.filter(v => v > 50).length,
    peak: Math.max(...frames.map(row => row[1])),
    draws: Math.max(...frames.map(row => row[2])),
  }
}
function summarize({ file, cases, aerial }) {
  const data = receipt(file)
  assert.equal(data.summaries.length, cases)
  assert.equal(data.rounds, 3)
  assert.equal(data.aerial, aerial)
  assert.equal(data.software, file.startsWith('software-'))
  assert.equal(data.browser, file.startsWith('webkit-') ? 'webkit' : 'chromium')
  const seen = new Set()
  return data.summaries.map(s => {
    assert.equal(s.pageSha256, pageSha256, 'Rebuild or rerun the measured game page')
    assert.equal(s.blocks, 78263)
    assert.equal(s.rows.length, data.rounds)
    assert.equal(s.actualDpr, s.dpr)
    assert.equal(s.activeStreamCapacity, s.blocks * 8)
    assert.equal(s.backend, data.software ? 'raster' : 'webgl')
    const key = [s.width, s.height, s.dpr, s.slowdown].join('x')
    assert.ok(!seen.has(key))
    seen.add(key)
    const expected = data.software
      ? ['360x690x1x1', '1440x900x1x1']
      : data.browser === 'webkit'
        ? ['390x844x2x1', '1440x900x1x1']
        : ['1440x900x1x1', '1440x900x2x1', '390x844x3x4', '320x568x2x6']
    assert.ok(expected.includes(key))
    for (const run of s.rows) {
      assert.equal(run.steady.length, 130)
      assert.ok(run.burst.length)
      assert.equal(run.left, 0)
      assert.equal(run.broken, s.blocks)
      assert.equal(run.launched, s.blocks)
      let last = 0
      for (const row of [...run.steady, ...run.burst]) {
        assert.equal(row.length, data.samples.length)
        assert.ok(row.every(Number.isFinite))
        assert.ok(row[2] <= 7 && row[9] > 0 && row[10] > 0)
        assert.equal(row[6], row[7])
        assert.equal(row[3] + row[12], s.blocks)
        assert.equal(row[1] + row[13], row[12])
        assert.equal(row[14], s.gameBytes)
        assert.ok(row[12] >= last)
        last = row[12]
      }
      assert.equal(Math.max(...run.burst.map(row => row[6])), s.blocks)
      assert.equal(run.burst.at(-1)[1], 0)
      assert.equal(run.burst.at(-1)[13], s.blocks)
    }
    const burst = s.rows.flatMap(row => row.burst)
    const baseline = s.rows.flatMap(row => row.steady)
    const dense = burst.filter(row => row[1] > 0.75 * s.blocks)
    assert.deepEqual(s.baseline, calculate(baseline))
    assert.deepEqual(s.explosion, calculate(burst))
    assert.deepEqual(s.dense, calculate(dense))
    assert.deepEqual(s.callback, calculate(burst, 5))
    const dimensions = {}
    for (const row of burst) {
      const key = row[9] + '×' + row[10]
      dimensions[key] = (dimensions[key] ?? 0) + 1
    }
    const nativeFrames = burst.filter(
      row => row[9] === s.width * s.dpr && row[10] === s.height * s.dpr,
    ).length
    assert.equal(nativeFrames, s.resolution.nativeFrames)
    const result = {
      file,
      browser: data.browser,
      version: data.version,
      device: data.device,
      os: data.os,
      graphics: s.graphics,
      backend: s.backend,
      view: aerial ? 'aerial' : 'close',
      viewport: [s.width, s.height],
      density: s.dpr,
      cpuSlowdown: s.slowdown,
      dimensions,
      nativeFrames,
      softwareFrames: burst.filter(row => row[8]).length,
      perRun: s.rows.map(row => calculate(row.burst)),
      baseline: s.baseline,
      blast: s.explosion,
      dense: s.dense,
      callbacks: s.callback,
    }
    console.log(file, key, result.blast.fps, result.dense.fps, dimensions)
    return result
  })
}
function storage({ file }) {
  const data = receipt(file)
  assert.equal(data.pageSha256, pageSha256)
  assert.equal(data.seed, 902)
  assert.ok(data.intact)
  assert.equal(data.runs.length, 3)
  assert.equal(data.backend, file.startsWith('software-') ? 'raster' : 'webgl')
  assert.equal(data.engine, file.startsWith('webkit-') ? 'webkit' : 'chromium')
  const [initial, reserved] = data.phases
  assert.equal(initial.blocks, 78263)
  assert.equal(reserved.trajectoryCapacity, initial.blocks * 8)
  assert.equal(reserved.pendingCapacity, initial.blocks * 12)
  for (const phase of data.phases.slice(1)) {
    assert.equal(phase.gameBytes, reserved.gameBytes)
    assert.equal(phase.error, 0)
    assert.equal(phase.bufferCount, phase.counters.buffers)
    if (phase.name.startsWith('released-')) {
      assert.equal(phase.launched, initial.blocks)
      assert.equal(phase.bufferBytes, reserved.bufferBytes)
    }
  }
  assert.equal(data.phases.filter(p => p.name.startsWith('released-')).length, 3)
  for (const run of data.runs) {
    assert.equal(run.cells.length, 27)
    assert.ok(run.cells.every(n => n > 0))
    assert.equal(
      run.cells.reduce((a, b) => a + b, 0),
      initial.blocks,
    )
    assert.equal(run.rows.at(-1)[1], initial.blocks)
    assert.ok(run.rows.every(row => row[1] + row[3] === initial.blocks))
    if (data.backend === 'webgl') {
      assert.equal(
        run.rows.reduce((n, row) => n + row[4], 0),
        initial.blocks * 8,
      )
      assert.equal(run.flightBytes, reserved.trajectoryCapacity)
    }
  }
  for (const key of ['buffers', 'programs', 'textures', 'targets'])
    assert.equal(data.released[key], 0)
  if (data.recovery) assert.equal(data.recovery.different, 0)
  return {
    file,
    backend: data.backend,
    checksum: data.checksum,
    initial,
    reserved,
    released: data.phases.find(p => p.name === 'released-1'),
    recovery: data.recovery ?? null,
    restoredExactly: data.intact,
  }
}
if (verify) {
  const runs = measures.flatMap(summarize)
  const allocations = accuracy.map(storage)
  assert.equal(new Set(allocations.map(a => a.checksum)).size, 1)
  const count = runs.reduce((sum, r) => sum + r.perRun.length, 0)
  const receipt = {
    pageSha256,
    seed: 902,
    islands: 27,
    blocks: 78263,
    count,
    timing:
      'Headless animation callback cadence. Each round warms up for 12 callbacks, records 130 idle intervals and retains every interval from activation through the last moving block. Dense means more than 75% of the original blocks moving.',
    devices:
      'Phone sizes and pixel densities are browser emulation on the host. Chromium slowdown is CPU throttling only. SwiftShader selects the separate Veyra software rasterizer. Graphics strings are the browser’s own description.',
    storage:
      'Separate frozen-clock runs. Byte counts cover exported game and software linear memories, the transform workspace, the world snapshot and WebGL buffer stores. Array capacities and used prefixes belong to those memories. Excludes GPU textures, surfaces, driver overhead, JS heap, other modules and process RSS.',
    files,
    runs,
    allocations,
  }
  assert.equal(count, 48)
  write(join(out, 'summary.json'), JSON.stringify(receipt, null, 2) + '\n')
  console.log(
    'Verified',
    count,
    'full explosions and',
    allocations.length * 3,
    'instrumented replays',
  )
}
