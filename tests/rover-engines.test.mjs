import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ENGINES,
  full,
  plain,
  spec,
  code,
  decode,
  tidy,
  tach,
} from '../web/rover-pack/upgrades.mjs'
import { buy, open, empty, equip, offer, shelf } from '../web/rover-pack/shop.mjs'
import { engineOf, spec as soundSpec } from '../web/rover-pack/sound/engines.mjs'
import { AT } from '../web/rover-pack/sound/layout.mjs'
import {
  soundLibrary,
  preset,
  encodePreset,
  decodePreset,
} from '../web/rover-pack/sound/presets.mjs'
import { KINDS } from '../web/rover-pack/kinds.mjs'
import { sparesOf } from '../web/rover-pack/damage.mjs'
import { figures } from '../web/rover-pack/figures.mjs'
import { visibleKit } from '../web/rover-pack/public-rover.mjs'
import { equipment } from '../web/rover-pack/profile-look.mjs'
import { evening } from './rover-online-kit.mjs'

const added = ['v6', 'v10', 'v12']

test('workshop step zero appears as Stock and each acquired upgrade keeps its number in driver cards', () => {
  const host = { icon: () => '', asset: value => value }
  for (const e of ENGINES) {
    for (const [stage, step] of e.steps.entries()) {
      const build = { ...plain(), engine: e.id, stage }
      const card = equipment(host, { build }, true)
      assert.ok(card.includes('<b>' + e.name + (stage ? ' +' + stage : ' · Stock') + '</b>'))
      assert.ok(card.includes('<small>' + step.name + '</small>'))
      assert.ok(!card.includes('Stage '))
    }
  }
})

test('the original motor slots use the new workshop prices, and V options have trade-offs', () => {
  assert.deepEqual(
    ENGINES.slice(0, 4).map(e => [e.id, ...e.steps.map(k => k.price)]),
    [
      ['electric', 0, 105, 195, 340],
      ['petrol', 310, 110, 205, 375],
      ['diesel', 190, 105, 200, 340],
      ['v8', 330, 135, 245, 415],
    ],
  )
  for (const { id } of KINDS) {
    const at = engine => spec({ ...plain(), engine }, id)
    const speed = engine => figures({ ...plain(), engine, stage: 3 }, id).top
    assert.ok(at('v6').mass < at('v8').mass && at('v6').grip[7] > at('v8').grip[7])
    assert.ok(speed('v10') > speed('v8') && at('v10').curve[0] < at('v8').curve[0])
    assert.ok(at('v12').mass > at('v8').mass && at('v12').grip[2] > at('v8').grip[2])
    assert.ok(speed('v12') < speed('v10') && speed('v6') < speed('v8'))
    assert.ok(at('diesel').grip[4] > Math.max(...added.map(name => at(name).grip[4])))
  }
})

test('new engines are independent purchases, displayable on every body and strictly saveable', () => {
  const g = empty()
  for (const name of ['v8', ...added]) {
    const keys = shelf(name)
    assert.equal(keys.length, 4)
    assert.equal(offer(g, keys[3], 100000).act, 'first')
    assert.equal(buy(g, keys[3], 100000), 0)
    for (const [stage, key] of keys.entries()) {
      const normal = offer(g, key, 100000).it.price
      assert.equal(offer(g, key, 100000, () => true).it.price, Math.floor(normal / 2))
      assert.equal(buy(g, key, normal - 1), 0)
      assert.equal(buy(g, key, normal), normal)
      assert.equal(buy(g, key, normal), 0)
      assert.equal(g.build.stage, stage)
      assert.equal(g.build.engine, name)
      assert.deepEqual(decode(code(g.build)), g.build)
      assert.deepEqual(open(JSON.parse(JSON.stringify(g))), g)
      for (const { id: kind } of KINDS) {
        const b = { ...full('rain', name), stage }
        assert.deepEqual(visibleKit({ kind, build: b }).build, b)
        assert.deepEqual(
          sparesOf(b)
            .filter(p => p.name.startsWith('engine-'))
            .map(p => p.name),
          ['engine-left', 'engine-right'],
        )
      }
      const p = { ...preset(), engine: name, stage }
      assert.deepEqual(decodePreset(encodePreset(p)), p)
      assert.deepEqual(soundLibrary({ slots: [p] }).slots[0], p)
    }
  }
  assert.ok(equip(g, 'engine:v8:3'))
  assert.equal(open(g).build.engine, 'v8')
  assert.equal(tidy({ engine: 'v16' }).engine, 'electric')
  assert.equal(open({ ...empty(), build: full('rain', 'v12') }).build.engine, 'electric')
})

test('every V voice fills two real banks with the right number of firing events and matching gears', () => {
  assert.equal(AT.CYL, 12)
  for (const name of ['v8', ...added])
    for (let stage = 0; stage < 4; stage++) {
      const build = { engine: name, stage }
      const voice = engineOf(build)
      const desc = soundSpec(build, AT)
      const n = Number(name.slice(1))
      assert.equal(desc.seats.length, n)
      assert.equal(desc.spec[AT.P_CYL], n)
      for (const bank of [0, 1])
        assert.equal(desc.seats.filter(row => row[1] === bank).length, n / 2)
      assert.deepEqual(
        desc.seats.map(row => Math.round(row[0] * 720)).sort((a, b) => a - b),
        Array.from({ length: n }, (_, i) => (720 * i) / n),
      )
      assert.equal(tach(name, 1).gear, voice.tops.length - 1)
    }
})

test('a live mixed V field keeps its builds and agrees on every finish', async () => {
  const e = evening({ seed: 8351 })
  const wanted = ['v6', 'v8', 'v10', 'v12']
  const players = wanted.map((engine, i) =>
    e.person({
      name: 'Torque ' + i,
      delay: 25 + i * 17,
      loadout: { kind: 'courier', skin: i, build: full('rain', engine) },
    }),
  )
  const [host, ...join] = players
  await e.run(1)
  const { code } = await host.wait(
    host.net.host({ track: 0, seats: 4, grid: 4, laps: 1, parts: 'own' }),
  )
  for (const p of join) await p.wait(p.net.join({ kind: 'code', code }))
  host.room.start()
  await e.until(() => players.every(p => p.log.starts.length), 8)
  for (const p of players)
    assert.deepEqual(
      p.log.starts[0].players.map(r => r.loadout.build.engine),
      wanted,
    )
  await e.until(() => players.every(p => p.log.ends.length), 95)
  for (const p of players) {
    assert.deepEqual(p.log.ends[0].results, host.log.ends[0].results)
    assert.equal(p.room.metrics.corrections, 0)
    assert.deepEqual(p.log.errors, [])
  }
  assert.deepEqual(e.failures, [])
})
