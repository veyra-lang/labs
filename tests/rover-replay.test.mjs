import test from 'node:test'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { HZ } from '../web/rover-pack/wire.mjs'
import { timeline, timingFor } from '../web/rover-pack/replay/timing.mjs'
import { recordPlayer, watchButton } from '../web/rover-pack/replay/record.mjs'
import { quote, dimensions, finishStream } from '../web/rover-pack/replay/capture.mjs'
import { engineTrack } from '../web/rover-pack/replay/sound.mjs'
import { mp4 } from '../web/rover-pack/replay/mp4.mjs'

test('checkpoint gaps use the same line for both cars even after a pass or a rewind', () => {
  const clock = timeline({ length: 90 }, 1, 2)
  assert.deepEqual(clock.marks, [30, 60, 90])
  const cars = [
    { progress: 0, place: 1 },
    { progress: 0, place: 2 },
  ]
  const next = (at, a, b) => {
    cars[0].progress = a
    cars[1].progress = b
    cars[0].place = a >= b ? 1 : 2
    cars[1].place = 3 - cars[0].place
    clock.sample({ tick: at * HZ, cars })
  }
  next(0, 0, 0)
  next(2, 20, 15)
  next(4, 40, 35)
  next(6, 50, 65)
  next(8, 70, 80)
  assert.equal(clock.split(0, 2.99 * HZ), null)
  assert.equal(clock.split(1, 3.49 * HZ), null)
  assert.equal(clock.split(1, 3.5 * HZ).gap, 0.5)
  assert.equal(clock.split(1, 5 * HZ).index, 1)
  assert.equal(clock.split(1, 6 * HZ).index, 2)
  assert.equal(clock.split(0, 6 * HZ).index, 1)
  assert.equal(clock.split(1, 6 * HZ).gap, 0)
  assert.ok(Math.abs(clock.split(0, 7.2 * HZ).gap - 4 / 3) < 1e-6)
  assert.equal(clock.split(1, 4 * HZ).gap, 0.5)
  assert.equal(clock.target('manual', 0, 8 * HZ, cars), 0)
  assert.equal(clock.target('leader', 0, 8 * HZ, cars), 1)
})

test('the timing hook is read-only and repeatable on 201-car fields with out and finished players', () => {
  const count = 201
  const cars = Array.from({ length: count }, (_, i) => ({
    progress: -i,
    place: i + 1,
    speed: 10,
    bump: 0,
  }))
  const sim = {
    cars,
    tick: 0,
    step(dt) {
      this.tick += dt
      for (const car of this.cars) car.progress += 1
      return this.tick
    },
  }
  const index = timingFor(sim, { length: 120 }, 1)
  for (let i = 1; i <= 201; i++) {
    if (i === 20) {
      cars[0].place = 2
      cars[1].place = 1
      cars[1].progress = 20
    }
    if (i === 34) {
      cars[2].bump = 2
    }
    if (i === 90) cars[200].out = 1
    if (i === 120) cars[1].finished = 11.997
    assert.equal(sim.step(12), i * 12)
  }
  assert.equal(index.split(1, 12 * HZ).finish, true)
  assert.equal(index.split(200, 20 * HZ), null)
  assert.equal(cars[200].progress, 1)
  assert.equal(index.tick, sim.tick)
  assert.ok(index.highlights(0, sim.tick).some(e => e.kind === 'New leader'))
  for (const mode of ['action', 'battle', 'leader']) {
    const frames = [1080, 120, 720, 600]
    const ids = frames.map(t => index.target(mode, 200, t, cars))
    assert.deepEqual(
      frames.reverse().map(t => index.target(mode, 200, t, cars)),
      ids.reverse(),
    )
    assert.ok(ids.every(i => i >= 0 && i < count))
  }
})

