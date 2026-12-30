// The second set of run modes. Bots of three skill levels play each one: a
// newcomer gets through the opening, a skilled one does not finish everything,
// and the same seed gives the same run.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compile, instantiate } from '../src/index.mjs'
import { gallerySource } from '../tools/lib/gallery-source.mjs'
import { dailySeed, firstDay } from '../gallery/passport.mjs'
import { medalFor } from '../gallery/run.mjs'
import { operate, operators } from '../gallery/loop/operator.mjs'
import { dailyFirst, dailyShifts, liveDay, liveMarks } from '../gallery/loop/shifts.mjs'
import { listen, listeners } from '../gallery/sound/listener.mjs'
import { dailyDive, dailyLegs, songbook, watchMarks } from '../gallery/sound/watch.mjs'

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
      return [...v.a['haze.from'].slice(0, 4), ...v.a['haze.until'].slice(0, 4)]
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
