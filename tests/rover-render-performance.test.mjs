import assert from 'node:assert/strict'
import test from 'node:test'
import { world } from '../web/rover-server/racer.mjs'
import { loadout, trial } from '../web/rover-pack/arena.mjs'
import { snapshot } from '../web/rover-pack/places/snapshot.mjs'
import { atlasSize, gridPass } from '../web/rover-pack/traffic.mjs'
import { coarse } from '../web/rover-pack/coarse.mjs'
import { printBands, upload } from '../web/rover-pack/prints.mjs'
import { treadLog, nearMap, farMap } from '../web/rover-pack/treads.mjs'

test('bulk display snapshots equal the normal frame reader, including contact surfaces and a loose lid', async () => {
  const source = 'export function copy(n,e){' + snapshot + 'throw Error("expected a bulk copy")}'
  const { copy } = await import('data:text/javascript,' + encodeURIComponent(source))
  const g = world(),
    own = loadout({})
  for (const [track, count] of [
    [4, 30],
    [35, 30],
    [70, 201],
  ]) {
    const desc = trial({ track, mode: 'bots', loadout: own, seed: 8831, skill: 1 })
    desc.players = g.grid({ track, own, seed: 8831, skill: 1, count })
    const race = g.race(desc)
    const before = g.sim.ps(race)
    const shown = g.sim.ps(race)
    for (let tick = 0; tick < 40; tick++) {
      race.step()
      if (tick % 10) continue
      // Include a lost lid and a wheel sampling a different patch.
      race.data.body.lid[1] = tick === 20 ? 2 : 0
      race.data.patch.surface[0] = 6
      race.data.wheel.surface[0] = 3
      const state = race.save()
      copy(shown, race)
      assert.deepEqual(race.save(), state)
      for (let i = 0; i < count; i++) g.sim.Fs(before.cars[i], race.cars[i])
      before.tick = race.tick
      assert.deepEqual(shown, before)
    }
  }
})

test('crowd passes preserve detailed paint, hidden models and the hero', () => {
  const hero = { visible: true },
    rival = { visible: true },
    hidden = { visible: false }
  const group = count => {
    const shell = {}
    return { shell, near: { geometry: shell }, shadow: { count, visible: false, geometry: {} } }
  }
  const a = group(2),
    b = group(0)
  const swap = coarse({})
  swap.gridPass = gridPass([a, b], [rival, hidden])
  swap.use('shade')
  assert.equal(hero.visible, true)
  assert.equal(rival.visible, false)
  assert.equal(a.shadow.visible, true)
  assert.equal(b.shadow.visible, false)
  assert.equal(a.near.geometry, a.shadow.geometry)
  swap.use('mirror')
  assert.equal(a.shadow.visible, false)
  assert.equal(a.near.geometry, a.shadow.geometry)
  assert.equal(rival.visible, true)
  assert.equal(hidden.visible, false)
  swap.use(null)
  assert.equal(a.near.geometry, a.shell)
  swap.use('shade')
  swap.clear()
  assert.equal(rival.visible, true)
  assert.equal(hidden.visible, false)
  assert.equal(a.near.geometry, a.shell)
  assert.equal(swap.gridPass, null)
})

test('normal mobile grids use spare atlas space for clearer numbers and stay within the original memory limit', () => {
  assert.ok(atlasSize(30, true).tile > 160)
  for (let count = 16; count <= 201; count++) {
    const { w, h } = atlasSize(count, true)
    assert.ok(w * h <= 3e6)
  }
})

test('only touched spans are uploaded, including erasure after a rewind and crossing the lap seam', () => {
  const log = treadLog({ length: 90 })
  const map = nearMap(log, { cols: 256, rows: 256, cell: 0.03, lean: true, snow: true })
  const gpu = map.data.slice()
  let bytes = 0
  function draw(s, tick) {
    map.show(s, tick)
    for (const [lo, hi, a, b] of map.dirty.list) {
      for (let r = lo; r < hi; r++) {
        const row = ((r % map.rows) + map.rows) % map.rows
        const at = (row * map.cols + a) * 4,
          end = (row * map.cols + b) * 4
        gpu.set(map.data.subarray(at, end), at)
        bytes += end - at
      }
    }
    map.dirty.clear()
    assert.deepEqual(gpu, map.data)
  }
  draw(-4, 0)
  draw(7, 1)
  assert.equal(bytes, 0)
  for (let k = 0; k < 100; k++) {
    const at = 86 + k * 0.13
    log.add({
      tick: k + 2,
      s0: at,
      s1: at + 0.13,
      d0: 0.21,
      d1: 0.22,
      surface: 5,
      kind: k % 4,
      slip: 0.09,
    })
    draw(at - 3, k + 2)
  }
  assert.ok(bytes > 0)
  const full = bytes
  draw(88, 27)
  draw(20, 0)
  assert.ok(bytes - full < map.data.byteLength)
  assert.ok(map.data.every((v, k) => v === (k % 4 ? 0 : 128)))
})

test('snowfall refreshes only painted bands of a long track and rewinding clears every one', () => {
  const log = treadLog({ length: 1300 })
  log.snowfall = t => t * 0.00005
  const map = farMap(log, { cols: 192, density: 7, bands: printBands })
  // Neither a stationary frame nor a fresh empty road has any GL work.
  assert.equal(upload(null, null, map, 2), 0)
  for (const s of [1299.95, 0.2, 8.1]) {
    log.add({ tick: 2, s0: s, s1: s + 0.25, d0: 0.11, d1: 0.12, kind: 1, surface: 5, slip: 0.25 })
  }
  map.show(2)
  const old = map.data.slice()
  assert.ok(old.some(Boolean))
  map.dirty.clear()
  map.show(110)
  const gpu = old.slice()
  let bytes = 0
  for (const [lo, hi, a, b] of map.dirty.list) {
    for (let row = lo; row < hi; row++) {
      const start = (row * map.cols + a) * 2
      const end = (row * map.cols + b) * 2
      gpu.set(map.data.subarray(start, end), start)
      bytes += end - start
    }
  }
  assert.ok(bytes > 0 && bytes < map.data.byteLength / 100)
  assert.deepEqual(gpu, map.data)
  assert.ok(gpu.some((v, i) => v < old[i]))
  map.show(0)
  assert.ok(map.data.every(v => v === 0))
})
