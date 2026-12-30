// The second set of run modes. Bots of three skill levels play each one: a
// newcomer gets through the opening, a skilled one does not finish everything,
// and the same seed gives the same run.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compile, instantiate, voxelWorld } from '../src/index.mjs'
import { gallerySource } from '../tools/lib/gallery-source.mjs'
import { dailySeed, firstDay } from '../gallery/passport.mjs'
import { medalFor } from '../gallery/run.mjs'
import { operate, operators } from '../gallery/loop/operator.mjs'
import { dailyFirst, dailyShifts, liveDay, liveMarks } from '../gallery/loop/shifts.mjs'
import { listen, listeners } from '../gallery/sound/listener.mjs'
import { dailyDive, dailyLegs, songbook, watchMarks } from '../gallery/sound/watch.mjs'
import { scribes, vigil } from '../gallery/runes/scribe.mjs'
import {
  dailyFirst as vigilFirst,
  dailyNight,
  dailyWaves,
  nightMarks,
} from '../gallery/runes/vigils.mjs'
import { dive, divers } from '../gallery/deep/diver.mjs'
import { dailyMarks, dailyRoll, descentMarks } from '../gallery/deep/rolls.mjs'
import { keep, keepers } from '../gallery/radio/keeper.mjs'
import { dailyHours, dailyStorm, stormMarks } from '../gallery/radio/nights.mjs'
import { flyers, flySkies } from '../gallery/islands/flyers.mjs'
import {
  dailyFrom,
  dailyMarks as flightMarks,
  dailySkies,
  outfits,
  skyMarks,
  weathers,
} from '../gallery/islands/skies.mjs'

const programs = new Map()
function open(id) {
  if (!programs.has(id)) programs.set(id, compile(gallerySource(id).source))
  const vm = instantiate(programs.get(id)),
    { exports: e, arrays: a } = vm
  return { ...vm, e, a, get: name => e[name].value }
}
const middle = list => list.toSorted((x, y) => x - y)[list.length >> 1]

