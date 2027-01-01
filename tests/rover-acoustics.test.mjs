import assert from 'node:assert/strict'
import test from 'node:test'
import { Reflections } from '../web/rover-pack/files/room.js'
import { laboratory, roomState, soundMap } from '../web/rover-pack/sound/locations.mjs'
import {
  preset,
  encodePreset,
  decodePreset,
  soundLibrary,
} from '../web/rover-pack/sound/presets.mjs'
import { loudness } from '../web/rover-pack/weathersound.mjs'
import { circuit } from '../web/rover-pack/course/index.mjs'
import { releasePath, VERSION } from '../web/rover-pack/version.mjs'

function impulse(name, lane = 0, light = false, rate = 48000) {
  const source = new Float32Array(128),
    left = new Float32Array(128),
    right = left.slice()
  const dsp = new Reflections(rate, light)
  dsp.set(laboratory(name, 0, lane))
  source[0] = 1
  let first = Infinity,
    last = 0,
    peak = 0,
    energy = 0,
    side = 0,
    early = 0
  for (let j = 0; j < rate * 2; j += 128) {
    dsp.render(source, source, left, right)
    source[0] = 0
    for (let i = 0; i < 128; i++) {
      const a = left[i],
        b = right[i],
        k = (i + j) / rate
      const max = Math.max(Math.abs(a), Math.abs(b))
      if (max > 0.00001) {
        first = Math.min(first, k)
        last = k
      }
      if (k < 0.012) early += a * a - b * b
      energy += a * a + b * b
      side += (a - b) ** 2
      peak = Math.max(peak, max)
    }
  }
  return { first, last, energy, peak, side, early }
}

test('room response starts after the direct ray and distinguishes an arcade, tunnel and service bay', () => {
  const air = impulse('open'),
    road = impulse('street'),
    glass = impulse('gallery')
  const roof = impulse('tunnel'),
    large = impulse('hangar'),
    bay = impulse('garage')
  for (const signal of [air, road, glass, roof, large, bay]) {
    assert.ok(signal.first > 0.004 && signal.last < 1.95)
    assert.ok(signal.peak > 0 && signal.peak < 0.38 && signal.side > 0)
  }
  assert.ok(air.energy < road.energy * 0.2 && road.energy < roof.energy * 0.6)
  assert.ok(bay.first < roof.first && roof.first < glass.first)
  assert.ok(road.last < glass.last && glass.last < roof.last && bay.last < large.last)
})

test('wall offsets reach the nearer ear first, including the low-power stereo network', () => {
  for (const light of [true, false])
    for (const rate of [44100, 48000, 96000]) {
      const l = impulse('tunnel', -0.78, light, rate),
        r = impulse('tunnel', 0.78, light, rate)
      assert.ok(l.early > 0.0001 && r.early < -0.0001)
      assert.ok(Math.abs(l.first - r.first) < 2 / rate)
      assert.ok(l.last > 0.55 && l.last < 1.75)
    }
})

test('a portal that straddles the timing line wraps both ways and never cuts the weather', () => {
  const track = {
    length: 120,
    theme: 'forest',
    nodes: Array.from({ length: 120 }, (_, s) => ({ s, yaw: 0, width: 3.5 })),
    features: [{ type: 'tunnel', s: 0, length: 18 }],
  }
  const room = soundMap(track)
  const at = s => room.sample({ s, x: 0, z: -s, y: 0, d: -1.6 })
  assert.deepEqual(at(-4), at(116))
  assert.equal(at(0).name, 'tunnel')
  assert.equal(at(22).name, 'open')
  let was = at(-15),
    v = 1
  for (let s = -15; s <= 0; s += 0.05) {
    const next = at(s)
    assert.ok(Math.abs(next.cover - was.cover) < 0.022)
    assert.ok(Math.abs(next.tail - was.tail) < 0.005)
    const weather = loudness({ shelter: next.cover, rain: 1, snowfall: 0, dust: 0, gale: 0.7 })
    assert.ok(weather.rain <= v + 1e-6)
    if (s > -1) {
      assert.equal(weather.lid, 0)
      assert.ok(weather.bright < 700)
    }
    v = weather.rain
    was = next
  }
  assert.ok(was.left < was.right && was.l > was.r)
  const other = room.sample({ s: 0, x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0, matrix: [-1, 0, 0] })
  assert.equal(other.side, -1)
})

