import test from 'node:test'
import { randomBytes } from 'node:crypto'
import assert from 'node:assert/strict'
import { evening, lap } from './rover-online-kit.mjs'
import { begin } from '../web/rover-pack/editor-starts.mjs'
import { planOf } from '../web/rover-pack/editor-sketch.mjs'
import { encode } from '../web/rover-pack/editor-link.mjs'
import { addVehicle, collection } from '../web/rover-pack/collection.mjs'
import { blank } from '../web/rover-pack/driver.mjs'
import { career, readCareer } from '../web/rover-pack/progress/model.mjs'
import { communityQuote } from '../web/rover-pack/earnings.mjs'
import { shelf } from '../web/rover-pack/shop.mjs'

// Start a career with a stock Courier. Every stage after that is paid for
// using normal progress commands on the same socket that submits both laps.
test('A community PB becomes valid after purchasing its engine; retrying it never pays twice', async t => {
  const e = evening()
  t.after(() => e.records.close())
  const a = e.person({ name: 'Driver' }),
    author = e.person({ name: 'Author' })
  await e.run(1)
  const me = await a.wait(a.net.self())
  const request = (task, fields = {}) => a.wait(a.net.progress({ task, tag: me.tag, ...fields }))
  const all = collection(),
    initialVehicle = addVehicle(all, 'courier')
  const original = readCareer(career({ credits: 8000 }, blank(), all))
  assert.equal((await request('begin', { state: original })).rev, 1)
  const read = () => request('read')
  const sketch = { ...begin(0), name: 'Harbour long' }
  sketch.points = sketch.points.map(p => ({ ...p, x: p.x * 2, z: p.z * 2 }))
  const plan = { ...planOf(sketch), code: encode(sketch) }
  const pub = await author.wait(author.net.publish({ plan, description: 'Watch the last lane.' }))
  assert.ok(pub.id)
  assert.equal(pub.ok, true)
  const track = pub.id
  const prior = e.records.circuit(track)
  assert.equal(prior.drives, 0)
  const submit = run => a.wait(a.net.submit(run), 60)
  const stock = { kind: 'courier', build: original.garage.fleet[initialVehicle].build }
  const slow = lap({ track, plan, loadout: stock, hold: 0.48 })
  const first = await submit(slow)
  assert.ok(first.mapFinish)
  assert.equal(first.mapFinish.rank, 1)
  const firstWallet = await read()
  const setup = { kind: 'courier', build: { ...stock.build, engine: 'v10', stage: 3 } }
  const fast = lap({ track, plan, loadout: setup })
  const refused = await submit(fast)
  assert.equal(refused.why, 'garage')
  assert.deepEqual(await read(), firstWallet)
  assert.equal(e.records.circuit(track).drives, 1)
  let spent = 0
  for (const key of shelf('v10')) {
    const buy = await request('action', {
      entry: { type: 'part', nonce: randomBytes(16).toString('hex'), id: initialVehicle, key },
    })
    assert.ok(buy.spent > 0, key)
    spent += buy.spent
  }
  const bought = await read()
  assert.equal(bought.state.credits, firstWallet.state.credits - spent)
  assert.equal(bought.state.garage.fleet[initialVehicle].build.engine, 'v10')
  assert.equal(bought.state.garage.fleet[initialVehicle].build.stage, 3)
  const second = await submit(fast)
  assert.equal(second.ok, true, second.why)
  assert.equal(second.mapFinish.before, first.mapFinish.time)
  const earned = second.mapReward.row
  const quote = communityQuote({ ...second.mapFinish, length: prior.length })
  assert.equal(quote.credits, earned.credits)
  assert.equal(quote.xp, earned.gained)
  const after = await read()
  assert.equal(after.state.credits, bought.state.credits + quote.credits)
  assert.equal(after.state.book.xp, bought.state.book.xp + quote.xp)
  assert.equal(after.rev, bought.rev + 1)
  const retry = await submit(fast)
  assert.equal(retry.mapFinish, undefined)
  assert.equal(retry.mapReward, undefined)
  assert.equal(e.records.circuit(track).drives, 2)
  assert.deepEqual(await read(), after)
  assert.equal(
    e.records.maps.catalog(me.id, { section: 'browse' }).rows[0].time,
    second.mapFinish.time,
  )
  assert.equal(
    after.state.book.history.filter(x => x.mode === 'map' && x.track === track).length,
    2,
  )

  assert.equal(a.heard.filter(message => message.type === 'map-finish').length, 2)
  assert.equal(earned.payout.find(line => line.name === 'Personal best')?.credits, quote.bonus)
  assert.ok(quote.bonus > 0)
  assert.equal(earned.mode, 'map')
  assert.equal(earned.track, track)
  assert.equal(earned.time, Math.round(fast.time * 1000))
  assert.equal(earned.place, 1)
  assert.equal((await a.wait(a.net.board({ track, kind: 'lap' }))).me.time, fast.time)
})
