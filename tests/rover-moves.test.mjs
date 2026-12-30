// What the game counts of a slide, on every ground: web/rover-pack/moves.mjs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { KINDS, chassis } from '../web/rover-pack/kinds.mjs'
import { moves } from '../web/rover-pack/moves.mjs'
import { tuned } from '../web/rover-pack/race.mjs'
import { rover } from '../web/rover-pack/sim/rover.mjs'
import { circuit } from '../web/rover-pack/course/index.mjs'
import { chosen, coming, suited, words } from '../web/rover-pack/teach.mjs'
import { outfit, plain } from '../web/rover-pack/upgrades.mjs'

const HZ = 120
const binary = new WebAssembly.Module(
  readFileSync(new URL('../web/rover-pack/files/rover.wasm', import.meta.url)),
)
const GROUNDS = ['asphalt', 'brick', 'timber', 'sand', 'mud', 'snow', 'ice', 'wet', 'stone']
const TIRES = ['road', 'cobble', 'rain', 'mud', 'mud', 'studs', 'studs', 'rain', 'cobble']

/** A flat, wide ring of one ground. */
function field(surface, R = 200, width = 60) {
  const length = 2 * Math.PI * R
  const count = Math.floor(length)
  const step = length / count
  const sample = (s, d = 0) => {
    s = ((s % length) + length) % length
    const a = s / R
    return {
      x: R - (R - d) * Math.cos(a),
      z: -(R - d) * Math.sin(a),
      y: 0,
      yaw: Math.atan2(Math.sin(a), Math.cos(a)),
      s,
      bank: 0,
      grade: 0,
      width,
      surface,
      curve: 1 / R,
    }
  }
  const nodes = Array.from({ length: count }, (_, i) => sample(i * step))
  return { id: 900, length, step, nodes, features: [], boosts: [], sample, laps: 1, region: 0 }
}

/**
 * Get up to speed, steer, tap the brake and hold the slide, until `metres` are full.
 * In deep mud a slide ends sooner; then comes the next one.
 */
function slide(surface, metres = 20) {
  const track = field(surface)
  const build = { ...plain(), tire: TIRES[surface] }
  const base = rover(binary, track, {
    players: [{ build, chassis: chassis({ kind: KINDS[0].id }) }],
    laps: 9,
    seed: 7,
  })
  const race = tuned(base, track, { specs: outfit(base, [build]) })
  const count = moves()
  const [car] = race.cars
  const drive = (throttle, brake, steer) => {
    race.step([{ throttle, brake, steer, recover: false, turbo: false }])
    count.step(race)
  }
  let real = 0
  let named = 0
  let ticks = 0
  while (real < metres && race.tick < 40 * HZ) {
    const before = count.count.drift
    const rest = race.tick
    while (car.speed < 7.5 || race.tick < rest + HZ) drive(1, 0, 0)
    // Driving straight counts nothing, beside the end of the slide before.
    assert.ok(count.count.drift - before < (real ? 1 : 0.01))
    for (let k = 0; k < 24; k++) drive(1, 0, 1)
    for (let k = 0; k < 12; k++) drive(1, 1, 1)
    // The slide begins when the brake comes up. Measured from outside: the way it goes
    // against the way it looks, until that is less than 6 degrees or it crawls.
    let { x, z } = car
    for (let k = 0; real < metres && k < 8 * HZ; k++) {
      drive(1, 0, 1)
      const [dx, dz] = [car.x - x, car.z - z]
      ;({ x, z } = car)
      const off = Math.atan2(dx, -dz) - car.yaw
      const angle = Math.abs(Math.atan2(Math.sin(off), Math.cos(off)))
      if (car.speed < 3.4 || (k > 0.5 * HZ && angle < 0.1)) break
      assert.ok(angle < 0.87)
      real += Math.hypot(dx, dz)
      ticks++
      if (count.live === 'Drift') named++
    }
  }
  return { real, counted: count.count.drift, longest: count.slid, named: named / ticks }
}

test('20 m of sliding count as 20 m on every ground, and the word stays', () => {
  for (const [k, name] of GROUNDS.entries()) {
    const { real, counted, longest, named } = slide(k)
    const text = `${name}: ${real.toFixed(1)} m, counted ${counted.toFixed(1)}, longest ${longest.toFixed(1)}, word ${named.toFixed(2)}`
    if (process.env.SHOW) console.log(text)
    assert.ok(real >= 20, text)
    assert.ok(Math.abs(counted / real - 1) < 0.1, text)
    assert.ok(named > 0.8, text)
  }
})

test('the hint about slides comes before a bend that suits and names its side', () => {
  const track = circuit(0)
  const bends = suited(track)
  assert.ok(bends.length > 1)
  const [bend] = bends
  assert.equal(coming(bends, bend.from - 5, track.length), bend)
  assert.equal(coming(bends, bend.from + 0.5, track.length), bend)
  assert.equal(coming([bend], bend.from - 14, track.length), null)
  assert.equal(coming([bend], bend.to + 1, track.length), null)
  // Over the line, where the way along the lap starts again.
  assert.equal(coming([{ from: 3, to: 12, way: 1 }], track.length - 4, track.length)?.from, 3)
  assert.equal(words('keys', 1), 'Slide: hold <kbd>D</kbd>, tap <kbd>S</kbd>')
  assert.equal(words('arrows', -1), 'Slide: hold <kbd>←</kbd>, tap <kbd>↓</kbd>')
  assert.equal(words('touch', -1), 'Slide: hold <b>←</b>, tap the brake')
  assert.equal(words('pad', 1), 'Slide: steer, tap <kbd>LT</kbd>')
})

test('the hint comes once at a bend and twice in a race', () => {
  const bends = [10, 40, 70].map(from => ({ from, to: from + 8, way: 1 }))
  const pick = chosen(bends, 100)
  const seen = []
  let last = null
  for (let s = 0; s < 300; s += 0.25) {
    const bend = pick(s % 100)
    if (bend && bend !== last) seen.push(bend.from)
    last = bend
  }
  assert.deepEqual(seen, [10, 40])
  // A rover that stands for a moment does not bring it back.
  const again = chosen(bends, 100)
  assert.equal(again(8).from, 10)
  assert.equal(again(null), null)
  assert.equal(again(8), null)
})
