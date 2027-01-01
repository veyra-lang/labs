import assert from 'node:assert/strict'
import test from 'node:test'
import { motion, position, sky, waveFile } from '../web/rover-pack/sound/bench.mjs'
import { AT } from '../web/rover-pack/sound/layout.mjs'
import { aim, crank } from '../web/rover-pack/sound/crank.mjs'
import { edge, contact, footprint, SURFACES } from '../web/rover-pack/sound/road.mjs'
import {
  ENGINES,
  SCENES,
  preset,
  encodePreset,
  decodePreset,
  library,
} from '../web/rover-pack/sound/presets.mjs'
import { studio } from '../web/rover-pack/sound/studio.mjs'
import { bearing, audience } from '../web/rover-pack/sound/spatial.mjs'

test('A and B stay independent, and a preset cannot write arbitrary values', () => {
  for (const id of Object.keys(SCENES)) {
    const voice = preset(id)
    assert.deepEqual(decodePreset(encodePreset(voice)), voice)
  }
  const book = library()
  assert.notEqual(book.slots[0], book.slots[1])
  const saved = JSON.parse(encodePreset(preset()))
  for (const change of [
    { level: Infinity },
    { engine: 'constructor' },
    { motion: '__proto__' },
    { foo: 0 },
    { headphones: 1 },
    { speed: 91 },
    { surface: -1 },
    { angle: 3.1415 },
  ]) {
    const text = JSON.stringify({ ...saved, voice: { ...saved.voice, ...change } })
    assert.throws(() => decodePreset(text), /preset/)
  }
  assert.throws(() => decodePreset('x'.repeat(4097)), /4 KB/)
  assert.throws(() => decodePreset('{"type":"rover-sound","version":1,"voice":{}}'))
})

test('a pass moves across the stereo field and changes pitch before the ear', () => {
  const ear = { x: 0, y: 1.15, z: 0 }
  const p = preset('rally')
  const heard = t => {
    const car = position(p, t)
    return bearing(ear, car, car.x, car.y, car.z)
  }
  const a = heard(1.5),
    b = heard(2),
    c = heard(2.5)
  assert.ok(a.pan < -0.85 && c.pan > 0.85)
  assert.ok(a.pitch > 1.04 && c.pitch < 0.96 && Math.abs(b.pitch - 1) < 1e-6)
  assert.ok(a.gain < b.gain && c.gain < b.gain)
  const behind = bearing(ear, {}, 0, 1, 3)
  const ahead = bearing(ear, {}, 0, 1, -3)
  assert.ok(behind.hz < ahead.hz)
  assert.equal(bearing(ear, {}, 29, 0, 0).gain, 0)
  const orbit = preset('snow')
  for (let i = 0; i < 35; i++) {
    const car = position(orbit, i / 5)
    assert.ok(Math.abs(bearing(ear, car, car.x, car.y, car.z).pitch - 1) < 1e-6)
  }
})

test('a full grid keeps only the closest audible opponents and the selected driver', () => {
  const order = audience()
  const cars = Array.from({ length: 31 }, (_, i) => ({ x: i, y: 0, z: 0 }))
  const heard = () => cars.map((_, i) => i).filter(order.has)
  order.select(cars, 30, { x: 0, y: 0, z: 0 }, 3, 0.02)
  assert.deepEqual(heard(), [0, 1, 30])
  order.select(cars, 30, { x: 10, y: 0, z: 0 }, 3, 0.01)
  assert.deepEqual(heard(), [0, 1, 30])
  order.select(cars, 30, { x: 10, y: 0, z: 0 }, 3, 0.1)
  assert.ok(order.has(10) && order.has(30))
  assert.equal(heard().length, 3)
  order.select(cars, 4, { x: 20, y: 0, z: 0 }, 7, 0.001)
  assert.ok(order.has(4) && order.has(20))
  assert.equal(heard().length, 7)
  order.reset()
  assert.deepEqual(heard(), [])
})

test('wheel loads, splits, airborne wheels, and actual storm deposits change contact sound', () => {
  const patch = footprint()
  const car = {
    speed: 7,
    s: 2,
    d: 0.4,
    wheels: Array.from({ length: 6 }, (_, k) => ({ surface: k < 3 ? 2 : 4, load: 1, omega: 65 })),
  }
  contact(patch, car, null, 0, 1, 0.016)
  assert.equal(patch.mud, 0.5)
  assert.equal(patch.wood, 0.5)
  assert.equal(edge(patch), 'squelch')
  for (const w of car.wheels) w.load = 0
  contact(patch, car, null, 0, 1, 0.016)
  assert.equal(patch.load, 0)
  assert.equal(edge(patch), null)
  for (const w of car.wheels) Object.assign(w, { surface: 0, load: 1 })
  const film = { road: (s, d, t) => ({ wet: 0.67, pool: 1, snow: t > 0.5 ? 0.8 : 0, sand: 0 }) }
  assert.equal(edge(contact(patch, car, film, 0.2, 0, 0.016)), 'spray')
  assert.ok(patch.wake > 0.65)
  assert.equal(edge(contact(patch, car, film, 0.8, 0, 0.016)), 'powder')
})