test('Pocket Circuit: a newcomer passes the opening, a skilled operator meets the end', () => {
  const vm = open('loop')
  const play = (skill, i) => {
    vm.e.liveStart(i * 7919 + 3, 1)
    return operate(vm, operators[skill], { seed: i + 1 })
  }
  const crew = Object.fromEntries(
    Object.keys(operators).map(name => [name, Array.from({ length: 30 }, (_, i) => play(name, i))]),
  )
  const shifts = name => crew[name].map(r => r.shifts)
  assert.ok(
    shifts('newcomer').every(n => n >= 1),
    'nobody fails the first shift',
  )
  assert.ok(shifts('newcomer').filter(n => n >= 2).length >= 26)
  assert.ok(middle(shifts('newcomer')) < middle(shifts('regular')) + 1)
  assert.ok(middle(shifts('regular')) < middle(shifts('skilled')))
  assert.ok(
    crew.skilled.every(r => r.fuses === 0 && r.shifts < 30),
    'the wire always wins',
  )
  const medals = name => shifts(name).map(n => medalFor(n, liveMarks))
  assert.ok(medals('newcomer').every(m => m < 3))
  assert.ok(middle(medals('skilled')) >= 2)
  assert.ok(medals('skilled').some(m => m === 3) && medals('skilled').some(m => m < 3))
  assert.deepEqual(play('regular', 4), play('regular', 4))
})
test('Pocket Circuit: a daily circuit has the same packets however fast it is played', () => {
  const vm = open('loop'),
    twin = open('loop')
  for (let day = firstDay; day < firstDay + 8; day++) {
    const seed = dailySeed('loop', day),
      marks = liveDay(vm, seed)
    assert.ok(marks[0] > 0 && marks[0] < marks[1] && marks[1] < marks[2])
    assert.deepEqual(liveDay(vm, seed), marks)
    const noise = [vm, twin].map((v, slow) => {
      v.e.liveStart(seed, dailyFirst)
      operate(v, operators[slow ? 'regular' : 'skilled'], {
        seed: day,
        until: () => v.get('hazeNext') >= 4,
      })
      // Haze starts with the second shift, so it is read from its own beginning.
      const from = v.a['haze.from'][0]
      return [...v.a['haze.from'].slice(0, 4), ...v.a['haze.until'].slice(0, 4)].map(t => t - from)
    })
    assert.deepEqual(noise[0], noise[1])
  }
  assert.ok(dailyShifts > 2)
})
test('Pocket Circuit: fakes, filters, the sorter and the early press follow the rules', () => {
  const { e, a, get } = open('loop')
  const put = (lane, i, size, kind) => {
    const k = lane * 8 + i
    a['item.size'][k] = size
    a['item.kind'][k] = kind
    a['item.left'][k] = a['item.full'][k] = 900
    a['item.born'][k] = get('clock')
  }
  const queue = (x, y) => {
    e.queueA.value = x
    e.queueB.value = y
  }
  e.liveStart(9, 1)
  put(0, 0, 3, 2)
  queue(1, 0)
  assert.equal(e.livePress(0), -3, 'a fake burns a fuse')
  assert.equal(get('fuses'), 2)
  e.liveStart(9, 1)
  put(0, 0, 4, 0)
  put(1, 0, 2, 1)
  queue(1, 1)
  assert.equal(e.livePress(0), 2)
  const first = get('points')
  while (get('edge') - get('clock') > e.snap()) e.liveStep()
  assert.equal(e.livePress(1), 2, 'a slightly early press snaps to the end of the wire')
  assert.equal(get('links'), 2)
  assert.equal(get('points') - first, (20 + 8) * 2, 'urgent packets pay double')
  // Noise that covers the whole wire takes the filter first and then a fuse.
  a['haze.from'][0] = get('clock')
  a['haze.until'][0] = get('clock') + 4000
  a.owned[3] = 1
  e.guards.value = 1
  while (get('edge') > get('clock')) e.liveStep()
  put(0, 0, 2, 0)
  queue(1, 0)
  assert.ok(e.livePress(0) > 0)
  assert.equal(get('guards'), 0)
  while (get('edge') > get('clock')) e.liveStep()
  put(0, 0, 2, 0)
  queue(1, 0)
  assert.equal(e.livePress(0), -2)
  put(1, 0, 2, 0)
  put(1, 1, 5, 1)
  queue(0, 2)
  assert.ok(!e.swapFront(1), 'the sorter has to be fitted first')
  a.owned[6] = 1
  assert.ok(e.swapFront(1))
  assert.deepEqual([...a['item.size'].slice(8, 10)], [5, 2])
})

