import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ACROSS,
  KINDS,
  ROWS,
  feel,
  lengthOf,
  roadMap,
  underfoot,
  weatherOf,
  worthOf,
} from '../web/rover-pack/forecast.mjs'
import { ceilingOf } from '../web/rover-pack/overcast.mjs'
import { paving } from '../web/rover-pack/paving.mjs'
import { roofsOf } from '../web/rover-pack/rainfall.mjs'
import { TIRES } from '../web/rover-pack/upgrades.mjs'
import { moment, still, weather } from '../web/rover-pack/weather.mjs'
import { loudness } from '../web/rover-pack/weathersound.mjs'
import { ROAD, weathered } from '../web/rover-pack/wetroad.mjs'

const RAIN = [0.97, 0.95, 0.93, 0.47, 0.44, 0.52, 0.32, 0.97, 0.84]
const SLICK = [1.26, 1.05, 0.84, 0.42, 0.32, 0.36, 0.22, 0.52, 0.93]

/** A round course with one hollow and a roof over a piece of it. */
function course({ id = 3, region = 0, length = 180, theme = 'park', surface = 0 } = {}) {
  const N = 600
  const y = (s, d) => {
    const away = Math.abs(((s - 60 + length * 1.5) % length) - length / 2)
    return -0.05 * Math.max(0, 1 - away / 2) + 0.004 * d
  }
  const sample = (s, d = 0) => {
    s = ((s % length) + length) % length
    const a = (s / length) * Math.PI * 2
    const r = length / Math.PI / 2 - d
    return { x: Math.sin(a) * r, z: -Math.cos(a) * r, y: y(s, d), yaw: a, s, surface, width: 1.9 }
  }
  const nodes = Array.from({ length: N }, (_, i) => ({
    ...sample((i * length) / N),
    s: (i * length) / N,
  }))
  const features = [{ type: 'tunnel', s: 120, length: 12, d: 0 }]
  return { id, region, theme, laps: 2, length, step: length / N, nodes, features, sample }
}

function fakeRace(n = 2) {
  const f = k => new Float32Array(k)
  const body = { s: f(n), d: f(n), vx: f(n), vz: f(n), finished: f(n) }
  const rubber = { grip: f(n * 9).fill(1), drag: f(n * 9).fill(0.05) }
  return { cars: Array.from({ length: n }, () => ({})), data: { body, rubber } }
}

test('the weather depends on the circuit, the seed and the clock alone', () => {
  const a = weatherOf(course(), { seed: 12, laps: 2, kind: 'rain' })
  const b = weatherOf(course(), { seed: 12, laps: 2, kind: 'rain' })
  // Ask one of them in another order, as a replay does.
  for (const t of [40, 3, 22.5, 21, 0, 60]) b.road(10, 0, t)
  for (let t = 0; t < 60; t += 1.7)
    for (const [s, d] of [
      [0, 0],
      [59.5, 0.4],
      [178, -1.6],
    ])
      assert.deepEqual(a.road(s, d, t), b.road(s, d, t))
  const texts = new Set()
  const track = course()
  for (let seed = 0; seed < 40; seed++) texts.add(weatherOf(track, { seed }).text)
  assert.ok(texts.size > 6, 'races differ')
})

test('most races stay dry or change once, and storms are rare', () => {
  const N = 1500
  let calm = 0
  let once = 0
  let storms = 0
  for (let region = 0; region < 5; region++) {
    const track = course({ region, id: region * 10 })
    for (let seed = 0; seed < N / 5; seed++) {
      const w = weatherOf(track, { seed })
      if (!w.turns.length) calm++
      if (w.turns.length === 1) once++
      if (['storm', 'dust', 'blizzard'].includes(w.main)) storms++
      for (const q of w.turns) assert.ok(q.t > 2 && q.t < w.duration * 1.05)
    }
  }
  assert.ok(calm / N > 0.45 && calm / N < 0.65, `calm ${calm / N}`)
  assert.ok((calm + once) / N > 0.85)
  assert.ok(storms / N > 0.02 && storms / N < 0.06, `storms ${storms / N}`)
})

test('every lap of a time attack finds the same road', () => {
  for (const id of [0, 4, 12, 26, 33, 45]) {
    const track = course({ id, region: Math.floor(id / 10) })
    const a = weatherOf(track, { mode: 'trial', seed: 1 })
    const b = weatherOf(track, { mode: 'trial', seed: 99, laps: 5 })
    for (let s = 1; s < 180; s += 9.1) {
      const dry = a.grip(s, 0.3, 0, 0)
      assert.equal(a.grip(s, 0.3, 31.4, 0), dry)
      assert.equal(b.grip(s, 0.3, 77, 0), dry)
    }
    assert.equal(a.sign(10), null)
  }
})

