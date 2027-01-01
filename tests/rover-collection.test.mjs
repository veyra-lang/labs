import assert from 'node:assert/strict'
import test from 'node:test'
import {
  addVehicle,
  collection,
  discount,
  renameVehicle,
  vehicles,
  GARAGE_SIZE,
  ROVER_PRICE,
  STARTING_CREDITS,
} from '../web/rover-pack/collection.mjs'
import { buy, count, empty, item, offer } from '../web/rover-pack/shop.mjs'
import { KINDS } from '../web/rover-pack/kinds.mjs'

const saved = data => collection(JSON.parse(JSON.stringify(data)))
test('a new driver can afford exactly one of all nine models and still has sixty credits', () => {
  assert.equal(ROVER_PRICE, 1000)
  assert.equal(STARTING_CREDITS - ROVER_PRICE, 60)
  assert.equal(KINDS.length, 9)
  for (const { id } of KINDS) {
    const all = collection(null)
    assert.deepEqual(vehicles(all), [])
    const fresh = saved(all)
    assert.deepEqual(vehicles(fresh), [])
    const chosen = addVehicle(fresh, id)
    assert.equal(chosen, id)
    assert.equal(fresh.fleet[id].gift, false)
    assert.equal(fresh.kind, id)
    assert.equal(fresh.current, id)
    assert.equal(vehicles(saved(fresh)).length, 1)
  }
})

test('existing drivers receive once-only stock cars for the missing models and keep choice, wear, flag, art and equipment', () => {
  const g = empty()
  assert.ok(buy(g, 'turbine:1', 2000))
  g.flag = { shape: 'heart' }
  g.art = 'door'
  g.damage = { hits: 3 }
  g.skin = 2
  const old = { v: 2, kind: 'goose', fleet: { goose: g, courier: empty() } }
  const now = collection(old)
  assert.equal(now.current, 'goose')
  assert.equal(vehicles(now).length, 9)
  assert.equal(vehicles(now).filter(v => now.fleet[v.id].gift).length, 7)
  assert.equal(now.fleet.goose.build.turbine, 1)
  assert.equal(now.fleet.goose.flag.shape, 'heart')
  assert.equal(now.fleet.goose.art, 'door')
  assert.equal(now.fleet.goose.damage.hits, 3)
  assert.equal(now.fleet.goose.skin, 2)
  assert.deepEqual(saved(now), now)
  assert.equal(vehicles(collection(null, { legacy: true })).length, 9)
})

test('two copies own different inventories, keep their own setups and qualify for a repeat discount once per part', () => {
  let all = collection(null)
  const first = addVehicle(all, 'courier')
  const a = all.fleet[first]
  const cost = buy(a, 'turbine:1', 2000)
  assert.equal(cost, 120)
  assert.ok(buy(a, 'turbine:2', 2000))
  assert.ok(buy(a, 'tires:mud', 10000))
  Object.assign(a, { art: 'racing', damage: { hits: 1 }, skin: 7 })
  a.modules.launch = true
  a.build.module = 'launch'
  const second = addVehicle(all, 'courier')
  assert.equal(all.current, second)
  assert.equal(all.kind, 'courier')
  assert.equal(vehicles(all)[1].name, 'Courier 02')
  assert.ok(renameVehicle(all, second, 'На снегу'))
  assert.equal(renameVehicle(all, second, 'Courier'), false)
  assert.ok(!renameVehicle(all, '__proto__', 'Unrelated'))
  all = saved(all)
  const b = all.fleet[second]
  assert.equal(count(b), 0)
  assert.equal(b.build.module, undefined)
  assert.deepEqual(b.modules, {})
  assert.equal(b.art, undefined)
  assert.equal(b.damage, undefined)
  assert.notEqual(b.skin, 7)
  const half = key => discount(all, key)
  assert.equal(half('turbine:1'), true)
  assert.equal(half('turbine:3'), false)
  const tire = item(b, 'tires:mud', half)
  assert.equal(tire.price, Math.floor(tire.full / 2))
  assert.equal(buy(b, 'turbine:1', 59, half), 0)
  assert.equal(buy(b, 'turbine:1', 60, half), 60)
  assert.equal(buy(b, 'turbine:1', 600, half), 0)
  assert.equal(offer(b, 'turbine:2', 999, half).act, 'buy')
  assert.equal(all.fleet[first].build.turbine, 2)
  assert.equal(vehicles(all)[1].name, 'На снегу')
  assert.deepEqual(saved(all), all)
})

test('a full garage survives reload, and cannot overwrite the last or current vehicle', () => {
  const all = collection(null)
  assert.equal(addVehicle(all, 'constructor'), null)
  for (let n = 0; n < GARAGE_SIZE; n++) assert.ok(addVehicle(all, 'courier'))
  const original = structuredClone(all)
  assert.equal(addVehicle(all, 'pebble'), null)
  assert.deepEqual(all, original)
  assert.deepEqual(saved(all), all)
  assert.equal(vehicles(all).length, GARAGE_SIZE)
})

test('a manually named build does not steal the label of a factory purchase', () => {
  const all = collection(null)
  const courier = addVehicle(all, 'courier')
  assert.ok(renameVehicle(all, courier, 'courier 02'))
  addVehicle(all, 'courier')
  addVehicle(all, 'courier')
  assert.deepEqual(
    vehicles(saved(all)).map(v => v.name),
    ['courier 02', 'Courier 03', 'Courier 04'],
  )
})