test('real roof geometry and one-sided roadside structures change reflections', () => {
  for (const [id, name] of [
    [6, 'gallery'],
    [27, 'tunnel'],
    [42, 'hangar'],
    [53, 'gallery'],
    [62, 'tunnel'],
  ]) {
    const track = circuit(id)
    const room = soundMap(track)
    const s = room.roofs[0].s
    const car = { ...track.sample(s), s }
    const z = room.sample(car)
    assert.equal(z.name, name)
    assert.ok(z.cover > 0.75)
    assert.equal(room.coverAt(s + track.length), z.cover)
    assert.ok(room.bytes <= 20000)
    const crossing = room.sample({ ...car, s: room.roofs[0].s + room.roofs[0].span * 0.5 })
    assert.ok(crossing.cover > 0 && crossing.cover < z.cover)
  }
  const nodes = Array.from({ length: 20 }, (_, s) => ({
    s,
    width: 3.5,
    yaw: 0,
    under: s >= 8 && s <= 12,
  }))
  const road = soundMap({
    theme: 'dock',
    nodes,
    length: 20,
    verge: (_, side) => (side < 0 ? 'dock' : 'quay'),
  })
  const shelf = road.sample({ s: 2 })
  assert.ok(shelf.l > shelf.r * 2)
  assert.ok(road.sample({ s: 10 }).cover > 0.4)
  assert.equal(road.sample({ s: 1 }).cover, 0)
})

test('stereo worklet memory is bounded, stable on retargets and silent after a seek', () => {
  assert.equal(releasePath('pack/room.js'), 'pack/room.js?v=' + VERSION)
  const s = new Reflections(48000)
  assert.ok(s.bytes < 60000 && new Reflections(48000, true).bytes < s.bytes)
  const room = roomState()
  const l = new Float32Array(128),
    r = l.slice(),
    source = l.slice()
  let peak = 0,
    step = 0,
    prev = 0
  for (let i = 0; i < 1800; i++) {
    const t = (i * 128) / 48000
    s.set(laboratory('tour', t, 0.45 * Math.sin(5 * t), 2, room))
    for (let j = 0; j < 128; j++) source[j] = 0.6 * Math.sin(2 * Math.PI * 137 * (t + j / 48000))
    s.render(source, source, l, r)
    for (let j = 0; j < 128; j++) {
      peak = Math.max(peak, Math.abs(l[j]), Math.abs(r[j]))
      step = Math.max(step, Math.abs(l[j] - prev))
      prev = l[j]
    }
  }
  assert.ok(peak > 0.09 && peak < 0.76)
  assert.ok(step < 0.024)
  s.reset()
  source.fill(0)
  s.render(source, source, l, r)
  assert.ok(l.every(v => !v) && r.every(v => !v))
  s.set(laboratory('tunnel', 0, 0, 2, room, 0))
  source.fill(1)
  for (let i = 0; i < 48; i++) s.render(source, source, l, r)
  assert.ok(l.every(v => !v) && r.every(v => !v))
})

test('v1 tunnel files and both saved lab slots migrate without loosening validation', () => {
  const next = preset('tunnel')
  const { place, lane, reflections, ...v1 } = next
  v1.tunnel = true
  const text = voice => JSON.stringify({ type: 'rover-sound', version: 1, voice })
  assert.deepEqual(decodePreset(text(v1)), next)
  assert.deepEqual(soundLibrary({ slots: [v1, preset('service')] }).slots, [
    next,
    preset('service'),
  ])
  assert.equal(decodePreset(text({ ...v1, tunnel: false })).place, 'open')
  for (const bad of [
    { place: 'other' },
    { lane: -101 },
    { reflections: 101 },
    { unknown: 'yes' },
  ]) {
    assert.throws(() => encodePreset({ ...next, ...bad }))
    assert.throws(() => decodePreset(text({ ...v1, ...bad })))
  }
  assert.deepEqual(decodePreset(encodePreset(next)), next)
})
