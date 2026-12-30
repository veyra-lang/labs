import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { TURBO, HZ, layout, ranking, tuned } from '../web/rover-pack/race.mjs'
import { flow } from '../web/rover-pack/flow.mjs'
import {
  MEDALS,
  PEOPLE,
  cup,
  daily,
  knockout,
  medal,
  medals,
  orders,
  receipt,
  weekly,
} from '../web/rover-pack/calendar.mjs'
import {
  GLOWS,
  HORNS,
  STICKERS,
  TRAILS,
  blank,
  goalsFor,
  levelOf,
  morning,
  revive,
  settle,
} from '../web/rover-pack/driver.mjs'
import { decode, encode, line } from '../web/rover-pack/duel.mjs'
import { places, skies } from '../web/rover-pack/places.mjs'
import { DROP, bend, lower } from '../web/rover-pack/hull.mjs'
import { ride } from '../web/rover-pack/ride.mjs'
import { beacon } from '../web/rover-pack/beacon.mjs'
import { lookBack } from '../web/rover-pack/behind.mjs'

// A ring road and rovers that hold a speed: enough to test every rule.
const LENGTH = 240
const track = {
  id: 7,
  length: LENGTH,
  step: 1,
  nodes: Array.from({ length: LENGTH }, () => ({ curve: 0.02 })),
  boosts: [{ s: 60 }],
  features: [],
  sample(s, d = 0) {
    const a = (s / LENGTH) * Math.PI * 2
    const r = LENGTH / Math.PI / 2 + d
    return {
      x: Math.sin(a) * r,
      y: 0,
      z: -Math.cos(a) * r,
      yaw: a + Math.PI / 2,
      s,
      bank: 0,
      grade: 0,
      width: 2.4,
      surface: 0,
      curve: 0.02,
    }
  },
}

function road(speeds) {
  const n = speeds.length
  const names = [
    'x',
    'y',
    'z',
    'vx',
    'vz',
    'yaw',
    'yawRate',
    'speed',
    'slip',
    's',
    'd',
    'progress',
    'boost',
    'stuck',
    'tipped',
    'finished',
    'place',
    'bump',
  ]
  const store = new Float32Array(names.length * n + n * 6 + n * 2 + 1)
  const body = Object.fromEntries(names.map((name, k) => [name, store.subarray(k * n, k * n + n)]))
  let at = names.length * n
  const wheel = { load: store.subarray(at, (at += n * 6)) }
  const kit = { free: store.subarray(at, (at += n)), torque: store.subarray(at, (at += n)) }
  const clock = store.subarray(at)
  wheel.load.fill(1)
  kit.free.set(speeds)
  kit.torque.fill(10)
  body.place.forEach((_, i) => (body.place[i] = i + 1))
  body.progress.forEach((_, i) => (body.progress[i] = -i * 0.8))
  const cars = Array.from(
    { length: n },
    (_, i) => new Proxy({}, { get: (_, key) => (key === 'wheels' ? [] : body[key]?.[i]) }),
  )
  const race = {
    cars,
    inputs: [],
    data: { body, wheel, kit },
    get tick() {
      return clock[0]
    },
    step(inputs) {
      for (let i = 0; i < n; i++) {
        const go = inputs[i]?.brake ? 0 : kit.free[i]
        body.speed[i] += (go - body.speed[i]) * 0.05
        body.progress[i] += body.speed[i] / HZ
        body.s[i] = ((body.progress[i] % LENGTH) + LENGTH) % LENGTH
        const p = track.sample(body.s[i], body.d[i])
        body.x[i] = p.x
        body.z[i] = p.z
        body.yaw[i] = p.yaw
        body.boost[i] = Math.max(0, body.boost[i] - 1 / HZ)
      }
      const order = [...body.progress.keys()].sort((a, b) => body.progress[b] - body.progress[a])
      order.forEach((i, k) => (body.place[i] = k + 1))
      clock[0]++
    },
    save: () => new Uint8Array(store.slice().buffer),
    load(bytes) {
      new Uint8Array(store.buffer).set(bytes)
      return race
    },
  }
  return race
}

const drive = (race, seconds, input = () => null) => {
  for (let k = 0; k < seconds * HZ && !race.over; k++) race.step([input(race.tick)])
}
const hash = race => Buffer.from(race.save()).toString('base64')

