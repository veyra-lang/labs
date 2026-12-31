import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { TURBO, HZ, layout, tuned } from '../web/rover-pack/race.mjs'
import {
  GLOWS,
  HORNS,
  PRIZE,
  TRAILS,
  blank,
  coinPay,
  levelOf,
  revive,
} from '../web/rover-pack/driver.mjs'
import { decode, encode, line } from '../web/rover-pack/duel.mjs'
import { places, skies } from '../web/rover-pack/places.mjs'
import { ride } from '../web/rover-pack/ride.mjs'
import { beacon } from '../web/rover-pack/beacon.mjs'
import { lookBack } from '../web/rover-pack/behind.mjs'
import { MOUNTS } from '../web/rover-pack/kinds.mjs'
import { places as mounted } from '../web/rover-pack/parts/mounts.mjs'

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

test('a row without a gap pays more, and every rover has coins of its own', () => {
  const row = (d, up = 0) =>
    Array.from({ length: 6 }, (_, k) => ({
      kind: 'cell',
      s: 20 + k * 1.35,
      d: k === 5 ? d : 0.5,
      up,
      row: 0,
      step: k,
      size: 6,
    }))
  const go = (items, speeds = [8, 7.6], seconds = 8) => {
    const race = tuned(road(speeds), track, { items, turbo: true, specs: [] })
    const heard = []
    race.hear(e => heard.push(e.kind))
    drive(race, seconds, () => ({ steer: 0, throttle: 1, brake: 0 }))
    return { race, heard, coins: heard.filter(k => k === 'cell').length }
  }
  const all = go(row(0.5), [8, 7.6], 4.4)
  assert.equal(all.coins, 6)
  assert.equal(all.heard.filter(k => k === 'perfect').length, 1)
  // The second rover took them too.
  assert.equal(all.race.takers(0), 0b11)
  assert.equal(all.race.ready(0), false)
  // One out of reach: no reward for the row.
  const five = go(row(2))
  assert.equal(five.coins, 5)
  assert.ok(!five.heard.includes('perfect'))
  // Coins in the air are for who jumps.
  assert.equal(go(row(0.5, 1.2)).coins, 0)
  // They lie there again on the next lap.
  assert.equal(go(row(0.5), [8], 40).coins, 12)
  // A row gives the same turbo however many coins it has.
  const given = go(row(0.5), [8], 6).race.tank(0)
  assert.ok(Math.abs(given - Math.min(1, TURBO.cell + TURBO.perfect)) < 1e-4, `${given}`)
})

test('coins and place together pay what the place alone paid before', () => {
  const before = [70, 55, 45, 35, 30, 25]
  for (const [k, prize] of PRIZE.entries())
    assert.ok(Math.abs(prize + coinPay(60) - before[k]) <= 6)
  assert.equal(coinPay(0), 0)
  assert.equal(coinPay(9999), 20)
})

test('a snapshot repeats turbo, pickups and rules exactly', () => {
  const make = () =>
    tuned(road([7, 7.4, 6.8, 7.1]), track, {
      items: layout(track),
    })
  const a = make()
  drive(a, 5)
  const middle = a.save()
  drive(a, 9)
  const b = make().load(middle)
  drive(b, 9)
  assert.equal(hash(a), hash(b))
})

