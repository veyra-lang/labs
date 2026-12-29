import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate, voxelWorld } from '../src/index.mjs'
import { archive, restore, BrushLog } from '../gallery/islands/session.mjs'
import { submitPaths } from '../gallery/islands/blast-raster.mjs'
import { colors } from '../gallery/islands/scene.mjs'
import { Perspective } from '../packages/engine/render/index.mjs'

const code = name => compile(read('gallery/islands/' + name + '.vey', 'utf8'))
const simulation = code('sim'),
  raster = code('raster')
function world(seed = 902) {
  const vm = instantiate(simulation)
  vm.exports.init(seed, true)
  return vm
}
function ready(vm) {
  const { exports: e } = vm
  assert.ok(e.beginBlast())
  for (let i = 0; i < 300; ++i) if (e.prepareBlast(6)) return
  assert.fail('Preparation did not finish')
}
const slots = place => (place & 255) + 160 * (((place >>> 16) & 255) + 160 * ((place >>> 8) & 255))
function ignite(vm, x = 80, z = 80) {
  const { exports: e } = vm
  assert.ok(e.shatter(x, Math.max(0, e.Land_top(x, z)), z))
  assert.ok(!e.shatter(80, 34, 80))
  assert.ok(!e.arm(80, 34, 80, 7))
  const n = e.Land_solid.value
  for (let i = 0; i < 90; ++i) {
    if (e.primeWave(12)) break
    assert.equal(e.Land_solid.value, n)
  }
  assert.equal(e.planned.value, n)
  assert.ok(e.waveReady.value)
}
function finish(vm, work = 2400) {
  const { exports: e } = vm
  const n = e.Land_solid.value
  const reserved = e.memory.buffer
  for (let i = 0; i < 1700; ++i) {
    const last = e.birthCount.value
    e.blastStep(1 / 120, work)
    assert.ok(e.birthCount.value - last <= work)
    assert.equal(e.birthCount.value + e.Land_solid.value, n)
    assert.equal(e.moving.value + e.fallen.value, e.birthCount.value)
    if (!e.blastActive.value && !e.moving.value && !e.airborne.value) break
  }
  assert.equal(e.memory.buffer, reserved)
  assert.equal(e.Land_solid.value, 0)
  assert.equal(e.fallen.value, n)
  assert.equal(e.birthCount.value, n)
  assert.equal(e.blastBroken.value, e.launched.value)
  assert.equal(e.launched.value, e.localBroken.value + n)
  assert.ok(vm.arrays.Land_cells.every(id => id === 0))
  assert.ok(vm.arrays.Land_filled.every(n => n === 0))
}
function verifyLaunches(vm, cells) {
  const { exports: e, arrays: a } = vm
  const data = a._seq_paths_data
  const plateCounts = new Int32Array(27)
  let previous = -1
  const expected = cells.slice()
  for (let i = 0; i < e.birthCount.value; ++i) {
    const place = data[2 * i],
      motion = data[2 * i + 1],
      idx = slots(place),
      id = place >>> 24
    assert.ok(id > 0 && id < 26)
    assert.equal(expected[idx], id)
    expected[idx] = 0
    const tick = motion >>> 24
    const plate = a.plate[idx % 25600]
    assert.ok(tick >= a['pocket.trigger'][plate])
    assert.ok(tick >= previous)
    previous = tick
    plateCounts[plate]++
    assert.notEqual(motion & 0xffffff, 0x808080)
    for (let axis = 0; axis < 3; ++axis) {
      const start = ((place >>> (axis * 8)) & 255) + 0.5
      const speed = (((motion >>> (axis * 8)) & 255) - 128) * 0.5
      const t = 0.6
      const expected = start + ((speed - (axis === 1 ? 17 * t : 0)) * t) / (1 + 0.22 * t)
      assert.ok(Math.abs(e.bodyPosition(i, axis, tick / 96 + t) - expected) < 0.0001)
      assert.equal(e.bodyPosition(i, axis, -1), start)
    }
    assert.ok(e.bodyPosition(i, 1, e.blastAge.value) < -31.999)
  }
  assert.ok(plateCounts.every(n => n > 0))
  assert.ok(expected.every(id => id === 0))
}

