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
import { dailyValleys, dailyMarks as roadDay, roadMarks, helpFor } from '../gallery/silk/road.mjs'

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
test('Red Thread: every valley has a lantern line that three different hands can cross', () => {
  const { e, a, get } = open('silk')
  for (let seed = 1; seed <= 12; seed++) {
    e.openRoad(seed * 7717)
    for (let valley = 1; valley <= 12; valley++) {
      e.nextValley()
      assert.ok(get('roadTry') < 60)
      assert.ok(get('roadLamps') >= 10 && get('roadLamps') <= 28)
      assert.ok([...a['lamp.x']].slice(0, get('roadLamps')).every(x => x > 0 && x < 3600))
    }
    const best = e.roadRun(seed * 7717, 5, 0)
    assert.equal(get('roadCrossed'), 5)
    assert.equal(get('roadThreads'), 3)
    assert.equal(e.roadRun(seed * 7717, 5, 0), best)
  }
})
test('Red Thread: a hand that reacts late still earns the daily gold on most days', () => {
  const { e } = open('silk')
  const medals = [0, 0, 0, 0]
  for (let day = firstDay; day < firstDay + 14; day++) {
    const seed = dailySeed('silk', day)
    const marks = roadDay(e.roadRun(seed, dailyValleys, 0))
    assert.ok(marks[0] < marks[1] && marks[1] < marks[2])
    medals[medalFor(e.roadRun(seed, dailyValleys, 2), marks)]++
  }
  assert.ok(medals[3] >= 7, String(medals))
  assert.ok(roadMarks[0] < roadMarks[1] && roadMarks[1] < roadMarks[2])
  assert.ok(helpFor(1) < helpFor(6) && helpFor(30) === 1)
})
