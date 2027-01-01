import assert from 'node:assert/strict'
import test from 'node:test'
import { RULES, loadout, trial } from '../web/rover-pack/arena.mjs'
import { ms, splitsOf, watch } from '../web/rover-pack/attack.mjs'
import { soloRivals } from '../web/rover-pack/bot-field.mjs'
import { CLOSING, daily, dayKit, LOANERS, RACES } from '../web/rover-pack/calendar.mjs'
import {
  addVehicle,
  collection,
  completed,
  discount,
  GARAGE_SIZE,
  ROVER_PRICE,
} from '../web/rover-pack/collection.mjs'
import { COURSE_COUNT, regionOf } from '../web/rover-pack/course/catalog.mjs'
import { pilots } from '../web/rover-pack/course/pilot.mjs'
import { remember } from '../web/rover-pack/pay-history.mjs'
import { blank, earnings, settle } from '../web/rover-pack/driver.mjs'
import { moment } from '../web/rover-pack/drama.mjs'
import { KINDS } from '../web/rover-pack/kinds.mjs'
import { MODULES, unlockModules } from '../web/rover-pack/modules.mjs'
import { moves } from '../web/rover-pack/moves.mjs'
import {
  appearance,
  career,
  changes,
  copy,
  installCareer,
  readCareer,
  reconcile,
} from '../web/rover-pack/progress/model.mjs'
import { raceProof } from '../web/rover-pack/progress/proof.mjs'
import { wounds } from '../web/rover-pack/repair.mjs'
import { weather } from '../web/rover-pack/rules.mjs'
import { buy, nearest, offer, shelf } from '../web/rover-pack/shop.mjs'
import { ENGINES, LINES } from '../web/rover-pack/upgrades.mjs'
import {
  BOT,
  HZ,
  LIMIT,
  REST,
  fromText,
  pack,
  putDrive,
  takeDrive,
  unpack,
} from '../web/rover-pack/wire.mjs'
import { tidy as marks } from '../web/rover-pack/wreck.mjs'
import { customize, purchase, settleRace } from '../web/rover-server/progress/career.mjs'
import { checkCareer, describe, driveCareer } from '../web/rover-server/progress/replay.mjs'
import { world } from '../web/rover-server/racer.mjs'
import { store } from '../web/rover-server/store.mjs'

const game = world()
const TODAY = 20819 // Grey Melt, the last two-lap event before normalized tuning
const facts = state => ({
  circuits: COURSE_COUNT,
  kinds: KINDS.length,
  region: regionOf,
  full: completed(state.garage),
})
const stateOf = (kind = 'courier', credits = 60) => {
  const all = collection()
  addVehicle(all, kind)
  return readCareer(career({ credits }, blank(), all))
}
const sample = marks({ hits: [[1, 10, -30, 0, 55, 0]], lost: ['lid'], bent: [25, 0, 42, 10] })
const wear = n => ({
  lid: 1,
  wheels: Array.from({ length: n }, () => ({
    mud: 0.6,
    snow: 0,
    wet: 1,
    archMud: 0.5,
    archSnow: 0,
  })),
})
const current = state => state.garage.fleet[state.garage.current]
const action = (state, key, id = state.garage.current) =>
  purchase(state, { type: 'part', id, key }, TODAY)
const controlsFor = (state, op, today = op.day ?? TODAY, ghost) => ({
  run: describe(state, op, today, ghost),
  bytes: fromText(op.data),
  time: op.time,
})