test('Deep Frequency: a newcomer hears the first water and the tape ends every watch', () => {
  const vm = open('sound')
  const watch = (skill, i) => {
    vm.e.diveStart(i * 7919 + 3)
    return listen(vm, listeners[skill], { seed: i + 1, choose: () => i % 3 })
  }
  const crew = Object.fromEntries(
    Object.keys(listeners).map(name => [
      name,
      Array.from({ length: 24 }, (_, i) => watch(name, i)),
    ]),
  )
  const legs = name => crew[name].map(r => r.legs)
  assert.ok(legs('newcomer').every(n => n >= 1))
  assert.ok(middle(legs('newcomer')) < middle(legs('regular')))
  assert.ok(middle(legs('regular')) < middle(legs('skilled')))
  assert.ok(
    legs('skilled').every(n => n < 12),
    'the tape always runs out',
  )
  const medals = name => legs(name).map(n => medalFor(n, watchMarks))
  assert.ok(medals('newcomer').every(m => m < 2))
  assert.ok(medals('skilled').some(m => m === 3) && medals('skilled').some(m => m < 3))
  assert.deepEqual(watch('regular', 2), watch('regular', 2))
})
test('Deep Frequency: a daily dive keeps its songs, and focus is paid for the risk', () => {
  const vm = open('sound'),
    { e, a, get } = vm
  for (let day = firstDay; day < firstDay + 6; day++) {
    const seed = dailySeed('sound', day),
      marks = dailyDive(vm, seed)
    assert.ok(marks[0] > 0 && marks[0] < marks[1] && marks[1] < marks[2])
    const songs = skill => {
      const list = []
      e.diveStart(seed)
      listen(vm, listeners[skill], { seed: day, until: () => get('legs') >= dailyLegs - 1 })
      for (let i = 0; i < get('songs'); i++)
        list.push(a['call.kind'][i], a['call.base'][i], a['call.span'][i], a['call.turn'][i])
      return list
    }
    assert.deepEqual(songs('skilled'), songs('regular'))
  }
  const follow = focus => {
    e.diveStart(5)
    while (get('heard') === 0) {
      const u = Math.max(0, (get('moment') + 1 - a['call.from'][0]) / a['call.span'][0])
      e.listenStep(Math.round(e.songAt(0, Math.min(1, u))), focus)
    }
    return get('score')
  }
  assert.ok(follow(true) > follow(false) * 1.6)
  // The same second on an engine band costs far more tape.
  const spend = (pitch, focus) => {
    e.diveStart(5)
    a['hum.pitch'][0] = 800
    a['hum.half'][0] = 30
    a['hum.from'][0] = 0
    a['hum.until'][0] = 9999
    for (let i = 0; i < 90; i++) e.listenStep(pitch, focus)
    return 2700 - get('tape')
  }
  assert.ok(spend(800, false) > 2 * spend(300, false))
  assert.ok(spend(730, true) < spend(730, false), 'a narrow band slips past the engine')
})
test('Deep Frequency: the songbook keeps its pages and drops damaged ones', () => {
  const data = new Map()
  const store = () => ({ getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) })
  assert.ok(songbook(store).add(3))
  assert.ok(!songbook(store).add(3))
  assert.deepEqual(songbook(store).page, [0, 0, 0, 2, 0, 0, 0, 0])
  data.set('veyra.songbook.1', '[1,-4,"x",2.5,1e9,0,0,3]')
  assert.deepEqual(songbook(store).page, [1, 0, 0, 0, 0, 0, 0, 3])
  data.set('veyra.songbook.1', '{')
  assert.deepEqual(songbook(store).page, Array(8).fill(0))
})

