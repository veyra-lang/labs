import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate, Timeline } from '../src/index.mjs'
import { samples, trajectories } from '../gallery/orbit/cohort.mjs'

const source = read(new URL('../gallery/orbit/sim.vey', import.meta.url), 'utf8')
const module = compile(source)
function prepare() {
  const vm = instantiate(module),
    e = vm.exports
  e.reset(95)
  e.firstGroup()
  return vm
}
function advance(vm, count = 5, step = 0.012) {
  const e = vm.exports
  e.centres(count * step)
  for (let i = 0; i < count; i++) e.step(step)
  e.follow(count, step)
}

test('screen selection ranks the nearest visible stars without changing the prior group on a miss', () => {
  const artifact = compile(source, { tests: true })
  for (const entry of artifact.manifest.tests) instantiate(artifact).call(entry.name)
  const { exports: e, arrays: a } = prepare()
  const transform = a.projection
  transform.set([
    0.003, -0.00056, 0.0004, 0.00005, 0.001, 0.0075, 0.0001, 0.001, -0.003, 0.0001, 0.003, -0.0017,
    0.07, 0.11, 0.08, 1,
  ])
  const px = 0.38,
    py = 0.21,
    aspect = 1.61,
    r = 0.06
  let ranked = []
  for (let i = 0; i < a['star.x'].length; i++) {
    const x = a['star.x'][i],
      y = a['star.y'][i],
      z = a['star.z'][i]
    const axis = j =>
      transform[j] * x + transform[j + 4] * y + transform[j + 8] * z + transform[j + 12]
    const w = axis(3)
    if (w <= 0 || Math.max(Math.abs(axis(0)), Math.abs(axis(1)), Math.abs(axis(2))) > w) continue
    const d = Math.hypot((axis(0) / w - px) * aspect, axis(1) / w - py)
    if (d <= r) ranked.push([i, d])
  }
  ranked = ranked
    .sort((a, b) => a[1] - b[1])
    .slice(0, 8)
    .map(([id]) => id)
  assert.equal(e.selectAt(px, py, r, aspect), 8)
  assert.deepEqual([...a['twin.id']], ranked)
  assert.equal(e.selectAt(-0.97, 0.94, 0.0001, aspect), 0)
  assert.deepEqual([...a['twin.id']], ranked)
  transform[14] = 3
  assert.equal(e.selectAt(px, py, 1, aspect), 0)
  assert.equal(e.selected.value, 8)
})

test('alternate integration agrees exactly with a full independent star field for both core settings', () => {
  for (const active of [0, 1]) {
    const vm = prepare(),
      other = prepare(),
      e = vm.exports,
      a = vm.arrays
    for (let i = 0; i < 6; i++) {
      advance(vm)
      advance(other)
    }
    e.fork(active)
    other.exports.fork(1 - active)
    assert.equal(e.meanGap.value, 0)
    assert.equal(e.records.value, 1)
    for (let i = 0; i < 63; i++) {
      const n = 1 + (i % 6),
        dt = 0.009 + (i % 3) * 0.001
      e.gravity.value = other.exports.gravity.value = i < 31 ? 1 : 1.75
      advance(vm, n, dt)
      advance(other, n, dt)
    }
    const gaps = []
    for (const [j, id] of a['twin.id'].entries()) {
      for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz']) {
        assert.equal(a['twin.' + k][j], other.arrays['star.' + k][id])
        assert.equal(other.arrays['twin.' + k][j], a['star.' + k][id])
      }
      gaps.push(Math.hypot(...['x', 'y', 'z'].map(k => a['twin.' + k][j] - a['star.' + k][id])))
    }
    assert.ok(e.meanGap.value > 1)
    assert.ok(Math.abs(e.meanGap.value - gaps.reduce((a, b) => a + b) / 8) < 1e-4)
    assert.ok(Math.abs(e.peakGap.value - Math.max(...gaps)) < 1e-4)
    e.reset(88)
    assert.equal(e.records.value, 0)
    assert.equal(e.selected.value, 0)
  }
})

test('orbit CSV and render geometry agree after the trail history wraps, including unsampled current state', () => {
  const vm = prepare(),
    e = vm.exports,
    a = vm.arrays
  const tracks = trajectories(vm)
  e.fork(0)
  for (let i = 0; i < 210; i++) advance(vm)
  advance(vm, 1, 0.005)
  const frames = samples(vm)
  assert.equal(frames.length, tracks.slots + 1)
  assert.equal(frames.at(-1), -1)
  const lines = new Float32Array(tracks.slots * tracks.group * 6)
  const tips = new Float32Array(tracks.group * 3)
  const rows = tracks
    .csv()
    .trim()
    .split('\n')
    .slice(1)
    .map(row => row.split(',').map(Number))
  assert.equal(rows.length, frames.length * 8)
  for (const both of [true, false]) {
    assert.equal(tracks.geometry(both, lines, tips), tracks.slots * tracks.group * 2)
    for (let i = 0; i < 8; i++) {
      let lastTime = -1
      for (let j = 0; j < frames.length; j++) {
        const row = rows[8 * j + i]
        assert.equal(row[0], j)
        assert.ok(row[1] > lastTime)
        lastTime = row[1]
        assert.equal(row[2], a['twin.id'][i])
        assert.equal(row[9], Math.hypot(row[3] - row[6], row[4] - row[7], row[5] - row[8]))
        assert.equal(row[12], 1)
        const offset = both ? 3 : 6
        const base = (i * tracks.slots + j) * 6
        for (let k = 0; k < 3; k++) {
          const value = row[offset + k]
          if (j < tracks.slots) assert.equal(lines[base + k], value)
          if (j > 0) assert.equal(lines[base - 3 + k], value)
          if (j === tracks.slots) assert.equal(tips[3 * i + k], value)
        }
      }
      assert.equal(lastTime, e.time.value)
    }
  }
})

test('rewind restores all selected trajectories, core state, clock and physical parameters within 36 MiB', () => {
  const vm = prepare(),
    e = vm.exports
  const history = new Timeline(vm, { steps: 9, maxBytes: 36 * 1024 * 1024 })
  assert.equal(history.capacity, 9)
  const tracks = trajectories(vm)
  e.gravity.value = 1.75
  for (let i = 0; i < 30; i++) advance(vm)
  history.save()
  const prior = tracks.csv(),
    mean = e.meanGap.value
  e.gravity.value = 0.25
  e.fork(0)
  for (let i = 0; i < 23; i++) advance(vm)
  assert.notEqual(tracks.csv(), prior)
  assert.equal(history.rewind(), 1)
  assert.equal(e.gravity.value, 1.75)
  assert.equal(e.companion.value, 1)
  assert.equal(e.meanGap.value, mean)
  assert.equal(tracks.csv(), prior)
})
