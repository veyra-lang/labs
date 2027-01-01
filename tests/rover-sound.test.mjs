import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as upgrades from '../web/rover-pack/upgrades.mjs'
import { places } from '../web/rover-pack/places/sound.mjs'
import { aim, crank } from '../web/rover-pack/sound/crank.mjs'
import { eventList, eventNames, onRoom, play } from '../web/rover-pack/sound/cues.mjs'
import { ENGINES, engineOf, spec } from '../web/rover-pack/sound/engines.mjs'
import { AT, MAP, SOURCE } from '../web/rover-pack/sound/layout.mjs'
import { rack } from '../web/rover-pack/sound/rack.mjs'
import { loudness, studio } from '../web/rover-pack/sound/studio.mjs'
import * as things from '../web/rover-pack/sound/things.mjs'
import * as shipped from '../web/rover-pack/files/things.js'

const read = name => readFileSync(new URL('../web/rover-pack/' + name, import.meta.url), 'utf8')
const RATE = 48000

/** A steady engine: revs and load stay, one voice alone. */
function steady(build, { rpm, load = 1, air = 1, seconds = 2.5, ...more }) {
  const s = studio(RATE)
  s.fit(0, build)
  const e = engineOf(build)
  const x = s.take(0, seconds + 0.5, () => {
    const a = s.aims
    a[AT.A_REV] = rpm / 60
    a[AT.A_AIR] = air
    a[AT.A_LOAD] = load
    a[AT.A_ON] = a[AT.A_GAIN] = 1
    a[AT.A_FAR] = 2.5
    a[AT.A_GROUND] = 0.0007
    for (let k = 0; k < 6; k++) a[AT.A_WHEEL + k] = rpm / 60 / (e.ratio || 1)
    for (const [key, v] of Object.entries(more)) a[AT[key]] = v
  })
  return x.subarray(RATE / 2)
}
const peak = x => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
const db = v => 10 * Math.log10(v + 1e-20)
/** The power near one tone, with a window that leaks little. */
function tone(x, hz, rate = RATE) {
  let sum = 0
  const wide = Math.max(0.6, hz * 0.006)
  const step = rate / x.length / 1.5
  for (let f = hz - wide; f <= hz + wide; f += step) {
    let re = 0
    let im = 0
    const w = (2 * Math.PI * f) / rate
    const cos = Math.cos(w)
    const sin = Math.sin(w)
    let c = 1
    let s = 0
    for (let i = 0; i < x.length; i++) {
      const h = x[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / x.length))
      re += h * c
      im += h * s
      const n = c * cos - s * sin
      s = s * cos + c * sin
      c = n
    }
    sum += re * re + im * im
  }
  return sum / x.length ** 2
}
/** Levels of engine orders in dB. Order 1 is one turn of the crank. */
const orders = (x, rpm, list) => list.map(o => db(tone(x, (rpm / 60) * o)))

test('the program that ships is the one in the source', () => {
  const hash = createHash('sha256').update(read('sound/motors.vey')).digest('hex')
  assert.equal(hash, SOURCE, 'run node web/rover-pack/sound/make.mjs')
  const worklet = read('files/motors.js')
  assert.ok(worklet.includes(`registerProcessor`))
  for (const [key, value] of Object.entries(MAP)) assert.match(worklet, RegExp(`${key}: ${value}`))
  assert.deepEqual(shipped.ORDER, things.ORDER)
  for (const name of ['coin', 'stock', 'laser'])
    assert.deepEqual(shipped.thing(name).data, things.thing(name).data)
})

test('gears are those of the garage', () => {
  for (const e of upgrades.ENGINES) assert.deepEqual(ENGINES[e.id].tops, e.tops, e.id)
})

