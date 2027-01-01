import assert from 'node:assert/strict'
import test from 'node:test'
import { how, what } from '../web/rover-pack/advice.mjs'
import { entry } from '../web/rover-pack/course/index.mjs'
import {
  ACHIEVEMENTS,
  EARLIER,
  earlier,
  nearest as closest,
  progress,
  progressText,
  wall,
} from '../web/rover-pack/achievements.mjs'
import {
  MEDALS,
  align,
  byWorth,
  chosen,
  drivenBy,
  enter,
  ghostsFor,
  inherit,
  medal,
  medals,
  side,
  signed,
  splitsFrom,
  splitsOf,
  watch,
  worth,
} from '../web/rover-pack/attack.mjs'
import {
  CLOSING,
  LOANERS,
  RULES,
  SKIES,
  daily,
  left,
  loan,
  ruleOf,
  skyFor,
  today,
} from '../web/rover-pack/calendar.mjs'
import { decal, drawn, medalArt } from '../web/rover-pack/decals.mjs'
import {
  DAILY_PAY,
  LEVEL_PAY,
  MEDAL_PAY,
  attend,
  blank,
  levelOf,
  revive,
  settle,
  streakNow,
  turnTo,
} from '../web/rover-pack/driver.mjs'
import { nearest } from '../web/rover-pack/focus.mjs'
import { KINDS } from '../web/rover-pack/kinds.mjs'
import { code, tidy } from '../web/rover-pack/upgrades.mjs'
import { since } from '../web/rover-pack/rooms.mjs'
import { among, sorted, standing, standingLine, tagOf } from '../web/rover-pack/tables.mjs'
import { USUAL, rows, stepped } from '../web/rover-pack/waiting.mjs'

const CIRCUITS = 51
const world = { circuits: CIRCUITS, region: id => Math.floor(id / 10) }
const DAY = 20800
const lap = more => ({
  mode: 'trial',
  track: 3,
  laps: 1,
  place: 1,
  field: 1,
  players: 0,
  finished: 30,
  metres: 200,
  count: {},
  nuts: [],
  medal: null,
  ...more,
})

test('medals follow the author lap', () => {
  const at = medals(30)
  assert.equal(at.author, 30)
  const times = MEDALS.map(m => at[m])
  assert.deepEqual(
    times,
    [...times].sort((a, b) => a - b),
  )
  assert.equal(medal(30, 30), 'author')
  assert.equal(medal(at.gold, 30), 'gold')
  assert.equal(medal(at.gold + 0.001, 30), 'silver')
  assert.equal(medal(at.bronze + 0.001, 30), null)
  assert.equal(medal(0, 30), null)
  assert.equal(medal(20, 0), null)
  for (const m of MEDALS) assert.equal(byWorth(worth(m)), m)
  assert.equal(byWorth(0), null)
  assert.equal(signed(-0.2144), '−0.214')
  assert.equal(signed(1.3), '+1.300')
  // Equal on the display is equal.
  assert.equal(signed(-0.0001), '0.000')
  assert.equal(side(-0.0001), '')
  assert.equal(side(-0.001), 'ahead')
  assert.equal(medal(30.0003, 30.0001), 'author')
})

test('split times come from the tick that passes the mark, live and from a drawn lap', () => {
  const marks = splitsOf({ length: 200 })
  assert.equal(marks.length, 3)
  assert.ok(marks.every(m => m > 0 && m < 200))
  assert.equal(splitsOf({ length: 200 }, 2).length, 7, 'the line between two laps counts')
  // A rover at 8 m/s that starts one metre behind the line.
  const speed = 8
  const at = tick => -1 + (speed * tick) / 120
  const live = watch(marks)
  const line = []
  for (let tick = 1; tick < 120 * 30; tick++) {
    live.step(at(tick), tick)
    if (tick % 4 === 0) line.push([0, 0, 0, 0, 0, 0, at(tick)])
  }
  const exact = marks.map(m => (m + 1) / speed)
  live.times.forEach((t, k) => assert.ok(Math.abs(t - exact[k]) < 1e-9))
  splitsFrom(line, marks).forEach((t, k) => assert.ok(Math.abs(t - exact[k]) < 1e-9))
  assert.equal(live.times.length, 3)
})