function metrics(samples) {
  let energy = 0,
    height = 0,
    delta = 0,
    peak = 0,
    prev = 0,
    low = 0
  for (const x of samples) {
    low += 0.04 * (x - low)
    height += low * low
    delta += (x - prev) ** 2
    energy += x * x
    peak = Math.max(peak, Math.abs(x))
    prev = x
  }
  return {
    peak,
    bass: height / energy,
    bright: delta / energy,
    rms: Math.sqrt(energy / samples.length),
  }
}
function render(voice, rate = 48000, lite = 0) {
  const studio1 = studio(rate)
  const engine = crank(voice)
  const patch = footprint()
  studio1.fit(0, voice)
  const n = Math.round((rate * 0.64) / 128)
  const body = new Float32Array(n * 128),
    road = new Float32Array(n * 128)
  const car = { speed: 7, drive: 0.69, slip: 0.23, surface: voice.surface }
  const dist = {
    gain: 1,
    far: 2.5,
    ground: 0.0007,
    lite,
    body: voice.body / 100,
    edge: voice.edge / 100,
    hurt: voice.hurt / 100,
    vane: voice.hurt / 100,
    patch,
  }
  for (let f = 0; f < n; f++) {
    contact(patch, car, null, 0, 0, 128 / rate)
    aim(studio1.aims, 0, AT, engine.step(128 / rate, car, { top: 10 }), dist)
    studio1.lib.render(0)
    body.set(studio1.out.subarray(0, 128), 128 * f)
    road.set(studio1.contact.subarray(0, 128), 128 * f)
  }
  return { body, road }
}

test('nine surfaces have distinct measured spectra, including mud, snow and gravel', () => {
  const tracks = SURFACES.map((_, surface) => metrics(render({ ...preset(), surface }).road))
  for (const t of tracks) assert.ok(t.rms > 0.004 && t.peak < 0.21)
  assert.ok(tracks[4].bass > tracks[5].bass + 0.08)
  assert.ok(tracks[3].bright > tracks[5].bright + 0.13)
  assert.ok(tracks[7].rms > tracks[0].rms * 1.6)
  assert.ok(tracks[2].bass > tracks[8].bass)
  assert.ok(tracks[6].rms < tracks[7].rms)
})

test('tuning changes the real engine without changing tire audio', () => {
  for (const engine of Object.keys(ENGINES)) {
    const a = { ...preset(), engine }
    const normal = render(a)
    for (const b of [{ hurt: 100 }, { body: -95, edge: 80 }]) {
      const changed = render({ ...a, ...b })
      assert.deepEqual(changed.road, normal.road)
      let energy = 0
      for (let i = 0; i < changed.body.length; i++)
        energy += (normal.body[i] - changed.body[i]) ** 2
      assert.ok(energy / changed.body.length > 1e-6, engine)
    }
    for (const rate of [44100, 96000]) {
      const { body, road } = render({ ...a, hurt: 100, surface: 5 }, rate, 1)
      for (const x of [body, road]) assert.ok(metrics(x).peak < 0.82 && metrics(x).rms > 0.001)
    }
  }
})

test('drive cycle pulls through the gears, lifts, brakes, then stops', () => {
  const p = preset()
  assert.equal(motion(p, 0).speed, 0)
  assert.ok(motion(p, 3).throttle > 0.8)
  assert.ok(motion(p, 4.4).boost)
  assert.equal(motion(p, 5.5).throttle, 0)
  assert.ok(motion(p, 6).brake > 0.5)
  assert.equal(motion(p, 7.9).speed, 0)
  const thunder = sky(preset('tunnel'), 3)
  assert.ok(thunder.rain > 0 && thunder.inside && thunder.thunder > 0)
})

test('WAV export keeps stereo order, clips safely and fades at both cuts', () => {
  const wave = waveFile(
    new Float32Array(1024).fill(1.23),
    new Float32Array(1024).fill(-0.51),
    48000,
  )
  const view = new DataView(wave)
  assert.equal(wave.byteLength, 44 + 1024 * 4)
  assert.equal(view.getUint16(22, true), 2)
  assert.equal(view.getUint32(24, true), 48000)
  assert.equal(view.getUint32(40, true), 4096)
  assert.equal(view.getInt16(44, true), 0)
  assert.equal(view.getInt16(44 + 1200, true), 32767)
  assert.ok(view.getInt16(46 + 1200, true) < -16000)
  assert.equal(view.getInt16(wave.byteLength - 2, true), 0)
})