test('rain wets the road in patches, fills the hollows and spares the roof', () => {
  const track = course()
  const w = weatherOf(track, { seed: 5, kind: 'rain', laps: 3 })
  const start = w.turns.find(q => q.on && q.kind === 'rain')?.t
  const seen = [...Array(40).keys()].map(seed => weatherOf(track, { seed, kind: 'rain', laps: 3 }))
  const comes = start ? w : seen.find(x => x.turns.length === 1 && x.turns[0].on)
  const at = comes.turns[0].t
  assert.ok(comes.cover(at) > 0.8, 'clouds come first')
  assert.equal(comes.rain(at - 1), 0)
  const road = (s, d, t) => ({ ...comes.road(s, d, t) })
  const wet = t => {
    let some = 0
    let all = 0
    let n = 0
    for (let s = 0; s < 180; s += 1.1)
      for (let d = -1.6; d <= 1.6; d += 0.4, n++) {
        const q = road(s, d, t).wet
        if (q > 0.5) some++
        all += q
      }
    return [some / n, all / n]
  }
  assert.deepEqual(wet(at), [0, 0])
  let patchy = false
  for (let t = at; t < at + 12; t += 0.5) {
    const [some] = wet(t)
    if (some > 0.2 && some < 0.8) patchy = true
  }
  assert.ok(patchy, 'some places are wet before others')
  const late = at + 30
  assert.ok(wet(late)[1] > 0.85)
  assert.ok(road(60, 0, late).pool > 0.3, 'water stands in the hollow')
  assert.equal(road(120, 0, late).wet, 0)
  assert.equal(road(120, 0, late).pool, 0)
})

test('the racing line dries first', () => {
  const track = course({ id: 8 })
  const w = [...Array(200).keys()]
    .map(seed => weatherOf(track, { seed, kind: 'rain', laps: 3 }))
    .find(x => x.turns.length === 1 && !x.turns[0].on)
  assert.match(w.text, /^Rain, clearing/)
  const t = w.turns[0].t + 14
  let on = 0
  let off = 0
  for (let i = 0; i < 600; i += 7) {
    const s = track.nodes[i].s
    const d = w.map.line[i]
    on += w.road(s, d, t).wet
    off += w.road(s, d > 0 ? d - 1.4 : d + 1.4, t).wet
  }
  assert.ok(on < off * 0.5, `${on} on the line, ${off} beside it`)
})

test('each tire has its weather', () => {
  const road = { wet: 1, pool: 0.3, snow: 0, sand: 0 }
  const dry = { wet: 0, pool: 0, snow: 0, sand: 0 }
  const grip = (row, r, c = 0) => feel(c, row, r).grip
  for (const row of [...ROWS, RAIN, SLICK])
    for (let c = 0; c < 9; c++) {
      const same = feel(c, row, dry)
      assert.deepEqual([same.grip, same.drag, same.more], [row[c], 1, 0])
    }
  assert.ok(grip(SLICK, dry) > grip(ROWS[0], dry))
  // More than this and rovers on road tires do not get up the climbs of North Terrace.
  assert.ok(grip(RAIN, road) > grip(ROWS[0], road) * 1.12)
  assert.ok(grip(ROWS[0], road) > grip(SLICK, road) * 1.1)
  const own = id => TIRES.find(t => t.id === id).grip
  for (const c of [0, 1, 2, 8]) {
    assert.ok(grip(own('rain'), road, c) > grip(own('winter'), road, c), 'rain asks for rain tires')
    assert.ok(grip(own('winter'), road, c) > grip(own('road'), road, c), 'winter tires come second')
  }
  assert.ok(feel(0, RAIN, road).more > 0, 'standing water brakes')
  assert.ok(grip(RAIN, road, 3) > grip(RAIN, dry, 3), 'wet sand is firm')
  const white = { ...dry, snow: 1 }
  assert.ok(grip(ROWS[2], white, 6) > grip(ROWS[2], dry, 6), 'snow covers ice')
  assert.ok(grip(ROWS[0], white) < ROWS[0][0] * 0.72)
  const track = course()
  const w = weatherOf(track, { kind: 'storm', seed: 4 })
  assert.ok(worthOf(w, RAIN) > worthOf(w, ROWS[0]))
  assert.ok(worthOf(w, ROWS[0]) > worthOf(w, SLICK))
})

