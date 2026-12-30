// Daily and endless modes: the same seed gives the same run, a bot reaches
// gold, and every generated level has a known solution.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate, Timeline } from '../src/index.mjs'
import { gallerySource } from '../tools/lib/gallery-source.mjs'
import { dailySeed, firstDay } from '../gallery/passport.mjs'
import { medalFor } from '../gallery/run.mjs'
import { rankFor, reward, vespersMarks, windowSeed, clock } from '../gallery/glass/vespers.mjs'
import { clerk, courtPar } from '../gallery/cards/clerk.mjs'
import { courtOfDay, reignMarks } from '../gallery/cards/reign.mjs'
import {
  courseOf,
  dailyFirst,
  dailyLegs,
  dailyMarks as flightDay,
  skyMarks,
} from '../game/races.mjs'
import { rehearse } from '../gallery/echo/director.mjs'
import {
  dailyScenes,
  openingFilm,
  sceneHard,
  sceneSeed,
  shootMarks,
  stockFor,
} from '../gallery/echo/shoot.mjs'
import { dailyGrades, haulMarks, lineMarks, riverSeed } from '../gallery/bridge/haul.mjs'
import { shiftMarks, dailyMarks as floorMarks, dailyFloors } from '../gallery/maze/shift.mjs'
import { position, dailyCount } from '../gallery/chess/rush.mjs'
import { dailyHours, dailyMarks, expressMarks } from '../gallery/rail/night.mjs'
import {
  dailyWaves,
  dailyMarks as postDay,
  perfect,
  winterMarks,
} from '../gallery/frost/winter.mjs'
import { dailyValleys, dailyMarks as roadDay, roadMarks, helpFor } from '../gallery/silk/road.mjs'

