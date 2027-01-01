import test from 'node:test'
import assert from 'node:assert/strict'
import { fieldMap, nearestRivals, separateTags } from '../web/rover-pack/hud.mjs'
import { highlights, resultPage, resultTime } from '../web/rover-pack/race-field.mjs'
import { nth } from '../web/rover-pack/pages.mjs'
import { near } from '../web/rover-pack/scout.mjs'

const field = Array.from({ length: 201 }, (_, i) => ({
  place: i + 1,
  index: (i + 1) % 201,
  finished: i === 200 ? 0 : 40 + i / 8,
}))
test('the finish keeps the podium and the driver, including a DNF at place 201', () => {
  assert.deepEqual(
    highlights(field, 0).map(r => r.place),
    [1, 2, 3, 201],
  )
  assert.deepEqual(
    highlights(field, 3).map(r => r.place),
    [1, 2, 3],
  )
  assert.deepEqual([11, 99, 100, 111, 112, 113, 121, 199, 200, 201].map(nth), [
    '11th',
    '99th',
    '100th',
    '111th',
    '112th',
    '113th',
    '121st',
    '199th',
    '200th',
    '201st',
  ])
  const time = t => t.toFixed(3)
  assert.equal(resultTime(field[0], field[0], time, true), '40.000')
  assert.equal(resultTime(field[75], field[0], time, true), '+9.375')
  assert.equal(resultTime(field[75], field[0], time, false), '49.375')
  assert.equal(resultTime(field[200], field[0], time, true), 'DNF')
  assert.equal(resultTime({ ...field[200], pending: true }, field[0], time, true), 'Racing')
})

test('a page resize never loses the selected driver and paging includes every place exactly once', () => {
  for (const n of [32, 33, 63, 99, 100, 199, 200, 201]) {
    for (let k = 1; k <= 14; k++) {
      const all = []
      for (let i = 0; i < n; i++) {
        const page = resultPage(n, k, i)
        assert.ok(i >= page.start && i < page.end)
        if (i === page.start) all.push(...field.slice(page.start, page.end).map(r => r.place))
      }
      assert.deepEqual(
        all,
        field.slice(0, n).map(r => r.place),
      )
    }
  }
})

test('200 opponents can share a turn without covering the road in names', () => {
  const tags = field.slice(1).map((r, i) => ({
    x: 80 + 90 * (i % 3),
    y: 235 + (i % 2) * 60,
    width: 65,
    height: 20,
    scale: 1,
    on: true,
    order: r.place,
  }))
  separateTags(tags, 390, 844, 2)
  assert.deepEqual(
    tags.filter(t => t.on).map(t => t.order),
    [2, 3],
  )
  const cars = field.map(r => ({
    progress: 200 - r.place,
    place: r.place,
    speed: 10,
    x: 120,
    y: 0,
    z: 0,
    yaw: 0,
  }))
  cars[98].finished = 50
  cars[100].out = true
  assert.deepEqual(nearestRivals(cars, 99), [97, 101])
  cars[0].x = 0
  cars[200] = { ...cars[200], x: 0, z: 2, speed: 16 }
  assert.equal(near(cars, 0, 8).rear.i, 200)
})

const mapFixture = (count = 201) => {
  const node = () => ({
    getAttribute(k) {
      return this[k]
    },
    setAttribute(k, v) {
      this[k] = v
    },
  })
  const occupied = node(),
    edges = node(),
    dots = node(),
    crowd = node(),
    player = node(),
    leader = node()
  const svg = {
    insertAdjacentHTML() {},
    querySelector(key) {
      if (key === '.field-dots') return { children: [occupied, crowd, edges, dots] }
      if (key === '.field-first') return leader
      return player
    },
  }
  const host = { spot: () => c => [c.x, c.z] }
  const track = {
    length: 200 * Math.PI,
    sample(s) {
      return { x: 128 + 100 * Math.sin(s / 100), z: 128 - 100 * Math.cos(s / 100) }
    },
  }
  assert.equal(fieldMap(host, svg, { mode: 'online', players: field }), null)
  const update = fieldMap(host, svg, { mode: 'bots', players: field.slice(0, count), track })
  const cars = field
    .slice(0, count)
    .map(r => ({ ...track.sample(0), s: 0, yaw: 0, place: r.place }))
  const move = (i, s) => Object.assign(cars[i], track.sample(s), { s })
  const draw = (tick, me = count - 1) => update({ cars, tick }, me)
  return { cars, track, move, draw, leader, player, occupied, crowd, dots }
}
test('a pack around the timing line has one continuous band and a bounded set of dots', () => {
  const { cars, track, move, draw, leader, player, crowd, dots } = mapFixture()
  for (let i = 0; i < 200; i++) move(i, i % 2 ? track.length - 2 : 2)
  move(200, Math.PI * 100)
  draw(100)
  assert.equal(leader.visibility, 'visible')
  assert.equal(crowd.d.match(/M/g).length, 1)
  assert.equal(dots.d.match(/M/g).length, 2)
  assert.match(player.transform, /translate\(128\.00 228\.00\)/)
  const first = crowd.d
  for (let i = 0; i < 200; i++) move(i, cars[i].s + 0.35)
  draw(102)
  assert.notEqual(crowd.d, first)
  assert.equal(crowd.d.match(/M/g).length, 1)
  // A rewind must not leave a residual band; retired drivers have no marker.
  for (let i = 0; i < 200; i++) cars[i].out = 1
  draw(1)
  assert.equal(leader.visibility, 'hidden')
  assert.equal(crowd.d, '')
  assert.equal(dots.d, '')
})
test('small fields keep subpixel motion on consecutive ticks and move focus on the same tick', () => {
  const { draw, move, leader, player, dots, cars } = mapFixture(21)
  move(20, 100)
  draw(0)
  const before = dots.d
  const from = player.transform
  for (let i = 0; i < 20; i++) move(i, 0.35)
  draw(1)
  assert.notEqual(dots.d, before)
  assert.match(dots.d, /^M128\.35 28\.00/)
  assert.match(leader.transform, /128\.35 28\.00/)
  draw(1, 0)
  assert.equal(leader.visibility, 'hidden')
  assert.notEqual(player.transform, from)
  for (const car of cars) car.finished = 2
  draw(900, 19)
  assert.equal(dots.d, '')
})
test('a full lap can fill the entire band, clear on seek and split on close bends', () => {
  const { cars, track, draw, move, occupied, crowd, dots } = mapFixture()
  for (let i = 0; i < 200; i++) move(i, (track.length * i) / 200)
  draw(1)
  assert.ok(occupied.d.endsWith('Z'))
  assert.ok(crowd.d.endsWith('Z'))
  for (let i = 0; i < 200; i++) move(i, i % 2 ? 100 : 120)
  draw(360)
  assert.equal(crowd.d.match(/M/g).length, 2)
  assert.doesNotMatch(crowd.d + dots.d, /NaN|Infinity/)
  for (const car of cars) car.finished = 3
  draw(925)
  assert.equal(occupied.d, '')
})
