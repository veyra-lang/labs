import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { layout, TURBO, tuned } from '../web/rover-pack/race.mjs'
import { allowance } from '../web/rover-pack/gold.mjs'
import { archivedMelt, circuit } from '../web/rover-pack/course/index.mjs'
import { build } from '../web/rover-pack/course/build.mjs'
import { COURSE_COUNT } from '../web/rover-pack/course/catalog.mjs'
import { outfit, plain } from '../web/rover-pack/upgrades.mjs'
import { rover } from '../web/rover-pack/sim/rover.mjs'
import { yardOf } from '../web/rover-pack/props.mjs'
import { reachable } from '../web/rover-pack/survival/rule.mjs'
import { evening, game } from './rover-online-kit.mjs'
import { loadout, trial } from '../web/rover-pack/arena.mjs'
import { pilots } from '../web/rover-pack/course/pilot.mjs'
import { HZ, pack, putDrive, putPath, takePath, unpack } from '../web/rover-pack/wire.mjs'

const module = new WebAssembly.Module(
  readFileSync(new URL('../web/rover-pack/files/rover.wasm', import.meta.url)),
)
const rows = items =>
  Map.groupBy(
    items.filter(i => i.kind === 'cell'),
    i => i.row,
  )
const nuts = items => items.filter(i => i.kind === 'nut')
function placement(t) {
  const old = layout(t, { legacy: true })
  const raw = structuredClone(old)
  const items = layout(t)
  const gold = items.filter(i => i.kind === 'cell')
  assert.deepEqual(layout(t), items)
  assert.deepEqual(layout(t, { legacy: true }), raw)
  if (t.goods) assert.deepEqual(t.goods, raw)
  assert.deepEqual(nuts(items), nuts(raw))
  assert.deepEqual(layout(t, { cells: false }), nuts(raw))
  assert.deepEqual(layout(t, { nuts: false }), gold)
  assert.deepEqual(layout(t, { nuts: false, cells: false }), [])
  assert.equal(gold.length, allowance(t), t.name)
  assert.ok(gold.length >= 2 && gold.length <= Math.max(2, Math.floor(t.length / 56 + 0.25)))
  for (const row of rows(items).values()) {
    assert.ok(row.length >= 2 && row.length <= 4)
    for (const [step, p] of row.entries()) {
      assert.equal(p.size, row.length)
      assert.equal(p.step, step)
      assert.ok(p.charge > 0 && p.charge <= 1.1)
      assert.ok(raw.some(x => x.s === p.s && x.d === p.d && x.up === p.up && x.kind === p.kind))
      assert.ok(Math.abs(p.d) < t.sample(p.s).width - 0.28)
      assert.ok(Math.min(p.s, t.length - p.s) > 4)
    }
  }
  assert.equal(new Set(gold.map(i => i.s)).size, gold.length)
  return items
}

test('all built-ins retain their red coins, obstacles, boost lanes and archived source', () => {
  for (let id = 0; id < COURSE_COUNT; id++) {
    const t = game.track({ track: id })
    const before = yardOf(t)
    placement(t)
    assert.deepEqual(yardOf(t), before)
  }
  const old = archivedMelt()
  assert.deepEqual(layout(old), layout(old, { legacy: true }))
  assert.deepEqual(layout(old), old.goods)
  assert.notDeepEqual(layout(old), layout(circuit(35)))
})

test('workshop changes of name or ID cannot select another budget or relocate an official coin', () => {
  const custom = { ...circuit(0).plan, fill: false, id: 1000, seed: 731 }
  const a = build(custom)
  const b = build({ ...custom, id: 4501, name: 'Another title' })
  assert.deepEqual(placement(a), placement(b))
  assert.deepEqual(
    reachable(layout(a), a, 2).map(i => i.charge),
    layout(a).map(i => i.charge),
  )
})

function setup(build, legacy = false) {
  const t = circuit(0)
  const core = rover(module, t, { players: [{}], laps: 2, seed: 7, skill: 1 })
  const specs = outfit(core, [build], ['courier'])
  const items = layout(t, { legacy, nuts: false })
  const race = tuned(core, t, { items, specs })
  const heard = []
  race.hear(e => heard.push(e.kind))
  const step = (p, lap = 0) => {
    core.place(0, p.s, p.d)
    core.data.body.lap[0] = lap
    core.data.body.progress[0] = lap * t.length + p.s
    race.step([{ steer: 0, brake: 0, throttle: 0 }])
  }
  return { t, core, race, heard, spec: specs[0], items, step }
}