test('public line: shortest yaw turn, stable 30 Hz interpolation and no control stream', () => {
  const car = {
    x: 0,
    y: 0,
    z: 0,
    yaw: 3.13,
    pitch: 0,
    roll: 0,
    progress: 0,
    wheels: [{ radius: 0.1 }],
    mast: [],
  }
  const track = { length: 90, sample: s => ({ x: 0, y: 0, z: s, yaw: Math.PI }) }
  const path = Array.from({ length: 90 }, (_, i) => [0, 0, i + 1, -3.13, 0, 0, i + 1])
  const player = recordPlayer(track, 1, car, path, 3)
  assert.equal(player.seek(120).cars[0].z, 30)
  assert.equal(player.seek(2).cars[0].z, 0.5)
  assert.ok(Math.abs(Math.abs(car.yaw) - Math.PI) < 1e-5)
  assert.equal(player.seek(360).cars[0].finished, 3)
  assert.equal(player.seek(60).cars[0].finished, 0)
  assert.equal(player.inputs, undefined)
  assert.throws(() => recordPlayer(track, 1, car, [[1]], 10))
  assert.throws(() => recordPlayer(track, 1, car, path, NaN))
  assert.equal(watchButton('not an id', 'Driver'), '')
  assert.doesNotMatch(watchButton(7, '<img>'), /<img>/)
})

test('video shape, speed, bitrate, clip duration and silent options agree', () => {
  assert.deepEqual(dimensions('story', 854, 1), { width: 480, height: 854 })
  assert.deepEqual(dimensions('wide', 1280, 1), { width: 1280, height: 720 })
  assert.deepEqual(dimensions('square', 1280, 1), { width: 1280, height: 1280 })
  const s = {
    start: 1.2,
    end: 4.2,
    frame: 'story',
    edge: 1920,
    rate: 0.5,
    fps: 60,
    sound: true,
    quality: 'high',
  }
  const v = quote(s, 1)
  assert.equal(v.width, 1080)
  assert.equal(v.height, 1920)
  assert.equal(v.seconds, 6)
  assert.equal(v.frames, 360)
  assert.ok(quote({ ...s, quality: 'balanced' }, 1).expected < v.expected)
  assert.ok(quote({ ...s, sound: false }, 1).expected < v.expected)
  assert.ok(quote({ ...s, rate: 2 }, 1).expected < v.expected)
})

test('dedicated engine PCM has no connection to the game music or microphone', () => {
  const drive = () =>
    engineTrack()(
      { car: { speed: 7, boost: 1, bump: 0.25 }, engine: 'diesel', focus: 1 },
      2000,
      true,
    )
  const samples = drive()
  assert.deepEqual(samples, drive())
  assert.ok(samples.every(v => Number.isFinite(v) && Math.abs(v) <= 1))
  assert.ok(samples.some(v => Math.abs(v) > 0.025))
})

test('AVC sample offsets address the original chunks and audio is optional', async () => {
  const config = { width: 1280, height: 720, fps: 24 }
  const data = Uint8Array.of(0, 0, 0, 3, 23, 7, 6)
  const make = key => ({ samples: [{ key, time: 0, data }], info: Uint8Array.of(1, 4) })
  const v = make(true),
    a = make(true)
  const both = mp4(config, v, a)
  assert.equal(both.type, 'video/mp4')
  const file = Buffer.from(await both.arrayBuffer())
  assert.equal(file.toString('ascii', 4, 8), 'ftyp')
  assert.ok(file.indexOf('moov') < file.indexOf('mdat'))
  assert.ok(file.includes('avc1') && file.includes('mp4a'))
  for (const track of [v, a]) {
    const i = track.samples[0].offset
    assert.deepEqual(file.subarray(i, i + data.length), Buffer.from(data))
  }
  const mute = Buffer.from(await mp4(config, v).arrayBuffer())
  assert.ok(!mute.includes('mp4a'))
  assert.throws(() => mp4(config, make(false)))
  assert.equal(await finishStream(both, 5), both)
})

