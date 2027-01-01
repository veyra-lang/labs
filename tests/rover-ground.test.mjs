import assert from 'node:assert/strict'
import test from 'node:test'
import { snowField, snowy } from '../web/rover-pack/snowfield.mjs'
import { SOIL, TIRE, farMap, nearMap, tread, treadLog } from '../web/rover-pack/treads.mjs'

// A flat ring road with one surface for each quarter.
const LENGTH = 160
const ring = (surfaces = [5, 4, 6, 0]) => ({
  id: 3,
  length: LENGTH,
  nodes: Array.from({ length: 800 }, (_, i) => ({ s: i * 0.2, width: 3.5 })),
  sample(s, d = 0) {
    const at = ((s % LENGTH) + LENGTH) % LENGTH
    return {
      s: at,
      d,
      yaw: 0,
      curve: 0,
      width: 3.5,
      surface: surfaces[Math.floor((at / LENGTH) * surfaces.length)],
    }
  },
})
function rover(track, { s = 2, d = 0, yaw = 0, speed = 6, tires = 0 } = {}) {
  const car = { s, d, yaw, speed, tires, wheels: [] }
  const road = track.sample(s).surface
  for (let w = 0; w < 6; w++)
    car.wheels.push({ load: 1, slip: 0, surface: road, omega: speed / 0.105 })
  return car
}
/** Drive rovers straight for some ticks and log every second one. */
function drive(log, cars, ticks, from = 0) {
  for (let t = from; t < from + ticks; t++) {
    for (const car of cars) {
      car.s = (car.s + (Math.cos(car.yaw) * car.speed) / 120 + LENGTH) % LENGTH
      car.d += (Math.sin(car.yaw) * car.speed) / 120
      for (const w of car.wheels) w.surface = log.track.sample(car.s).surface
    }
    if (t % 2 === 0) log.sample(cars, t)
  }
  return from + ticks
}
const small = { cols: 512, rows: 1024, cell: 0.0216 }

test('a wheel presses snow down, lifts the edges and leaves blocks', () => {
  const track = ring([5])
  const log = treadLog(track)
  drive(log, [rover(track)], 240)
  const map = nearMap(log)
  map.show(1, 240)
  const heights = []
  for (let d = -0.32; d < -0.15; d += 0.01) heights.push(map.at(7, d).height)
  assert.ok(Math.min(...heights) < -0.02, 'the track is deep')
  assert.ok(Math.max(...heights) > 0.004, 'the edge is higher than the road')
  assert.equal(map.at(7, 0).height, 0, 'the snow between the wheels is untouched')
  const blocks = new Set()
  for (let s = 6; s < 6.2; s += 0.01) blocks.add(map.at(s, -0.235).print > 0.5)
  assert.equal(blocks.size, 2, 'blocks and gaps')
})

test('mud is wider at the rims than sand and hard road keeps its height', () => {
  for (const [surface, low] of [
    [3, SOIL[3].depth],
    [4, SOIL[4].depth],
  ]) {
    const track = ring([surface])
    const log = treadLog(track)
    drive(log, [rover(track)], 200)
    const map = nearMap(log, small)
    map.show(1, 200)
    assert.ok(map.at(6, 0.235).height < -low * 0.7)
  }
  const track = ring([0])
  const log = treadLog(track)
  drive(log, [rover(track)], 200)
  const map = nearMap(log, small)
  map.show(1, 200)
  // A tire that only rolls leaves a faint line of rubber, and no height.
  const { worked, ...rest } = map.at(6, 0.235)
  assert.deepEqual(rest, { height: 0, print: 0, wet: 0 })
  assert.ok(worked > 0 && worked < 0.1)
})