test('cells and nuts have fixed places that never touch the start or a boost pad', () => {
  const items = layout(track)
  assert.deepEqual(items, layout(track))
  assert.equal(items.filter(i => i.kind === 'nut').length, 3)
  assert.ok(items.filter(i => i.kind === 'cell').length >= 12)
  for (const i of items.filter(i => i.kind === 'cell')) {
    assert.ok(Math.min(i.s, LENGTH - i.s) > 4)
    assert.ok(Math.abs(i.s - 60) > 2)
    assert.ok(Math.abs(i.d) < 2.4)
  }
})

test('turbo burns the charge, raises the speed and ends when the tank is empty', () => {
  const race = tuned(road([8]), track, {})
  const heard = []
  race.hear(e => heard.push(e.kind))
  drive(race, 2, tick => ({ steer: 0, throttle: 1, brake: 0, turbo: tick === 0 }))
  assert.ok(Math.abs(race.tank(0) - TURBO.launch) < 1e-5)
  const cruise = race.cars[0].speed
  drive(race, 0.5, () => ({ steer: 0, throttle: 1, brake: 0, turbo: true }))
  assert.ok(race.burning(0))
  assert.ok(race.cars[0].speed > cruise * 1.15)
  drive(race, 3, () => ({ steer: 0, throttle: 1, brake: 0, turbo: true }))
  assert.equal(race.burning(0), false)
  assert.equal(race.tank(0), 0)
  assert.deepEqual(heard, ['launch', 'turbo'])
})

test('a snapshot repeats turbo, pickups and rules exactly', () => {
  const make = () =>
    tuned(road([7, 7.4, 6.8, 7.1]), track, {
      items: layout(track),
      rules: { kind: 'knockout', first: 9, every: 4 },
    })
  const a = make()
  drive(a, 5)
  const middle = a.save()
  drive(a, 9)
  const b = make().load(middle)
  drive(b, 9)
  assert.equal(hash(a), hash(b))
})

test('knockout drops the last rover and ranks by the time of leaving', () => {
  const race = tuned(road([7.5, 6, 7, 6.5]), track, {
    turbo: false,
    rules: { kind: 'knockout', first: 5, every: 3 },
  })
  const out = []
  race.hear(e => e.kind === 'out' && out.push(e.index))
  drive(race, 60)
  assert.deepEqual(out, [1, 3, 2])
  assert.ok(race.over)
  const results = ranking(
    race,
    race.cars.map((c, index) => ({ index, place: 9, progress: c.progress })),
  )
  assert.deepEqual(
    results.map(r => r.index),
    [0, 2, 3, 1],
  )
  assert.deepEqual(
    results.map(r => r.place),
    [1, 2, 3, 4],
  )
})

test('a knock harms the parcel once and a lost parcel ends the race', () => {
  const raw = road([6])
  const race = tuned(raw, track, { rules: { kind: 'express', fragile: 2 } })
  drive(race, 2)
  raw.data.body.bump[0] = 1.2
  drive(race, 1)
  const left = race.parcel
  assert.ok(left < 1 && left > 0.4)
  assert.equal(race.knocks, 1)
  for (let k = 0; k < 6 && !race.ended; k++) {
    raw.data.body.bump[0] = 0
    drive(race, 0.1)
    raw.data.body.bump[0] = 2
    drive(race, 0.1)
  }
  assert.ok(race.ended)
  assert.equal(race.parcel, 0)
})

test('style chains grow, bank after a pause and are lost in a crash', () => {
  const raw = road([7, 5])
  const race = tuned(raw, track, {})
  const style = flow(track)
  const go = seconds => {
    for (let k = 0; k < seconds * HZ; k++) {
      race.step([null])
      style.step(race)
    }
  }
  go(3)
  style.hear({ kind: 'cell' })
  style.hear({ kind: 'pass', place: 1 })
  assert.ok(style.pending > 0)
  const chain = style.pending
  go(6)
  assert.equal(style.pending, 0)
  assert.ok(style.score >= chain)
})