// Drive a separate local race. Only the starting configuration and inputs
// cross into the verifier. Even the place and the picked coins are observed
// again: they are never injected into the worker request.
function drive(
  state,
  {
    track = 0,
    mode = 'bots',
    count = 2,
    laps = 1,
    skill = 1,
    seed = 5917,
    weatherSeed = 441013,
    sky = null,
    rule = null,
    day = TODAY,
    delay = 0,
    chase,
  } = {},
) {
  const g = current(state)
  const own = loadout({
    ...nearest(g.build),
    skin: g.skin,
    kind: g.kind,
    build: g.build,
    damage: g.damage,
  })
  const event = mode === 'daily' ? daily(day, COURSE_COUNT) : null
  if (event) {
    ;({ track, laps, rule, sky } = event)
    count = RACES[rule]?.field ?? 1
    if (count > 1) {
      seed = day
      skill = 1.2
    }
  } else if (mode === 'trial') count = 1
  if (count === 1) {
    seed = 7
    skill = 2
  }
  const road = game.track(event ?? { track })
  const dailyRide = event && count === 1 ? dayKit(event, own, road) : null
  const show = event?.loaner >= 0 ? dayKit(event, own, road) : copy(own)
  if (rule === 'endless' && !show.build.turbine) show.build.turbine = 1
  const desc = trial({
    mode,
    track,
    day: event?.day,
    laps,
    seed,
    skill,
    rule,
    sky,
    loadout: dailyRide || show,
  })
  if (mode === 'bots') {
    desc.weatherSeed = weatherSeed
    desc.players.push(...soloRivals(count - 1, skill, seed, show, road, weather(road, desc)))
  } else if (count > 1) desc.players = game.grid({ track, own: show, seed, skill, count })
  const sim = game.race(desc)
  const motion = moves()
  sim.hear(motion.hear)
  const hero = sim.cars[0],
    inputs = new Uint32Array(LIMIT)
  const pilot = pilots(road, sim, { skill: 2 })
  const list = sim.cars.map(() => null)
  const history = Array.from({ length: 365 }, () => new Float64Array(count))
  const sector = watch(splitsOf(road, laps))
  let last
  function step() {
    sim.step(list)
    sim.harm?.events()
    sim.harm?.struck()
  }
  while (!hero.finished && !hero.out && sim.tick < LIMIT) {
    const frame = history[sim.tick % history.length]
    for (let i = 0; i < count; i++) frame[i] = sim.cars[i].progress
    inputs[sim.tick] = sim.tick < delay ? REST : pack(pilot(0))
    list[0] = unpack(inputs[sim.tick])
    step()
    sector.step(hero.progress, sim.tick)
    motion.step(sim)
    if (hero.lap === laps - 1) last ??= hero.place
  }
  assert.ok(hero.finished || hero.out)
  const ticks = sim.tick
  history[ticks % history.length].set(sim.cars.map(car => car.progress))
  const progressAt = t => history[t % history.length]
  const run = {
    mode,
    kind: show.kind,
    track,
    place: hero.place,
    field: count,
    players: 0,
    laps,
    finished: hero.finished || 0,
    out: sim.survival?.lapOf(0) || 0,
    metres: hero.progress,
    bestLap: hero.bestLap,
    count: { ...motion.count, cell: sim.creditsOf(0) },
    nuts: sim.found(),
    comeback: laps > 1 && count > 3 && last === count,
    margin: 0,
    close: null,
  }
  if (hero.finished) {
    list[0] = unpack(pack({ brake: 1 }))
    const end = Math.min(LIMIT, ticks + (count === 1 ? 52 : 190))
    while (sim.tick < end && !sim.over) {
      inputs[sim.tick] = pack(list[0])
      step()
    }
  }
  const results = sim.cars
    .map((c, index) => ({
      index,
      finished: c.finished,
      place: c.place,
      out: sim.survival?.lapOf(index) || 0,
    }))
    .sort((a, b) => a.place - b.place)
  const race = {
    mode,
    track: road,
    results,
    me: 0,
    laps,
    seed,
    skill,
    local: { actual: sim, inputs },
    players: desc.players.map((p, i) => ({ loadout: i ? p : show })),
    replay: { shown: sim.tick, progressAt },
    chase,
    plan: { course: { day }, rule, weather: { seed: weatherSeed }, sky, dailyRide },
  }
  run.close = moment(race)
  if (run.place === 1 && results[1]?.finished) run.margin = results[1].finished - run.finished
  if (event) run.day = day
  const op = raceProof(race, state.garage.current)
  assert.equal(op.type, 'finish')
  const input = controlsFor(state, op)
  assert.ok(input.run)
  return { race, op, run, input, ticks, sectors: sector.times }
}

function verify(state, page, receipt, { day = page.op.day ?? TODAY, medal } = {}) {
  assert.ok(receipt?.ticks > 0)
  assert.equal(receipt.proof.length, 32)
  const remote = receipt.run
  const run = page.run
  for (const k of Object.keys(run)) assert.deepEqual(remote[k], run[k], k)
  if (medal !== undefined) assert.equal(remote.medal, medal)
  assert.equal(remote.vehicle, state.garage.current)
  const driver = copy(state)
  const s = driver.book
  const fromGame = { ...run, medal, skill: page.race.skill }
  if (run.mode === 'bots')
    s.rivals = Math.max(
      0,
      Math.min(2, s.rivals + (run.place === 1 ? 0.25 : run.place <= 3 ? 0.05 : -0.2)),
    )
  const world = facts(driver)
  const reward = settle(s, fromGame, world, day)
  const payout = earnings(s, fromGame, world, reward)
  const unlocks = unlockModules(s, COURSE_COUNT)
  const expected = payout.reduce((total, item) => total + item.credits, 0)
  remember(s, fromGame, payout, reward, driver.credits + expected, unlocks)
  assert.deepEqual(settleRace(state, remote, day), { ok: true, earned: expected })
  assert.equal(state.credits, driver.credits + expected)
  assert.deepEqual(state.book, s)
  if (run.mode === 'bots')
    assert.deepEqual(current(state).damage ?? null, page.race.local.actual.harm.data(0))
  return expected
}

