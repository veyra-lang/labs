// Daily and endless modes: the same seed gives the same run, a bot reaches
// gold, and every generated level has a known solution.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compile, instantiate } from '../src/index.mjs'
import { gallerySource } from '../tools/lib/gallery-source.mjs'
import { dailySeed, firstDay } from '../gallery/passport.mjs'
import { medalFor } from '../gallery/run.mjs'
import { rankFor, reward, vespersMarks, windowSeed, clock } from '../gallery/glass/vespers.mjs'
import { dailyHours, dailyMarks, expressMarks } from '../gallery/rail/night.mjs'

const programs = new Map()
function open(id) {
  if (!programs.has(id)) programs.set(id, compile(gallerySource(id).source))
  const { exports: e, arrays: a } = instantiate(programs.get(id))
  return { e, a, get: name => e[name].value }
}

test('Prism Abbey: a daily window is solvable in exactly the advertised turns', () => {
  const { e, a, get } = open('glass')
  for (let day = firstDay; day < firstDay + 60; day++) {
    const seed = windowSeed(dailySeed('glass', day), 0),
      rank = 1 + (day % 7)
    const best = e.openOffice(seed, rank)
    const board = [...a['tile.kind'], ...a['tile.way'], ...a['tile.target']].join()
    assert.ok(best >= 2)
    let turns = 0
    for (let i = e.hint(); i >= 0; i = e.hint()) {
      assert.ok(e.turnTile(i))
      turns++
    }
    assert.equal(turns, best)
    assert.ok(get('complete'))
    assert.equal(e.openOffice(seed, rank), best)
    assert.equal([...a['tile.kind'], ...a['tile.way'], ...a['tile.target']].join(), board)
  }
})
test('Prism Abbey: Vespers ends, and a quick reader reaches gold', () => {
  const { e } = open('glass')
  // Seconds for a person to read a window and make its turns.
  const play = pace => {
    let left = clock,
      solved = 0
    while (left > 0 && solved < 400) {
      const rank = rankFor(solved),
        best = e.openOffice(windowSeed(77, solved), rank)
      left -= pace * (2.2 + 2.6 * best) + 0.62
      if (left <= 0) break
      left += reward(rank, true, solved)
      solved++
    }
    return solved
  }
  assert.equal(medalFor(play(1), vespersMarks), 3)
  assert.ok(medalFor(play(2), vespersMarks) >= 1)
  assert.ok(play(0.7) < 400, 'late windows give back less than they take')
})
test('Last Train Home: every hour of the express can be cleared', () => {
  const { e, get } = open('rail')
  for (let seed = 1; seed <= 40; seed++) {
    e.openNight(seed * 7717)
    for (let hour = 1; hour <= 12; hour++) {
      e.nextHour()
      e.start()
      e.handA.value = e.handB.value = 0
      for (let i = 0; i < 18000 && get('phase') === 1; i++) {
        e.nightPilot(0.3)
        e.nightTick(1 / 60)
      }
      assert.equal(get('phase'), 2)
      assert.equal(get('misses'), 0)
    }
  }
})
test('Last Train Home: the daily gold allows a mistake and a slow hand keeps bronze', () => {
  const { e, get } = open('rail')
  for (let day = firstDay; day < firstDay + 20; day++) {
    const seed = dailySeed('rail', day)
    const best = e.nightRun(seed, dailyHours, 0.3)
    assert.equal(e.nightRun(seed, dailyHours, 0.3), best)
    const marks = dailyMarks(best)
    assert.ok(marks[0] < marks[1] && marks[1] < marks[2] && marks[2] < best)
    assert.ok(medalFor(e.nightRun(seed, dailyHours, 0.8), marks) >= 1)
  }
  e.openNight(5)
  let hour = 0
  for (; get('nightHome') < expressMarks[2] && hour < 12; hour++) {
    e.nextHour()
    e.start()
    for (let i = 0; i < 18000 && get('phase') === 1; i++) {
      e.nightPilot(0.5)
      e.nightTick(1 / 60)
    }
    if (get('phase') !== 2) break
    e.nightBreak()
    e.nightTake(0)
  }
  assert.ok(get('nightHome') >= expressMarks[2], 'gold is within reach of a calm player')
})
