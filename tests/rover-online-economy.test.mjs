import test from 'node:test'
import assert from 'node:assert/strict'
import { blank, FIRST_PAY, jobOf, revive, work } from '../web/rover-pack/driver.mjs'
import { code, decode, spec, tidy, full } from '../web/rover-pack/upgrades.mjs'
import { EMOTES, emoteName } from '../web/rover-pack/emotes.mjs'
import { stickerArt } from '../web/rover-pack/room-stickers.mjs'
import { money } from '../web/rover-pack/decals.mjs'
import { MODULES, unlockModules } from '../web/rover-pack/modules.mjs'
import { trial } from '../web/rover-pack/arena.mjs'
import { world } from '../web/rover-server/racer.mjs'
import { rematches, WINDOW } from '../web/rover-server/rematches.mjs'
import { rate } from '../web/rover-server/store.mjs'
import { evening } from './rover-online-kit.mjs'

const game = world()
test('one shelf of 18 safe, distinct, locally drawn stickers', () => {
  const names = Object.keys(EMOTES)
  assert.equal(names.length, 18)
  assert.equal(new Set(names.map(stickerArt)).size, 18)
  for (const name of names) {
    const art = stickerArt(name)
    assert.ok(art.includes(emoteName(name)))
    assert.doesNotMatch(art, /href|<script|foreignObject|<image/i)
  }
  for (const bad of [null, 'constructor', '__proto__', '<img>', ['fire'], {}])
    assert.equal(stickerArt(bad), '')
})

test('exact earnings and one auto-rotating job survive restarts without practice, custom tracks or DNF credit', () => {
  const p = blank()
  const scope = { circuits: game.list.length }
  const run = {
    track: 0,
    mode: 'bots',
    laps: 1,
    finished: 21,
    field: 31,
    place: 2,
    metres: 171,
    count: { cell: 32 },
  }
  for (const patch of [
    { track: -1 },
    { track: 1003 },
    { mode: 'test' },
    { mode: 'built' },
    { finished: 0 },
    { helped: true },
  ]) {
    assert.equal(work(p, { ...run, ...patch }, scope), null)
    assert.equal(jobOf(p).id, 'first')
  }
  assert.equal(work(p, run, scope).credits, FIRST_PAY)
  assert.equal(jobOf(p).id, 'laps')
  assert.equal(work(p, { ...run, laps: 4 }, scope), null)
  const again = revive(JSON.stringify(p))
  assert.equal(jobOf(again).count, 4)
  assert.equal(work(again, run, scope).credits, 10)
  assert.equal(work(again, run, scope).credits, 12)
  for (let i = 0; i < 3; i++) assert.equal(work(again, run, scope), null)
  assert.equal(jobOf(again).count, 1)
  assert.equal(work(again, { ...run, track: 16 }, scope), null)
  assert.equal(work(again, { ...run, track: 66 }, scope).credits, 14)
  assert.equal(work(again, { ...run, metres: 1501 }, scope).credits, 12)
  assert.equal(work(again, run, scope), null)
  assert.equal(work(again, run, scope).credits, 16)
  assert.equal(jobOf(again).id, 'laps')
  assert.equal(jobOf(revive('{"stats":{"races":42}}')).id, 'laps')
  assert.match(money(15, 'gain'), /<\/svg>\+15<\/span>/)
  assert.doesNotMatch(money(15), /\+/)
})

