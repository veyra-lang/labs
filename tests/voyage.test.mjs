import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate, voxelWorld } from '../src/index.mjs'
import { leg, writeVoyage, readVoyage } from '../gallery/islands/voyage-log.mjs'
import { pilot, route, finishLeg } from '../tools/lib/voyage.mjs'

const spec = compile(read('gallery/islands/sim.vey', 'utf8'))
function start(seed = 902) {
  const v = instantiate(spec)
  v.call('beginVoyage', seed)
  return v
}
test('a single vane controls the mill, orchard and runway, including undo and redo', () => {
  const vm = start(),
    e = vm.exports
  assert.equal(e.readyToFly(), 0)
  assert.equal(e.releaseSeed(), 0)
  assert.equal(e.launch(), 0)
  assert.equal(e.fit(e.inlet.value, 1, 0), 0)
  const i = e.yardCell(3, 5)
  assert.equal(e.blockedAt.value, i)
  route(vm)
  assert.deepEqual([e.nectar.value, e.pump.value, e.pressure.value], [93, 87, 82])
  assert.equal(e.releaseSeed(), 1)
  e.advanceWind(0.1)
  assert.equal(e.seedProbe.value, 3.5)
  assert.equal(e.rewindTile(0), 1)
  assert.equal(e.seedProbe.value, -1)
  assert.equal(e.launch(), 0)
  assert.equal(e.rewindTile(1), 1)
  assert.equal(e.readyToFly(), 1)
  assert.equal(e.fit(i, 0, 0), 1)
  assert.equal(e.pump.value + e.nectar.value + e.pressure.value, 0)
  assert.equal(e.rewindTile(1), 0)
})
test('real obstacles stop a current, directed loops terminate and parts cannot be overdrawn', () => {
  const vm = start(),
    e = vm.exports,
    w = voxelWorld(vm, 'Land')
  route(vm)
  const x = vm.arrays['port.x'][0],
    z = vm.arrays['port.z'][0]
  assert.equal(e.change(x, 35, z + 2, 3), 1)
  e.routeWind()
  assert.equal(e.readyToFly(), 0)
  assert.equal(e.change(x, 35, z + 2, 0), 1)
  e.routeWind()
  assert.equal(e.readyToFly(), 1)
  assert.equal(e.fit(e.yardCell(3, 4), 2, 1), 0)
  assert.equal(e.fit(e.yardCell(3, 4), 1, 3), 1)
  assert.equal(e.fit(e.yardCell(2, 4), 1, 2), 1)
  assert.equal(e.fit(e.yardCell(2, 5), 1, 1), 0)
  assert.ok(e.jets.value <= 196)
  assert.ok(w.count(15) > 0)
})
test('a missed flight is recoverable, a rewind restores the exact state and replaces future commands', () => {
  const v = start(),
    e = v.exports
  route(v)
  e.launch()
  for (let i = 0; i < 360; i++) pilot(v)
  const state = () =>
    [
      'distance',
      'lateral',
      'slip',
      'altitude',
      'climb',
      'collected',
      'pollen',
      'pilotX',
      'pilotY',
      'pilotZ',
      'flightTime',
      'airTicks',
    ].map(k => e[k].value)
  const snapshot = state()
  for (let i = 0; i < 360; i++) e.steer(-1, true)
  for (let i = 0; i < 360; i++) assert.equal(e.pullBack(), 1)
  assert.deepEqual(state(), snapshot)
  finishLeg(v)
  assert.equal(e.collected.value, 3)
  assert.equal(e.delivered.value, 3)
  assert.equal(e.pullBack(), 0)
  e.unload()
  assert.equal(e.unload(), 0)
  route(v)
  e.launch()
  for (let i = 0; i < 4096 && e.voyage.value === 2; i++) e.steer(0, 0)
  assert.equal(e.voyage.value, 3)
  assert.equal(e.crash.value, 2)
  assert.equal(e.delivered.value, 3)
  assert.equal(e.launch(), 1)
  finishLeg(v)
  assert.equal(e.collected.value, 3)
})
test('two solvable routes across varied winds and heights have different arrival times and pressure', () => {
  for (const seed of [902, 1, 3, 111, 439, 498991, 666666, 9999999, 654]) {
    const results = []
    for (const detour of [false, true]) {
      const vm = start(seed),
        e = vm.exports
      const legs = []
      for (let stage = 0; stage < 3; stage++) {
        assert.equal(e.islandNo.value, stage)
        route(vm, detour)
        assert.ok(e.launch())
        const frames = finishLeg(vm, true)
        legs.push([frames, e.pressure.value, e.bends.value])
        assert.equal(e.collected.value, 3)
        assert.ok(e.unload())
      }
      assert.equal(e.delivered.value, 9)
      assert.equal(e.voyage.value, 5)
      assert.equal(e.fit(0, 1, 0), 0)
      results.push(legs)
    }
    for (const stage of [1, 2]) {
      assert.notEqual(results[0][stage][0], results[1][stage][0])
      assert.notEqual(results[0][stage][1], results[1][stage][1])
    }
  }
})
test('voyages reload from player commands and reject corrupt progress without changing the open world', () => {
  const vm = start(2891),
    copy = start(11),
    e = vm.exports,
    landed = []
  for (let stage = 0; stage < 3; stage++) {
    route(vm, stage > 0)
    assert.ok(e.launch())
    for (let i = 0; i < 378; i++) pilot(vm)
    const data = writeVoyage(vm, landed)
    assert.ok(data.length < 24000)
    assert.deepEqual(readVoyage(copy, data), landed)
    for (const k of [
      'pilotX',
      'pilotY',
      'pilotZ',
      'airTicks',
      'voyage',
      'collected',
      'distance',
      'delivered',
    ])
      assert.equal(copy.exports[k].value, e[k].value, k)
    assert.deepEqual(voxelWorld(copy, 'Land').cells, voxelWorld(vm, 'Land').cells)
    finishLeg(vm)
    landed.push(leg(vm))
    e.unload()
  }
  const done = writeVoyage(vm, landed)
  readVoyage(copy, done)
  assert.equal(copy.exports.delivered.value, 9)
  assert.equal(copy.exports.voyage.value, 5)
  for (const breakSave of [
    s => (s.landed[0].flight = ''),
    s => (s.seed = -8),
    s => (s.landed[2].cells[0] = 255),
    s => (s.phase = 2),
  ]) {
    const value = JSON.parse(done)
    breakSave(value)
    assert.throws(() => readVoyage(copy, JSON.stringify(value)))
    assert.equal(copy.exports.delivered.value, 9)
    assert.equal(copy.exports.voyage.value, 5)
  }
})