test('a profile survives damage', () => {
  for (const text of [
    '',
    '{',
    '[]',
    'null',
    '{"xp":-5,"days":7,"stickers":[1],"looks":{"trail":"<b>"}}',
  ])
    assert.equal(revive(text).looks.trail, blank().looks.trail)
  assert.ok(levelOf(1e6).level > levelOf(1e4).level)
  assert.ok(TRAILS.length + GLOWS.length + HORNS.length > 18)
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

/** Drive along a straight road to the north; `change(k, car)` may hit the car. */
function film(change, seconds = 4) {
  const settings = { shake: true, reduced: false }
  const road = { sample: () => ({ y: 0, yaw: 0, width: 3, curve: 0, x: 0, z: 0 }) }
  const steady = ride()
  const car = { s: 0, d: 0, x: 0, y: 0, z: 0, yaw: 0, heading: 0, speed: 8, vx: 0, vz: -8 }
  const out = []
  for (let k = 0; k < seconds * 60; k++) {
    change(k, car)
    if (k) {
      car.x += car.vx / 60
      car.z += car.vz / 60
      car.s -= car.vz / 60
    }
    const { x, y, z, yaw, kick } = steady(!k, car, road, 1 / 60, 0, settings)
    out.push({ x, y: y + kick, z, yaw, car: { ...car } })
  }
  return out
}
/** The largest jump of a speed between two frames. */
const jolt = (path, of) => {
  let most = 0
  for (let k = 2; k < path.length; k++)
    most = Math.max(most, Math.abs(of(path[k]) - 2 * of(path[k - 1]) + of(path[k - 2])))
  return most
}

test('at a steady speed the camera is not late', () => {
  const path = film(() => {})
  for (const p of path) assert.ok(Math.abs(p.z - p.car.z) < 0.01 && Math.abs(p.x) < 1e-9)
})

test('a crash does not jolt the view', () => {
  // From 8 m/s into a wall: it bounces back to one side, turned by 50 degrees.
  const crash = film((k, car) => {
    if (k === 60)
      Object.assign(car, { vz: 1.5, vx: 2, speed: 2.5, yaw: 0.9, heading: 0.9, bump: 1 })
    if (k === 90) Object.assign(car, { vz: 0, vx: 0, speed: 0 })
  })
  assert.ok(jolt(crash, p => p.car.z) > 0.15, 'the rover itself is stopped at once')
  assert.ok(jolt(crash, p => p.z) < 0.033, 'the place')
  assert.ok(jolt(crash, p => p.yaw) < 0.006, 'the direction')
  assert.ok(jolt(crash, p => p.y) < 0.001, 'the height')
  for (const p of crash) assert.ok(Math.hypot(p.x - p.car.x, p.z - p.car.z) < 0.7)
  const end = crash.at(-1)
  assert.ok(Math.hypot(end.x - end.car.x, end.z - end.car.z) < 0.01, 'and it finds the rover again')
})

test('walls push the camera softly', () => {
  const node = { x: 0, z: 0, yaw: 0, width: 2, curve: 0, y: 0 }
  const road = { sample: (s, d = 0) => ({ ...node, x: d, z: -s }) }
  const steady = ride()
  const out = steady(true, { s: 0, d: 0, x: 0, y: 0, z: 0, yaw: 0 }, road, 0, 0, {})
  const path = []
  for (let k = 0; k < 120; k++) {
    // The place it wants jumps far outside of the road and stays there.
    const p = { x: k < 20 ? 0 : 3, z: 2 }
    out.keep(p, road, 0, 0.2, 1 / 60)
    path.push(p.x)
  }
  const pushed = path.map((x, k) => (k < 20 ? 0 : 3) - x)
  assert.ok(jolt(pushed.slice(20), x => x) < 0.05)
  assert.ok(path.at(-1) > 1.5 && path.at(-1) < 1.8, 'it ends inside: ' + path.at(-1))
})

test('the lid of the default rover is level and its brake light stands high', () => {
  const p = mounted(MOUNTS.courier)
  assert.equal(p.onLid(0.3).lean, 0)
  assert.equal(p.onLid(0.3).y, p.onLid(-0.1).y)
  assert.equal(p.edge, p.lid.y)
  // The strip of the body is at 0.549, the free plate ends below it.
  assert.ok(p.brake.y0 < 0.549 && p.brake.y1 > 0.549 && p.rear.y1 < p.brake.y0)
})

test('every place in the published game is found once', t => {
  const site = process.env.VEYRA_SITE
  if (!site) return t.skip('set VEYRA_SITE to a checkout of the published site')
  let html = readFileSync(site + '/rover/index.html', 'utf8')
  // One after another, as the build does it: some places stand inside others.
  for (const [name, before, after] of places) {
    assert.equal(html.split(before).length - 1, 1, name)
    html = html.replace(before, () => after)
  }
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

test('no area of the pack throws away a function of another one', () => {
  // Areas share one object. Whoever writes a name that another area has written
  // must have read it before, to call it. Upgrades once did nothing in a race
  // because the network used the name of the function that puts them on.
  const dir = new URL('../web/rover-pack/', import.meta.url)
  const makers = new Map()
  for (const file of readdirSync(dir).filter(f => f.endsWith('.mjs') && f !== 'pack.mjs')) {
    const text = readFileSync(new URL(file, dir), 'utf8')
    const taken = [...text.matchAll(/const \{([^}]*)\} = pack\b/g)].flatMap(m => m[1].match(/\w+/g))
    for (const [, name] of text.matchAll(/^ {2}pack\.(\w+) = /gm)) {
      const reads =
        new RegExp(`(= |\\()pack\\.${name}\\b(?! = )`).test(text) || taken.includes(name)
      if (!reads) makers.set(name, [...new Set([...(makers.get(name) ?? []), file])])
    }
  }
  const twice = [...makers].filter(([name, files]) => files.length > 1 && name !== 'belted')
  assert.deepEqual(twice, [])
})
