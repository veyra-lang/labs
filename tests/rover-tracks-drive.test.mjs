// Everybody gets round: a driver who only follows the middle of the road, six bots, and one
// rover alone. LONG=1 drives every speed and every seed, without it a part of them.
import assert from 'node:assert/strict'
import test from 'node:test'
import { circuit } from '../web/rover-pack/course/index.mjs'
import { jams, plain } from './rover-tracks-kit.mjs'

// PART=0, 1 or 2 takes every third circuit.
const PART = process.env.PART
const ALL = Array.from({ length: 50 }, (_, id) => id).filter(id => !PART || id % 3 === +PART)
const LONG = !!process.env.LONG

test('who keeps to the middle of the road and never brakes gets round every circuit', () => {
  const bad = []
  for (const id of ALL)
    for (const [k, top] of [99, 6.3, 4.2].entries()) {
      if (!LONG && k === 1 && id % 3) continue
      const run = plain(id, top)
      if (run.done && run.presses <= 2 && run.falls <= 2) continue
      const { name } = circuit(id)
      bad.push(
        `${name} at ${top} m/s: ${run.done ? 'round' : `stuck at ${run.at.toFixed(0)} m`}, ` +
          `${run.presses} times Recover, ${run.falls} falls`,
      )
    }
  assert.deepEqual(bad, [])
})

test('nobody jams the road, and at least half of the bots take every jump: six bots', () => {
  const bad = []
  for (const id of ALL) {
    const track = circuit(id)
    const over = []
    let races = 0
    for (const [k, seed] of [7, 3, 5].entries()) {
      if (!LONG && k !== id % 3 && !track.shapes.some(l => l.air)) continue
      const run = jams(track, { n: 6, skill: 1, seed })
      if (run.bad.length) bad.push(`${id} ${track.name}, seed ${seed}: ${run.bad.join(', ')}`)
      for (const [h, { took }] of run.holes.entries())
        over[h] = (over[h] ?? 0) + took.filter(a => a === 'over').length
      races++
    }
    for (const [h, count] of over.entries())
      if (count < 3 * races)
        bad.push(`${id} ${track.name}: ${count} of ${6 * races} take jump ${h + 1}`)
  }
  assert.deepEqual(bad, [])
})

test('nobody jams the road: one rover alone', () => {
  const bad = []
  for (const id of ALL) {
    const track = circuit(id)
    const { bad: list } = jams(track, { n: 1, skill: 2, seed: 7 })
    if (list.length) bad.push(`${id} ${track.name}: ${list.join(', ')}`)
  }
  assert.deepEqual(bad, [])
})