test('every engine at every step stays finite and below the ceiling', () => {
  for (const id of Object.keys(ENGINES))
    for (let stage = 0; stage < 4; stage++) {
      const e = engineOf({ engine: id, stage })
      let quiet = Infinity
      for (const [part, load] of [
        [0, 0],
        [0.5, 0.3],
        [1, 1],
      ]) {
        const rpm = Math.max(e.idle, part * e.top)
        const x = steady({ engine: id, stage }, { rpm, load, air: 0.06 + load * 0.94, seconds: 1 })
        assert.ok(x.every(Number.isFinite), `${id} ${stage}`)
        assert.ok(peak(x) < 0.75, `${id} ${stage}: ${peak(x)}`)
        if (part) quiet = Math.min(quiet, loudness(x))
      }
      assert.ok(quiet > -40, `${id} ${stage} is silent: ${quiet}`)
    }
})

test('petrol fires twice a turn, evenly', () => {
  const x = steady({ engine: 'petrol', stage: 0 }, { rpm: 6000 })
  const [half, one, two, four] = orders(x, 6000, [0.5, 1, 2, 4])
  assert.ok(two > half + 14 && two > one + 10, `${half} ${one} ${two} ${four}`)
})

test('the V8 burbles: half orders of a cross-plane crank', () => {
  // How far the loudest half order (1.5, 2.5, …) is below the loudest beat of all cylinders.
  const uneven = (id, beat, rpm) => {
    const x = steady({ engine: id, stage: 0 }, { rpm })
    const half = orders(x, rpm, [1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5])
    const full = orders(x, rpm, [beat, beat * 2])
    return Math.max(...half) - Math.max(...full)
  }
  for (const rpm of [1500, 3000, 5000]) assert.ok(uneven('v8', 4, rpm) > -12, `${rpm}`)
  assert.ok(uneven('petrol', 2, 6000) < -18)
  assert.ok(uneven('diesel', 3, 1800) < -18)
})

test('the diesel knocks: hard, high bursts at idle that a V8 does not have', () => {
  const share = (id, rpm) => {
    const x = steady({ engine: id, stage: 0 }, { rpm, load: 0, air: 0.08 })
    let all = 0
    let high = 0
    let a = 0
    let b = 0
    const k = 1 - Math.exp((-2 * Math.PI * 1000) / RATE)
    for (const v of x) {
      a += (v - a) * k
      b += (a - b) * k
      all += v * v
      high += (v - b) ** 2
    }
    return { high: high / all, crest: peak(x) / Math.sqrt(all / x.length) }
  }
  const diesel = share('diesel', 640)
  const v8 = share('v8', 760)
  assert.ok(diesel.high > 0.4, `${diesel.high}`)
  assert.ok(diesel.high > v8.high * 1.5, `${diesel.high} ${v8.high}`)
  assert.ok(diesel.crest > 4, `${diesel.crest}`)
})

test('a closed throttle crackles, more with every step of the garage', () => {
  // Peaks of 5 ms that stand twice over the usual one around them.
  const cracks = (stage, A_OVER) => {
    const x = steady(
      { engine: 'petrol', stage },
      { rpm: 8000, load: 0, air: 0.06, seconds: 6, A_OVER },
    )
    const parts = []
    for (let i = 0; i + 240 <= x.length; i += 240) parts.push(peak(x.subarray(i, i + 240)))
    const usual = parts.toSorted((a, b) => a - b)[parts.length >> 1]
    return {
      count: parts.filter((p, i) => p > usual * 2 && p >= (parts[i - 1] ?? 0)).length,
      top: peak(x),
    }
  }
  const closed = cracks(3, 1)
  assert.ok(closed.count > 20, `${closed.count}`)
  assert.ok(closed.count > cracks(0, 1).count * 1.5)
  assert.ok(closed.top < 0.7, `${closed.top}`)
  assert.ok(cracks(3, 0).count < 3)
})