test('dirt from the mud fades within a few metres of asphalt', () => {
  const track = ring([4, 0])
  const log = treadLog(track)
  const car = rover(track, { s: 74 })
  drive(log, [car], 420)
  const map = nearMap(log)
  map.show(78, 420)
  const mean = (s, key) => {
    let sum = 0
    for (let k = 0; k < 50; k++) sum += map.at(s + k * 0.01, 0.235)[key]
    return sum / 50
  }
  assert.ok(mean(80.8, 'print') > 0.25)
  assert.ok(mean(80.8, 'wet') > 0.3)
  assert.ok(mean(90, 'print') < mean(80.8, 'print') * 0.2)
})

test('ice keeps scratches, studs cut more', () => {
  const cut = [0, 2].map(tires => {
    const track = ring([6])
    const log = treadLog(track)
    drive(log, [rover(track, { tires })], 200)
    const map = nearMap(log)
    map.show(1, 200)
    let sum = 0
    for (let s = 4; s < 8; s += 0.01)
      for (let x = 0.2; x < 0.27; x += 0.01) sum += map.at(s, x).worked
    return sum
  })
  assert.ok(cut[0] > 0)
  assert.ok(cut[1] > cut[0] * 1.5)
})

test('a crossing track cuts through the edge of an older one', () => {
  const track = ring([5])
  const log = treadLog(track)
  const a = rover(track, { s: 5, d: 0 })
  let t = drive(log, [a], 200)
  const map = nearMap(log)
  map.show(1, t)
  const edge = d => map.at(9, d).height
  let rim = -0.4
  for (let d = -0.32; d < -0.15; d += 0.01) if (edge(d) > edge(rim)) rim = d
  assert.ok(edge(rim) > 0.004)
  const b = rover(track, { s: 8.4, d: rim - 0.7, yaw: 0.9 })
  t = drive(log, [b], 200, t + 200)
  map.show(1, t)
  let low = 0
  for (let s = 8; s < 10; s += 0.01) low = Math.min(low, map.at(s, rim).height)
  assert.ok(low < -0.015, 'the second wheel went through the edge')
})

test('six rovers over three laps: a jump back shows no tracks from the future', () => {
  const track = ring()
  const log = treadLog(track)
  const cars = Array.from({ length: 6 }, (_, i) =>
    rover(track, { s: 4 + i, d: -2 + i * 0.8, speed: 7 + i * 0.3, tires: i % 4 }),
  )
  const live = nearMap(log, small)
  const far = farMap(log)
  let t = 0
  let early
  const picture = (map, at) => {
    const out = []
    for (let s = at + 1; s < at + 20; s += 0.05)
      for (let d = -3; d < 3; d += 0.05) {
        const { height, worked, print } = map.at(s, d)
        out.push(height * 1000, worked * 10, print * 10)
      }
    return out
  }
  for (let k = 0; k < 90; k++) {
    for (const car of cars) car.yaw = 0.05 * Math.sin(k * 0.7 + car.tires)
    t = drive(log, cars, 40, t)
    live.show(cars[0].s - 4, t - 1)
    far.show(t - 1)
    if (k === 30) {
      early = { start: cars[0].s - 4, t: t - 1 }
      early.near = picture(live, early.start)
      early.far = far.data.slice()
    }
  }
  const fresh = nearMap(log, small)
  fresh.show(early.start, early.t)
  live.show(early.start, early.t)
  far.show(early.t)
  // Strokes under a later wheel are left out of a repaint, so allow a trace of them.
  const off = (a, b) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length
  assert.deepEqual(picture(live, early.start), picture(fresh, early.start))
  assert.ok(early.near.some(v => v < -10))
  assert.ok(off(picture(fresh, early.start), early.near) < 0.03, 'a new map shows the same')
  assert.deepEqual(far.data, early.far)
  const start = nearMap(log, small)
  start.show(early.start, 0)
  assert.ok(
    start.data.every((v, i) => v === (i % 4 ? 0 : 128)),
    'nothing before the start',
  )
})

