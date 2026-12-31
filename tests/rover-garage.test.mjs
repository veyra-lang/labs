// The garage of Rover Rally: saves, prices, parts that do what the screen says,
// and a pennant that swings the same at any frame rate.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import * as U from '../web/rover-pack/upgrades.mjs'
import * as shop from '../web/rover-pack/shop.mjs'
import { FIGURES, bar, figures } from '../web/rover-pack/figures.mjs'
import { GAINS } from '../web/rover-pack/gains.mjs'
import { rivals, steps, suited } from '../web/rover-pack/rivals.mjs'
import { wounds } from '../web/rover-pack/repair.mjs'
import { rover } from '../web/rover-pack/sim/rover.mjs'
import { JET } from '../web/rover-pack/jet.mjs'
import { PROBES, truth, yard } from '../web/rover-pack/dyno.mjs'
import { swing, whip } from '../web/rover-pack/whip.mjs'
import { tuned } from '../web/rover-pack/race.mjs'

const site = process.env.VEYRA_SITE
const here = site && fs.existsSync(path.join(site, 'rover/rally.wasm'))
const every = [
  ...U.TIRES.slice(1).map(t => 'tires:' + t.id),
  ...U.ENGINES.flatMap(e => shop.shelf(e.id)).filter(k => k !== 'engine:electric:0'),
  ...U.LINES.flatMap(l => shop.shelf(l.id).slice(1)),
]

// ---- saves ----
test('an old player keeps everything, on the first rover', () => {
  const kit = { tires: 2, motor: 1, battery: 2, wing: true, guard: true, gear: 0.93, springs: 0.1 }
  const owns = ['tires:1', 'tires:2', 'motor:1', 'battery:1', 'battery:2', 'wing:1', 'guard:1']
  const g = shop.adopt(kit, owns, true)
  assert.deepEqual(g.tires, ['road', 'mud', 'studs'])
  assert.equal(g.build.tire, 'studs', 'the tires that were on stay on')
  assert.equal(g.engines.electric, 3)
  assert.equal(g.build.stage, 3)
  assert.equal(g.lines.wing, 2)
  assert.equal(g.build.kit, 2)
  assert.equal(g.lines.turbine, 1, 'everybody had a turbo, so they keep a turbine')
  // The sliders are gone: two tuned saves give the same rover.
  assert.deepEqual(shop.adopt({ ...kit, gear: 0, springs: 1, bias: 0 }, owns, true), g)
  const spec = U.spec(g.build)
  assert.equal(spec.bias, 0.5)
  // What they own is worth at least what they paid in the first garage.
  const paid = { 'tires:1': 240, 'tires:2': 480, 'motor:1': 400, 'battery:1': 200, 'wing:1': 180 }
  const worth = every
    .filter(k => shop.has(g, k))
    .reduce((sum, k) => sum + shop.item(shop.empty(), k).full, 0)
  assert.ok(worth > Object.values(paid).reduce((a, b) => a + b, 0), String(worth))
})

test('a new player starts with nothing on the rover', () => {
  const g = shop.adopt({}, [], false)
  assert.deepEqual(g, shop.empty())
  assert.equal(shop.count(g), 0)
  assert.equal(U.spec(g.build).turbo.on, false)
  assert.equal(shop.next(g).key, 'turbine:1')
})

test('every rover has its own garage', () => {
  const all = shop.rovers(null, 'courier', shop.adopt({}, ['tires:1'], true))
  assert.equal(all.kind, 'courier')
  assert.ok(shop.has(all.fleet.courier, 'tires:mud'))
  all.fleet.barrow = shop.empty()
  all.kind = 'barrow'
  assert.ok(!shop.has(all.fleet.barrow, 'tires:mud'), 'nothing is carried over')
  const again = shop.rovers(JSON.parse(JSON.stringify(all)), 'courier')
  assert.deepEqual(again, all, 'it survives a save')
  // A part that another rover has costs half, everything else its price.
  const half = key => shop.known(all, key)
  const mud = shop.item(all.fleet.barrow, 'tires:mud', half)
  assert.ok(mud.half)
  assert.ok(Math.abs(mud.price * 2 - mud.full) <= 5)
  assert.equal(shop.item(all.fleet.barrow, 'tires:studs', half).half, false)
})