test('no two turns of an engine are the same, and none is a loop', () => {
  for (const [id, rpm] of [
    ['petrol', 3000],
    ['diesel', 900],
    ['v8', 1200],
    ['electric', 4000],
  ]) {
    const x = steady({ engine: id, stage: 1 }, { rpm, load: 0.4, air: 0.4, seconds: 6 })
    // The best match of half a second with anything a second or more later.
    const n = RATE / 2
    const thin = 4 // looks at 12 kHz
    let own = 0
    for (let i = 0; i < n; i += thin) own += x[i] ** 2
    let best = 0
    for (let lag = RATE; lag < x.length - n; lag += 6) {
      let sum = 0
      let other = 0
      for (let i = 0; i < n; i += thin * 5) {
        sum += x[i] * x[i + lag]
        other += x[i + lag] ** 2
      }
      best = Math.max(best, sum / Math.sqrt((own / 5) * other + 1e-12))
    }
    assert.ok(best < 0.97, `${id}: ${best}`)
  }
})

test('a rover that comes sounds higher than one that leaves', () => {
  const s = studio(RATE)
  s.fit(0, { engine: 'petrol', stage: 0 })
  const rpm = 6000
  const v = 9
  const x = s.take(0, 4, t => {
    const a = s.aims
    a[AT.A_REV] = rpm / 60
    a[AT.A_AIR] = a[AT.A_LOAD] = a[AT.A_ON] = a[AT.A_GAIN] = 1
    a[AT.A_FAR] = Math.hypot((t - 2) * v, 1.5)
    a[AT.A_GROUND] = 0
  })
  const best = part => {
    let top = 0
    let at = 0
    for (let f = 185; f <= 215; f += 0.5) {
      const p = tone(part, f)
      if (p > top) [top, at] = [p, f]
    }
    return at
  }
  const near = best(x.subarray(0.3 * RATE, 1.3 * RATE))
  const away = best(x.subarray(2.7 * RATE, 3.7 * RATE))
  assert.ok(Math.abs(near - 200 * (343 / (343 - v))) < 1.6, `${near}`)
  assert.ok(Math.abs(away - 200 * (343 / (343 + v))) < 1.6, `${away}`)
})

test('a turbine whines, burns by its level and falls silent', () => {
  const burn = level =>
    steady(
      { engine: 'electric', turbine: level },
      { rpm: 0, load: 0, air: 0, A_SPIN: 1, A_BURN: 1 },
    )
  const first = loudness(burn(1))
  const last = loudness(burn(5))
  assert.ok(last > first + 2 && last < -18, `${first} ${last}`)
  const off = steady(
    { engine: 'electric', turbine: 5 },
    { rpm: 0, load: 0, air: 0, A_SPIN: 0, A_BURN: 0, A_ON: 1 },
  )
  assert.ok(peak(off) < 0.004, `${peak(off)}`)
})

// ---- between the frames ----
const still = {
  speed: 0,
  drive: 0,
  brake: 0,
  wheels: Array.from({ length: 6 }, () => ({ omega: 0, load: 1 })),
}
const rolling = (speed, drive, load = 1, slip = 1) => ({
  speed,
  drive,
  brake: 0,
  wheels: Array.from({ length: 6 }, () => ({ omega: (speed * slip) / 0.105, load })),
})
const run = (c, seconds, car, motor, free, each) => {
  for (let k = 0; k < seconds * 60; k++) {
    c.step(1 / 60, car, motor, free)
    each?.(c.at)
  }
}

test('an engine idles, revs for the start and climbs through its gears', () => {
  for (const id of ['petrol', 'diesel', 'v8']) {
    const c = crank({ engine: id, stage: 0 })
    const top = { top: 9 }
    run(c, 1, still, top, 0)
    assert.ok(Math.abs(c.at.rpm - c.engine.idle) < 40, id)
    run(c, 1, still, top, 1)
    assert.ok(c.at.revs > 0.85, `${id} ${c.at.revs}`)
    let gears = 0
    let falls = 0
    let was = c.at.gear
    for (let v = 0; v < 9; v += 0.03) {
      const before = c.at.rpm
      run(c, 1 / 30, rolling(v, 1), top)
      if (c.at.gear !== was) {
        gears++
        was = c.at.gear
        const high = Math.max(before, c.at.rpm)
        run(c, 0.25, rolling(v, 1), top)
        if (c.at.rpm < high * 0.9) falls++
      }
    }
    assert.equal(gears, c.engine.tops.length - 1, id)
    assert.equal(falls, gears, id + ': the revs fall with every gear')
  }
})