test('local proof survives repeated delivery but one set of controls pays only once', async () => {
  const state = stateOf()
  const page = drive(state, { mode: 'trial' })
  const { race, op, input } = page
  const expected = copy(op)
  const forged = {
    ...op,
    amount: 3e6,
    medal: 'author',
    place: 1,
    xp: 999999,
    weatherSeed: 91,
    count: { cell: 123456 },
    time: op.time,
    loadout: { kind: 'pebble' },
    chase: { id: 'friend', time: 999 },
  }
  assert.deepEqual(controlsFor(state, forged).run, input.run)
  for (const patch of [
    { watch: true },
    { net: {} },
    { mode: 'online' },
    { mode: 'test' },
    { results: [] },
    { track: { id: COURSE_COUNT } },
    { results: [{ index: 0, helped: true, finished: 10 }] },
    { results: [{ index: 0, finished: 0, out: 0 }] },
  ])
    assert.equal(raceProof({ ...race, ...patch }, 'courier'), null)
  race.local.inputs.fill(0)
  race.players[0].loadout.build.stage = 3
  assert.deepEqual(op, expected, 'the receipt cannot change after a quick restart')
  let paused = 0
  const result = await checkCareer(game, input, async () => {
    paused++
  })
  assert.ok(result)
  assert.equal(result.run.chase, null)
  const original = copy(state)
  const earned = verify(state, page, result, { medal: 'bronze' })
  assert.equal(earned, 41)
  assert.equal(state.book.history[0].credits, earned)
  assert.equal(state.pace[0], page.run.finished)
  assert.equal(state.book.laps[0], ms(page.run.finished))
  assert.equal(state.sections[0].splits.length, page.sectors.length)
  const controls = takeDrive(input.bytes)
  const cut = { ...input, bytes: putDrive(controls.subarray(0, result.ticks)) }
  const duplicate = await checkCareer(game, cut)
  assert.deepEqual(
    duplicate.proof,
    result.proof,
    'a shorter post-finish roll-out is still the same drive',
  )
  const db = store(':memory:', { rules: RULES, now: () => TODAY * 864e5 })
  try {
    const { id } = db.create(Buffer.alloc(32, 18), 'Driver')
    const p = db.progress
    assert.equal(p.begin(id, original).ok, true)
    assert.equal(p.begin(id, { ...original, credits: 400000 }).ok, false)
    const apply = (code, r) =>
      p.apply(id, code, r.proof, s => settleRace(s, r.run, TODAY), (r.ticks * 1000) / HZ)
    assert.equal(apply('one', result).earned, earned)
    assert.equal(apply('one', result).again, true)
    assert.equal(apply('two', duplicate).why, 'duplicate')
    assert.equal(p.current(id).state.credits, state.credits)
    assert.equal(p.current(id).state.book.xp, state.book.xp)
  } finally {
    db.close()
  }
  for (const time of [NaN, 0, op.time - 0.04, op.time + 2, 361])
    assert.equal(await checkCareer(game, { ...input, time }), null)
  const altered = controls.slice()
  for (const invalid of [BOT, 2047]) {
    altered[0] = invalid
    assert.equal(await checkCareer(game, { ...input, bytes: putDrive(altered) }), null)
  }
  for (const bytes of [
    new Uint8Array(),
    input.bytes.slice(2),
    putDrive(controls.slice(0, 400)),
    putDrive(new Uint32Array(LIMIT + 1)),
  ])
    assert.equal(await checkCareer(game, { ...input, bytes }), null)
})

test('late pass in a 201-rover field, wet grid with 20 bots and borrowed Endless turbine', async () => {
  const cases = [
    { track: 1, count: 21, sky: 'storm' },
    { track: 2, count: 21, laps: 2 },
    { track: 4, count: 2, rule: 'endless' },
    { track: 0, count: 201 },
  ]
  for (const setup of cases) {
    const state = stateOf()
    const page = drive(state, setup)
    let pauses = 0
    const receipt = await checkCareer(game, page.input, () => {
      pauses++
    })
    assert.ok(pauses > 0)
    verify(state, page, receipt)
    if (setup.rule === 'endless') assert.equal(current(state).build.turbine, 0)
    if (setup.count === 201) {
      assert.equal(receipt.run.close.kind, 'pass')
      assert.equal(receipt.run.close.credits, 3)
      assert.equal(receipt.run.place, 60)
      assert.equal(receipt.run.count.cell, 2)
    }
  }
})

test('both generations of Daily, assigned loaner, Endless and elimination pay exactly what the replay establishes', async () => {
  for (const [day, medal] of [
    [20818, 'bronze'],
    [20819, 'bronze'],
    [20820, 'gold'],
    [20826, 'silver'],
    [20810, null],
    [20813, null],
  ]) {
    const state = stateOf('courier', 1200)
    if (day === 20820) {
      assert.equal(purchase(state, { type: 'module', id: 'courier', key: 'launch' }, day).ok, true)
      current(state).damage = sample
    }
    const page = drive(state, { mode: 'daily', day })
    assert.equal(page.op.day, day)
    const receipt = await checkCareer(game, page.input)
    assert.ok(receipt, day + ' failed')
    const event = daily(day, COURSE_COUNT)
    if (event.loaner >= 0) assert.equal(receipt.run.kind, LOANERS[event.loaner].kind)
    if (day === 20820) {
      const b = copy(page.op)
      delete b.kit.build.module
      const again = await checkCareer(game, controlsFor(state, b))
      assert.deepEqual(again.proof, receipt.proof, 'the garage module has no effect on an event')
    }
    if (day === 20813) {
      assert.equal(receipt.run.field, 6)
      assert.ok(receipt.run.out)
    }
    verify(state, page, receipt, { day, medal })
    assert.equal(state.book.days.last, page.run.finished ? day : 0)
    if (day === 20820) assert.deepEqual(current(state).damage, sample)
    assert.equal(state.book.today.tries, page.run.finished ? 1 : 0)
    if (page.run.finished) assert.equal(state.book.triedBy[0], receipt.run.kind)
    assert.equal(
      describe(state, { ...page.op, track: (event.track + 1) % COURSE_COUNT }, day),
      null,
    )
    assert.equal(describe(state, page.op, day - 1), null)
    assert.equal(describe(state, page.op, day + 31), null)
  }
})