test('a lap that came as places on the road starts behind the line', () => {
  const line = [0, 1, 2].map(p => [0, 0, 0, 0, 0, 0, p])
  assert.deepEqual(
    align(line, 199, 200).map(p => p[6]),
    [-1, 0, 1],
  )
  assert.equal(align(line, 0, 200), line)
})

test('own laps: five are kept, the best one counts, old records move in', () => {
  const p = blank()
  assert.deepEqual(enter(p, 3, 30), { best: true, before: 0, place: 1 })
  for (const t of [32, 31, 29, 33]) enter(p, 3, t)
  assert.deepEqual(p.times[3], [29, 30, 31, 32, 33])
  assert.deepEqual(enter(p, 3, 34), { best: false, before: 29, place: 0 })
  assert.equal(p.laps[3], 29)
  assert.equal(p.runs[3], 6)
  inherit(p, { 3: 28.5, 7: 41, 8: 0 })
  assert.equal(p.laps[3], 28.5)
  assert.equal(p.times[3][0], 28.5)
  assert.equal(p.laps[7], 41)
  assert.equal(p.laps[8], undefined)
  const before = JSON.stringify(p)
  inherit(p, { 3: 28.5, 7: 41 })
  assert.equal(JSON.stringify(p), before, 'moving in twice changes nothing')
})

test('a lap remembers which rover drove it', () => {
  const p = blank()
  p.times[3] = [30, 32] // from a save without kinds
  p.laps[3] = 30
  settle(p, lap({ finished: 31, kind: 'goose' }), world, DAY)
  assert.deepEqual(p.times[3], [30, 31, 32])
  assert.deepEqual(p.by[3], ['courier', 'goose', 'courier'])
  inherit(p, { 3: 29 })
  assert.deepEqual(p.by[3], ['courier', 'courier', 'goose', 'courier'])
  settle(p, lap({ mode: 'daily', day: DAY, finished: 40, kind: 'pip' }), world, DAY)
  settle(p, lap({ mode: 'daily', day: DAY, finished: 39, kind: 'gulp' }), world, DAY)
  assert.deepEqual(p.triedBy, ['gulp', 'pip'])
  assert.deepEqual(revive(JSON.stringify(p)), p)
  assert.deepEqual(revive('{"times":{"3":[9]},"by":{"3":["<b>"],"4":["pip"]}}').by, {
    3: ['courier'],
  })
  assert.deepEqual(drivenBy([1, 2], undefined), ['courier', 'courier'])
})

test('a rover for a day has nothing of the own one but its colours', () => {
  const own = {
    skin: 3,
    motor: 3,
    battery: 2,
    gear: 0.9,
    wing: true,
    kind: 'pip',
    build: { turbine: 5 },
    damage: {},
  }
  for (const l of LOANERS) {
    const got = loan(l, own)
    assert.equal(got.skin, 3)
    assert.equal(got.kind, l.kind)
    assert.ok(
      KINDS.some(k => k.id === l.kind && l.name.endsWith(' ' + k.name)),
      l.name,
    )
    assert.deepEqual(l.build, tidy(l.build), 'every line of the build is there')
    assert.deepEqual(got.build, l.build)
    assert.equal(got.motor, l.parts.motor ?? 0)
    assert.equal(got.wing, l.parts.wing ?? false)
    assert.equal(got.battery, 0)
    assert.equal(got.gear, 0.5)
    assert.ok(!('damage' in got))
    assert.ok(got.build.turbine > 0, 'a day with endless turbo needs a turbine')
  }
  // tire . engine . step of it, then the lines: no name got lost.
  assert.deepEqual(
    LOANERS.map(l => code(l.build)),
    [
      'road.electric.01000000000000',
      'slick.petrol.12001010000000',
      'mud.diesel.12000100000000',
      'spikes.electric.22100000000000',
      'winter.v8.02000100000000',
    ],
  )
  assert.equal(own.build.turbine, 5)
})