test('ten modules, only one per chassis, finite tuning and ranked setups retain modules and older replays stay unchanged', () => {
  const build = full('rain', 'v8')
  const baseline = spec(build, 'courier')
  const normal = trial({ track: 0, loadout: { kind: 'courier', build } })
  const drive = d => game.race(d).base.data.kit.torque[0]
  const base = drive(normal)
  assert.equal(MODULES.filter(m => m.price).length, 4)
  assert.equal(MODULES.filter(m => m.have).length, 6)
  for (const m of MODULES) {
    const withModule = { ...build, module: m.id }
    const s = spec(withModule, 'courier')
    assert.notDeepEqual(s, baseline)
    assert.deepEqual(decode(code(withModule)), withModule)
    for (const n of [...s.grip, s.torque, s.free, s.turbo.cap, s.turbo.thrust, s.turbo.thirst])
      assert.ok(n > 0 && isFinite(n))
    if (m.id !== 'launch') continue
    const kit = { ...normal, players: [{ ...normal.players[0], build: withModule }] }
    assert.equal(drive(kit), base)
    assert.equal(drive({ ...kit, mode: 'daily', modules: true }), base)
    assert.equal(drive({ ...kit, mode: 'race', modules: true, ranked: true }), base)
    const ranked = { ...kit, mode: 'race', modules: true, ranked: true, trims: ['garage'] }
    assert.ok(Math.abs(drive(ranked) / base - 1.06) < 0.0001)
    assert.ok(Math.abs(drive({ ...ranked, trims: ['sprint'] }) / base - 1.06 * 0.95) < 0.0001)
    assert.equal(drive({ ...kit, mode: 'race' }), base)
    assert.ok(Math.abs(drive({ ...kit, mode: 'race', modules: true }) / base - 1.06) < 0.0001)
  }
  for (const bad of [null, ['launch', 'rain'], 'all', '__proto__', { id: 'launch' }])
    assert.deepEqual(tidy({ ...build, module: bad }), build)
  assert.deepEqual(spec(build, 'courier'), baseline)
})

test('collector unlocks are based on different rovers, tracks and days and survive updates', () => {
  const p = blank()
  const n = game.list.length
  p.won = { courier: 900 }
  p.tops[0] = 4
  p.dailyBest[104] = 54
  p.victories[31] = true
  assert.deepEqual(unlockModules(p, n), [])
  Object.assign(p.won, { loaf: 1, barrow: 1, pebble: 1, skip: 1 })
  assert.deepEqual(unlockModules(p, n), ['Slipstream'])
  for (let i = 0; i < n; i++) {
    p.tops[i] = i < 15 ? 3 : 1
    p.victories[i] = true
    if (i < 7) p.dailyBest[200 + i] = 44
  }
  assert.equal(unlockModules(p, n).length, 5)
  const q = revive(JSON.stringify(p))
  assert.deepEqual(unlockModules(q, n + 5), [])
  assert.equal(Object.keys(q.modules).length, 6)
  assert.ok(q.modules.tour)
})

test('rematches have symmetric, bounded effects, recover after fifteen minutes and do not stop new rivals', () => {
  let t = 100
  const pairs = rematches(() => t, 5)
  const people = [7, 12]
  const field = people.map((player, i) => ({ player, rating: 1000, rated: 0, place: i + 1 }))
  for (const f of [1, 1, 1, 0.5, 0.5, 0]) {
    const matrix = pairs.forGrid(people)
    assert.equal(matrix[0][1], f)
    assert.equal(matrix[1][0], f)
    const result = rate(
      field.map((p, i) => ({
        ...p,
        weights: Object.fromEntries(people.map((id, k) => [id, matrix[i][k]])),
      })),
    )
    assert.deepEqual(result, [1000 + 28 * f, 1000 - 28 * f])
    pairs.count(people, matrix)
  }
  assert.deepEqual(pairs.forGrid([12, 7, 4]), [
    [0, 0, 1],
    [0, 0, 1],
    [1, 1, 0],
  ])
  t += WINDOW
  assert.equal(pairs.weight(7, 12), 1)
  for (let i = 0; i < 100; i++)
    pairs.count(
      [i + 1, i + 2],
      [
        [0, 1],
        [1, 0],
      ],
    )
  assert.equal(pairs.size, 5)
})

test('only own-garage rooms carry a module, even after leaving to equip another chassis', async t => {
  const e = evening()
  t.after(() => {
    e.lobby.cutAll()
    e.records.close()
  })
  const p = e.person({
    name: 'Tuner',
    loadout: { kind: 'courier', build: { ...full(), module: 'rain' } },
  })
  await e.run(1)
  assert.ok((await p.wait(p.net.host({ track: 0, parts: 'own', fill: true, grid: 2 }))).ok)
  p.room.start()
  await e.until(() => p.log.starts.length, 10)
  const { desc } = p.log.starts[0]
  assert.equal(desc.modules, true)
  assert.equal(desc.players[0].build.module, 'rain')
  assert.deepEqual(e.failures, [])
})