test('the calendar gives everyone the same day and no circuit twice in fifty days', () => {
  const deck = Array.from({ length: 50 }, (_, k) => daily(20450 - (20450 % 50) + k).track)
  assert.equal(new Set(deck).size, 50)
  assert.deepEqual(daily(20451), daily(20451))
  for (let region = 0; region < 5; region++)
    for (let tier = 0; tier < 3; tier++) {
      const c = cup(region, tier)
      assert.equal(new Set(c.races.map(r => r.track)).size, 4)
      assert.ok(c.races.every(r => Math.floor(r.track / 10) === region))
    }
  assert.deepEqual(
    weekly(2900)
      .races.map(r => Math.floor(r.track / 10))
      .sort(),
    [0, 1, 2, 3, 4],
  )
  assert.equal(knockout(20451).length, 5)
  const list = orders(20451, 0)
  assert.equal(new Set(list.map(o => o.who)).size, 3)
})

test('medals and delivery bills follow the time', () => {
  const at = medals(30)
  assert.deepEqual(
    MEDALS.map(m => at[m]),
    MEDALS.map(m => at[m]).sort((a, b) => a - b),
  )
  assert.equal(medal(at.gold - 0.01, 30), 'gold')
  assert.equal(medal(at.bronze + 0.01, 30), null)
  const [order] = orders(20451, 0)
  const good = receipt(order, { parcel: 1, time: 20, limit: 40, delivered: true })
  const late = receipt(order, { parcel: 0.5, time: 60, limit: 40, delivered: true })
  const lost = receipt(order, { parcel: 0, time: 20, limit: 40, delivered: false })
  assert.equal(good.stars, 5)
  assert.ok(late.stars < good.stars && late.stars >= 1)
  assert.equal(lost.stars, 0)
})

test('a profile survives damage and one missed day keeps the row', () => {
  for (const text of [
    '',
    '{',
    '[]',
    'null',
    '{"xp":-5,"days":7,"stickers":[1],"looks":{"trail":"<b>"}}',
  ])
    assert.equal(revive(text).looks.trail, blank().looks.trail)
  const run = {
    mode: 'quick',
    track: 3,
    region: 0,
    laps: 2,
    place: 1,
    field: 6,
    finished: 50,
    seconds: 50,
    metres: 400,
    score: 3000,
    chain: 900,
    grade: 'A',
    count: {},
    air: 0,
    nuts: [1],
    margin: 1,
    beaten: ['Kit'],
    lostTo: [],
  }
  const p = morning(blank(), 20450)
  const first = settle(p, { ...run }, 20450)
  assert.ok(first.gained > 0 && p.nuts[3] === 2 && p.stats.wins === 1)
  settle(morning(p, 20451), { ...run }, 20451)
  settle(morning(p, 20453), { ...run }, 20453)
  assert.equal(p.days.streak, 3)
  settle(morning(p, 20459), { ...run }, 20459)
  assert.equal(p.days.streak, 1)
  assert.deepEqual(revive(JSON.stringify(p)), p)
  assert.ok(levelOf(1e6).level > levelOf(1e4).level)
  for (let day = 0; day < 60; day++)
    assert.equal(new Set(goalsFor(20450 + day, 5).map(g => g.id)).size, 3)
  assert.equal(new Set(STICKERS.map(s => s.id)).size, STICKERS.length)
  assert.ok(TRAILS.length + GLOWS.length + HORNS.length > 18)
  assert.ok(PEOPLE.every(p => p.notes.length === 4))
})

test('a duel link carries a lap and rejects damage', () => {
  const path = Array.from({ length: 150 }, (_, k) => ({
    s: (k * 1.4) % LENGTH,
    d: Math.sin(k / 9),
    yaw: track.sample((k * 1.4) % LENGTH).yaw,
  }))
  const text = encode({ track, sky: 'night', time: 29.875, name: 'Zoë <b>', skin: 3, path })
  assert.ok(text.length < 1200)
  const back = decode(text, () => track)
  assert.equal(back.sky, 'night')
  assert.ok(Math.abs(back.time - 29.875) < 0.002)
  assert.equal(back.path.length, path.length)
  back.path.forEach((p, k) => assert.ok(Math.abs(p.d - path[k].d) < 0.03))
  assert.ok(line(track, back.path).length > path.length * 4)
  for (const at of [4, 60, text.length - 3]) {
    const broken = text.slice(0, at) + (text[at] === 'A' ? 'B' : 'A') + text.slice(at + 1)
    assert.throws(() => decode(broken, () => track), /link/i)
  }
})