test('a broken save becomes a clean garage', () => {
  const junk = [
    null,
    7,
    'x',
    [],
    {
      tires: 'mud',
      engines: 3,
      lines: { turbine: 99, wing: -1, nope: 4 },
      build: { tire: '__proto__', turbine: 5 },
    },
    { build: { tire: 'spikes', engine: 'v8', stage: 3, turbine: 5 } },
  ]
  for (const raw of junk) {
    const g = shop.open(raw)
    assert.deepEqual(shop.open(JSON.parse(JSON.stringify(g))), g)
    assert.ok(shop.has(g, 'tires:' + g.build.tire))
    assert.ok(g.engines[g.build.engine] >= g.build.stage)
    for (const l of U.LINES) assert.ok(g.build[l.id] <= (g.lines[l.id] ?? 0), l.id)
  }
  assert.equal(shop.open(junk[5]).build.turbine, 0, 'nobody wears what they do not own')
  for (const raw of [null, {}, { fleet: 5 }, { fleet: { 'a b': {} }, kind: 'zzz' }])
    assert.equal(shop.rovers(raw, 'courier').kind, 'courier')
})

// ---- the shop ----
test('buying takes the price once and puts the part on', () => {
  const g = shop.empty()
  assert.equal(shop.offer(g, 'turbine:1', 60).act, 'short')
  assert.equal(shop.offer(g, 'turbine:1', 60).short, 60)
  assert.equal(shop.buy(g, 'turbine:1', 60), 0)
  assert.equal(shop.offer(g, 'tank:1', 9999).act, 'first')
  assert.equal(shop.offer(g, 'turbine:3', 9999).act, 'first')
  assert.equal(shop.buy(g, 'turbine:1', 130), 120)
  assert.equal(g.build.turbine, 1)
  assert.equal(shop.offer(g, 'turbine:1', 9999).act, 'worn')
  assert.equal(shop.buy(g, 'turbine:1', 9999), 0)
  assert.ok(shop.equip(g, 'turbine:0'), 'a part can come off')
  assert.equal(g.build.turbine, 0)
  assert.equal(shop.offer(g, 'turbine:1', 0).act, 'equip')
})

test('a turbine that comes off takes tank and intake along, and brings them back', () => {
  const g = shop.empty()
  g.lines = { turbine: 3, tank: 2, intake: 1 }
  for (const key of ['turbine:3', 'tank:2', 'intake:1']) shop.equip(g, key)
  shop.equip(g, 'turbine:0')
  assert.deepEqual([g.build.turbine, g.build.tank, g.build.intake], [0, 0, 0])
  shop.equip(g, 'turbine:2')
  assert.deepEqual([g.build.turbine, g.build.tank, g.build.intake], [2, 2, 1])
  // Another step of the turbine leaves the rest as the player wears it.
  shop.equip(g, 'tank:0')
  shop.equip(g, 'turbine:3')
  assert.equal(g.build.tank, 0)
  // A tank goes on with the best turbine of the garage, not with the first one.
  shop.equip(g, 'turbine:0')
  shop.equip(g, 'tank:1')
  assert.deepEqual([g.build.turbine, g.build.tank], [3, 1])
})

test('everything weighs something, only a light frame or shell saves weight', () => {
  for (const l of U.LINES) {
    if (l.group === 'tires') continue
    const list = [0, ...l.steps.map(s => s.fx.mass ?? 0)]
    for (let k = 1; k < list.length; k++)
      assert.equal(
        Math.sign(list[k] - list[k - 1]),
        ['frame', 'shell'].includes(l.id) ? -1 : 1,
        `${l.id} ${k}`,
      )
  }
  const [bare, all] = [U.spec(U.plain()).mass, U.spec(U.full()).mass]
  const heavy = U.spec({ ...U.full(), frame: 0 }).mass
  assert.ok(all > bare + 3, 'a rover with everything is heavy')
  assert.ok(heavy > all + 5, 'and a light frame is worth its price')
})