test('in the air it races, on the road the last gear never hits the limiter', () => {
  const c = crank({ engine: 'v8', stage: 0 })
  const top = { top: 9 }
  let cuts = 0
  run(c, 4, rolling(10.6, 1), top, undefined, at => (cuts += at.cut))
  assert.ok(cuts < 16, `${cuts}`) // only the gear changes
  const road = c.at.rpm
  run(c, 0.7, rolling(9, 1, 0, 1.6), top)
  assert.ok(c.at.rpm > road * 1.08, `${road} ${c.at.rpm}`)
})

test('a closed throttle gives overrun, a key gives a starter', () => {
  const c = crank({ engine: 'petrol', stage: 2 })
  run(c, 2, rolling(8, 1), { top: 9 })
  assert.ok(c.at.overrun < 0.05)
  run(c, 0.3, rolling(8, 0), { top: 9 })
  assert.ok(c.at.overrun > 0.7, `${c.at.overrun}`)
  run(c, 2, rolling(8, 0), { top: 9 })
  assert.ok(c.at.overrun < 0.25, 'it does not crackle for ever')
  c.start(0.1)
  run(c, 0.3, still, { top: 9 }, 0)
  assert.equal(c.at.starter, 1)
  assert.ok(c.at.rpm < c.engine.idle * 0.5)
  run(c, 1.5, still, { top: 9 }, 0)
  assert.equal(c.at.starter, 0)
  assert.ok(c.at.on && c.at.rpm > c.engine.idle * 0.95)
})

// ---- the browser side, without a browser ----
function node() {
  const wires = []
  return {
    wires,
    connect(to, out) {
      wires.push([to, out])
      return to
    },
    disconnect(to, out) {
      const i = wires.findIndex(w => w[0] === to && w[1] === out)
      if (i < 0) throw Error('not connected')
      wires.splice(i, 1)
    },
  }
}
async function awake(t) {
  const posts = []
  const saved = { fetch: globalThis.fetch, AudioWorkletNode: globalThis.AudioWorkletNode }
  globalThis.fetch = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) })
  globalThis.AudioWorkletNode = function (context, name, options) {
    return Object.assign(node(), { name, options, port: { postMessage: m => posts.push(m) } })
  }
  t.after(() => Object.assign(globalThis, saved))
  const context = { currentTime: 0, sampleRate: RATE, audioWorklet: { addModule: async () => {} } }
  const r = rack()
  await r.wake(context)
  return { r, posts, context }
}

test('six rovers get a voice each, the nearest three the full one', async t => {
  const { r, posts, context } = await awake(t)
  assert.ok(r.ready)
  const c = crank({ engine: 'v8', stage: 0 })
  const all = []
  for (let k = 0; k < 7; k++) {
    const where = { gain: 1, far: 2 + k * 3, ground: 0.0008, spin: 0, burn: 0, lite: 0 }
    const to = node()
    all.push([r.take({ k }, { engine: 'v8' }, to, c.at, where), where, to])
  }
  assert.deepEqual(
    all.map(a => a[0]),
    [0, 1, 2, 3, 4, 5, 6].slice(0, r.GARAGE).concat(Array(7 - r.GARAGE).fill(-1)),
  )
  for (const [v, where] of all) if (v >= 0) r.set(v, c.at, where)
  assert.deepEqual(
    all
      .filter(a => a[0] >= 0)
      .map(a => a[1].lite)
      .slice(0, 5),
    [0, 0, 0, 1, 1],
  )
  r.send()
  const frame = posts.at(-1)
  assert.equal(frame.length, AT.V * AT.AIM)
  assert.ok(frame.every(Number.isFinite))
  const count = posts.length
  r.send()
  assert.equal(posts.length, count + 1, 'one message a frame')
  // A place is free again only when the old voice has faded.
  r.drop(0, all[0][2], 0.01)
  assert.equal(r.take({}, { engine: 'petrol' }, node(), c.at, all[0][1]), -1)
  context.currentTime = 1
  assert.equal(r.take({}, { engine: 'petrol' }, node(), c.at, all[0][1]), 0)
  await new Promise(go => setTimeout(go, 20))
})