test('Runeweaver: shaky hands are read as the sign they meant', () => {
  const { e } = open('runes')
  e.nightStart(1, 3)
  let r = 77
  const random = () => (r = (Math.imul(r, 48271) >>> 0) % 2147483647) / 2147483647
  const shapes = [
    [
      [-1, 0.62],
      [0, -0.8],
      [1, 0.62],
    ],
    Array.from({ length: 17 }, (_, i) => [i / 8 - 1, 0.58 * Math.sin((Math.PI * i) / 8)]),
    [
      [0.21, -1],
      [-0.59, 0.05],
      [0.54, -0.05],
      [-0.21, 1],
    ],
    [
      [-1, -0.62],
      [0, 0.8],
      [1, -0.62],
    ],
    Array.from({ length: 25 }, (_, i) => [
      Math.sin((Math.PI * i) / 12),
      Math.cos((Math.PI * i) / 12),
    ]),
  ]
  shapes.forEach((shape, sign) => {
    let right = 0
    for (let n = 0; n < 200; n++) {
      const turn = (random() - 0.5) * 0.4,
        wide = 0.8 + random() * 0.4,
        points = n % 2 ? shape : shape.toReversed()
      e.begin()
      for (const [x, y] of points) {
        const sx = x * wide + (random() - 0.5) * 0.16,
          sy = y + (random() - 0.5) * 0.16
        e.plot(sx * Math.cos(turn) - sy * Math.sin(turn), sx * Math.sin(turn) + sy * Math.cos(turn))
      }
      if (e.readSign() === sign) right++
    }
    assert.ok(right >= 190, 'sign ' + sign + ' was read ' + right + ' times of 200')
  })
  e.begin()
  e.plot(0, 0)
  e.plot(0.01, 0)
  assert.equal(e.readSign(), -1, 'a dot is no sign')
})
test('Runeweaver: a newcomer holds the first waves and every night ends', () => {
  const vm = open('runes')
  const keep = (skill, i) => {
    vm.e.nightStart(i * 7919 + 3, 1)
    return vigil(vm, scribes[skill], { seed: i + 1 })
  }
  const crew = Object.fromEntries(
    Object.keys(scribes).map(name => [
      name,
      Array.from({ length: 16 }, (_, i) => keep(name, i).waves),
    ]),
  )
  assert.ok(crew.newcomer.every(n => n >= 2))
  assert.ok(middle(crew.newcomer) + 2 < middle(crew.regular))
  assert.ok(middle(crew.regular) + 2 < middle(crew.skilled))
  assert.ok(crew.skilled.every(n => n < 30))
  const medals = name => crew[name].map(n => medalFor(n, nightMarks))
  assert.ok(medals('newcomer').every(m => m < 2))
  assert.ok(medals('skilled').some(m => m === 3) && medals('skilled').some(m => m < 3))
  const { e, a, get } = vm
  for (let day = firstDay; day < firstDay + 4; day++) {
    const marks = dailyNight(vm, dailySeed('runes', day))
    assert.ok(marks[0] > 0 && marks[0] < marks[1] && marks[1] < marks[2])
  }
  assert.ok(dailyWaves > 3)
  // The roar pushes the host back. The king keeps his signs.
  e.nightStart(4, 1)
  for (const [i, kind] of [0, 4].entries()) {
    a['spirit.alive'][i] = 1
    a['spirit.kind'][i] = kind
    a['spirit.left'][i] = 3
    a['spirit.chain'][i] = 27
    a['spirit.way'][i] = 700
  }
  assert.equal(e.strike(4), 0, 'no roar before the moon is full')
  e.breath.value = e.breathFull()
  assert.equal(e.strike(4), 2)
  assert.deepEqual([a['spirit.left'][0], a['spirit.left'][1]], [2, 3])
  assert.ok(a['spirit.way'][1] < 450 && get('breath') === 0)
  // A veiled spirit cannot be struck before it lifts the veil.
  a['spirit.kind'][0] = 3
  a['spirit.alive'][1] = 0
  a['spirit.way'][0] = 100
  assert.equal(e.shows(0), -1)
  assert.equal(e.strike(a['spirit.chain'][0] & 3), 0)
  a['spirit.way'][0] = 500
  assert.equal(e.strike(a['spirit.chain'][0] & 3), 1)
})