test('the words of the shop are true on every kind of rover', () => {
  const said = [
    ...U.TIRES,
    ...U.ENGINES,
    ...U.ENGINES.flatMap(e => e.steps),
    ...U.LINES.filter(l => l.group !== 'tires'),
    ...U.LINES.filter(l => l.group !== 'tires').flatMap(l => l.steps),
  ].map(x => x.name + ': ' + x.text)
  // Some have four wheels, one has belts.
  for (const s of said) assert.doesNotMatch(s, /\b(six|four) wheels|three wheels/i)
  const g = shop.empty()
  for (const key of shop.shelf('tires')) {
    const it = shop.item(g, key)
    assert.equal(shop.spoken(it), it)
    const pads = shop.spoken(it, true)
    assert.doesNotMatch(pads.name + pads.text, /tire|tracks/i, key)
    assert.equal(pads.price, it.price)
  }
})

test('everything can be bought, step by step', () => {
  const g = shop.empty()
  let sum = 0
  for (let k = 0; k < 200; k++) {
    const it = shop.next(g)
    if (!it) break
    const cost = shop.buy(g, it.key, 1e9)
    assert.equal(cost, it.price, it.key)
    sum += cost
  }
  assert.equal(shop.next(g), null)
  assert.ok(shop.complete(g))
  assert.equal(shop.count(g), every.length)
  assert.ok(sum > 15000 && sum < 40000, `the whole shop costs ${sum}`)
})

test('prices follow the measured gain', () => {
  // A race brings about 85 credits. The first turbine comes after one or two.
  assert.equal(shop.item(shop.empty(), 'turbine:1').price, 120)
  for (const list of [
    ...U.LINES.map(l => [l.id, l.steps]),
    ...U.ENGINES.map(e => [e.id, e.steps.slice(1)]),
  ]) {
    const [id, steps] = list
    for (let k = 1; k < steps.length; k++)
      assert.ok(steps[k].price > steps[k - 1].price, `${id} ${k + 1} costs more than ${k}`)
  }
  // Credits for a thousandth of a second, at each level: nothing far off the others.
  for (let level = 0; level < 4; level++) {
    const rates = [
      ...U.LINES.filter(l => !l.steps[0].cost).map(l => l.steps[level]),
      ...U.ENGINES.map(e => e.steps[level + 1]),
    ]
      .filter(s => s && s !== U.line('turbine').steps[0])
      .map(s => s.price / s.gain)
      .sort((a, b) => a - b)
    const middle = rates[rates.length >> 1]
    assert.ok(rates.at(-1) < middle * 2.2, `level ${level + 1}: ${rates.map(r => r.toFixed(1))}`)
    assert.ok(rates[0] > middle * 0.45, `level ${level + 1}: ${rates.map(r => r.toFixed(1))}`)
  }
})

// ---- parts do something ----
test('every part helps somewhere, and none is best everywhere', () => {
  for (const [id, list] of Object.entries(GAINS.steps))
    for (const [k, g] of list.entries()) assert.ok(g > 5, `${id} ${k + 1} saves ${g} ms`)
  for (const t of U.TIRES.slice(1)) assert.ok(GAINS.homes[t.id] > 100, t.id)
  const best = U.ROADS.map(
    (_, k) => U.TIRES.toSorted((a, b) => GAINS.paces[b.id][k] - GAINS.paces[a.id][k])[0].id,
  )
  assert.ok(new Set(best).size >= 5, 'different roads want different tires: ' + best)
  for (const t of U.TIRES) {
    const lost = U.ROADS.filter((_, k) =>
      U.TIRES.some(o => GAINS.paces[o.id][k] > GAINS.paces[t.id][k] + 1),
    )
    assert.ok(lost.length > 1, `${t.id} is not the answer to everything`)
  }
})

test('a step changes at least one bar, and the part it is about gets better', () => {
  const b = { ...U.plain(), turbine: 1 }
  for (const l of U.LINES) {
    let before = { ...b, [l.id]: l.id === 'turbine' ? 0 : 0 }
    for (const s of l.steps) {
      const after = { ...before, [l.id]: s.level }
      const x = figures(before)
      const y = figures(after)
      const change = Object.keys(FIGURES).map(k => bar(k, x[k], y[k]).change)
      assert.ok(change.includes(1), `${l.id} ${s.level} makes a bar better`)
      before = after
    }
  }
})