test('achievements for rovers show only when there are rovers to choose', () => {
  const p = blank()
  const ids = w => wall(p, w).map(a => a.id)
  assert.ok(!ids(world).includes('kinds3') && !ids(world).includes('full'))
  const more = { ...world, kinds: 11, full: 1 }
  assert.ok(ids(more).includes('kinds3') && ids(more).includes('full2'))
  for (const kind of ['pip', 'pip', 'goose', 'gulp'])
    settle(p, lap({ mode: 'bots', field: 6, kind }), more, DAY)
  assert.deepEqual(p.won, { pip: 2, goose: 1, gulp: 1 })
  assert.ok(p.stickers.kinds3 && p.stickers.full && !p.stickers.full2)
  assert.equal(
    progressText(
      progress(
        ACHIEVEMENTS.find(a => a.id === 'kinds'),
        p,
        more,
      ),
    ),
    '3 of 11',
  )
})

test('the last metres count for achievements', () => {
  const p = blank()
  const race = more => lap({ mode: 'bots', field: 6, laps: 2, ...more })
  settle(p, race({ place: 2, close: { kind: 'pass' } }), world, DAY)
  assert.ok(!p.stickers.late, 'only a win counts')
  settle(p, race({ close: { kind: 'photo' }, margin: 0.13 }), world, DAY)
  assert.ok(!p.stickers.late && !p.stickers.photo)
  settle(p, race({ close: { kind: 'pass' }, margin: 0.12 }), world, DAY)
  assert.ok(p.stickers.late && p.stickers.photo)
})

test('ghosts: own best, the next better player, the record, a friend, the author', () => {
  const rows = [
    { id: 'a', name: 'Top', time: 25, ghost: 1 },
    { id: 'b', name: 'Next', time: 28, ghost: 2 },
    { id: 'c', name: 'No line', time: 28.5 },
    { id: 'me', name: 'Me', time: 29, ghost: 3 },
    { id: 'd', name: 'Behind', time: 31, ghost: 4 },
  ]
  const list = ghostsFor({ best: 29, author: 27, me: { id: 'me' }, rows })
  assert.deepEqual(
    list.map(g => [g.id, g.name]),
    [
      ['best', 'Your best'],
      ['next', 'Next'],
      ['record', 'Top'],
      ['author', 'Author'],
      ['none', 'No ghost'],
    ],
  )
  assert.equal(chosen(list, 'record').name, 'Top')
  assert.equal(chosen(list, 'friend').id, 'best')
  const alone = ghostsFor({ author: 27 })
  assert.deepEqual(
    alone.map(g => g.id),
    ['author', 'none'],
  )
  assert.equal(chosen(alone, '').id, 'author')
  assert.equal(chosen(ghostsFor({}), 'best').id, 'none')
})

test('the challenge of the day is the same for everybody and visits every circuit', () => {
  const from = DAY - (DAY % CIRCUITS)
  const deck = Array.from({ length: CIRCUITS }, (_, k) => daily(from + k, CIRCUITS))
  assert.equal(new Set(deck.map(d => d.track)).size, CIRCUITS)
  assert.deepEqual(daily(DAY, CIRCUITS), daily(DAY, CIRCUITS))
  const rules = new Set()
  for (const [k, d] of deck.entries()) {
    assert.ok(ruleOf(d.rule).name, d.rule)
    assert.equal(d.laps, RULES[d.rule]?.laps ?? CLOSING[d.track])
    assert.ok(SKIES[d.sky])
    assert.ok(d.loaner === -1 || LOANERS[d.loaner])
    if (k) assert.notEqual(d.rule, deck[k - 1].rule, 'a new rule every day')
    rules.add(d.rule)
    assert.deepEqual(JSON.parse(JSON.stringify(d)), d, 'plain data for the server')
  }
  assert.equal(rules.size, Object.keys(RULES).length + 1)
  assert.equal(today(DAY * 864e5 + 5), DAY)
  assert.equal(left(DAY * 864e5 + 864e5 - 60000), 60000)
})

