import test from 'node:test'
import assert from 'node:assert/strict'
import { evening, lap } from './rover-online-kit.mjs'
import { recordKit } from '../web/rover-server/record-kit.mjs'
import { addVehicle, collection } from '../web/rover-pack/collection.mjs'
import { career } from '../web/rover-pack/progress/model.mjs'
import { blank } from '../web/rover-pack/driver.mjs'
import { DAILY_GRID, daily, dayKit } from '../web/rover-pack/calendar.mjs'
import { game } from './rover-online-kit.mjs'
import { nearest } from '../web/rover-pack/shop.mjs'
import { tidy } from '../web/rover-pack/upgrades.mjs'
import { BOT, putDrive, takeDrive } from '../web/rover-pack/wire.mjs'
import { begin } from '../web/rover-pack/editor-starts.mjs'
import { encode } from '../web/rover-pack/editor-link.mjs'
import { planOf } from '../web/rover-pack/editor-sketch.mjs'

const equip = (kind, b = {}) => {
  const build = tidy(b)
  return { ...nearest(build), kind, build, skin: 0 }
}
async function garage(t, start) {
  const e = evening(start)
  t.after(() => e.records.close())
  const a = e.person({ name: 'Mira' }),
    b = e.person({ name: 'Bill' })
  await e.run(1)
  await a.wait(a.net.rename('Mirabelle'))
  const fleet = collection()
  const first = addVehicle(fleet, 'courier')
  const second = addVehicle(fleet, 'courier')
  const l = fleet.fleet[first],
    r = fleet.fleet[second]
  l.engines.v8 = 1
  r.lines.springs = 2
  const saved = e.records.progress.begin(a.net.me.id, career({ credits: 60 }, blank(), fleet))
  assert.equal(saved.ok, true)
  return { e, a, b }
}

test('Each valid installation is usable, a malformed level is rejected and anonymous records never replace linked credentials', () => {
  const p = { head: () => null }
  const kit = equip('picnic', { engine: 'v12', stage: 3 })
  assert.equal(recordKit(p, 1, null, kit).kit.kind, 'picnic')
  assert.equal(recordKit(p, 1, null, kit, null, true).why, 'garage')
  assert.equal(recordKit(p, 1, null, { ...kit, kind: 'unlisted' }).why, 'time')
  for (const build of [
    { engine: 'v8', stage: 9 },
    { tire: 'missing' },
    { tank: 2, turbine: 0 },
    { engine: 'invalid' },
    { test: true },
    null,
  ])
    assert.equal(recordKit(p, 1, null, { ...kit, build }).why, 'time')
  assert.equal(
    recordKit({ head: () => ({ rev: 1 }), allowed: () => false }, 1, null, kit).why,
    'who',
  )
})

test('A server evaluates the entire official lap, stores only the verified prefix and replays its ghost', async t => {
  const { e, a, b } = await garage(t)
  const track = 3
  const loadout = equip('courier', { engine: 'v8', stage: 1 })
  const lap1 = lap({ track, loadout })
  const submit = x => a.wait(a.net.submit(x))
  assert.equal((await submit({ ...lap1, time: lap1.time + 1 })).why, 'time')
  assert.equal((await submit({ ...lap1, inputs: lap1.inputs.slice(0, -3) })).why, 'time')
  const assisted = lap1.inputs.slice()
  assisted[23] = BOT
  assert.equal((await submit({ ...lap1, inputs: assisted })).why, 'time')
  assert.equal(
    (await submit({ ...lap1, inputs: Uint32Array.from([...lap1.inputs, 0, 5, BOT]) })).best,
    true,
  )
  const board = await a.wait(a.net.board({ track }))
  assert.equal(board.rows.length, 1)
  const row = board.rows[0],
    stored = e.records.ghost(row.ghost)
  assert.equal(row.time, lap1.time)
  assert.deepEqual(takeDrive(stored.inputs), lap1.inputs)
  assert.equal(stored.inputs.length, putDrive(lap1.inputs).length)
  const view = await b.wait(b.net.ghost(row.ghost))
  assert.ok(view.path?.length)
  assert.equal(view.inputs, undefined)
  assert.equal(view.commands, undefined)
})
test('One instance has to own the complete kit on official and community circuits, author entries included', async t => {
  const { a, b, e } = await garage(t)
  const template = begin(0),
    plan = { ...planOf(template), code: encode(template) }
  const { id } = await b.wait(b.net.publish({ plan }), 60)
  assert.ok(id >= 1000)
  const mixed = equip('courier', { engine: 'v8', stage: 1, springs: 2 })
  const absent = equip('picnic')
  const stock = equip('courier')
  const rev = () => e.records.progress.head(a.net.me.id).rev
  const before = rev()
  for (const loadout of [mixed, absent]) {
    const run = lap({ track: id, plan, loadout })
    assert.equal((await a.wait(a.net.submit(run))).why, 'garage')
    assert.equal((await a.wait(a.net.publish({ plan, run }), 60)).why, 'garage')
    assert.equal((await a.wait(a.net.submit(lap({ track: 4, loadout })))).why, 'garage')
  }
  assert.equal(rev(), before)
  assert.equal((await a.wait(a.net.board({ track: id }))).rows.length, 0)
  const good = lap({ track: id, plan, loadout: stock })
  assert.equal((await a.wait(a.net.submit(good))).rank, 1)
  assert.equal(rev(), before + 1)
  assert.equal((await a.wait(a.net.submit(good))).mapReward, undefined)
  assert.equal(rev(), before + 1)
  assert.equal(e.failures.length, 0)
})

test('The modern daily challenge lends its own tune on an owned rover and has no module advantage', async t => {
  const { a } = await garage(t, { from: DAILY_GRID * 864e5 + 10000 })
  const d = daily(DAILY_GRID, game.list.length)
  const run = kind => {
    const own = equip(kind)
    const real = dayKit(d, own, game.track({ track: d.track }))
    return { ...lap({ ...d, loadout: real, mode: 'daily' }), daily: d.day, loadout: real }
  }
  if (d.loaner < 0) assert.equal((await a.wait(a.net.submit(run('picnic')))).why, 'garage')
  assert.equal((await a.wait(a.net.submit(run('courier')))).best, true)
})