test('builds are safe data', () => {
  for (const raw of [null, 5, 'x', { tire: 'nope', turbine: 1e9, wing: -3, stage: '2' }]) {
    const t = U.tidy(raw)
    assert.deepEqual(U.tidy(t), t)
  }
  const b = { ...U.full('spikes', 'v8') }
  assert.deepEqual(U.decode(U.code(b)), U.tidy(b))
  assert.equal(U.tidy({ tank: 3 }).tank, 0, 'no tank without a turbine')
})

test('the server of today gets a part it knows', () => {
  for (const key of every) {
    const g = shop.empty()
    for (const l of U.LINES) g.lines[l.id] = 1
    const { build } = shop.item(g, key)
    const old = shop.nearest(build)
    assert.ok(
      [0, 1, 2, 3].includes(old.tires) &&
        [0, 1, 2].includes(old.motor) &&
        [0, 1, 2].includes(old.battery),
      key,
    )
    assert.ok(
      old.gear >= 0 &&
        old.gear <= 1 &&
        typeof old.wing === 'boolean' &&
        typeof old.guard === 'boolean',
      key,
    )
  }
  assert.deepEqual(shop.nearest(U.plain()).tires, 0)
  assert.equal(shop.nearest({ ...U.plain(), tire: 'spikes' }).tires, 2)
})

// ---- rivals ----
test('bots grow with the garage of the player and choose their tires', () => {
  const field = rivals(5, 1, 42, U.plain())
  assert.deepEqual(rivals(5, 1, 42, U.plain()), field, 'the same numbers give the same field')
  assert.ok(
    field.every(b => steps(b) <= 4),
    'nobody is rich against a new player',
  )
  const strong = rivals(5, 2, 42, U.full())
  const mean = list => list.reduce((a, b) => a + steps(b), 0) / list.length
  assert.ok(mean(strong) > mean(field) + 12)
  assert.ok(new Set(strong.map(b => b.engine)).size > 1)
  const ice = { nodes: Array.from({ length: 40 }, () => ({ surface: 6 })) }
  assert.ok(['spikes', 'studs'].includes(suited(ice)[0]), suited(ice)[0])
  assert.equal(suited({ nodes: [{ surface: 0 }] })[0], 'slick')
})

// ---- repair ----
test('a repair always costs less than the last place brings', () => {
  assert.deepEqual(wounds(null), { list: [], credits: 0 })
  assert.deepEqual(wounds({ hits: [], lost: [], bent: [0, 0, 0, 0] }).credits, 0)
  const scratch = wounds({ hits: [[20, 30, 5, 90, 12, 1]] })
  const wreck = wounds({
    hits: Array.from({ length: 24 }, () => [0, 30, -39, 0, 100, 0]),
    lost: ['lid', 'pennant', 'lidar', 'plate', 'bumper', 'wing-1', 'turbine-2'],
    bent: [100, 100, 100, 100],
  })
  assert.ok(scratch.credits > 0 && scratch.credits < wreck.credits)
  assert.ok(wreck.credits <= 20, 'the last place in a race brings 25')
  assert.ok(wreck.list.every(x => x.name && x.text))
  assert.equal(new Set(wreck.list.map(x => x.id)).size, wreck.list.length)
  // What slows the rover stands first.
  const order = wounds({ hits: [], lost: ['pennant', 'lid'], bent: [60, 0, 0, 0] }).list
  assert.deepEqual(
    order.map(x => x.id),
    ['lid', 'toe0', 'pennant'],
  )
})