test('a day of the week can be a race with rivals', () => {
  const closing = Object.fromEntries(Array.from({ length: 17 }, (_, k) => [k * 3, 5 + (k % 2)]))
  const week = Array.from({ length: 70 }, (_, k) => daily(DAY - 70 + k, CIRCUITS, closing))
  const races = week.filter(d => d.rule === 'survival')
  assert.equal(races.length, 10)
  for (const d of races) {
    assert.equal(d.day % 7, 2, 'a Saturday')
    assert.equal(d.laps, closing[d.track])
    assert.equal(ruleOf(d.rule).field, 6)
  }
  assert.ok(new Set(races.map(d => d.track)).size > 5)
  assert.ok(week.every(d => d.rule === 'survival' || RULES[d.rule]))

  // Elimination pays distance and pickups. Only a finisher earns a medal.
  const p = blank()
  const run = more => lap({ mode: 'daily', day: DAY, field: 6, laps: 5, ...more })
  const out = settle(p, run({ finished: 0, out: 4, place: 3, medal: 'bronze' }), world, DAY)
  assert.equal(out.entry, null)
  assert.equal(p.dailyMedal[DAY], undefined)
  assert.ok(!out.quote.lines.some(x => x.id === 'place'))
  assert.equal(p.dailyBest[DAY], undefined)
  assert.deepEqual(p.tries, [])
  assert.equal(p.today.tries, 0)
  assert.ok(settle(p, run({ finished: 140, medal: 'gold' }), world, DAY).entry.first)
  assert.equal(p.dailyMedal[DAY], 3)
  assert.equal(p.dailyBest[DAY], 140)
  assert.equal(p.stats.wins, 1)
  assert.equal(p.laps[3], undefined)
})

test('the light of a race with rivals is never a storm: the weather brings those', () => {
  const seen = new Set()
  for (let region = 0; region < 7; region++)
    for (let k = 0; k < 40; k++) seen.add(skyFor(region, Math.random))
  assert.ok(seen.has(null) && seen.has('night'))
  assert.ok(!seen.has('storm') && !seen.has('mist'))
})

test('every circuit has a line for the list and one for the start, both short', () => {
  for (let id = 0; id < 50; id++) {
    const { hint, name } = entry(id)
    const [a, b] = [what(id), how(id, hint)]
    assert.ok(a.length > 5 && a.length <= 24, `${name}: ${a}`)
    assert.ok(b.length > 9 && b.length <= 50, `${name}: ${b}`)
    assert.ok(!b.endsWith('.'))
  }
  assert.equal(what(50), '')
  assert.equal(how(50, undefined), '')
})

test('a row of days forgives one missed day a week', () => {
  const p = blank()
  const days = [0, 1, 3, 4]
  for (const d of days) assert.equal(attend(p, DAY + d), true)
  assert.equal(attend(p, DAY + 4), false, 'a day counts once')
  assert.equal(p.days.streak, 4)
  assert.equal(streakNow(p, DAY + 5), 4)
  assert.equal(streakNow(p, DAY + 9), 0)
  attend(p, DAY + 9)
  assert.equal(p.days.streak, 1)
  assert.equal(p.days.best, 4)
  // The second missed day of one week ends the row. DAY + 5 is in the week of DAY + 3.
  const q = blank()
  const monday = Array.from({ length: 7 }, (_, k) => DAY + k).find(d => (d + 3) % 7 === 0)
  for (const d of [0, 2, 4]) attend(q, monday + d)
  assert.equal(q.days.streak, 1)
})