test('backdated verified attempts do not reset the current streak or earn repeated first-day XP', async () => {
  const state = stateOf()
  const old = drive(state, { mode: 'daily', day: TODAY - 1 })
  const newer = drive(state, { mode: 'daily', day: TODAY })
  const a = await checkCareer(game, old.input)
  const b = await checkCareer(game, newer.input)
  assert.ok(settleRace(state, b.run, TODAY).ok)
  const preserve = copy(state.book)
  const result = settleRace(state, a.run, TODAY)
  for (const k of ['today', 'days', 'tries', 'triedBy'])
    assert.deepEqual(state.book[k], preserve[k])
  assert.equal(state.book.dailyBest[TODAY - 1], ms(a.run.finished))
  const comparison = stateOf()
  const solo = settleRace(comparison, a.run, TODAY - 1)
  assert.ok(result.ok && solo.ok)
  const subsequent = drive(state, { mode: 'daily', day: TODAY - 1, delay: 2 * HZ })
  const slow = await checkCareer(game, subsequent.input)
  assert.ok(slow.run.finished > a.run.finished)
  const xp = state.book.xp
  assert.ok(settleRace(state, slow.run, TODAY).ok)
  assert.equal(state.book.xp - xp, 103, 'no duplicated streak, medal or collectible')
  assert.equal(state.book.dailyBest[TODAY - 1], ms(a.run.finished))
  assert.deepEqual(state.book.days, preserve.days)
})

test('Survival eliminates a human once, without post-exit coins or a free first-finish bonus', async () => {
  const state = stateOf()
  const page = drive(state, { rule: 'survival', count: 6, laps: CLOSING[0] })
  assert.ok(page.run.out > 0)
  const result = await checkCareer(game, page.input)
  assert.equal(result.run.finished, 0)
  const earned = verify(state, page, result)
  const last = state.book.history[0]
  assert.equal(last.credits, earned)
  assert.ok(last.payout.some(p => p.name === 'Distance driven' && p.credits > 0))
  assert.ok(!last.payout.some(p => p.name.startsWith('Place ')))
  assert.equal(last.payout.find(p => p.name === 'Track coins')?.credits ?? 0, result.run.count.cell)
  assert.equal(state.book.jobs.first, false)
  const spectator = copy(page.input.run)
  const words = new Uint32Array(page.ticks + 2 * HZ).fill(REST)
  words.set(takeDrive(page.input.bytes))
  const longer = await checkCareer(game, { run: spectator, time: 0, bytes: putDrive(words) })
  assert.deepEqual(result.proof, longer.proof)
  assert.equal(result.ticks, longer.ticks)
})

test('only server-generated personal, author or real rival splits qualify as a verified chase', async () => {
  const state = stateOf()
  const slower = drive(state, { mode: 'trial', delay: 3 * HZ })
  const a = await checkCareer(game, slower.input)
  assert.ok(settleRace(state, a.run, TODAY).ok)
  const faster = drive(state, {
    mode: 'trial',
    chase: { id: 'best', splits: [999, 999], time: 999 },
  })
  assert.equal(faster.op.chase, 'best')
  assert.ok(faster.run.finished < a.run.finished)
  const replay = async (chase, ghost) =>
    checkCareer(game, controlsFor(state, { ...faster.op, chase }, TODAY, ghost))
  const best = await replay('best')
  assert.equal(best.run.chase.time, ms(slower.run.finished))
  assert.deepEqual(
    best.run.chase.gaps,
    faster.sectors.map((t, i) => ms(t - a.run.splits[i])),
  )
  assert.ok(best.run.chase.gaps.every(x => x < 0))
  const rival = {
    track: 0,
    laps: 1,
    rule: null,
    rules: RULES,
    how: null,
    loadout: JSON.stringify(slower.input.run.loadout),
    inputs: slower.input.bytes,
    time: a.run.finished,
  }
  const verified = await replay(5, id => (id === 5 ? rival : null))
  assert.equal(verified.run.chase.time, slower.run.finished)
  assert.ok(verified.run.chase.gaps.every(x => x < 0))
  const own = await replay('author')
  assert.equal(own.run.chase, null, 'stock probe was slower than the author')
  for (const [chase, ghost] of [
    ['friend'],
    [{ id: 'best', time: 999, splits: [10, 20, 30] }],
    [5, () => null],
    [
      5,
      () => {
        throw Error('deleted')
      },
    ],
    [5, () => ({ ...rival, track: 2 })],
    [5, () => ({ ...rival, how: '{"mode":"daily"}' })],
    [5, () => ({ ...rival, time: 123.456 })],
    [5, () => ({ ...rival, inputs: new Uint8Array(4) })],
  ]) {
    const row = await replay(chase, ghost)
    assert.equal(row.run.chase, null)
    assert.equal(row.run.finished, faster.run.finished)
  }
  assert.ok(settleRace(state, best.run, TODAY).ok)
  assert.equal(state.book.feats.green, 1)
  assert.equal(state.book.feats.friend, undefined)
  assert.equal(readCareer(state).sections, undefined, 'a first import cannot insert trusted checks')
})