test('Skyloam releases every original block on all 27 islands exactly once, including buried rock', () => {
  const vm = world(),
    { exports: e, arrays: a } = vm
  const before = a.Land_cells.slice()
  const centres = ['x', 'y', 'z'].map(k => a['pocket.' + k].slice())
  assert.equal(e.Land_solid.value, 78263)
  assert.equal(e.pockets.value, 27)
  ready(vm)
  assert.equal(e.crustStep.value, 1)
  assert.ok(e.crustCount.value < e.Land_solid.value)
  ignite(vm, 81, 76)
  const faces = e.crustCount.value
  const schedule = new Map()
  for (let i = 0; i < faces; ++i) schedule.set(a.crust[i] & 0xffffff, a.departure[i])
  finish(vm)
  verifyLaunches(vm, before)
  for (let i = 0; i < e.birthCount.value; ++i) {
    const key = a._seq_paths_data[2 * i] & 0xffffff
    if (schedule.has(key)) {
      assert.equal(schedule.get(key), a._seq_paths_data[2 * i + 1] >>> 24)
      schedule.delete(key)
    }
  }
  assert.equal(schedule.size, 0)
  e.endBlast()
  for (const [i, k] of ['x', 'y', 'z'].entries()) assert.deepEqual(a['pocket.' + k], centres[i])
})

test('Skyloam loads the original island pressure centres and replays the same launch schedule', () => {
  const source = world(71943),
    restored = world(37)
  source.exports.Land_fill(62, 60, 46, 74, 63, 59, 6)
  const saved = archive(source, voxelWorld(source, 'Land'))
  restore(restored, saved)
  assert.equal(restored.exports.pockets.value, 27)
  assert.deepEqual(restored.arrays.plate, source.arrays.plate)
  for (const key of ['pocket.x', 'pocket.y', 'pocket.z'])
    assert.deepEqual(restored.arrays[key], source.arrays[key])
  const cells = source.arrays.Land_cells.slice()
  for (const vm of [source, restored]) {
    ready(vm)
    ignite(vm, 124, 80)
    finish(vm, vm === source ? 2400 : 256)
    verifyLaunches(vm, cells)
  }
  assert.deepEqual(restored.arrays._seq_paths_data, source.arrays._seq_paths_data)
})

test('Skyloam local debris contacts loose blocks and terrain, then hands off the remaining world', () => {
  const vm = world(),
    { exports: e, arrays: a } = vm
  const before = e.Land_solid.value
  ready(vm)
  for (let x = 74; x < 86; x++) assert.ok(e.arm(x, e.Land_top(x, 80), 80, 7))
  assert.ok(!e.arm(88, e.Land_top(88, 80), 80, 7))
  assert.ok(e.arm(80, e.Land_top(80, 80), 80, 7))
  e.blastStep(0.03, 2400)
  assert.equal(e.fuses.value, 11)
  assert.ok(e.airborne.value > 0)
  assert.ok(a['charge.time'].subarray(0, 11).some(t => t < 0.3))
  for (let i = 0; i < 40; i++) e.blastStep(1 / 120, 2400)
  assert.ok(e.blockContacts.value > 0 && e.landContacts.value > 0 && e.bounces.value > 0)
  const remaining = a.Land_cells.slice()
  assert.equal(e.Land_solid.value + e.launched.value, before)
  ignite(vm)
  finish(vm)
  assert.equal(e.launched.value, before)
  verifyLaunches(vm, remaining)
})

test('Skyloam preserves protected devices when a crater is kept and supports undo and redo', () => {
  const vm = world(),
    { exports: e, arrays: a } = vm
  const before = a.Land_cells.slice()
  ready(vm)
  assert.ok(e.crater(84, 35, 76, 9))
  const change = a.cut.slice(0, e.cutCount.value)
  assert.ok(change.length > 0 && change.every(v => ![13, 19].includes(v >>> 24)))
  const target = world(),
    log = new BrushLog(target)
  target.arrays.cut.set(change)
  assert.ok(target.exports.replayCut(change.length, false))
  log.saveCut(change)
  const after = target.arrays.Land_cells.slice()
  assert.ok(!target.exports.replayCut(change.length, false))
  assert.deepEqual(target.arrays.Land_cells, after)
  assert.equal(target.exports.Land_count(13), 3)
  assert.ok(log.apply())
  assert.deepEqual(target.arrays.Land_cells, before)
  assert.ok(log.apply(false))
  assert.deepEqual(target.arrays.Land_cells, after)
})

function camera(vm, w, h, x, y, z, yaw = 0, tilt = 0, fov = 63) {
  const cam = new Perspective(fov, w / h, 0.4, 560)
  cam.rotation.set(-tilt, yaw, 0, 'YXZ')
  cam.position.set(x, y, z)
  cam.updateMatrixWorld()
  vm.arrays.matrix.set(cam.matrixWorldInverse.elements)
  assert.ok(vm.exports.camera(w, h, h * cam.projectionMatrix.elements[5] * 0.5, x, y, z))
}