test('the daily challenge: any number of tries, the best stays, a medal pays once', () => {
  const p = blank()
  const run = more => lap({ mode: 'daily', day: DAY, track: 9, ...more })
  const first = settle(p, run({ finished: 40, medal: 'bronze' }), world, DAY)
  assert.equal(first.entry.first, true)
  assert.equal(first.entry.medal, 'bronze')
  assert.equal(
    first.credits,
    DAILY_PAY[1] + first.entry.pay + (first.after.level - first.before.level) * LEVEL_PAY,
  )
  const second = settle(p, run({ finished: 38, medal: 'gold' }), world, DAY)
  assert.equal(second.entry.first, false)
  assert.equal(
    second.credits - (second.after.level - second.before.level) * LEVEL_PAY,
    DAILY_PAY[3] - DAILY_PAY[1],
  )
  const third = settle(p, run({ finished: 39, medal: 'silver' }), world, DAY)
  assert.equal(third.entry.best, false)
  assert.equal(third.entry.medal, undefined)
  assert.deepEqual(p.tries, [38, 39, 40])
  assert.equal(p.dailyBest[DAY], 38)
  assert.equal(p.dailyMedal[DAY], 3)
  assert.equal(p.today.tries, 3)
  assert.equal(p.laps[9], undefined, 'other rules, so no lap of the circuit')
  turnTo(p, DAY + 1)
  assert.deepEqual(p.tries, [])
  assert.equal(p.dailyBest[DAY], 38, 'the best of a day is kept')
  assert.deepEqual(revive(JSON.stringify(p)), p)
})

test('a medal of a circuit pays the difference to the last one', () => {
  const p = blank()
  const pay = s => s.credits - (s.after.level - s.before.level) * LEVEL_PAY
  assert.equal(pay(settle(p, lap({ medal: 'silver' }), world, DAY)), MEDAL_PAY[2])
  assert.equal(pay(settle(p, lap({ medal: 'silver' }), world, DAY)), 0)
  const up = settle(p, lap({ finished: 28, medal: 'author' }), world, DAY)
  assert.equal(pay(up), MEDAL_PAY[4] - MEDAL_PAY[2])
  assert.equal(up.entry.had, 'silver')
  assert.equal(p.tops[3], 4)
  const none = settle(p, lap({ finished: 0 }), world, DAY)
  assert.equal(none.entry, null)
})

test('every achievement can be earned, is drawn and is given out once', () => {
  assert.ok(ACHIEVEMENTS.length >= 28 && ACHIEVEMENTS.length <= 36)
  assert.equal(new Set(ACHIEVEMENTS.map(a => a.id)).size, ACHIEVEMENTS.length)
  assert.equal(new Set(ACHIEVEMENTS.map(a => a.name)).size, ACHIEVEMENTS.length)
  for (const a of ACHIEVEMENTS) {
    assert.ok(drawn(a.id), a.id)
    assert.ok(a.hint.length < 90 && a.hint.endsWith('.'), a.hint)
    assert.ok(!EARLIER[a.id], a.id)
    for (const got of [true, false]) assert.match(decal(a, { got, circuits: 51 }), /^<svg.*svg>$/s)
  }
  // A player who does everything earns everything.
  const p = blank()
  const all = Array.from({ length: CIRCUITS }, (_, k) => k)
  for (const k of all) {
    p.tops[k] = 4
    p.laps[k] = 30
    p.nuts[k] = 7
  }
  Object.assign(p.stats, { wins: 25, launch: 1, drift: 1000, metres: 42200 })
  for (const key of 'faster green friend podium rowBest last photo late clean online drift air draft near finish'.split(
    ' ',
  ))
    p.feats[key] = 50
  p.days.best = 7
  for (const k of 'abcdefghijk') p.won[k] = 1
  const rich = { ...world, kinds: 11, full: 2 }
  const got = settle(p, lap(), rich, DAY).stickers
  assert.equal(got.length, ACHIEVEMENTS.length)
  assert.equal(settle(p, lap(), rich, DAY).stickers.length, 0)
})