test('the weather writes grip and drag for the place of each rover', () => {
  const track = course({ theme: 'pier', surface: 2 })
  const w = weatherOf(track, { kind: 'storm', seed: 4, laps: 3 })
  const race = fakeRace()
  race.data.body.s.set([60, 120])
  const under = underfoot(w, race)
  under.lay(0)
  const { grip, drag } = race.data.rubber
  assert.deepEqual([...grip], Array(18).fill(1))
  const t = w.turns[0].t + 12
  under.lay(Math.round(t * 120))
  assert.ok(grip[0] < 0.97 && drag[0] > 0.05, 'the rover in the open')
  assert.equal(grip[9], 1, 'the rover under the roof')
  assert.equal(Math.fround(drag[9]), Math.fround(0.05))
  assert.ok(Math.hypot(race.data.body.vx[0], race.data.body.vz[0]) > 0, 'the wind pushes on planks')
  // A spoiler writes into the grips without weather.
  under.hold.fill(1.1)
  under.lay(0)
  assert.ok(Math.abs(grip[0] - 1.1) < 1e-6)
})

test('a forecast and a sign say what comes', () => {
  const track = course()
  for (let seed = 0; seed < 60; seed++)
    for (const kind of [undefined, 'rain', 'storm', 'fog']) {
      const w = weatherOf(track, { seed, kind })
      assert.equal(w.forecast.length, w.turns.length + 1)
      assert.ok(w.forecast.every(q => KINDS[q.kind] && q.name && q.lap >= 1 && q.lap <= 2))
      assert.ok(w.text.length > 2 && w.text.length < 70, w.text)
      for (const q of w.turns) {
        const sign = w.sign(q.t - 5)
        assert.ok(sign && sign.in <= 5.001)
        assert.match(sign.brief, /^in [45] s$/)
      }
    }
})

test('the map of a road is small and closed', () => {
  const track = course()
  const map = roadMap(track)
  assert.equal(map, roadMap(track))
  assert.equal(map.data.length, 600 * ACROSS * 4)
  assert.ok(map.line.every(d => Math.abs(d) <= 1.9))
  assert.ok(Math.abs(map.line[0] - map.line[599]) < 0.1)
  assert.equal(lengthOf(track, 2), 56)
})

test('a storm builds up: clouds, the front, rain, light, thunder, and it leaves', () => {
  const w = weatherOf(course(), { kind: 'storm', seed: 4, laps: 3 })
  const at = w.turns[0].t
  const see = t => structuredClone(moment(w, t, still(), 0))
  const before = see(at - 14)
  assert.deepEqual([before.rain, before.flash, before.thunder], [0, 0, 0])
  assert.ok(before.front.power > 0.05 && before.front.away > 60, 'one sees it come')
  const dark = see(at)
  assert.ok(dark.cover > 0.8 && dark.sun < 0.3 && dark.rain === 0)
  let most = 0
  for (let t = at; t < at + 20; t += 1 / 30) most = Math.max(most, see(t).flash)
  assert.ok(most > 0.5 && most <= 1, `flash ${most}`)
  assert.ok(see(at + 25).thunder >= 1)
  const end = w.turns[1]?.t ?? w.fronts[0].to
  const after = see(end + 45)
  assert.ok(after.rain === 0 && after.sun > 0.9 && after.fog.density < 1e-3)
})

test('no more than three flashes come in one second', () => {
  for (let seed = 1; seed < 60; seed++) {
    const { bolts } = weatherOf(course(), { kind: 'storm', seed, laps: 3 })
    for (let k = 1; k < bolts.length; k++) assert.ok(bolts[k].t - bolts[k - 1].t > 1.2)
  }
})

test('a dust storm brings a wall of dust and hides the sun', () => {
  const w = weatherOf(course({ region: 1, id: 13 }), { kind: 'dust', seed: 2, laps: 3 })
  const now = moment(w, w.turns[0].t - 10, still())
  assert.equal(now.front.kind, 'dust')
  assert.deepEqual(now.front.way, w.way)
  const full = moment(w, w.turns[0].t + 12, still())
  assert.ok(full.sun < 0.4 && full.fog.density > 0.05 && full.gale > 0.4)
  const { horizon } = ceilingOf(full)
  assert.ok(horizon[0] > horizon[2] * 1.8, 'the air is brown')
})