test('a build says everything a voice needs', () => {
  for (const id of Object.keys(ENGINES))
    for (const turbine of [0, 3, 5])
      for (const rate of [44100, 48000]) {
        const s = spec({ engine: id, stage: 3, turbine, intake: 4 }, AT, rate)
        assert.ok(s.spec.every(Number.isFinite), id)
        assert.equal(s.spec.length, AT.SPEC)
      }
  const aims = new Float32Array(AT.V * AT.AIM)
  aim(aims, 1, AT, crank({ engine: 'diesel' }).at)
  assert.ok(aims.every(Number.isFinite))
})

// ---- short sounds ----
test('short sounds are clean, short and end in silence', () => {
  let bytes = 0
  for (const [name, version] of things.ORDER) {
    const { data, rate } = things.thing(name, version)
    bytes += data.length * 4
    assert.ok(data.every(Number.isFinite), name)
    assert.ok(peak(data) <= 0.81 && peak(data) > 0.25, name)
    let sum = 0
    for (const v of data) sum += v
    assert.ok(Math.abs(sum / data.length) < 0.004, name + ' has an offset')
    assert.ok(Math.abs(data.at(-1)) < 1e-3, name)
    assert.ok(data.length / rate < 5.5)
  }
  assert.ok(bytes < 5e6)
})

test('two versions of a sound differ', () => {
  for (const name of ['coins', 'knock', 'crate']) {
    const a = things.thing(name, 0).data
    const b = things.thing(name, 1).data
    let same = 0
    let one = 0
    let two = 0
    for (let i = 0; i < a.length; i++) {
      same += a[i] * b[i]
      one += a[i] ** 2
      two += b[i] ** 2
    }
    assert.ok(same / Math.sqrt(one * two) < 0.95, name)
  }
})

test('every event plays things that exist, and the motors step back for a horn', async t => {
  for (const name of eventNames)
    for (const value of [undefined, 0, 3])
      for (const [thing, late, loud] of eventList(name, value)) {
        assert.ok(things.NAMES.includes(thing), `${name}: ${thing}`)
        assert.ok(late >= 0 && loud > 0 && loud < 2.1, name)
      }
  const had = globalThis.location
  t.after(() => (had ? (globalThis.location = had) : delete globalThis.location))
  globalThis.location = { href: 'https://example.test/rover/' }
  globalThis.RoverFiles = {
    'pack/things.js': new URL('../web/rover-pack/files/things.js', import.meta.url).href,
  }
  t.after(() => delete globalThis.RoverFiles)
  const started = []
  const context = {
    currentTime: 1,
    state: 'running',
    createBuffer: (c, n) => ({ n, copyToChannel() {} }),
    createBufferSource: () => ({ ...node(), playbackRate: {}, start: at => started.push(at) }),
    createGain: () => ({ ...node(), gain: {} }),
  }
  const back = []
  onRoom(context, (...all) => back.push(all))
  play(context, node(), 'horn') // nothing is made yet: silent, but no error
  // The sounds are made in the background. On a busy machine that takes a while.
  for (let i = 0; i < 200 && !started.length; i++) {
    await new Promise(go => setTimeout(go, 100))
    context.currentTime++
    play(context, node(), 'horn')
  }
  context.currentTime++
  started.length = 0
  assert.equal(play(context, node(), 'horn'), true)
  assert.equal(started.length, 1)
  assert.ok(back.at(-1)[1] < 1)
  assert.equal(play(context, node(), 'pass'), false)
  context.state = 'closed'
})