test('nobody loses an achievement of a mode that is gone', () => {
  const old = { stickers: { cup: 20100, knock: 20101, win: 20102, nut: true } }
  const p = revive(JSON.stringify(old))
  assert.deepEqual(
    earlier(p)
      .map(a => a.id)
      .sort(),
    ['cup', 'knock', 'nut'],
  )
  for (const a of earlier(p)) assert.match(decal(a), /<svg/)
  assert.ok(
    progress(
      ACHIEVEMENTS.find(a => a.id === 'win'),
      p,
      world,
    ).got,
  )
})

test('progress says how far it is', () => {
  const p = blank()
  p.tops = { 1: 1, 2: 3, 3: 2 }
  p.stats.metres = 21100
  const text = id => {
    const a = ACHIEVEMENTS.find(x => x.id === id)
    return progressText(progress(a, p, world), a.unit)
  }
  assert.equal(text('medal10'), '3 of 10')
  assert.equal(text('gold10'), '1 of 10')
  assert.equal(text('all'), '3 of 51')
  assert.equal(text('km42'), '21.1 of 42.2 km')
  assert.equal(text('ace'), '')
  const next = closest(p, world, 3)
  assert.equal(next.length, 3)
  assert.ok(next[0].share >= next[1].share && next[1].share >= next[2].share)
})

test('saves of the last version come through', () => {
  const old = {
    v: 1,
    xp: 4200,
    stickers: { first: 20400, tour: 20410 },
    looks: { trail: 'acid', glow: 'ice', horn: 'duck' },
    nuts: { 4: 5 },
    stats: { races: 9, wins: 4, drift: 80, metres: 3000 },
    days: { last: 20410, streak: 3, best: 6, spare: 0 },
    cups: { '0-1': 1 },
    tours: 1,
  }
  const p = revive(JSON.stringify(old))
  assert.equal(p.xp, 4200)
  assert.equal(p.stats.wins, 4)
  assert.equal(p.nuts[4], 5)
  assert.equal(p.looks.glow, 'ice')
  assert.equal(p.tours, 1)
  assert.equal(p.days.best, 6)
  assert.equal(levelOf(p.xp).level, levelOf(4200).level)
})

test('arrow keys go to the nearest control in that direction', () => {
  // Two wide doors above two small buttons, a third button to the right.
  const boxes = [
    { x: 200, y: 100, w: 300, h: 80 },
    { x: 200, y: 200, w: 300, h: 80 },
    { x: 90, y: 280, w: 80, h: 30 },
    { x: 200, y: 280, w: 80, h: 30 },
    { x: 900, y: 40, w: 60, h: 30 },
  ]
  const from = (k, way) => {
    const others = boxes.filter((_, i) => i !== k)
    const hit = nearest(boxes[k], others, way)
    return hit < 0 ? -1 : boxes.indexOf(others[hit])
  }
  assert.equal(from(0, 'down'), 1)
  assert.equal(from(1, 'up'), 0)
  assert.equal(from(1, 'down'), 3)
  assert.equal(from(2, 'right'), 3)
  assert.equal(from(3, 'up'), 1)
  assert.equal(from(0, 'left'), -1)
  assert.equal(from(0, 'right'), 4)
})

test('small texts', () => {
  const now = 1e12
  assert.equal(since(now, now), 'now')
  assert.equal(since(now - 5 * 6e4, now), '5 min ago')
  assert.equal(since(now - 26 * 36e5, now), '1 day ago')
  assert.equal(since('nonsense', now), 'now')
  assert.match(medalArt('gold'), /data-medal="gold"/)
  assert.match(medalArt('none'), /data-medal="none"/)
})