test('Below the Blue: a newcomer fills the first orders and the air runs out', () => {
  const vm = open('deep')
  const go = (skill, i, screen) => {
    vm.e.descend(i * 7919 + 3)
    return dive(vm, divers[skill], { seed: i + 1, ...screen }).orders
  }
  // A wide screen and a phone held upright.
  for (const screen of [
    { aspect: 1.6, focal: 1.96 },
    { aspect: 0.55, focal: 1.376 },
  ]) {
    const crew = Object.fromEntries(
      Object.keys(divers).map(name => [
        name,
        Array.from({ length: 12 }, (_, i) => go(name, i, screen)),
      ]),
    )
    assert.ok(crew.newcomer.every(n => n >= 5))
    assert.ok(middle(crew.newcomer) + 5 < middle(crew.regular))
    assert.ok(middle(crew.regular) + 9 < middle(crew.skilled))
    assert.ok(crew.newcomer.every(n => medalFor(n, descentMarks) < 3))
    assert.ok(crew.skilled.every(n => n < 200))
  }
  for (let day = firstDay; day < firstDay + 4; day++) {
    const marks = dailyMarks(vm, dailySeed('deep', day))
    assert.ok(marks[0] > 0 && marks[0] < marks[1] && marks[1] < marks[2])
  }
  assert.equal(dailyRoll, 12)
})
test('Below the Blue: the orders do not depend on how fast they are filled', () => {
  const vm = open('deep'),
    { e, get } = vm
  const orders = slow => {
    e.descend(77)
    const list = []
    for (let i = 0; i < 14; i++) {
      for (let k = 0; k < slow; k++) e.descentStep(1 / 60, 1.6, 1.96)
      list.push([get('orderKind'), get('orderSpecies'), get('orderNeed')].join())
      e.air.value = 60
      e.cooldown.value = 0
      e.watcher.value = 0
      e.golden.value = -1
      e.orderNeed.value = 0
      assert.equal(e.takePicture(), 1)
      if (get('descent') === 3) assert.ok(e.takeGear(0))
    }
    return list
  }
  assert.deepEqual(orders(3), orders(90))
})
test('Below the Blue: the Watcher strikes at a lamp and passes a dark diver', () => {
  const { e, get } = open('deep')
  const meet = lamp => {
    e.descend(5)
    e.alarm.value = 0.999
    for (let i = 0; i < 6; i++) e.descentStep(1 / 60, 1.6, 1.96)
    assert.equal(get('watcher'), 1)
    if (!lamp) e.switchLight()
    const air = get('air')
    for (let i = 0; i < 180; i++) e.descentStep(1 / 60, 1.6, 1.96)
    return [get('watcher'), air - get('air')]
  }
  const [hit, lost] = meet(true),
    [calm, spent] = meet(false)
  assert.deepEqual([hit, calm], [2, 3])
  assert.ok(lost > spent + 13 && lost < spent + 15)
})

test('Dead Air: a newcomer keeps the first hours and every storm ends', () => {
  const vm = open('radio')
  const crew = Object.fromEntries(
    Object.keys(keepers).map(name => [
      name,
      Array.from({ length: 12 }, (_, i) => {
        vm.e.stormStart(i * 7919 + 3, 1)
        return keep(vm, keepers[name], { seed: i + 1 }).hours
      }),
    ]),
  )
  assert.ok(crew.newcomer.every(n => n >= 1))
  assert.ok(middle(crew.newcomer) < middle(crew.regular))
  assert.ok(middle(crew.regular) < middle(crew.skilled))
  assert.ok(crew.newcomer.every(n => medalFor(n, stormMarks) < 3))
  assert.ok(crew.skilled.every(n => n < 25))
  for (let day = firstDay; day < firstDay + 4; day++) {
    const marks = dailyStorm(vm, dailySeed('radio', day))
    assert.ok(marks[0] > 0 && marks[0] < marks[1] && marks[1] < marks[2])
  }
  assert.equal(dailyHours, 4)
})
test('Dead Air: an echo never crosses, an early boat may see a flare', () => {
  const { e, a, get } = open('radio')
  const run = n => {
    for (let i = 0; i < n; i++) e.stormStep()
  }
  e.stormStart(9, 1)
  run(60)
  // An echo held to the end is worth points and costs no ship.
  a['wreck.kind'][0] = 3
  e.dialTo(a['wreck.khz'][0])
  run(420)
  assert.equal(get('echoes'), 1)
  assert.equal(get('losses'), 0)
  const cross = (i, j) => {
    const p = [i, j].map(n => {
      const an = a['wreck.a' + n][0]
      return [
        Math.cos(an),
        Math.sin(an),
        Math.cos(an) * a['station.x'][n] + Math.sin(an) * a['station.y'][n],
      ]
    })
    const det = p[0][0] * p[1][1] - p[0][1] * p[1][0]
    return [
      (p[0][2] * p[1][1] - p[1][2] * p[0][1]) / det,
      (p[0][0] * p[1][2] - p[1][0] * p[0][2]) / det,
    ]
  }
  assert.ok(Math.hypot(cross(0, 1)[0] - cross(1, 2)[0], cross(0, 1)[1] - cross(1, 2)[1]) > 0.1)
  // A true fix is where the ship is. A boat a little off still finds it.
  e.stormStart(9, 1)
  run(60)
  e.dialTo(a['wreck.khz'][0])
  while (a['wreck.lines'][0] < 3) run(1)
  assert.ok(Math.hypot(cross(0, 1)[0] - a['wreck.x'][0], cross(0, 1)[1] - a['wreck.y'][0]) < 0.001)
  // The boat comes from the port, so the miss lies across its course.
  const out = [a['wreck.x'][0] - e.portX(), a['wreck.y'][0] - e.portY()],
    off = 0.07 / Math.hypot(...out)
  assert.equal(e.launch(a['wreck.x'][0] - out[1] * off, a['wreck.y'][0] + out[0] * off), 0)
  const seen = new Set()
  for (let i = 0; i < 1500 && !get('souls'); i++) {
    run(1)
    for (let k = 0; k < 24; k++) seen.add(a['news.what'][k])
  }
  assert.ok(seen.has(8) && get('souls') > 0)
})