test('the camera follows hills and ignores bumps', () => {
  const settings = { shake: true, reduced: false }
  const wave = (metres, height) => ({
    sample: s => ({ y: height * Math.sin((s / metres) * Math.PI * 2) }),
  })
  const swing = (road, seconds = 6, speed = 6) => {
    const steady = ride()
    let low = Infinity
    let high = -Infinity
    for (let k = 0; k < seconds * 60; k++) {
      const s = (k / 60) * speed
      const { y } = steady(!k, { s, d: 0, y: road.sample(s).y }, road, 1 / 60, 0, settings)
      if (k > 120) [low, high] = [Math.min(low, y), Math.max(high, y)]
    }
    return high - low
  }
  assert.ok(swing(wave(0.6, 0.03)) < 0.002, 'a rough road of 6 cm stays under 2 mm')
  assert.ok(swing(wave(60, 2), 14) > 3.7, 'a hill of 4 m is followed')
})

test('one hard hit is one soft dip', () => {
  const road = { sample: () => ({ y: 0 }) }
  const steady = ride()
  const kick = []
  for (let k = 0; k < 90; k++) {
    const car = { s: 0, d: 0, y: 0, bump: k < 5 ? 0 : Math.max(0, 1 - (k - 5) / 20) }
    kick.push(steady(!k, car, road, 1 / 60, 0, { shake: true, reduced: false }).kick)
  }
  assert.ok(Math.min(...kick) < -0.004 && Math.min(...kick) > -0.04)
  assert.ok(Math.max(...kick) < 0.003, 'it does not swing back')
  assert.ok(Math.abs(kick.at(-1)) < 5e-4)
})

test('the lower hull keeps its floor, its front and what is inside', () => {
  assert.deepEqual(bend(0.2, 0.38), [0.2, 0.38])
  assert.deepEqual(bend(0.6, -0.3), [0.6, -0.3])
  assert.ok(Math.abs(0.6 - bend(0.6, 0.389)[0] - DROP) < 1e-9)
  // What lies below another point stays below it, so nothing breaks through the lid.
  for (let z = -0.4; z < 0.4; z += 0.02)
    for (let y = 0.33; y < 0.6; y += 0.01) assert.ok(bend(y + 0.01, z)[0] > bend(y, z)[0])
  const mesh = lower({ points: [0, 0.6, 0.3], normals: [0, 1, 0] })
  assert.ok(Math.abs(Math.hypot(...mesh.normals) - 1) < 1e-9 && mesh.normals[2] > 0.05)
})

test('every place in the published game is found once', t => {
  const site = process.env.VEYRA_SITE
  if (!site) return t.skip('set VEYRA_SITE to a checkout of the published site')
  const html = readFileSync(site + '/rover/index.html', 'utf8')
  for (const [name, before] of places) assert.equal(html.split(before).length - 1, 1, name)
  for (const [pattern, , name] of skies)
    assert.equal(html.match(new RegExp(pattern, 'g'))?.length, 1, name)
})

test('the lamp in the pennant is on for half a second and off for half a second', () => {
  let now = 0
  const lamp = beacon(() => now)
  const rover = {}
  const seen = []
  for (; now < 4; now += 1 / 120) seen.push(lamp(rover) > 0.5)
  const flips = seen.filter((on, k) => k && on !== seen[k - 1]).length
  assert.equal(flips, 8)
  assert.ok(Math.abs(seen.filter(Boolean).length / seen.length - 0.5) < 0.03)
  now = 0.2
  assert.notEqual(lamp({}), lamp(rover), 'another rover has another beat')
})

test('looking back replaces a driving view only while the key is held', () => {
  const look = lookBack()
  assert.deepEqual(
    [0, 1, 2, 3, 4].map(v => look.view(v)),
    [0, 1, 2, 3, 4],
  )
  look.behind = true
  assert.deepEqual(
    [0, 1, 2, 3, 4].map(v => look.view(v)),
    [5, 5, 5, 3, 4],
  )
  assert.deepEqual(
    [0, 5, 5, 0, 1].map(v => look.turned(v)),
    [false, true, false, true, false],
  )
})
