// Whole races with the survival rule. Bots drive them on circuits of the game.
// LONG=1 drives every circuit of the list with every level of bots.
import assert from 'node:assert/strict'
import test from 'node:test'
import { ALL } from '../web/rover-pack/survival/rule.mjs'
import { HZ, drive, ids, road, start } from './rover-survival-kit.mjs'

test('one rover leaves with every lap, the last one, and one is left', () => {
  for (const id of process.env.LONG ? ids : [0, 14, 35])
    if (ids.includes(id))
      for (const skill of process.env.LONG ? [0, 1, 2] : [1]) {
        const track = road(id)
        const race = start(track, { skill, seed: id + 1 })
        const { survival: rule } = race
        const outs = []
        const closings = []
        const before = Array(6).fill(0)
        let left = 6
        let step = 0
        drive(race, () => {
          const { cars } = race
          if (rule.step !== step) {
            step = rule.step
            closings.push(race.tick)
            assert.equal(rule.closedAt(step), race.tick)
          }
          if (rule.left < left) {
            // Two may go at once, when the leader is far ahead of both.
            const go = [0, 1, 2, 3, 4, 5].filter(i => rule.outAt(i) === race.tick)
            for (const i of go.sort((a, b) => rule.placeOf(b) - rule.placeOf(a))) {
              if (outs.includes(i)) continue
              const others = cars.flatMap((_, k) => (k !== i && !outs.includes(k) ? [k] : []))
              for (const k of others)
                if (rule.outAt(k) !== race.tick)
                  assert.ok(before[k] >= before[i] - 0.3, `circuit ${id}: not the last one is out`)
              // Everybody else has finished the lap, or this one is far behind.
              const lap = rule.lapOf(i)
              assert.ok(lap >= 1)
              assert.equal(rule.placeOf(i), 6 - outs.length)
              assert.equal(cars[i].place, 6 - outs.length)
              outs.push(i)
            }
            left = rule.left
          }
          cars.forEach((c, i) => (before[i] = c.progress))
          // Nobody who still drives is behind the barriers for long.
          if (race.tick % 60 === 0)
            cars.forEach((c, i) => {
              if (rule.outAt(i) || c.off > 0 || c.hop > 0 || !c.grounded) return
              assert.ok(
                Math.abs(c.d) < rule.open(c.s) + 0.32,
                `circuit ${id}: rover ${i} is outside at ${c.s.toFixed(1)}`,
              )
            })
        })
        const time = race.tick / HZ
        assert.ok(race.over, `circuit ${id} did not end`)
        assert.equal(outs.length, 5)
        assert.equal(new Set(outs).size, 5)
        const winner = [0, 1, 2, 3, 4, 5].find(i => !outs.includes(i))
        assert.ok(race.cars[winner].finished > 0)
        assert.equal(race.cars[winner].place, 1)
        assert.ok(race.cars.every((c, i) => i === winner || !c.finished))
        assert.ok(time > 120 && time < 290, `circuit ${id}: ${time.toFixed(0)} s`)
        assert.ok(closings.length >= 4)
        // A closing is over before the next one starts.
        closings.forEach((t, k) => k && assert.ok(t - closings[k - 1] > ALL))
        // The first lap that costs a rover its race is never the first lap alone.
        assert.ok(Math.min(...outs.map(i => rule.outAt(i))) > 20 * HZ)
      }
})