test('places in the game are written once each', () => {
  const names = places.map(p => p[0])
  assert.equal(new Set(names).size, names.length)
  for (const [name, before, after] of places) assert.notEqual(before, after, name)
})

test('the sound of the pack opens the effects of the game and gives them the desk', async t => {
  const had = globalThis.location
  t.after(() => (had ? (globalThis.location = had) : delete globalThis.location))
  globalThis.location = { href: 'https://example.test/rover/' }
  const { sound } = await import('../web/rover-pack/sound.mjs')
  // A context that answers everything: each node has every value and connects to anything.
  const value = () => ({ value: 0, setTargetAtTime() {}, cancelScheduledValues() {} })
  const any = () =>
    new Proxy(
      { connect: to => to, disconnect() {} },
      { get: (o, k) => (k in o ? o[k] : (o[k] = value())), set: (o, k, v) => ((o[k] = v), true) },
    )
  const context = { currentTime: 0, sampleRate: 48000, state: 'running', destination: any() }
  for (const name of ['Gain', 'DynamicsCompressor', 'WaveShaper', 'BiquadFilter'])
    context[`create${name}`] = any
  const opened = []
  const pack = {
    sound: c => opened.push([c, pack.sound.master(c)]),
    effects: () => {},
    input: () => {},
    begin: () => {},
  }
  sound({ race: () => null, settings: () => ({ muted: false, effects: 0.8 }) }, pack)
  pack.sound(context)
  assert.equal(opened.length, 1)
  assert.equal(opened[0][0], context)
  assert.equal(opened[0][1], pack.sound.master(context), 'one desk for everybody')
  for (const name of ['master', 'game', 'room', 'motor', 'send', 'cue', 'ride', 'tach', 'preview'])
    assert.equal(typeof pack.sound[name], 'function', name)
})

test('the rev counters live through a race, its results and builds that say little', async () => {
  const { sound } = await import('../web/rover-pack/sound.mjs')
  const builds = [{ engine: 'petrol', stage: 1 }, { turbine: 1 }, {}, undefined]
  const cars = builds.map(() => rolling(6, 1))
  const motor = i => ({ id: builds[i]?.engine ?? 'electric', gear: i ? 0 : 2, top: 9 })
  const race = {
    players: builds.map(build => ({ loadout: { build } })),
    me: 0,
    countdown: 0,
    results: null,
    local: { actual: { motor } },
  }
  const pack = { sound() {}, effects() {}, input() {}, begin() {} }
  sound({ race: () => race, settings: () => ({ muted: false, effects: 0.8 }) }, pack)
  const drive = () => {
    for (let k = 0; k < 60; k++) pack.effects(cars, 0, k / 60, 1 / 60)
    for (const i of builds.keys()) assert.ok(Number.isFinite(pack.sound.tach(i).rpm), `${i}`)
  }
  drive()
  assert.equal(pack.sound.tach(0).gear, 2, 'the gear of the simulation')
  // With the results the simulation is gone.
  race.results = [{}]
  drive()
  race.results = null
  race.local = null
  drive()
  // A race without the builds has no gears for this engine: it finds its own.
  race.local = { actual: { motor: () => ({ id: 'electric', gear: 0, top: 9 }) } }
  drive()
  assert.ok(pack.sound.tach(0).gear > 0)
})

test('at equal RPM every V has its own firing frequency in the rendered audio', () => {
  for (const [engine, order] of [
    ['v6', 3],
    ['v8', 4],
    ['v10', 5],
    ['v12', 6],
  ])
    for (const stage of [0, 3]) {
      const x = steady({ engine, stage }, { rpm: 3600, seconds: 0.8 })
      const powers = orders(x, 3600, [3, 4, 5, 6])
      assert.ok(powers.every(Number.isFinite))
      assert.equal(
        powers.indexOf(Math.max(...powers)) + 3,
        order,
        engine + ' ' + stage + ' ' + powers,
      )
    }
})