test('the button "Not enough" names what a race really pays', { skip: !here }, () => {
  assert.equal(shop.payday({}), 'The next podium pays 105')
  assert.equal(shop.payday({ 0: 3, 1: 1 }), 'The next podium pays 105')
  assert.match(shop.payday(Object.fromEntries(Array.from({ length: 50 }, (_, k) => [k, 1]))), /65/)
  // The rule stands in the game itself. A podium: s = 2 stars, a = 0 before.
  const page = fs.readFileSync(path.join(site, 'rover/index.html'), 'utf8')
  assert.ok(page.includes('25+10*s+Math.max(0,s-a)*30'))
  assert.match(page, /\.place===1\?65:30/)
})

// ---- the pennant ----
/** A drive with everything that moves a pennant: start, bends, a bump, brakes. */
const drive = t => {
  const v = t < 2 ? 4 * t : t < 6 ? 8 : Math.max(0, 8 - 9 * (t - 6))
  const s =
    t < 2
      ? 2 * t * t
      : t < 6
        ? 8 + 8 * (t - 2)
        : 40 + (v === 0 ? 64 / 18 : 8 * (t - 6) - 4.5 * (t - 6) ** 2)
  const yaw = 0.7 * Math.sin(t * 1.7)
  return {
    x: s * 0.6,
    y: 0.05 * Math.exp(-((t - 4) ** 2) * 60),
    z: -s * 0.8,
    yaw,
    pitch: 0.05 * Math.sin(t * 9),
    roll: 0.06 * Math.sin(t * 6),
  }
}
const ride = (rate, seconds = 9) => {
  const w = whip()
  const path = []
  for (let k = 0; k <= seconds * rate; k++) {
    w.step(drive(k / rate), k ? 1 / rate : 0)
    path.push({ ...w.mast[4], twist: w.twist })
  }
  return { w, path }
}

test('the pennant looks the same at 30, 60 and 144 pictures a second', () => {
  const [a, b, c] = [30, 60, 144].map(r => ride(r).path)
  let worst = 0
  for (let k = 30; k <= 270; k++) {
    const p = c[Math.round((k * 144) / 30)]
    for (const q of [a[k], b[k * 2]]) worst = Math.max(worst, Math.hypot(p.x - q.x, p.z - q.z))
  }
  const most = Math.max(...c.map(p => Math.hypot(p.x, p.z)))
  assert.ok(most > 0.08, `it moves: ${most.toFixed(3)}`)
  assert.ok(worst < most * 0.45, `${worst.toFixed(3)} of ${most.toFixed(3)}`)
})

test('the pennant never stretches, never flies away and comes to rest', () => {
  for (const rate of [20, 30, 60, 144, 240]) {
    const w = whip()
    for (let k = 0; k < rate * 14; k++) {
      const t = k / rate
      // Shake it as hard as nobody can drive.
      const wild =
        t < 8
          ? {
              x: Math.sin(t * 13) * 0.9,
              z: Math.cos(t * 11),
              yaw: Math.sin(t * 9) * 3,
              pitch: Math.sin(t * 7),
              roll: Math.sin(t * 8),
            }
          : {}
      const live = w.step(wild, k ? 1 / rate : 0)
      let long = 0
      for (let j = 1; j < 5; j++) {
        const [p, q] = [w.mast[j - 1], w.mast[j]]
        long += Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z)
        assert.ok(Number.isFinite(q.x + q.y + q.z + w.twist))
      }
      assert.ok(Math.abs(long - 0.62) < 0.1, `length ${long.toFixed(3)} at ${rate}`)
      assert.ok(Math.hypot(w.mast[4].x, w.mast[4].z) < 0.4)
      if (k === rate * 14 - 1) assert.equal(live, false, 'it sleeps at the end')
    }
  }
})

test('the pennant lags behind the turn of the rover, swings past and settles', () => {
  const w = whip()
  const seen = []
  for (let k = 0; k < 60 * 5; k++) {
    const t = k / 60
    w.step({ yaw: Math.min(1, Math.max(0, t - 0.2) * 2) }, k ? 1 / 60 : 0)
    seen.push(w.twist)
  }
  assert.ok(Math.min(...seen) < -0.08, 'it stays behind')
  assert.ok(Math.max(...seen) > 0.05, 'it swings past')
  assert.ok(Math.abs(seen.at(-1)) < 0.01, 'and settles')
  // A jump to another place is no knock.
  const j = whip()
  j.step({ x: 0 }, 0)
  j.step({ x: 0 }, 1 / 60)
  j.step({ x: 500, yaw: 3 }, 1 / 60)
  j.step({ x: 500, yaw: 3 }, 1 / 60)
  assert.ok(Math.hypot(j.mast[4].x, j.mast[4].z) < 1e-6)
})