test('describe rejects impossible grids, free equipment, forged modes and the wrong vehicle', () => {
  const state = stateOf()
  const { op } = drive(state)
  const patch = build => ({ kit: { ...op.kit, build: { ...op.kit.build, ...build } } })
  for (const extra of [
    { type: 'grant' },
    { mode: 'online' },
    { mode: 'duel' },
    { mode: 'practice' },
    { mode: 'daily' },
    { id: 'constructor' },
    { id: 'courier-2' },
    { id: ['courier'] },
    { track: -1 },
    { track: COURSE_COUNT },
    { count: 1 },
    { count: 202 },
    { count: 1.1 },
    { laps: 0 },
    { laps: 10 },
    { rule: 'survival' },
    { rule: 'race' },
    { rule: 'endless' },
    { skill: 3 },
    { skill: -1 },
    { seed: 0 },
    { weatherSeed: -2 },
    { sky: 'white' },
    { time: NaN },
    { time: 0 },
    { time: Infinity },
    { time: 361 },
    { kit: null },
    { kit: { ...op.kit, skin: 8 } },
    { kit: { ...op.kit, kind: 'pebble' } },
    { kit: { ...op.kit, damage: { lost: ['constructor'] } } },
    patch({ turbine: 5 }),
    patch({ engine: 'v8' }),
    patch({ stage: 3 }),
    patch({ module: 'stretch' }),
    patch({ module: 'snow' }),
    patch({ module: 'free' }),
    patch({ tank: 1 }),
    patch({ tire: 'mud' }),
    patch({ wing: 999 }),
  ])
    assert.equal(describe(state, { ...op, ...extra }, TODAY), null, JSON.stringify(extra))
  const invalid = copy(state)
  invalid.credits = 3000
  const get = key => purchase(invalid, { type: 'module', id: 'courier', key }, TODAY)
  assert.equal(get('launch').ok, true)
  assert.ok(describe(invalid, { ...op, ...patch({ module: 'launch' }) }, TODAY))
  assert.equal(
    purchase(invalid, { type: 'rover', id: 'courier-2', kind: 'courier' }, TODAY).ok,
    true,
  )
  assert.equal(
    describe(invalid, { ...op, id: 'courier-2', ...patch({ module: 'launch' }) }, TODAY),
    null,
  )
})

test('two copies buy all real part and module steps independently, at the shop price', () => {
  const state = stateOf('courier', 700000)
  const local = copy(state.garage)
  const slots = ['courier', 'courier-2']
  const goods = ['tires', ...ENGINES.map(e => e.id), ...LINES.map(l => l.id)].flatMap(shelf)
  assert.ok(goods.length > 60)
  for (const id of slots) {
    if (id !== 'courier') {
      const before = state.credits
      assert.equal(addVehicle(local, 'courier'), id)
      assert.deepEqual(purchase(state, { type: 'rover', id, kind: 'courier', price: 0 }, TODAY), {
        ok: true,
        spent: ROVER_PRICE,
      })
      assert.equal(before - state.credits, ROVER_PRICE)
      assert.equal(current(state).build.stage, 0)
      assert.deepEqual(current(state).modules, {})
    }
    const garage = local.fleet[id]
    const half = key => discount(local, key)
    for (const key of goods) {
      const quote = offer(garage, key, state.credits, half)
      if (quote.act !== 'buy') continue
      const balance = state.credits
      const price = buy(garage, key, balance, half)
      assert.equal(price, quote.it.price)
      assert.equal(quote.it.half, id !== 'courier')
      assert.deepEqual(action(state, key), { ok: true, spent: price }, key)
      assert.equal(state.credits, balance - price)
      assert.deepEqual(action(state, key), { ok: true, spent: 0 }, key)
      assert.equal(state.credits, balance - price)
      const bought = current(state)
      for (const name of ['build', 'tires', 'engines', 'lines'])
        assert.deepEqual(bought[name], garage[name], key)
    }
    for (const m of MODULES) {
      const before = state.credits
      const send = () => purchase(state, { type: 'module', id, key: m.id, price: 0 }, TODAY)
      if (!m.price) {
        assert.equal(send().ok, false)
        assert.equal(before, state.credits)
        continue
      }
      const quote = slots.indexOf(id) ? Math.floor(m.price / 2) : m.price
      assert.equal(send().spent, quote)
      assert.equal(send().spent, 0)
      assert.equal(before - state.credits, quote)
      assert.equal(current(state).build.module, m.id)
      assert.equal(current(state).modules[m.id], true)
    }
  }
  assert.equal(completed(state.garage), 1)
  const saved = copy(state)
  for (const op of [
    { type: 'rover', id: 'courier-2', kind: 'courier' },
    { type: 'rover', id: 'courier-100', kind: 'courier' },
    { type: 'rover', id: 'cargo', kind: 'cargo' },
    { type: 'repair', id: 'courier', damage: { lost: ['constructor'] } },
    { type: 'part', id: 'other', key: 'turbine:1' },
    { type: 'module', id: 'courier', key: '__proto__' },
    { type: 'grant', id: 'courier', amount: 1000000 },
    { type: 'flag', id: 'courier', key: 'shape:checks' },
  ])
    assert.equal(purchase(state, op, TODAY).ok, false)
  assert.deepEqual(state, saved)
})