const programs = new Map()
function open(id) {
  if (!programs.has(id)) programs.set(id, compile(gallerySource(id).source))
  const vm = instantiate(programs.get(id)),
    { exports: e, arrays: a } = vm
  return { ...vm, e, a, get: name => e[name].value }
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
test('Winter Post: a steady player keeps the daily gold and archers alone do not', () => {
  const { e, get } = open('frost')
  let plain = 0
  for (let day = firstDay; day < firstDay + 14; day++) {
    const seed = dailySeed('frost', day)
    e.openWinter(seed)
    let raiders = 0
    for (let i = 1; i <= dailyWaves; i++) raiders += e.winterMuster(i)
    const marks = postDay(raiders)
    const points = e.winterRun(seed, dailyWaves, 1)
    assert.equal(get('letters') + get('lost') + get('stolen') + get('loose'), 8)
    assert.ok(points <= perfect(raiders))
    assert.equal(medalFor(points, marks), 3)
    plain += medalFor(e.winterRun(seed, dailyWaves, 0), marks) === 3 ? 1 : 0
  }
  assert.ok(plain <= 7, 'archers alone took gold on ' + plain + ' of 14 days')
})
test('Winter Post: the long winter ends, and gold is a wave a steady player reaches', () => {
  const { e, get } = open('frost')
  const waves = []
  for (let seed = 1; seed <= 16; seed++) {
    e.winterRun(seed * 7717, 60, 1)
    assert.equal(get('phase'), -1)
    waves.push(get('wave') - 1)
  }
  waves.sort((a, b) => a - b)
  assert.ok(waves[0] >= winterMarks[0])
  assert.ok(waves[8] >= winterMarks[2] - 1, String(waves))
  assert.ok(waves[15] < 40)
})
test('Chess: every rush position is legal and has exactly one mating move', () => {
  const { e, a, get } = open('chess')
  const seen = new Set()
  for (const daily of [false, true])
    for (let seed = 1; seed <= 8; seed++)
      for (let i = 0; i < (daily ? dailyCount : 30); i++) {
        const next = position(seed * 7717, i, daily)
        assert.ok(next.rank ? e.rushOpen(next.seed, next.rank) : e.rushFile(next.file, next.form))
        seen.add([...a.board].join())
        const answer = get('rushAnswer'),
          depth = get('fileLimit')
        assert.equal(e.fileProof(depth), answer)
        if (next.rank) assert.equal(get('fileChoices'), 1)
        assert.equal(e.filePlay(answer & 63, (answer >> 6) & 63, answer >> 12), 0)
        assert.equal(get('fileFault'), 0)
        assert.equal(get('filePhase'), depth === 1 ? 3 : 1)
        if (depth === 2) {
          assert.ok(e.fileReply())
          const last = e.fileClue()
          assert.equal(e.filePlay(last & 63, (last >> 6) & 63, last >> 12), 0)
          assert.equal(get('filePhase'), 3)
        }
      }
  assert.ok(seen.size > 270, 'positions repeat: ' + seen.size)
})

// Walks by the signal meter alone: turns back when the signal grows weaker.
function listener(e, get, seed, floors, think = 0) {
  e.shiftOpen(seed)
  let state = seed,
    dark = false
  const act = turn => {
    const time = (turn === 0 ? 0.285 : 0.3) + think
    e.shiftStep(turn)
    if (think) for (let k = 0; k < 6; k++) if (e.shiftTick(time / 6, 1) & 1) dark = true
  }
  while (get('shiftFloor') <= floors && !dark) {
    let tried = new Set(),
      stage = 0
    while (!get('won') && !dark) {
      if (stage !== get('found')) {
        stage = get('found')
        tried = new Set()
      }
      const was = get('remaining'),
        door = turn => get('here') * 4 + ((get('facing') + turn) & 3)
      const open = [0, 3, 1, 2].filter(turn => e.passage(turn)),
        fresh = open.filter(turn => !tried.has(door(turn)))
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      if (state & 0x10000) fresh.sort((x, y) => (x === 0 ? 0 : y - x))
      const turn = fresh.length ? fresh[0] : open[0]
      tried.add(door(turn))
      if (turn) act(turn)
      act(0)
      if (stage === get('found') && !get('won') && get('remaining') > was) {
        act(2)
        act(0)
      }
    }
    if (get('shiftFloor') === floors) break
    if (!dark) e.shiftNext()
  }
  return get(think ? 'shiftTapes' : 'shiftSteps')
}
test('Backstage: the signal meter alone earns medals on the daily floors and the night shift', () => {
  const { e, get } = open('maze')
  let gold = 0
  for (let day = 20817; day < 20831; day++) {
    const seed = dailySeed('maze', day),
      marks = floorMarks(e.shiftWalk(seed, dailyFloors)),
      steps = listener(e, get, seed, dailyFloors)
    assert.ok(steps <= marks[1], `day ${day}: ${steps} steps, silver ${marks[1]}`)
    if (steps <= marks[2]) gold++
  }
  assert.ok(gold >= 1 && gold <= 10, 'gold on ' + gold + ' of 14 days')
  const quick = [],
    slow = []
  for (let seed = 1; seed <= 12; seed++) {
    quick.push(listener(e, get, seed * 991, 60, 0.15))
    slow.push(listener(e, get, seed * 991, 60, 0.5))
  }
  const middle = list => list.sort((x, y) => x - y)[6]
  assert.ok(middle(slow) >= shiftMarks[0], 'slow ' + slow)
  assert.ok(middle(quick) >= shiftMarks[1], 'quick ' + quick)
  assert.ok(quick.at(-1) >= shiftMarks[2], 'best ' + quick.at(-1))
})
test('Paper Bridge: every drawn river can be crossed and thrift pays', () => {
  const { e, get } = open('bridge')
  let easy = 0
  for (let day = 20817; day < 20831; day++) {
    const seed = dailySeed('bridge', day)
    let example = 0,
      par = 0
    dailyGrades.forEach((grade, i) => {
      const least = e.thrift(riverSeed(seed, i), grade)
      assert.ok(least > 0 && least <= get('charterCost'))
      assert.ok(e.crowding() > 0.7, 'two letters overlap')
      par += least
      example += get('charterCost')
    })
    const marks = lineMarks(par)
    assert.ok(example <= marks[0], 'the example earns a medal')
    if (example <= marks[2]) easy++
  }
  assert.ok(easy < 9, 'the example wins gold on ' + easy + ' of 14 days')
  for (let seed = 1; seed <= 6; seed++) {
    const plain = e.haulRun(seed * 7717, 0),
      thrifty = e.haulRun(seed * 7717, 1)
    assert.ok(plain >= haulMarks[1], 'plain ' + plain)
    assert.ok(thrifty >= haulMarks[2] && thrifty < 40, 'thrifty ' + thrifty)
  }
})
test('Paper Bridge: a lost train and a replay leave the run intact', () => {
  const { e, a, get } = open('bridge')
  e.haulOpen(5)
  assert.equal(get('haulTrains'), 3)
  assert.ok(e.haulTest())
  while (get('status') === 1) e.step()
  assert.equal(e.haulSettle(), 2)
  assert.equal(get('haulTrains'), 2)
  const roll = get('haulRoll')
  e.edit()
  for (let i = 0; i < get('suggestions'); i++)
    assert.ok(e.add(a['sketch.a'][i], a['sketch.b'][i], a['sketch.kind'][i]))
  assert.ok(e.haulTest())
  while (get('status') === 1) e.step()
  const end = get('p2Tick'),
    x = a['p2Point.x'][a.axle[0]]
  assert.ok(e.haulSeek(40) && e.haulSeek(end))
  assert.equal(a['p2Point.x'][a.axle[0]], x)
  assert.equal(e.haulSettle(), 1)
  assert.equal(get('haulRoll'), roll - get('charterCost'))
})
test('Second Take: the director finishes every campaign job and every drawn scene', () => {
  const vm = open('echo')
  for (let n = 1; n <= 50; n++) {
    let stars = 0
    const film = rehearse(
      vm,
      () => vm.e.premiere(n),
      () => (stars = vm.e.printScore()),
    )
    assert.ok(film > 0, 'job ' + n)
    assert.equal(stars, 3, 'three stars are possible on job ' + n)
  }
  for (let day = 20817; day < 20847; day++)
    dailyScenes.forEach((hard, i) => {
      const seed = sceneSeed(dailySeed('echo', day), i)
      assert.ok(rehearse(vm, () => vm.e.castScene(seed, hard)) > 0, `day ${day} scene ${i}`)
    })
})
test('Second Take: slower hands run out of film sooner', () => {
  const vm = open('echo')
  // A player who needs so many times the film of the rehearsal.
  const shoot = (seed, pace) => {
    let film = openingFilm
    for (let i = 0; i < 60; i++) {
      const par = rehearse(vm, () => vm.e.castScene(sceneSeed(seed, i), sceneHard(i)))
      film += stockFor(par, i) - par * pace
      if (film < 0) return i
    }
    return 60
  }
  const middle = pace =>
    Array.from({ length: 15 }, (_, i) => shoot((i + 1) * 7717, pace)).sort((a, b) => a - b)[7]
  const slow = middle(1.75),
    fair = middle(1.4),
    quick = middle(1.2)
  assert.ok(slow >= shootMarks[0] && slow < shootMarks[1], 'slow ' + slow)
  assert.ok(fair >= shootMarks[1], 'fair ' + fair)
  assert.ok(quick >= shootMarks[2] && quick < 40, 'quick ' + quick)
})
test('Borrowed Crown: every daily court can be won', () => {
  const vm = open('cards')
  for (let day = 20817; day < 20907; day++) {
    const { number, custom } = courtOfDay(dailySeed('cards', day))
    const par = courtPar(vm, () => vm.e.dailyCourt(number, custom))
    assert.ok(par >= 4 && par <= 14, `day ${day} par ${par}`)
  }
})
test('Borrowed Crown: a careful player reaches gold and a careless one does not', () => {
  const vm = open('cards'),
    { e, a } = vm,
    duel = clerk(vm, new Timeline(vm, { steps: 6 }))
  const middle = (weight, pick) => {
    const all = []
    for (let s = 1; s <= 25; s++) {
      e.reignOpen(s * 7717)
      while (duel(weight, e.reignEnd, 60) === 1 && e.reign.value < 60) {
        e.reignOffer()
        for (const kind of a.gifts) assert.ok(e.giftFits(kind))
        assert.ok(e.reignTake(pick()))
      }
      all.push(e.reign.value)
    }
    return all.sort((x, y) => x - y)[12]
  }
  const careful = middle(0.85, () => 0),
    careless = middle(0.15, () => 1)
  assert.ok(careful >= reignMarks[2] && careful < 40, 'careful ' + careful)
  assert.ok(careless >= reignMarks[0] && careless < reignMarks[2], 'careless ' + careless)
})

const skies = compile(
  ['profile', 'flight', 'bridge', 'marathon'].map(name => ({
    name: name + '.vey',
    source: read(new URL('../game/' + name + '.vey', import.meta.url), 'utf8'),
  })),
)
// Hands that tap a marker after `late` seconds and sometimes much later.
function aviator(f, a, { late, slip, boost }, seed) {
  let s = seed >>> 0,
    gate = -1,
    since = 0,
    tap = 0,
    firing = false
  const chance = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32
  return () => {
    if (f.gate.value !== gate) {
      gate = f.gate.value
      since = 0
      tap = late * (0.6 + chance()) + (chance() < slip ? 1.2 : 0)
    }
    since += 1 / 120
    if (f.energy.value >= boost) firing = true
    if (f.energy.value < 0.1) firing = false
    const aim =
      since < tap
        ? [0, 0]
        : [
            f.pointAxis(a['ring.x'][gate] - f.x.value, f.vx.value, 0),
            f.pointAxis(a['ring.y'][gate] - f.y.value, f.vy.value, 1),
          ]
    f.marathonFly(...aim, +firing)
  }
}
function flight(hands, seed, first, legs) {
  const { exports: f, arrays: a } = instantiate(skies)
  f.marathonOpen(courseOf(seed, 0), first)
  const step = aviator(f, a, hands, seed)
  for (let leg = 1; ; leg++) {
    while (!f.outcome.value) step()
    if (f.outcome.value < 0 || leg === legs || !f.marathonLeg(courseOf(seed, leg))) break
  }
  return { points: f.points.value, gates: f.marathonGates() }
}
const ace = { late: 0.15, slip: 0, boost: 0.3 },
  tapper = { late: 0.45, slip: 0.04, boost: 2 },
  clumsy = { late: 0.8, slip: 0.15, boost: 2 }
const half = list => list.sort((x, y) => x - y)[list.length >> 1]
test('Skyline Rush: every daily flight allows gold and most hands earn a medal', () => {
  const days = Array.from({ length: 30 }, (_, i) => dailySeed('play', 20817 + i))
  const points = hands => days.map(d => flight(hands, d, dailyFirst, dailyLegs).points)
  for (const [i, n] of points(ace).entries()) assert.ok(n >= flightDay[2], `day ${i} ace ${n}`)
  const tap = half(points(tapper)),
    slow = half(points(clumsy))
  assert.ok(tap >= flightDay[1] && tap < flightDay[2], 'tapper ' + tap)
  assert.ok(slow < flightDay[1], 'clumsy ' + slow)
})
test('Skyline Rush: the Endless sky ends for everyone and pays for skill', () => {
  const gates = hands =>
    half(Array.from({ length: 12 }, (_, i) => flight(hands, (i + 1) * 7717, 0, 60).gates))
  const best = gates(ace),
    tap = gates(tapper),
    slow = gates(clumsy)
  assert.ok(best >= skyMarks[2] && best < 600, 'ace ' + best)
  assert.ok(tap >= skyMarks[1] && tap < best, 'tapper ' + tap)
  assert.ok(slow >= skyMarks[0] && slow < skyMarks[1], 'clumsy ' + slow)
})