test('the road shader has every line that weather needs', () => {
  for (const quality of [0, 1, 2]) {
    const made = weathered(paving(quality))
    assert.match(made.pars, /uniform sampler2D skyMap/)
    for (const [, , instead] of ROAD) assert.ok(made.map.includes(instead.trim().slice(0, 40)))
  }
  assert.throws(() => weathered({ pars: '', map: 'float rain=0.;' }), /road shader changed/)
})

test('a roof keeps the rain out, for the eyes and for the ears', () => {
  const roofs = roofsOf(course())
  assert.equal(roofs.length, 4)
  assert.ok(roofs.every(r => r.line.length === 4 && r.width === 1.9))
  const now = { ...still(), rain: 1, gale: 0.5 }
  const out = loudness(now)
  const under = loudness({ ...now, inside: true })
  assert.ok(under.rain < out.rain * 0.4 && under.lid === 0 && under.bright < out.bright)
  assert.deepEqual(loudness(still()).rain, 0)
})

test('a stormy sky brings its storm, the same for everybody', () => {
  const timed = seed => weatherOf(course(), { mode: 'trial', sky: 'storm', seed, laps: 1 })
  const a = timed(1)
  const b = timed(77)
  assert.equal(a.main, 'storm')
  assert.ok(a.bolts.length > 2 && a.bolts.length < 60 && a.bolts[0].t > 0)
  assert.deepEqual(a.levels(5), a.levels(50))
  assert.ok(a.levels(5)[0] > 0.8)
  assert.deepEqual([...a.wind(12.3)], [...b.wind(12.3)])
  assert.equal(a.grip(30, 0.4, 20, 0), b.grip(30, 0.4, 44, 0))
  assert.equal(weatherOf(course(), { mode: 'trial', sky: 'mist' }).main, 'fog')
  assert.equal(weatherOf(course(), { mode: 'trial', sky: 'gold' }).main, 'clear')
})

/** The hooks of the pack that the weather wraps, without a page. */
function page(saved = {}) {
  class V {
    set(...values) {
      this.values = values
      return this
    }
  }
  const nothing = () => {}
  const pack = { profile: saved, wrap: (sim, track, plan) => ({ sim, plan }) }
  for (const name of ['prints', 'paving', 'spray', 'mount', 'unmount', 'effects', 'resetStage'])
    pack[name] = nothing
  pack.hud = pack.save = nothing
  const host = { T: { V2: V, V3: V, V4: V }, circuit: id => course({ id }), race: () => null }
  weather(host, pack)
  return pack
}

test('the forecast in the menu is the weather of the race that starts then', () => {
  const pack = page()
  for (let k = 0; k < 6; k++) {
    const told = pack.weather.next(3, 'quick', 3)
    const plan = { mode: 'quick', laps: 3 }
    // The rivals ask first, for their tires. The race takes the same weather.
    const early = pack.weather.of(plan, course())
    assert.equal(pack.wrap({}, course(), plan, true, 1, 5, 3).plan.weather, early)
    assert.equal(early.text, told.text)
    assert.deepEqual(early.fronts, told.fronts)
    const again = pack.wrap({}, course(), plan, false, 1, 5, 3).plan.weather
    assert.equal(again, early, 'the replay')
    assert.notEqual(pack.weather.next(3, 'quick', 3).seed, told.seed, 'the next race')
  }
})

test('timed laps have fixed weather, a plan may bring its own or none', () => {
  const pack = page({ weather: 41 })
  const run = plan => pack.wrap({}, course(), plan, true, 1, 9, 2).plan.weather
  const trial = pack.weather.trial(course())
  assert.deepEqual(run({ mode: 'daily' }).fronts, trial.fronts)
  assert.equal(run({ mode: 'daily', sky: 'storm' }).main, 'storm')
  assert.equal(pack.weather.trial(course(), 'storm').main, 'storm')
  assert.equal(run({ mode: 'quick', weather: { kind: 'snow', seed: 4 } }).seed, 4)
  assert.equal(run({ mode: 'online', weather: null }), null)
  assert.equal(pack.profile.weather, 41, 'none of them used up the next weather')
})

test('rain makes mud hardly worse, so that nobody gets stuck on a climb', () => {
  const { grip, drag, more } = feel(4, RAIN, { wet: 1, pool: 1, snow: 1, sand: 1 })
  assert.ok(grip >= RAIN[4] * 0.95 && drag <= 1.06 && more === 0)
})