test('real laps buy a part and flag, never beyond the confirmed balance', async () => {
  const state = stateOf()
  const flags = { type: 'flag', id: 'courier', key: 'shape:disc', price: 0 }
  assert.equal(action(state, 'turbine:1').ok, false)
  const page = drive(state, { mode: 'trial' })
  const result = await checkCareer(game, page.input)
  const earned = verify(state, page, result, { medal: 'bronze' })
  const quote = offer(current(state), 'turbine:1', state.credits)
  assert.equal(quote.act, 'buy')
  assert.equal(action(state, 'turbine:1').spent, quote.it.price)
  assert.equal(purchase(state, flags, TODAY).ok, false)
  let more = 0
  for (let i = 1; state.credits < 30 && i <= 3; i++) {
    const next = drive(state, { mode: 'trial', delay: i * HZ })
    const accepted = await checkCareer(game, next.input)
    more += verify(state, next, accepted, { medal: accepted.run.medal })
  }
  assert.equal(purchase(state, flags, TODAY).spent, 30)
  assert.equal(purchase(state, flags, TODAY).spent, 0)
  assert.equal(state.credits, 60 + earned + more - quote.it.price - 30)
  assert.ok(customize(state, { 'courier/flag': { shape: 'disc' } }))
  const saved = copy(state)
  for (const key of [
    'tires:free',
    'engine:diesel:3',
    'turbine:4',
    'turbine:1.5',
    'tank:3',
    'constructor',
    '__proto__',
  ])
    assert.equal(action(state, key).ok, false, key)
  for (const op of [
    { type: 'module', key: 'launch' },
    { type: 'rover', kind: 'rookie', id: 'rookie' },
    { type: 'flag', key: 'shape:duck' },
  ])
    assert.equal(purchase(state, { id: 'courier', ...op }, TODAY).ok, false)
  assert.deepEqual(state, saved)
})

test('wear on four and six wheels, 40 vehicles and unlocked style survive account installation', () => {
  const garage = collection({
    v: 2,
    kind: 'pip',
    fleet: { pip: { wear: wear(4) }, courier: { wear: wear(6) } },
  })
  assert.equal(Object.keys(garage.fleet).length, KINDS.length)
  assert.deepEqual(garage.fleet.pip.wear, wear(4))
  assert.deepEqual(garage.fleet.courier.wear, wear(6))
  const state = readCareer(
    career(
      {
        credits: 500000,
        records: { 0: 49.2 },
        pace: { 0: 17.8 },
        awards: { 1: 3 },
        owns: ['motor:1'],
      },
      blank(),
      garage,
    ),
  )
  const { book } = state
  book.xp = 9000
  book.jobs = { index: 3, count: 300, first: true, tracks: {}, distance: 0 }
  book.victories = { 30: true, 35: true, 50: true }
  for (let n = Object.keys(state.garage.fleet).length; n < GARAGE_SIZE; n++) {
    const id = 'pip-' + (n - KINDS.length + 2)
    assert.equal(purchase(state, { type: 'rover', kind: 'pip', id }, TODAY).ok, true)
    assert.equal(action(state, 'turbine:1').ok, true)
    const g = current(state)
    Object.assign(g, {
      skin: n % 8,
      wear: wear(4),
      damage: sample,
      art: 'design_' + n,
      name: 'Rover ' + n,
      flag: { shape: 'dart' },
    })
  }
  assert.equal(purchase(state, { type: 'rover', kind: 'pip', id: 'pip-33' }, TODAY).ok, false)
  const id = state.garage.current
  unlockModules(book, COURSE_COUNT)
  assert.equal(book.modules.snow, true)
  assert.ok(customize(state, { [id + '/build/module']: 'snow' }))
  const me = {
    settings: { quality: 3 },
    name: 'Never overwritten',
    kit: { flag: { shape: 'kite' } },
    selected: 'old',
    touch: false,
  }
  const previousKit = me.kit,
    profile = { avatar: 42, touch: { stick: true }, music: 0.2 },
    all = collection()
  const original = copy(state)
  installCareer(
    {
      ...state,
      tag: 'different',
      admin: true,
      settings: { quality: 0 },
      book: { ...book, avatar: 0, touch: { stick: false } },
    },
    me,
    profile,
    all,
  )
  assert.deepEqual(all, state.garage)
  assert.equal(me.kit, previousKit)
  assert.equal(me.kit.kind, 'pip')
  assert.deepEqual(me.kit.build, current(state).build)
  assert.deepEqual(me.kit.damage, sample)
  assert.deepEqual(me.kit.flag, { shape: 'dart' })
  assert.equal(me.selected, current(state).art)
  assert.deepEqual(me.wear, wear(4))
  assert.equal(me.settings.quality, 3)
  assert.equal(me.name, 'Never overwritten')
  assert.equal(profile.avatar, 42)
  assert.equal(profile.touch.stick, true)
  assert.deepEqual(profile.jobs, book.jobs)
  assert.deepEqual(career(me, profile, all), original)
  profile.jobs.index++
  me.kit.build.stage = 3
  assert.deepEqual(state, original)
})