test('the window follows the rover and rows come back from the log', () => {
  const track = ring([5])
  const log = treadLog(track)
  const car = rover(track, { s: 1, speed: 8 })
  const map = nearMap(log, small)
  let t = 0
  for (let k = 0; k < 200; k++) {
    t = drive(log, [car], 12, t)
    map.show(car.s - 5, t)
  }
  // One lap later the old tracks are there again, ahead of the rover too.
  assert.ok(map.at(car.s + 12, 0.235).height < -0.01)
  const again = nearMap(log, small)
  again.show(car.s - 5, t)
  for (let s = -4; s < 16; s += 0.1)
    assert.ok(Math.abs(map.at(car.s + s, 0.235).height - again.at(car.s + s, 0.235).height) < 0.004)
})

test('a wheel in the air leaves nothing', () => {
  const track = ring([5])
  const log = treadLog(track)
  const car = rover(track)
  for (const w of car.wheels) w.load = 0
  drive(log, [car], 200)
  assert.equal(log.count, 0)
})

test('drawing takes well under a millisecond a frame', () => {
  const track = ring([5])
  const log = treadLog(track)
  const cars = Array.from({ length: 6 }, (_, i) =>
    rover(track, { s: 4 + i, d: -2 + i * 0.8, speed: 9 }),
  )
  const map = nearMap(log, small)
  const far = farMap(log)
  let t = 0
  const took = []
  const frames = 1200
  for (let k = 0; k < frames; k++) {
    t = drive(log, cars, 2, t)
    const at = performance.now()
    map.show(cars[2].s - 5, t)
    far.show(t)
    map.dirty.clear()
    far.dirty.clear()
    took.push(performance.now() - at)
  }
  // The middle one of all frames, so that other programs on the machine do not count.
  const middle = took.sort((a, b) => a - b)[frames / 2]
  console.log(`tracks: ${middle.toFixed(3)} ms a frame, longest ${took.at(-1).toFixed(2)} ms`)
  assert.ok(middle < 1)
})

test('every tire has its own print', () => {
  const prints = TIRE.map((_, kind) => {
    let out = ''
    for (let p = 0; p < 0.18; p += 0.006)
      for (let x = -0.03; x <= 0.03; x += 0.01) out += tread(kind, p, x) > 0.4 ? 1 : 0
    return out
  })
  assert.ok(prints[0] !== prints[1] && prints[1] !== prints[3] && prints[0] !== prints[3])
  for (const p of prints) assert.ok(p.includes('1') && p.includes('0'))
})

test('snow lies thin where one drives, deep at the sides, with round edges beside paving', () => {
  const track = ring([5, 0])
  const field = snowField(track)
  const mean = d => {
    let sum = 0
    for (let s = 10; s < 70; s += 0.5) sum += field.at(s, d)
    return sum / 120
  }
  assert.ok(mean(0) > 0.015 && mean(0) < 0.05)
  assert.ok(mean(3) > mean(0) * 1.6)
  assert.equal(field.at(120, 0), 0, 'no snow on asphalt')
  const edge = [80.7, 80.1, 79.9, 79.6].map(s => {
    let sum = 0
    for (let d = -3; d < 3; d += 0.1) sum += field.at(s, d)
    return sum / 60
  })
  assert.ok(edge[0] < 0.004)
  assert.ok(edge[1] < edge[2] && edge[2] < edge[3], 'it rises over some centimetres')
  let most = 0
  for (let s = 0; s < 80; s += 0.3)
    for (let d = -3.4; d < 3.4; d += 0.3) most = Math.max(most, field.at(s, d))
  assert.ok(most < 0.13, 'a wheel is 21 cm high')
  assert.deepEqual(snowField(track).data, field.data, 'the same for everybody')
  assert.equal(snowy(ring([0, 4])), false)
})

test('a circuit can say how deep its snow is, and turbo pads stay free', () => {
  const track = { ...ring([5]), snow: { at: (s, d) => (d > 0 ? 0.1 : 0.02) } }
  track.boosts = [{ s: 40, d: 1, length: 1.6, width: 1 }]
  const field = snowField(track)
  assert.ok(Math.abs(field.at(20, 2) - 0.1) < 0.002)
  assert.ok(Math.abs(field.at(20, -2) - 0.02) < 0.002)
  assert.equal(field.at(40, 1), 0)
})