test('the settings of a room: numbers end, words go round, nothing impossible is offered', () => {
  const closing = +Object.keys(CLOSING)[0]
  const open = [...Array(CIRCUITS).keys()].find(id => !CLOSING[id])
  const room = (more, set) => ({
    rule: null,
    track: open,
    laps: 3,
    most: 30,
    fill: true,
    players: [{}, {}, {}],
    ...more,
    set: { ...USUAL, ...set },
  })
  const row = (r, key) => rows(r).find(q => q.key === key)
  for (const r of rows(room())) {
    assert.ok(r.values.includes(r.value), r.key)
    for (const v of r.values)
      assert.ok(String(r.text(v)).length < 26, r.key + ' has a name for ' + v)
  }
  // Numbers.
  assert.equal(stepped(row(room({ laps: 9 }), 'laps'), 1), 9)
  assert.equal(stepped(row(room(), 'seats'), 1), 8)
  assert.equal(stepped(row(room({}, { seats: 7 }), 'seats'), -1), 6, 'a number between two steps')
  assert.ok(Math.min(...row(room(), 'seats').values) >= 3, 'nobody loses a seat by a setting')
  assert.equal(Math.max(...row(room({ most: 6 }), 'seats').values), 6, 'a server of six rovers')
  // Words.
  assert.equal(stepped(row(room({}, { parts: 'stock' }), 'parts'), 1), 'equal')
  assert.equal(stepped(row(room(), 'turbo'), 1), false)
  // Survival only where the road closes in, with its own laps and six rovers at most.
  assert.ok(!row(room(), 'rule').values.includes('survival'))
  const last = room({ rule: 'survival', track: closing })
  assert.ok(row(last, 'rule').values.includes('survival'))
  assert.equal(row(last, 'laps').off, true)
  assert.equal(Math.max(...row(last, 'seats').values), 6)
  assert.ok(
    !row(room({ track: closing, players: Array(9).fill({}) }), 'rule').values.includes('survival'),
  )
  // Bots: none, or filled up to a number.
  assert.deepEqual(row(room(), 'grid').set(0), { fill: false })
  assert.deepEqual(row(room(), 'grid').set(12), { fill: true, grid: 12 })
  assert.equal(row(room({ fill: false }), 'skill').off, true)
})

test('a place in a table: who is next and how much is missing', () => {
  const row = (rank, name, time) => ({ rank, name, tag: name, time })
  const table = { me: row(4, 'Ana', 30.5), rows: [row(3, 'Bob', 30.2), row(4, 'Ana', 30.5)] }
  const at = standing(table)
  assert.equal(at.rank, 4)
  assert.equal(at.next.name, 'Bob')
  assert.ok(Math.abs(at.next.gap - 0.3) < 1e-9)
  assert.equal(standing({ me: row(1, 'Ana', 30), rows: [] }).next, null)
  assert.equal(standing({ me: null, rows: [] }), null)
  assert.equal(standing(null), null)
  // Friends without a race have no rating and no place.
  const me = { tag: 'ME', name: 'Me', rating: 1000, rank: 77 }
  const all = [
    { tag: 'A', name: 'A', rating: 1100 },
    { tag: 'B', name: 'B', rating: 1000 },
    { tag: 'C', name: 'C' },
  ]
  const own = standing(among(all, me), 'rating')
  assert.deepEqual(own, { rank: 2, next: { name: 'A', gap: 100 } })
  assert.match(
    standingLine('World', at, s => s.toFixed(3)),
    /World <b>4th<\/b> <small>0\.300 to Bob/,
  )
  assert.equal(standingLine('World', null), '')
})

test('tags and friends', () => {
  assert.equal(tagOf(' #ab2cd '), 'AB2CD')
  assert.equal(tagOf('AB2C'), null)
  assert.equal(tagOf('AB2C1'), null, 'no 1, no 0')
  const f = (name, online, room) => ({ name, online, ...(room ? { room: {} } : {}) })
  assert.deepEqual(
    sorted([f('Zoe', false), f('Bea', true), f('Cat', true, true), f('Abe', false)]).map(
      x => x.name,
    ),
    ['Cat', 'Bea', 'Abe', 'Zoe'],
  )
})