test('two rovers can exchange local names without loosening uniqueness or legacy flag ownership', () => {
  const state = stateOf('courier', 2000)
  current(state).name = 'North'
  current(state).flag = { shape: 'duck' }
  assert.equal(purchase(state, { type: 'rover', kind: 'courier', id: 'courier-2' }, TODAY).ok, true)
  current(state).name = 'South'
  assert.equal(
    customize(state, {
      'courier/name': 'South',
      'courier-2/name': 'North',
      'courier/flag': { shape: 'duck', ink: 'orange' },
    }),
    true,
  )
  assert.equal(state.garage.fleet.courier.name, 'South')
  assert.equal(current(state).name, 'North')
  assert.deepEqual(state.garage.fleet.courier.flag, { shape: 'duck', ink: 'orange' })
  const saved = copy(state)
  assert.equal(customize(state, { 'courier/name': 'Test', 'courier-2/name': 'test' }), false)
  assert.equal(customize(state, { 'courier-2/flag': { shape: 'duck' } }), false)
  assert.deepEqual(state, saved)
})

test('a style patch is atomic, respects earned looks and cannot clear damage or buy equipment', () => {
  const state = stateOf('courier', 5000)
  const id = state.garage.current
  const g = current(state)
  g.damage = sample
  const saved = copy(state)
  const serial = { 'courier/skin': 3 }
  for (const patch of [
    { credits: 1337 },
    { admin: true },
    { 'courier/modules/launch': true },
    { 'courier/lines/kit': 4 },
    { 'courier/build/engine': ['diesel', 3] },
    { 'courier/build/stage': 1 },
    { 'courier/build/module': 'gold' },
    { 'courier/build/module': 'launch' },
    { 'courier/build/tire': 'mud' },
    { 'courier/build/wing': 1 },
    { 'courier/damage': null },
    { 'courier/damage': { ...sample, bent: [0, 0, 0, 0] } },
    { 'courier/damage': { ...sample, lost: ['constructor'] } },
    { 'courier/flag': { shape: 'duck' } },
    { 'courier/flag': { shape: 'checks' } },
    { 'courier/art': '../../settings' },
    { 'courier/looks': { ...g.looks, horn: 'laser' } },
    { 'courier/name': '<img>' },
    { current: '__proto__' },
    JSON.parse('{"__proto__":{"credits":1000}}'),
  ]) {
    assert.equal(customize(state, { ...serial, ...patch }), false, JSON.stringify(patch))
    assert.deepEqual(state, saved)
  }
  const price = wounds(sample).credits
  const repair = damage => purchase(state, { type: 'repair', id, damage, cost: 0 }, TODAY)
  assert.equal(repair(null).ok, false)
  assert.equal(repair(marks({ hits: [[1, 1, 1, 1, 1, 1]] })).ok, false)
  assert.deepEqual(state, saved)
  assert.deepEqual(repair(sample), { ok: true, spent: price })
  assert.deepEqual(repair(sample), { ok: true, spent: 0 })
  assert.equal(state.credits, 5000 - price)
  assert.equal(current(state).damage, undefined)
  assert.ok(
    customize(state, {
      'courier/name': 'Orbit',
      'courier/skin': 3,
      'courier/flag': { shape: 'dart' },
    }),
  )
  const start = appearance(state.garage)
  const a = { ...start, 'courier/skin': 4, 'courier/flag': { ink: 'blue' } }
  const b = { ...start, 'courier/skin': 2, 'courier/name': 'Robin' }
  const merged = reconcile(start, a, b)
  assert.deepEqual(merged.conflicts, ['courier/skin'])
  assert.ok(customize(state, changes(start, merged.next)))
  assert.equal(current(state).skin, 2)
  assert.equal(current(state).name, 'Robin')
  assert.deepEqual(current(state).flag, { ink: 'blue' })
})

test('server online result handles overlapping offline wear and never trusts a quoted bonus', async () => {
  const state = stateOf('courier', 4000)
  const online = {
    mode: 'online',
    vehicle: 'courier',
    kind: 'courier',
    field: 4,
    players: 1,
    track: 1,
    laps: 1,
    finished: 28.5,
    out: 0,
    place: 1,
    metres: 200,
    bestLap: 28.5,
    count: { cell: 13 },
    nuts: [],
    close: { kind: 'photo', gap: 0.06, credits: 900000 },
    damage: sample,
  }
  const saved = copy(state)
  for (const fields of [
    { helped: true },
    { track: -1 },
    { track: 1000 },
    { mode: 'test' },
    { finished: 0 },
    { finished: Infinity },
    { place: 0 },
    { place: 5 },
    { field: 31 },
    { players: 4 },
    { count: { cell: -1 } },
    { count: { cell: 1.4 } },
    { nuts: [3] },
    { metres: NaN },
    { bestLap: 5, finished: 5, medal: 'platinum' },
    { laps: 100 },
  ])
    assert.equal(settleRace(state, { ...online, ...fields }, TODAY).ok, false)
  assert.deepEqual(state, saved)
  const page = drive(state, { track: 0 })
  const result = await checkCareer(game, page.input)
  const eligible = copy(state)
  const earned = settle(eligible.book, online, facts(eligible), TODAY).credits
  assert.deepEqual(settleRace(state, online, TODAY), {
    ok: true,
    earned: 48 + earned,
  })
  assert.equal(state.book.stats.wins, 1)
  assert.equal(state.book.feats.online, 1)
  assert.equal(state.book.feats.podium, 1)
  assert.deepEqual(current(state).damage, sample)
  assert.equal(settleRace(state, result.run, TODAY).ok, true)
  assert.ok(wounds(current(state).damage).credits >= wounds(sample).credits)
  const smaller = marks({ hits: [[0, 4, 1, 20, 5, 1]] })
  assert.ok(
    settleRace(state, { ...online, place: 2, startDamage: null, damage: smaller }, TODAY).ok,
  )
  assert.ok(wounds(current(state).damage).credits >= wounds(sample).credits)
  const db = store(':memory:', { rules: RULES, now: () => TODAY * 864e5 })
  try {
    const user = db.create(Buffer.alloc(32, 27), 'Test')
    const p = db.progress
    p.begin(user.id, saved)
    const first = p.online(user.id, 'room-A', online)
    const again = p.online(user.id, 'room-A', online)
    assert.equal(first.earned, again.earned)
    assert.equal(again.again, true)
    assert.equal(p.current(user.id).state.book.stats.races, 1)
  } finally {
    db.close()
  }
})

