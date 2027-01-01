import assert from 'node:assert/strict'
import test from 'node:test'
import {
  BATCH_AT,
  fieldSize,
  visibleDepth,
  leftAtFinish,
  reserved,
} from '../web/rover-pack/mass-start.mjs'
import { atlasSize } from '../web/rover-pack/traffic.mjs'
import { nearest } from '../web/rover-pack/nearby.mjs'
import { audience } from '../web/rover-pack/sound/spatial.mjs'
import { veil } from '../web/rover-pack/veil.mjs'
import { treadLog, WHEELS } from '../web/rover-pack/treads.mjs'

test('a max field uses a bounded number of articulated models and one paint sheet', () => {
  assert.equal(BATCH_AT, 16)
  assert.equal(fieldSize(2, true, true).solid, 3)
  assert.equal(fieldSize(2, false).solid, 5)
  assert.equal(fieldSize(2, false, true).solid, 8)
  for (const n of [
    16, 20, 21, 30, 31, 32, 33, 63, 64, 65, 99, 100, 101, 127, 128, 150, 199, 200, 201,
  ]) {
    for (const small of [true, false])
      for (const max of [1024, 2048, 4096, 16384]) {
        const { columns, rows, tile, w, h } = atlasSize(n, small, max)
        assert.ok(w <= max && h <= max)
        assert.equal(tile % 2, 0)
        assert.ok(columns * rows >= n)
        assert.ok(w * h <= (small ? 3e6 : 7e6))
        assert.equal(w / columns, (h / rows) * 2)
      }
  }
})

test('online and solo fields use the same model budget and reserve one camera slot', () => {
  const caps = fieldSize(0, true)
  const players = Array.from({ length: 30 }, (_, i) => ({ bot: i !== 17 }))
  assert.deepEqual([...reserved(players, 17, caps.solid)], [])
  players[2].bot = false
  assert.deepEqual([...reserved(players, 17, caps.solid)], [2])
  players[18].bot = false
  assert.deepEqual([...reserved(players, 17, caps.solid)], [2, 18])
  players[24].bot = false
  assert.deepEqual([...reserved(players, 17, caps.solid)], [])
})

test('a replay can approach and then leave the finish from either direction', () => {
  const car = { finished: 21 }
  assert.equal(leftAtFinish(car, 55), 0)
  assert.ok(Math.abs(leftAtFinish(car, 24.7) - 0.5) < 1e-6)
  assert.equal(leftAtFinish(car, 24), 1)
  assert.equal(leftAtFinish(car, 20), 1)
  assert.equal(leftAtFinish({ finished: 0 }, 100), 1)
})

test('the camera keeps tall flags close to the edge but rejects vehicles outside its frustum', () => {
  const identity = { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }
  const camera = { matrixWorldInverse: identity, projectionMatrix: identity, far: 120 }
  const depth = (x, y, z) => visibleDepth(camera, { x, y, z })
  assert.equal(depth(0, 0, -27), 27)
  assert.equal(depth(0, 0, 4), -1)
  assert.equal(depth(0, 0, -122), -1)
  assert.equal(depth(10, 0, -6), -1)
  assert.equal(depth(0, -7, -6), 6)
  assert.equal(depth(0, -9, -6), -1)
})

const grid = () =>
  Array.from({ length: 201 }, (_, i) => ({
    x: 200 - i,
    z: 0,
    y: 0,
    s: 1,
    d: 0,
    speed: 5,
    yaw: 0,
    surface: 5,
  }))
test('local effects select by distance, preserve source indices and reset on a short field', () => {
  const cars = grid()
  const choose = nearest(4, 4)
  assert.deepEqual(choose(cars, 0, cars[200]), [0, 200, 199, 198])
  assert.deepEqual(choose(cars, 200, cars[200]), [200, 199, 198, 197])
  assert.deepEqual(choose(cars.slice(0, 2), 0, cars[0]), [0, 1])
  assert.deepEqual(choose([], 0, null), [])
  assert.deepEqual(nearest(1)(cars, 123, cars[1]), [123])
})

test('spatial audio reserves a voice for a distant replay focus and drops departed rivals', () => {
  const cars = grid()
  const voices = audience()
  const active = () => cars.flatMap((_, index) => (voices.has(index) ? [index] : []))
  voices.select(cars, 0, cars[0], 4, 0.1, 1)
  assert.deepEqual(active(), [0, 1, 2, 3])
  voices.select(cars, 200, cars[200], 4, 0.001, 1)
  assert.deepEqual(active(), [197, 198, 199, 200])
  cars[199].finished = 4
  voices.select(cars, 200, cars[200], 4, 0.1, 8.1)
  assert.deepEqual(active(), [196, 197, 198, 200])
  voices.select(cars.slice(0, 2), 0, cars[0], 4, 0.001, 1)
  assert.deepEqual(active(), [0, 1])
  voices.reset()
  assert.deepEqual(active(), [])
})

test('a seek into the thick of the field clears the chase lens on the very first picture', () => {
  const cars = grid()
  const pack = {}
  const host = { race: () => ({ results: [] }), screen: () => 'replay' }
  veil(host, pack)
  const eye = { position: { x: 0, y: 0.45, z: 3 } }
  const car = { x: 0, y: 0, z: 2, yaw: 0 }
  const box = { w: 0.35, l: 0.45, h: 0.75 }
  pack.eye(eye, cars, 200, 0, 20, 1 / 60, true)
  assert.equal(pack.veil.batch(199, car, box, 0.01, true), 0)
  assert.equal(pack.veil.batch(200, car, box, 0.01, true), 1)
  pack.eye(eye, cars, 200, 5, 21, 1 / 60, true)
  assert.equal(pack.veil.batch(199, car, box, 0.01, true), 1)
})

test('a 201-car tread log follows seven neighbours and the player, including high indices', () => {
  const cars = grid()
  const log = treadLog({ length: 120, sample: () => ({ yaw: 0, surface: 5 }) }, { limit: 4000 })
  cars[0].x = -0.5
  log.sample(cars, 0)
  const used = () => log.pens.flatMap((pen, i) => (i % WHEELS === 0 && pen ? [i / WHEELS] : []))
  assert.deepEqual(used(), [0, 194, 195, 196, 197, 198, 199, 200])
  log.clear()
  cars[0].x = 201
  log.sample(cars, 0)
  assert.deepEqual(used(), [0, 1, 2, 3, 4, 5, 6, 7])
})