test('only the streaming WebM header gets a duration, once', async () => {
  const head = Uint8Array.of(
    0x18,
    0x53,
    0x80,
    0x67,
    1,
    255,
    255,
    255,
    255,
    255,
    255,
    255,
    0x15,
    0x49,
    0xa9,
    0x66,
    0x87,
    0x2a,
    0xd7,
    0xb1,
    0x83,
    0x0f,
    0x42,
    0x40,
    0x16,
    0x54,
  )
  const movie = new Blob([head], { type: 'video/webm' })
  const fixed = await finishStream(movie, 4.25)
  const data = await fixed.arrayBuffer()
  assert.equal(fixed.size, movie.size + 11)
  assert.equal(new DataView(data).getFloat64(27), 4250)
  assert.equal(await finishStream(fixed, 4.25), fixed)
})

test('online observers index confirmed inputs independently of the seek cursor on both devices', async () => {
  const { evening } = await import('./rover-online-kit.mjs')
  const e = evening({ seed: 17 })
  const a = e.person({ name: 'Light' }),
    b = e.person({ name: 'Nova' })
  await e.run(1)
  const room = await a.wait(a.net.host({ track: 0, laps: 1, fill: false }))
  await b.wait(b.net.join({ kind: 'code', code: room.code }))
  b.room.ready(true)
  await e.run(0.3)
  a.room.start()
  await e.until(() => a.log.ends.length && b.log.ends.length, 200)
  const clocks = []
  for (const p of [a, b]) {
    const { replay, results } = p.log.ends[0]
    const clock = timeline(p.log.starts[0].track, 1, 2)
    const index = replay.observe(clock.sample)
    const anchor = replay.tick * 0.29
    const prior = replay.seek(anchor).cars.map(c => [c.x, c.y, c.z, c.place])
    while (!index.next().done) {
      if (clock.tick % 120 === 0) replay.seek(clock.tick * 0.81)
    }
    assert.equal(clock.tick, replay.tick)
    assert.deepEqual(
      replay.seek(anchor).cars.map(c => [c.x, c.y, c.z, c.place]),
      prior,
    )
    for (const row of results) {
      assert.ok(row.finished > 0)
      const split = clock.split(row.index, replay.tick)
      assert.equal(split.finish, true)
      assert.ok(Math.abs(split.at / HZ - row.finished) < 0.001)
    }
    clocks.push(clock.crossings)
  }
  assert.deepEqual(clocks[0], clocks[1])
})

test('an offline clip uses the actual engine program with separate stereo planes, even at short frame boundaries', () => {
  const bytes = readFileSync(new URL('../web/rover-pack/files/motors.wasm', import.meta.url))
  const module = new WebAssembly.Module(bytes)
  const track = {
    theme: 'glass',
    length: 70,
    nodes: Array.from({ length: 70 }, (_, s) => ({ s, width: 3.2, yaw: 0 })),
    features: [{ type: 'tunnel', s: 12, length: 23 }],
  }
  const car = { x: 0.65, y: 0, z: 0, s: 12, d: 0.65, drive: 0.86, speed: 9, surface: 4, boost: 0 }
  const source = {
    track,
    car,
    cars: [car, { ...car, x: -2, z: 2 }],
    players: [
      { loadout: { build: { engine: 'diesel', turbine: 2 } } },
      { loadout: { build: { engine: 'electric' } } },
    ],
    focus: 0,
    matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 2.5, 1],
  }
  for (const fps of [24, 30, 60]) {
    const count = 48000 / fps
    const generate = engineTrack(module)
    let energy = 0,
      side = 0
    for (let i = 0; i < fps; i++) {
      const last = i === fps - 1
      const data = generate(source, count, last)
      assert.equal(data.length, 2 * count)
      if (last) assert.ok(data[count - 1] === 0 && data.at(-1) === 0)
      for (let k = 0; k < count; k++) {
        const a = data[k],
          b = data[k + count]
        assert.ok(Math.abs(a) <= 0.96 && Math.abs(b) <= 0.96)
        energy += a * a + b * b
        side += (a - b) ** 2
      }
    }
    assert.ok(energy > 1 && side / energy > 0.001)
  }
})