test('fast Pip on the long mountain section earns the same verified author splits as the page', async () => {
  const state = stateOf('pip', 200000)
  for (const part of ['diesel', ...LINES.map(l => l.id)]) {
    for (const key of shelf(part)) assert.ok(action(state, key).ok)
  }
  const page = drive(state, { mode: 'trial', track: 67, chase: { id: 'author', splits: [1000] } })
  assert.equal(page.op.chase, 'author')
  const work = driveCareer(game, page.input)
  let row = work.next()
  while (!row.done) row = work.next()
  const { run } = row.value
  assert.equal(run.kind, 'pip')
  assert.equal(run.wear.wheels.length, 4)
  assert.equal(run.medal, 'author')
  assert.equal(run.chase.id, 'author')
  assert.deepEqual(run.chase.gaps, [-0.218, -1.03, -2.146, -3.381, -6.583])
  assert.ok(settleRace(state, run, TODAY).ok)
  assert.equal(state.book.feats.green, 1)
})

test('the first import carries private career data only and later submissions cannot raise balances or standings', () => {
  const original = stateOf()
  Object.assign(original, {
    elo: 1900,
    rank: 1,
    admin: true,
    secret: 'discard-me',
    sections: { 1: { time: 8, splits: [1] } },
  })
  Object.assign(current(original), {
    mods: ['free'],
    damage: { lost: ['constructor', ['lid'], 'plate'] },
  })
  Object.assign(original.book, { avatar: 'img', device: 'foreign', elo: 1900, ranked: 99 })
  const state = readCareer(original)
  for (const f of ['elo', 'rank', 'admin', 'secret', 'sections']) assert.ok(!(f in state))
  for (const f of ['avatar', 'device', 'elo', 'ranked']) assert.ok(!(f in state.book))
  assert.equal(current(state).mods, undefined)
  assert.deepEqual(current(state).damage.lost, ['plate'])
  for (const patch of [
    { credits: NaN },
    { credits: -1 },
    { credits: 1.5 },
    { credits: 1e13 },
    { v: 6 },
    { garage: { ...state.garage, current: 'invalid' } },
    { garage: { ...state.garage, fleet: {} } },
    { book: JSON.parse('{"constructor":{}}') },
  ])
    assert.throws(() => readCareer({ ...state, ...patch }))
  const before = copy(state)
  assert.equal(customize(state, { 'courier/damage': sample }), false)
  assert.equal(customize(state, { 'courier/wear': { lid: 1, wheels: [{}, {}] } }), false)
  assert.equal(customize(state, { 'courier/build/module': 'enduro' }), false)
  assert.deepEqual(state, before)
})

test('verified damage belongs to the starting copy, not the machine selected during an offline replay', async () => {
  const state = stateOf('pip', 5000)
  current(state).damage = sample
  const page = drive(state, { track: 17, count: 6 })
  assert.deepEqual(page.op.kit.damage, sample)
  const run = page.input.run
  assert.equal(run.vehicle, 'pip')
  assert.equal(purchase(state, { type: 'rover', kind: 'pip', id: 'pip-2' }, TODAY).ok, true)
  const checked = await checkCareer(game, page.input)
  assert.ok(checked)
  const ride = copy(current(state))
  assert.equal(settleRace(state, checked.run, TODAY).ok, true)
  assert.deepEqual(current(state), ride)
  assert.equal(state.garage.current, 'pip-2')
  assert.deepEqual(state.garage.fleet.pip.damage, checked.run.damage)
  assert.equal(state.garage.fleet.pip.wear.wheels.length, 4)
})

test('elimination never pays for a parked driver or automatically controlled input', async () => {
  const state = stateOf()
  const page = drive(state, { rule: 'survival', count: 6, laps: CLOSING[0] })
  const words = new Uint32Array(LIMIT).fill(REST)
  for (const first of [REST, BOT, pack({ steer: 0.6, brake: 1 })]) {
    words[0] = first
    assert.equal(await checkCareer(game, { ...page.input, time: 0, bytes: putDrive(words) }), null)
  }
})
