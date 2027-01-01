import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { circuit } from '../web/rover-pack/course/index.mjs'
import { KINDS, chassis } from '../web/rover-pack/kinds.mjs'
import { layout, tuned } from '../web/rover-pack/race.mjs'
import { rover } from '../web/rover-pack/sim/rover.mjs'
import { winter } from '../web/rover-pack/winter.mjs'

const file = new URL('../web/rover-pack/files/rover.wasm', import.meta.url)
const binary = new WebAssembly.Module(readFileSync(file))
const race = (id, laps = 1) => {
  const track = id === 50 ? winter() : circuit(id)
  const players = KINDS.slice(0, 6).map(k => ({ kind: k.id, chassis: chassis({ kind: k.id }) }))
  const base = rover(binary, track, { players, laps, skill: 1, seed: 7 })
  return { track, all: tuned(base, track, { items: layout(track, { cells: true }) }) }
}
const STOP = { throttle: 0, brake: 1, steer: 0 }

test('behind the line a rover drives on by itself, whatever the player does', () => {
  for (const id of [0, 12, 25, 50]) {
    const { all } = race(id)
    const list = Array(6).fill(null)
    while (!all.cars.every(c => c.finished) && all.tick < 120 * 200) all.step(list)
    assert.ok(
      all.cars.every(c => c.finished),
      `circuit ${id}: all arrive`,
    )
    const times = all.cars.map(c => c.finished)
    const from = all.cars.map(c => ({ x: c.x, z: c.z, way: 0 }))
    const halted = Array(6).fill(0)
    list[0] = STOP
    for (let k = 0; k < 120 * 45; k++) {
      all.step(list)
      all.cars.forEach((c, i) => {
        from[i].way += Math.hypot(c.x - from[i].x, c.z - from[i].z)
        Object.assign(from[i], { x: c.x, z: c.z })
        halted[i] = Math.abs(c.speed) < 0.3 ? halted[i] + 1 : 0
        assert.ok(halted[i] < 120 * 12, `circuit ${id}: rover ${i} stands`)
      })
    }
    assert.deepEqual(
      all.cars.map(c => c.finished),
      times,
      'the results stay',
    )
    for (const f of from) assert.ok(f.way > 90, `circuit ${id}: ${f.way.toFixed(0)} m in 45 s`)
  }
})

test('who has finished does not stand in the way of those who race', () => {
  // The same race with and without a rover that is through already.
  const run = done => {
    const { all } = race(0, 2)
    const list = Array(6).fill(null)
    for (let k = 0; k < 120 * 6; k++) all.step(list)
    if (done) all.data.body.finished[0] = 5
    else all.base.retire(0)
    for (let k = 0; k < 120 * 6; k++) all.step(list)
    return all.cars.slice(1).map(c => [c.x, c.z, c.speed])
  }
  assert.deepEqual(run(true), run(false))
})

test('a retired car gives neither pass charge nor drafting, even with two departures on a single tick', () => {
  const copy = () => race(0, 2).all
  const one = copy(),
    two = copy()
  const list = Array(6).fill(null)
  for (let i = 0; i < 720; i++) {
    one.step(list)
    two.step(list)
  }
  const gone = [0, 4]
  for (const j of gone) {
    one.base.retire(j)
    two.data.body.finished[j] = 5 + j / 120
  }
  const alive = [1, 2, 3, 5]
  for (let i = 0; i < 720; i++) {
    one.step(list)
    two.step(list)
    for (const j of alive) {
      assert.equal(one.tank(j), two.tank(j), 'charge at ' + i + ' seat ' + j)
      assert.equal(one.burning(j), two.burning(j))
    }
  }
})