test('one visible gold pays once, fills through the installed tank and survives rewind and a U-turn', () => {
  for (const upgrade of [null, 'slipstream', 'gold', 'enduro']) {
    const build = { ...plain(), turbine: 2, tank: 3, ...(upgrade ? { module: upgrade } : {}) }
    const { core, items, race, step, spec, heard } = setup(build)
    const row = rows(items).get(0)
    const start = race.tank(0)
    const snap = race.save().slice()
    const lap = k => {
      for (const p of row) step(p, k)
    }
    lap(0)
    const n = row.length
    const expected = n * (TURBO.cell + TURBO.perfect) * row[0].charge
    const charged = race.tank(0)
    assert.ok(Math.abs((charged - start) * spec.turbo.cap - expected) < 1e-5)
    assert.equal(heard.filter(k => k === 'cell').length, n)
    assert.equal(heard.filter(k => k === 'perfect').length, 1)
    assert.equal(race.creditsOf(0), n)
    step({ s: 4, d: 0 })
    assert.equal(race.ready(0), false)
    lap(0)
    assert.equal(race.creditsOf(0), n)
    assert.ok(Math.abs(race.tank(0) - charged) < 1e-5)
    assert.equal(heard.filter(k => k === 'perfect').length, 1)
    step({ s: 4, d: 0 }, 1)
    assert.ok(race.ready(0))
    lap(1)
    assert.equal(race.creditsOf(0), n * 2)
    race.load(snap)
    assert.equal(race.creditsOf(0), 0)
    lap(0)
    assert.equal(race.tank(0), charged)
    assert.equal(race.creditsOf(0), n)
    assert.equal(core.cars.length, 1)
  }
})

test('a reversed lap crossing cannot collect the previous tail or replenish turbo', () => {
  const { t, core, race, step, items } = setup({ ...plain(), turbine: 1 })
  const index = items.findIndex(p => p.s > t.length / 2)
  assert.ok(index >= 0)
  const last = items[index]
  const tank = race.tank(0)
  for (const lap of [0, 1]) {
    core.place(0, last.s, last.d)
    core.data.body.lap[0] = lap
    core.data.body.progress[0] = (lap - 1) * t.length + last.s
    race.step([{ brake: 1 }])
    assert.equal(race.creditsOf(0), 0)
    assert.equal(race.tank(0), tank)
    assert.equal(race.ready(index), false)
  }
  step(last, 1)
  assert.equal(race.creditsOf(0), 1)
})

test('reversing half a lap hides the previous gold until the driver returns', () => {
  const { t, core, items, race, step } = setup(plain())
  const first = items[0]
  first.s = t.length / 4
  // A real forward pickup is visible from the starting grid.
  assert.equal(race.ready(0), true)
  for (const lap of [0, 1]) {
    core.place(0, first.s, first.d)
    core.data.body.lap[0] = lap
    core.data.body.progress[0] = (lap - 1) * t.length + first.s
    race.step([{ brake: 1 }])
    assert.equal(race.creditsOf(0), 0)
    assert.equal(race.ready(0), false)
    step({ s: 4, d: 0 }, lap)
    assert.equal(race.ready(0), true)
  }
  step(first, 1)
  assert.equal(race.creditsOf(0), 1)
})

test('a verified turbo replay can use the old charge, a fresh submission cannot opt into it', async t => {
  const own = loadout({ kind: 'courier', build: { ...plain(), turbine: 1 } })
  const setup = { track: 0, loadout: own }
  const sim = game.race(trial({ ...setup, legacyCoins: true }))
  const drive = pilots(circuit(0), sim, { skill: 2 })
  const words = []
  while (!sim.cars[0].finished && sim.tick < 120 * HZ) {
    const action = drive(0)
    action.turbo = action.throttle > 0.4 && Math.abs(action.steer) < 0.75
    const word = pack(action)
    words.push(word)
    sim.step([unpack(word)])
  }
  const run = { ...setup, inputs: Uint32Array.from(words), time: sim.cars[0].finished, laps: 1 }
  const old = game.drive({ ...run, legacyCoins: true }, { path: true })
  assert.ok(old && old.time === run.time)
  const current = game.drive(run)
  assert.ok(!current || Math.abs(current.time - run.time) > 0.0006)
  const e = evening()
  t.after(() => e.records.close())
  const reader = e.person({ name: 'Reader' })
  await e.run(1)
  const writer = e.records.create(Buffer.alloc(32, 49), 'Archive', 1)
  const id = e.records.record({
    ...run,
    kind: 'lap',
    player: writer.id,
    inputs: putDrive(run.inputs),
  }).run
  e.records.db.prepare('UPDATE runs SET print=? WHERE id=?').run('6352b3c7586aa724', id)
  const before = e.records.ghost(id)
  const replay = await reader.wait(reader.net.ghost(id))
  assert.ok(replay.view.legacyCoins)
  assert.equal(replay.view.legacyMelt, undefined)
  assert.ok(!('inputs' in replay) && !('inputs' in replay.view))
  assert.deepEqual(replay.path, takePath(putPath(old.path)))
  assert.deepEqual(e.records.ghost(id), before)
  const denied = await reader.wait(reader.net.submit({ ...run, legacyCoins: true }))
  assert.equal(denied.why, 'time')
  assert.equal((await reader.wait(reader.net.board({ track: 0 }))).total, 1)
  assert.deepEqual(e.failures, [])
})

test('a stock rover earns gold with no turbine and archived rows retain old charge', () => {
  const stock = setup(plain())
  stock.step(stock.items[0])
  assert.equal(stock.race.creditsOf(0), 1)
  assert.equal(stock.race.tank(0), 0)
  const test = setup({ ...plain(), turbine: 1 }, true)
  const row = [...rows(test.items).values()].find(g => g.every(p => !p.up))
  const before = test.race.tank(0)
  for (const p of row) test.step(p)
  assert.equal(row[0].charge, undefined)
  assert.ok(Math.abs(test.race.tank(0) - before - TURBO.cell - TURBO.perfect) < 1e-5)
})