test('Skyloam software rendering covers all uploads across batches and keeps a shared depth buffer', () => {
  const vm = world(),
    cpu = instantiate(raster)
  const { exports: e, arrays: a } = vm,
    { exports: r, arrays: b } = cpu
  e.Land_fill(0, 0, 0, 160, 1, 160, 3)
  const before = a.Land_cells.slice()
  ready(vm)
  const n = e.Land_solid.value
  const batch = b.stream.length / 2
  assert.ok(n > batch)
  ignite(vm)
  finish(vm)
  verifyLaunches(vm, before)
  camera(cpu, 392, 724, 180, 167, 251, 0.54, 0.59)
  b.paint.set(colors.map(c => parseInt(c.slice(1), 16) | 0xff000000))
  const paths = a._seq_paths_data
  r.begin()
  r.age(1.7)
  const bytes = r.memory.buffer
  const uploaded = submitPaths(r, b.stream, paths, 2048, 0)
  assert.equal(r.submitted.value, 2048)
  r.begin()
  assert.equal(submitPaths(r, b.stream, paths, batch, uploaded), batch)
  assert.deepEqual(b.stream, paths.subarray(0, batch * 2))
  r.begin()
  b.picture.fill(0)
  assert.equal(submitPaths(r, b.stream, paths, n, batch), 0)
  assert.equal(r.submitted.value, n)
  assert.equal(r.visible.value, r.solid.value + r.tiny.value + r.occluded.value)
  assert.ok(r.visible.value > n * 0.8 && r.occluded.value > 0 && r.solid.value > 0)
  assert.ok(b.picture.some(v => v !== 0))
  assert.deepEqual(b.stream.slice(0, (n - batch) * 2), paths.slice(batch * 2))
  assert.equal(bytes, r.memory.buffer)
  const floor = -32
  let retired = 0
  for (let i = 0; i < n; ++i) if (e.bodyPosition(i, 1, 1.7) < floor) retired++
  assert.equal(r.retired.value, retired)
  const expected = b.picture.slice()
  b.picture.fill(0)
  r.begin()
  // Render the same ordered stream with a different batch boundary.
  for (let start = 0; start < n; start += 617) {
    const end = Math.min(n, start + 617)
    b.stream.set(paths.subarray(start * 2, end * 2))
    assert.ok(r.flying(end - start))
  }
  assert.equal(r.submitted.value, n)
  assert.deepEqual(b.picture, expected)
})

test('Skyloam software depth, wave release, projection and clipping follow the same camera', () => {
  const vm = instantiate(raster)
  const { exports: e, arrays: a } = vm
  const centre = 64 + 64 * 129
  function pose(z, fov = 66) {
    camera(vm, 129, 129, 10.5, 10.5, z, 0, 0, fov)
    e.begin()
    a.picture.fill(0)
  }
  const front = x => x | (10 << 8) | (10 << 16) | (1 << 24) | (4 << 29)
  a.paint[1] = 0xff66b073
  a.paint[2] = 0xff95524e
  a.faces[0] = front(10)
  a.ticks[0] = 15
  assert.ok(e.ground(1, 1))
  pose(14)
  e.terrain(15, -1, 0, 0, 0, 0)
  const lit = a.picture[centre]
  assert.notEqual(lit, 0)
  assert.ok(Math.abs(a.depth[centre] - 1 / 3) < 0.00001)
  pose(14)
  e.terrain(16, -1, 0, 0, 0, 0)
  assert.equal(a.picture[centre], 0)
  a.stream[0] = 10 | (10 << 8) | (10 << 16) | (2 << 24)
  a.stream[1] = 0x808080
  for (const z of [14, 38, 132]) {
    pose(z)
    e.age(0)
    assert.ok(e.flying(1))
    assert.notEqual(a.picture[centre], 0)
    assert.equal(e.visible.value, 1)
    assert.equal(e.submitted.value, 1)
    assert.equal(e.tiny.value, z === 132 ? 1 : 0)
    if (z !== 132) assert.ok(Math.abs(a.depth[centre] - 1 / (z - 11)) < 0.00001)
  }
  pose(8)
  assert.ok(e.flying(1))
  assert.equal(e.visible.value, 0)
  assert.ok(a.picture.every(v => v === 0))
  // The face cuts the near plane. It must not vanish when the near corner
  // is behind the eye, and no depth may leak outside the actual viewport.
  camera(vm, 129, 129, 10.05, 10.5, 11.44, -0.64, 0)
  e.begin()
  a.picture.fill(0)
  e.terrain(-1, -1, 0, 0, 0, 0)
  assert.ok(a.picture.some(v => v !== 0))
  assert.ok(a.picture.subarray(129 * 129).every(v => v === 0))
  assert.ok(a.depth.every(v => v >= 0 && v <= 2.501))
})