test('Skyloam: a newcomer clears the first skies and every flight ends', () => {
  const vm = open('islands')
  const crew = {}
  for (const [name, n] of [
    ['newcomer', 7],
    ['skilled', 5],
  ])
    crew[name] = Array.from({ length: n }, (_, i) => {
      vm.e.skyStart(i * 7919 + 3, 1)
      return flySkies(vm, flyers[name], { seed: i + 1, until: () => vm.get('skyNo') > 30 })
    })
  const skies = name => crew[name].map(r => r.cleared)
  assert.ok(middle(skies('newcomer')) >= skyMarks[0], skies('newcomer').join())
  assert.ok(middle(skies('newcomer')) < skyMarks[1], skies('newcomer').join())
  assert.ok(middle(skies('skilled')) > middle(skies('newcomer')) + 2, skies('skilled').join())
  for (const run of [...crew.newcomer, ...crew.skilled]) assert.ok(run.by === 1 || run.by === 2)
})

test('Skyloam: the daily flight is the same for everyone, and its marks rise', () => {
  const { e, a, get } = open('islands')
  const vm = { e, a, get }
  const print = () =>
    [
      get('weather'),
      get('quota'),
      get('dockX'),
      get('dockZ'),
      ...a['isle.x'].slice(0, get('isles')),
      ...a['gem.x'].slice(0, get('gems')),
      ...a.piece.slice(12000, 13000),
    ].join()
  const seed = dailySeed('islands', firstDay)
  e.skyStart(seed, dailyFrom)
  const first = print()
  // The way a flyer came to the next sky does not change it.
  const nexts = ['newcomer', 'skilled'].map(name => {
    e.skyStart(seed, dailyFrom)
    e.dockOpen.value = 1
    if (name === 'skilled')
      flySkies(vm, flyers.skilled, { seed: 4, until: () => get('skyTick') > 900 })
    e.dockOpen.value = 1
    e.px.value = get('dockX')
    e.pz.value = get('dockZ')
    e.py.value = 36
    for (let i = 0; i < 400 && get('skyPhase') === 0; i++) e.skyStep(0, 0, 0, 0)
    assert.equal(get('skyPhase'), 1)
    assert.ok(a.deal.every(k => outfits[k]))
    e.takeOutfit(0)
    return print()
  })
  assert.equal(nexts[0], nexts[1])
  assert.notEqual(nexts[0], first)
  e.skyStart(seed, dailyFrom)
  assert.equal(print(), first)
  const medals = Object.fromEntries(
    ['newcomer', 'skilled'].map(name => [
      name,
      Array.from({ length: 7 }, (_, i) => {
        e.skyStart(dailySeed('islands', firstDay + i), dailyFrom)
        const run = flySkies(vm, flyers[name], {
          seed: i + 5,
          until: () => get('skyNo') >= dailyFrom + dailySkies,
        })
        return medalFor(run.points, flightMarks)
      }),
    ]),
  )
  assert.ok(middle(medals.newcomer) >= 1, medals.newcomer.join())
  assert.ok(middle(medals.newcomer) < 3, medals.newcomer.join())
  assert.ok(middle(medals.skilled) >= 2, medals.skilled.join())
  assert.equal(weathers.length, 5)
})

