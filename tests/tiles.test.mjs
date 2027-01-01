import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { executablePath } from './native-file.mjs'
import { buildNative } from '../src/native-build.mjs'
import { load } from '../src/index.mjs'
import {
  TileMap,
  width as w,
  depth as d,
  materials,
  marks,
} from '../packages/engine/tiles/index.mjs'
import { chartExample } from '../packages/engine/tiles/presets.mjs'
import { Stage } from '../packages/engine/runtime.mjs'

test('Flat pages collapse to one floor. No merge pair overlaps or changes a voxel column.', () => {
  const map = new TileMap()
  for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) map.paint(x, z, 8)
  const full = map.summary()
  assert.equal(full.blocks, 3072)
  assert.equal(full.slabs.length, 1)
  assert.equal(full.land, 384)
  assert.equal(full.bytes, 65536)
  let seed = 873163
  function next(n) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return (seed >>> 6) % n
  }
  for (let pass = 0; pass < 70; pass++) {
    for (let i = 0; i < 80; i++) map.paint(next(w), next(d), next(9), materials[next(4)])
    const data = map.data(),
      s = map.summary()
    const result = Array(w * d).fill(0)
    for (const a of s.slabs) {
      assert(a.x + a.width <= w && a.z + a.depth <= d)
      for (let y = a.z; y < a.z + a.depth; y++)
        for (let x = a.x; x < a.x + a.width; x++) {
          const i = y * w + x
          assert.equal(result[i], 0)
          result[i] = a.height + 16 * materials.indexOf(a.material)
        }
    }
    assert.deepEqual(result, data.columns)
    assert.equal(
      s.blocks,
      result.reduce((sum, c) => sum + (c & 15), 0),
    )
    assert.equal(s.land, result.filter(Boolean).length)
    assert.equal(map.bytes, full.bytes)
  }
})
test('Entries are unique. New ones move them and erased land never leaves floating objects.', () => {
  const m = chartExample('blank')
  assert(!m.place(12, 9, 'tree'))
  assert(m.place(2, 7, 'player'))
  assert(!m.place(2, 7, 'player'))
  assert.equal(m.data().marks.filter(k => k === marks.indexOf('player')).length, 1)
  assert(m.paint(2, 7, 0))
  assert.equal(m.verify().status, 'start')
  assert(m.place(3, 8, 'player'))
  assert(m.paint(20, 8, 0))
  assert.equal(m.verify().status, 'gate')
  assert.throws(() => m.stage(), /gate/)
  for (const bad of [-1, 24, 1.1, NaN]) assert.throws(() => m.paint(bad, 0))
  assert.throws(() => m.paint(1, 1, 1, 'missing'))
  assert.throws(() => m.place(1, 1, 'door'))
  assert.throws(() => m.verify({ limit: 36001 }))
})
test('A complete route is a winning replay, never just connected cells', () => {
  for (const [key, steps, plates, jumps] of [
    ['estuary', 1520, 20, 3],
    ['climb', 2727, 10, 11],
    ['night', 2256, 19, 4],
  ]) {
    const map = chartExample(key)
    const clone = new TileMap(JSON.stringify(map.data()))
    const result = clone.verify()
    assert.deepEqual(map.verify(), result)
    assert.equal(result.status, 'won')
    assert.equal(result.steps, steps)
    assert.equal(result.summary.slabs.length, plates)
    assert.equal(result.replay.state.jumps, jumps)
    assert.equal(result.replay.state.falls, 0)
    assert.equal(result.replay.state.lights, result.summary.lights)
    const vm = load(clone.program())
    for (let i = 0; i < 2; i++) {
      assert.equal(vm.call('main'), plates)
      assert.deepEqual(Array.from(vm.arrays.marker), map.data().marks)
      assert.deepEqual(Array.from(vm.arrays.surface), map.data().columns)
      assert.equal(vm.call('plan'), true)
      assert.deepEqual(
        Array.from(vm.arrays.trail.slice(0, vm.exports.length.value)),
        result.route.tiles,
      )
    }
    const play = Stage.fromReplay(result.replay)
    assert(play.won)
    assert.deepEqual(play.state, result.replay.state)
    play.dispose()
    const short = map.verify({ limit: 60 })
    assert.equal(short.status, 'limit')
    assert.equal(short.replay.state.won, false)
    assert.equal(short.steps, 60)
  }
})
test('A broken causeway reports a failed plan. Painting a path restores the game.', () => {
  const m = chartExample('blank')
  assert.equal(m.verify().status, 'route')
  for (let x = 6; x < 18; x++) m.paint(x, 8)
  const cross = m.verify()
  assert.equal(cross.status, 'won')
  assert.equal(cross.replay.state.tick, 602)
  assert.equal(cross.summary.slabs.length, 3)
  m.paint(10, 8, 0)
  assert.equal(m.verify().replay.state.jumps, 1)
  m.paint(11, 8, 0)
  assert.equal(m.verify().status, 'route')
  m.paint(10, 8, 7)
  assert.equal(m.verify().status, 'route')
  m.paint(10, 8, 1)
  assert.equal(m.verify().status, 'won')
  m.place(10, 8, 'hazard')
  assert.equal(m.verify().status, 'route')
})
test('Invalid and oversized charts fail before simulation. Drafts may have missing start or exit.', () => {
  const m = new TileMap()
  for (let n = 0; n < 65; n++) m.paint(n % 24, (n / 24) | 0)
  for (let n = 0; n < 64; n++) m.place(n % 24, (n / 24) | 0, 'tree')
  assert.throws(() => m.place(16, 2, 'flag'))
  assert(m.place(0, 0, 'player'))
  assert(m.place(16, 2, 'player'))
  assert.equal(m.data().marks[0], 0)
  for (let i = 0; i < 13; i++) m.place(i + 1, 0, 'light')
  m.place(15, 0, 'portal')
  assert.equal(m.verify().status, 'lights')
  for (const fn of [
    d => {
      d.name = 'a'.repeat(49)
    },
    d => {
      d.format = 'unknown'
    },
    d => {
      d.theme = 'unknown'
    },
    d => {
      d.marks[1] = 1
    },
    d => {
      d.marks[31] = 9
    },
    d => {
      d.marks[377] = 2
    },
    d => {
      d.marks.pop()
    },
    d => {
      d.columns[0] = -1
    },
    d => {
      d.columns[1] = 0
    },
    d => {
      d.columns[0] = 16
    },
    d => {
      d.columns[0] = 9
    },
    d => {
      d.columns[0] = null
    },
    d => {
      d.columns[0] = 17.4
    },
    d => {
      delete d.columns[0]
    },
  ]) {
    const data = m.data()
    fn(data)
    assert.throws(() => new TileMap(data))
  }
  assert.throws(() => new TileMap(' '.repeat(40000)))
})
test(
  'A downloaded chart runs as a standalone C11 program',
  { skip: !!spawnSync(process.env.CC || 'cc', ['--version']).error },
  () => {
    const out = mkdtempSync(join(tmpdir(), 'veyra-tiles-'))
    try {
      for (const key of ['estuary', 'climb', 'night']) {
        const chart = chartExample(key)
        const name = executablePath(out, key)
        buildNative(chart.program(), name)
        assert.equal(
          Number(execFileSync(name, [], { encoding: 'utf8' })),
          chart.summary().slabs.length,
        )
      }
    } finally {
      rmSync(out, { recursive: true, force: true })
    }
  },
)