test('town snow is thin, open snow is deep', () => {
  const track = { ...ring([5]), snow: { town: s => (s < 80 ? 1 : 0) } }
  const field = snowField(track)
  const mean = from => {
    let sum = 0
    for (let s = from; s < from + 60; s += 0.5) sum += field.at(s, 0.4)
    return sum / 120
  }
  assert.ok(mean(10) < 0.018, 'asphalt shows through')
  assert.ok(mean(90) > mean(10) * 1.6)
})

test('a rover with four wheels leaves the lines of its own hubs, front wheels steer', () => {
  const track = ring([5])
  const log = treadLog(track)
  const car = rover(track)
  car.wheels.length = 4
  car.wheels.forEach((w, k) => {
    w.hub = [k % 2 ? 0.3 : -0.3, k < 2 ? -0.2 : 0.2]
    w.radius = 0.12
    w.omega = 6 / 0.12
    w.turn = k < 2 ? 0.2 : 0
  })
  drive(log, [car], 200)
  const map = nearMap(log, small)
  map.show(1, 200)
  assert.ok(map.at(6, 0.3).height < -0.02 && map.at(6, -0.3).height < -0.02)
  assert.equal(map.at(6, 0.2).height, 0)
  const skews = new Set(Array.from(log.skew.subarray(0, log.count)))
  assert.ok(
    skews.has(0) && [...skews].some(v => Math.abs(v) >= 19),
    'the front wheels stand at an angle',
  )
})

test('fresh snow fills a track slowly, but the track stays visible', () => {
  const track = ring([5])
  const log = treadLog(track)
  log.snowfall = tick => tick * 1e-5
  drive(log, [rover(track)], 200)
  const deep = tick => {
    const map = nearMap(log, small)
    map.show(1, tick)
    return map.at(6, 0.235).height
  }
  const [now, later, gone] = [200, 1300, 4000].map(deep)
  assert.ok(now < later && later < gone, `${now} ${later} ${gone}`)
  assert.ok(gone > now * 0.75 && gone < now * 0.3, `${now} ${gone}`)
})

test('snow strips conservatively cover the full tyre imprint after a lap seam and a replay seek', () => {
  const track = ring([5])
  const book = treadLog(track)
  const cars = [rover(track, { s: LENGTH - 4, d: -1.7 }), rover(track, { s: LENGTH - 5, d: 0.25 })]
  drive(book, cars, 210)
  const map = nearMap(book, { ...small, snow: true })
  const { bands, rows, cols, cd, half } = map
  const groups = bands.bounds.length / 2
  function check(at, tick) {
    map.show(at, tick)
    bands.update()
    let marks = 0,
      empty = 0
    for (let r = 0; r < rows; r++) {
      const slot = Math.floor((r * groups) / rows)
      for (let c = 0; c < cols; c++) {
        const k = 4 * (r * cols + c)
        if (map.data[k] === 128 && !map.data[k + 1] && !map.data[k + 2] && !map.data[k + 3])
          continue
        marks++
        for (const i of [slot - 1, slot, slot + 1]) {
          const index = ((groups + i) % groups) * 2
          const x = (c + 0.5) * cd - half
          assert.ok(bands.bounds[index] <= x - 0.5 * cd && bands.bounds[index + 1] >= x + 0.5 * cd)
        }
      }
    }
    for (let k = 0; k < groups; k++) if (bands.bounds[k * 2] > bands.bounds[k * 2 + 1]) empty++
    return { marks, empty }
  }
  const full = check(LENGTH - 6, 210)
  assert.ok(full.marks > 10)
  const early = check(LENGTH - 6, 43)
  assert.ok(early.marks < full.marks && early.empty > 0)
  assert.deepEqual(check(65, 210), { marks: 0, empty: groups })
  assert.deepEqual(check(LENGTH - 6, 210), full)
  assert.equal(nearMap(book, small).bands, null)
})