test('one swing is exact at any step', () => {
  const how = { pull: 10, damp: 0.1 }
  let a = [0.2, 1]
  for (let k = 0; k < 100; k++) a = swing(...a, 3, how, 0.01)
  const b = swing(0.2, 1, 3, how, 1)
  assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-9)
})

// ---- the simulation of the game, if there is a copy of the site ----
const own = new URL('../web/rover-pack/files/rover.wasm', import.meta.url)
const binary = new WebAssembly.Module(fs.readFileSync(own))
// Did the simulation change? Then this command writes the numbers again:
//   node web/rover-pack/measure.mjs
test('the numbers on the screen are true in the simulation', () => {
  const sim = (track, options) => rover(binary, track, options)
  for (const b of [
    ...PROBES,
    { ...U.plain(), wing: 4 },
    { ...U.plain(), tire: 'slick', stage: 3 },
  ]) {
    const real = truth(sim, b)
    const shown = figures(b)
    for (const [key, most] of [
      ['top', 0.8],
      ['start', 0.12],
      ['climb', 0.35],
    ])
      assert.ok(
        Math.abs(real[key] - shown[key]) < most,
        `${U.code(b)}: ${key} is ${real[key].toFixed(2)}, the bar says ${shown[key].toFixed(2)}`,
      )
  }
})

test('the turbo burns as long and as fast as the screen says', () => {
  const road = yard(0, { straight: 120, radius: 10, rough: 0 })
  const burn = build => {
    const race = rover(binary, road, { players: [{}], laps: 9, skill: 2, seed: 7 })
    const all = tuned(race, road, { skill: 2, specs: U.outfit(race, [build]) })
    const [car] = race.cars
    let ticks = 0
    let top = 0
    while (race.tick < 1200) {
      const turbo = ticks > 0 || car.speed > 9
      all.step([{ steer: 0, throttle: 1, brake: 0, turbo, recover: false }])
      top = Math.max(top, car.speed * 3.6)
      if (all.burning(0)) ticks++
      else if (ticks) break
    }
    return { top, seconds: ticks / 120 }
  }
  for (const b of [{ turbine: 2 }, { turbine: 5, tank: 4 }].map(b => ({ ...U.plain(), ...b }))) {
    const real = burn(b)
    const shown = figures(b)
    const first = (JET.kick * JET.fade) / 240
    // Half a tank at the start, so half of the time on the screen.
    assert.ok(Math.abs((real.seconds + first) * 2 - first - shown.burn) < 0.1, `${real.seconds}`)
    assert.ok(real.top > figures(U.plain()).top + 5 && real.top < shown.peak + 1.5, `${real.top}`)
  }
  // No turbine, no turbo.
  assert.equal(burn(U.plain()).seconds, 0)
  assert.equal(figures(U.plain()).burn, 0)
})

test('a race with builds repeats exactly', { skip: !here }, async () => {
  const { lab } = await import('../web/rover-pack/lab.mjs')
  const { circuit } = lab(site)
  const track = circuit(8)
  const run = cut => {
    const race = rover(binary, track, { players: [{}, {}, {}], laps: 1, skill: 2, seed: 7 })
    const builds = [U.full('mud', 'v8'), { ...U.plain(), turbine: 2, wing: 3 }, U.plain()]
    const all = tuned(race, track, { skill: 2, specs: U.outfit(race, builds) })
    let kept = null
    for (let k = 0; k < 900; k++) {
      if (k === cut) kept = all.save()
      all.step([null, null, null])
    }
    if (kept) {
      all.load(kept)
      for (let k = cut; k < 900; k++) all.step([null, null, null])
    }
    return all.cars.map(c => [c.x, c.z, c.speed, c.charge].join())
  }
  assert.deepEqual(run(-1), run(400))
})