test('Skyloam: planks hold as long as the island they start from', () => {
  const vm = open('islands')
  const { e, a, get } = vm,
    land = voxelWorld(vm, 'Land')
  e.skyStart(41, 1)
  // Walk to an edge of the start island and lay planks into the air.
  let laid = 0
  for (let turn = 0; turn < 8 && laid <= 0; turn++) {
    e.skyStart(41, 1)
    e.yaw.value = (turn * Math.PI) / 4
    for (let i = 0; i < 1400 && laid <= 0; i++) {
      e.skyStep(0, 1, 0, 1)
      if (i % 40 === 0 && get('onGround')) laid = e.layPlanks()
    }
  }
  assert.ok(laid > 0)
  const deck = () => {
    let n = 0
    for (let z = 0; z < 160; z++)
      for (let x = 0; x < 160; x++) {
        const y = land.top(x, z)
        if (y >= 0 && land.get(x, y, z) === 9) n++
      }
    return n
  }
  assert.ok(deck() > 0)
  while (a['isle.fate'][0] < 3 && get('skyPhase') === 0) {
    e.grace.value = 9
    e.py.value = 70
    e.skyStep(0, 0, 0, 0)
    e.rubbleCount.value = 0
  }
  assert.equal(deck(), 0)
})

// A day that nobody finishes brings nobody back.
test('The daily of Pocket Circuit and Runeweaver can be finished by a newcomer', () => {
  const plans = {
    loop(vm, skill, seed, i) {
      const marks = liveDay(vm, seed)
      vm.e.liveStart(seed, dailyFirst)
      const run = operate(vm, operators[skill], {
        seed: i + 9,
        until: () => vm.get('shifts') >= dailyShifts,
      })
      return [run.shifts >= dailyShifts, medalFor(run.points, marks)]
    },
    runes(vm, skill, seed, i) {
      const marks = dailyNight(vm, seed)
      vm.e.nightStart(seed, vigilFirst)
      const run = vigil(vm, scribes[skill], {
        seed: i + 9,
        until: () => vm.get('waves') >= dailyWaves,
      })
      return [run.waves >= dailyWaves, medalFor(run.score, marks)]
    },
  }
  for (const [id, play] of Object.entries(plans)) {
    const vm = open(id),
      days = 40
    const crew = Object.fromEntries(
      ['newcomer', 'regular', 'skilled'].map(skill => {
        const runs = Array.from({ length: days }, (_, i) =>
          play(vm, skill, dailySeed(id, firstDay + 60 + i), i),
        )
        return [
          skill,
          {
            done: runs.filter(r => r[0]).length / days,
            silver: runs.filter(r => r[1] >= 2).length / days,
          },
        ]
      }),
    )
    const note = id + ' ' + JSON.stringify(crew)
    assert.ok(crew.newcomer.done >= 0.3 && crew.newcomer.done <= 0.7, note)
    assert.ok(crew.regular.done >= 0.75, note)
    // The second medal stays hard: skill earns it, luck seldom does.
    assert.ok(crew.newcomer.silver < 0.2 && crew.regular.silver < 0.7, note)
    assert.ok(crew.skilled.silver > 0.8, note)
  }
})
