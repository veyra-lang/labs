// What the lidar tells, how far lamps reach, and the lines whose prices are set by hand.
import assert from 'node:assert/strict'
import test from 'node:test'
import * as U from '../web/rover-pack/upgrades.mjs'
import { GAINS } from '../web/rover-pack/gains.mjs'
import { figures } from '../web/rover-pack/figures.mjs'
import { REACH, barFor, shine } from '../web/rover-pack/light/heads.mjs'
import { rivals, steps } from '../web/rover-pack/rivals.mjs'
import { corner, lineAt, near, pace } from '../web/rover-pack/scout.mjs'
import { blank, revive } from '../web/rover-pack/driver.mjs'

const NEW = ['nose', 'shell', 'lights', 'lidar']

/** A flat lap: 60 m straight, a turn to the right, 60 m, a turn to the right. */
function oval(radius = 4) {
  const bend = Math.PI * radius
  const length = 2 * (60 + bend)
  const n = Math.round(length / 0.5)
  const nodes = Array.from({ length: n }, (_, k) => {
    const s = (k * length) / n
    const half = s % (60 + bend)
    return { s, surf: 0, width: 1.6, curve: half < 60 ? 0 : 1 / radius }
  })
  return { nodes, length }
}
const at = (x, z, more = {}) => ({ x, y: 0, z, yaw: 0, speed: 5, ...more })

test('lines with a price by hand come last and leave the other prices alone', () => {
  assert.deepEqual(
    U.LINES.slice(-4).map(l => l.id),
    NEW,
  )
  for (const l of U.LINES) {
    assert.equal(!!l.steps[0].cost, NEW.includes(l.id), l.id)
    if (!l.steps[0].cost) continue
    assert.equal(GAINS.steps[l.id], undefined)
    assert.deepEqual(
      l.steps.map(s => s.price),
      l.steps.map(s => s.cost),
    )
    // Keep all four first steps affordable from the new driver's 60 coins.
    const expected = [
      [35, 55, 90, 140],
      [45, 75, 120, 185],
      [40, 70, 110, 170],
      [45, 80, 130, 200],
    ]
    assert.deepEqual(
      l.steps.map(s => s.price),
      expected[NEW.indexOf(l.id)],
    )
    assert.ok(
      l.steps[0].price <= 60 &&
        l.steps.every((s, k, a) => s.price > 0 && (!k || s.price > a[k - 1].price)),
    )
  }
})

test('codes of builds from before these lines still mean the same', () => {
  const old = 'mud.v8.35444444444'.slice(0, 'mud.v8.'.length + 1 + U.LINES.length - 4)
  const b = U.decode(old)
  assert.equal(b.engine, 'v8')
  for (const id of NEW) assert.equal(b[id], 0)
  assert.equal(U.decode(U.code(U.full())).lidar, 4)
})

test('light and sight do not touch the simulation, and bots drive as before', () => {
  const a = U.spec(U.plain())
  const b = U.spec({ ...U.plain(), lights: 4 })
  for (const key of ['torque', 'free', 'range', 'wing', 'plate', 'press', 'springs'])
    assert.equal(a[key], b[key], key)
  assert.equal(steps({ ...U.plain(), nose: 4, shell: 4, lights: 4, lidar: 4 }), 0)
  for (const seed of [1, 7, 42]) {
    const poor = rivals(9, 1, seed, { ...U.full(), ...Object.fromEntries(NEW.map(id => [id, 0])) })
    assert.deepEqual(rivals(9, 1, seed, U.full()), poor, 'what you wear does not make them faster')
    assert.ok(poor.some(b => b.lights > 1) && poor.some(b => b.nose > 1), 'rich bots look rich')
  }
})

test('the garage shows how far the beam of the shader goes', () => {
  const reach = [0, 1, 2, 3, 4].map(lights => figures({ ...U.plain(), lights }).light)
  assert.equal(reach[0], REACH[0])
  assert.equal(reach[4], REACH[1])
  for (const [k, most] of reach.entries()) {
    const bar = barFor(most)
    assert.ok(shine(most - 0.5, bar) > 0.012 && shine(most + 0.5, bar) < 0.012, `step ${k}`)
  }
})

test('the lidar sees who is beside and who comes', () => {
  const see = (...others) => near([at(0, 0), ...others], 0, 20)
  assert.deepEqual(see(at(0.8, 0.5)), { left: false, right: true, rear: null })
  assert.deepEqual(see(at(-0.8, 0.5)), { left: true, right: false, rear: null })
  assert.equal(see(at(0.8, -3)).right, false, 'one ahead can be seen')
  assert.equal(see(at(0, 6)).rear, null, 'as fast as you')
  const rear = see(at(0, 6, { speed: 9 })).rear
  assert.deepEqual([rear.i, rear.metres], [1, 6])
  assert.equal(near([at(0, 0), at(0, 6, { speed: 9 })], 0, 5).rear, null, 'too far for this one')
  // The other way round: turned by half a circle, left is right.
  const back = [at(0, 0, { yaw: Math.PI }), at(0.8, -0.5)]
  assert.equal(near(back, 0, 20).left, true)
})

test('it knows the next corner and where to brake', () => {
  const track = oval()
  assert.equal(corner(track, 10, 30), null, 'too far')
  const next = corner(track, 40, 30)
  assert.equal(next.way, 1)
  assert.ok(Math.abs(next.metres - 20) < 1.1 && next.hard === 3)
  assert.ok(corner(oval(9), 40, 30).hard < 3)
  // In the corner it speaks of the next one.
  assert.equal(corner(track, 63, 30), null)
  const most = pace(track, U.spec(U.plain()).grip)
  const speed = s => most[Math.floor((s / track.length) * most.length)]
  assert.ok(speed(30) > speed(55) && speed(55) > speed(62), 'slower towards the corner')
  assert.ok(speed(66) > 3 && speed(66) < 9, `${speed(66)} m/s in a corner of 4 m`)
  assert.ok(lineAt(track, 66) > 0.4 && Math.abs(lineAt(track, 30)) < 0.01, 'inside in the corner')
  assert.ok(lineAt(track, 66) < 1.6, 'on the road')
})

test('each hint has a switch that is kept', () => {
  const p = blank()
  for (const key of ['spots', 'corners', 'line']) {
    assert.equal(p[key], true)
    assert.equal(revive(JSON.stringify({ ...p, [key]: false }))[key], false)
  }
})
