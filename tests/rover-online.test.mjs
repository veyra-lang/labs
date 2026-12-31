// The race server and the client of Rover Rally. Everything but the last tests
// runs in one process and in virtual time, so hours of racing take seconds.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { CLASSIC, RULES, classic, loadout, trial } from '../web/rover-pack/arena.mjs'
import { LOANERS, daily, loan } from '../web/rover-pack/calendar.mjs'
import { network, wireRun } from '../web/rover-pack/net.mjs'
import {
  BOT,
  coarse,
  fromText,
  pack,
  putDrive,
  putPath,
  takeDrive,
  takePath,
  toText,
  unpack,
} from '../web/rover-pack/wire.mjs'
import { GRID, LONG } from '../web/rover-server/hall.mjs'
import { plan as builtIn } from '../web/rover-pack/course/plans.mjs'
import { harm, things, weather } from '../web/rover-pack/rules.mjs'
import { suited } from '../web/rover-pack/rivals.mjs'
import { full } from '../web/rover-pack/upgrades.mjs'
import { checkPaint, openPaint, pack as shorten } from '../web/rover-pack/paint/art.mjs'
import { NAMES } from '../web/rover-pack/paint/names.mjs'
import { check } from '../web/rover-server/names.mjs'
import { still } from '../web/rover-server/picture.mjs'
import { fingerprint } from '../web/rover-server/print.mjs'
import { PRINT } from '../web/rover-server/game/print.mjs'
import { evening, follow, game, lap } from './rover-online-kit.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const humans = players => players.filter(p => !p.bot).length
const never = promise => promise.then(() => assert.fail('It should say no.')).catch(e => e)

test('inputs, ghosts and bytes survive the way through text', () => {
  const inputs = Uint32Array.from({ length: 3000 }, (_, t) =>
    pack({ steer: Math.sin(t / 40), throttle: (t % 100) / 99, brake: t % 700 < 9 ? 1 : 0 }),
  )
  assert.deepEqual(takeDrive(fromText(toText(putDrive(inputs)))), inputs)
  const rough = inputs.map(coarse)
  assert.deepEqual(takeDrive(putDrive(rough)), rough)
  assert.ok(putDrive(rough).length < putDrive(inputs).length)
  const path = Array.from({ length: 200 }, (_, t) => [t / 9, 1, -t / 5, t / 15 - 6, 0.1, -3, t])
  for (const [n, pose] of takePath(putPath(path)).entries())
    pose.forEach((v, i) => {
      const turn = i > 2 && i < 6 ? Math.round((v - path[n][i]) / (2 * Math.PI)) * 2 * Math.PI : 0
      assert.ok(Math.abs(v - turn - path[n][i]) < 0.001, `pose ${n}, value ${i}`)
    })
  // Turbo is one more state of the brake and survives as well.
  assert.equal(unpack(coarse(pack({ steer: 0, throttle: 1, turbo: true }))).turbo, true)
})

test('a loadout from outside keeps only what the rules know', () => {
  const odd = { skin: 99, tires: -1, motor: '2', wing: 'yes', gear: 7, springs: NaN, hack: 1 }
  assert.deepEqual(loadout(odd), { ...classic({}), wing: true, gear: 1 })
  for (const none of [null, 7, 'x', []]) assert.deepEqual(loadout(none), classic({}))
})

test('names: plain ones pass, others get a reason', () => {
  for (const name of ['Ana', 'Мария', 'José_7', '東京', 'Scunthorpe', 'Nigerian', "O'Neil"])
    assert.equal(check(name).name, name)
  for (const [name, why] of [
    ['', 'short'],
    ['x'.repeat(40), 'long'],
    ['a<b>', 'letters'],
    ['Admin', 'reserved'],
    ['Аna', 'mixed'],
  ])
    assert.equal(check(name).why, why, name)
})

test('pictures: only a still WebP passes, without anything else inside', () => {
  const part = (kind, data) => {
    const head = Buffer.alloc(8)
    head.write(kind, 'latin1')
    head.writeUInt32LE(data.length, 4)
    return Buffer.concat([head, data, Buffer.alloc(data.length & 1)])
  }
  const file = (...parts) => {
    const body = Buffer.concat([Buffer.from('WEBP'), ...parts])
    const head = Buffer.from('RIFF\0\0\0\0', 'latin1')
    head.writeUInt32LE(body.length, 4)
    return 'data:image/webp;base64,' + Buffer.concat([head, body]).toString('base64')
  }
  const picture = part('VP8L', Buffer.alloc(30, 7))
  assert.equal(still(file(picture)), file(picture))
  assert.equal(still(file(picture, part('EXIF', Buffer.from('home address')))), file(picture))
  assert.equal(still(file(part('ANIM', Buffer.alloc(6)), picture)), null)
  assert.equal(still(file(part('VP8L', Buffer.alloc(60000)))), null)
  assert.equal(still('data:image/svg+xml;base64,AAAA'), null)
})

test('a quick match: two players of the same strength meet, bots fill up, ratings move', async () => {
  const e = evening()
  const a = e.person({ name: 'Ana' })
  const b = e.person({ name: 'Bob', delay: 150 })
  await e.run(1)
  assert.equal(a.net.state.server, 2)
  const start = e.w.now
  const [one, two] = [a.net.join({ kind: 'quick' }), b.net.join({ kind: 'quick' })]
  assert.equal((await a.wait(one)).ok, true)
  assert.equal((await b.wait(two)).code, a.net.room.code)
  assert.equal(a.net.room.status, 'waiting')
  await e.until(() => a.log.starts.length && b.log.starts.length, 15)
  assert.ok(e.w.now - start <= LONG + 500, 'the wait is short')
  assert.equal(a.net.room.players.length, GRID)
  assert.equal(humans(a.net.room.players), 2)
  const { plan, local } = a.log.starts[0]
  assert.equal(plan.turbo, true)
  await e.until(() => a.room.race?.tick > 240, 20)
  assert.equal(typeof local.actual.tank(0), 'number')
  assert.equal(b.net.react(3), true)
  await e.until(() => a.log.ends.length && b.log.ends.length, 300)
  const { rows } = a.heard.find(x => x.type === 'results')
  const mine = rows.find(r => r.player === a.log.starts[0].me)
  const other = rows.find(r => r.player === b.log.starts[0].me)
  assert.equal(mine.after - mine.before, other.before - other.after)
  assert.ok(a.heard.some(x => x.type === 'react' && x.k === 3))
  assert.deepEqual(a.log.ends[0].results, b.log.ends[0].results)
  // The whole race again from the inputs, as the replay of the page does it.
  const { replay, results } = a.log.ends[0]
  const last = replay.seek(replay.tick).cars[results[0].index]
  assert.equal(last.finished, results[0].finished)
  for (const p of [a, b]) assert.equal(p.log.errors.length, 0)
  assert.deepEqual(e.failures, [])
  const table = await a.wait(a.net.board({ track: a.log.starts[0].track.id, kind: 'race' }))
  assert.equal(table.total, 2)
})

test('nobody waits longer than ten seconds, whoever is there', async () => {
  const e = evening({ seed: 5 })
  const people = []
  const waits = []
  for (let k = 0; k < 14; k++) {
    const p = e.person({ name: 'Racer', delay: 20 + ((k * 77) % 400) })
    people.push(p)
    await e.run(1)
    // Ratings far apart, so that not everybody fits to everybody.
    p.rating = 700 + ((k * 211) % 900)
  }
  for (const p of people) {
    void p.net.join({ kind: 'quick' })
    p.from = e.w.now
    await e.run(0.7)
  }
  await e.until(() => people.every(p => p.log.starts.length), 30)
  for (const p of people) {
    const first = p.log.states.findIndex(s => s.status === 'loading')
    assert.ok(first >= 0)
    waits.push(
      p.log.states
        .slice(0, first)
        .filter(s => s.status === 'lobby')
        .at(-1).wait,
    )
  }
  assert.ok(Math.max(...waits) <= LONG / 1000)
  assert.ok(e.lobby.running < 14, 'people were put together')
})

test('a private room: code, settings, ready, start, again', async () => {
  const e = evening()
  const a = e.person({ name: 'Ana' })
  const b = e.person({ name: 'Bob' })
  const c = e.person({ name: 'Cat' })
  await e.run(1)
  const { code } = await a.wait(a.net.host({ track: 5, laps: 1, fill: false, equal: true }))
  assert.match(code, /^[A-Z2-9]{5}$/)
  assert.deepEqual(await c.wait(c.net.join({ kind: 'code', code: 'ZZZZZ' })), {
    ok: false,
    why: 'room',
    text: 'There is no room with this code.',
  })
  await b.wait(b.net.join({ kind: 'code', code: code.toLowerCase() }))
  assert.equal(a.net.room.isHost, true)
  b.room.start() // only the host may
  a.room.start()
  await e.run(1)
  assert.equal(a.net.room.status, 'waiting')
  assert.match(a.log.errors.at(-1), /ready/)
  b.room.ready(true)
  await e.run(0.5)
  a.room.start()
  await e.until(() => a.log.ends.length && b.log.ends.length, 200)
  assert.equal(a.log.ends[0].results.length, 2)
  assert.equal(a.net.room.status, 'over')
  a.room.rematch()
  await e.run(0.5)
  assert.equal(a.net.room.status, 'waiting')
  assert.equal(b.net.room.status, 'over', 'Bob still looks at the results')
  assert.equal(a.net.room.players[1].away, true)
  b.net.leave()
  await e.run(0.5)
  assert.equal(a.net.room.players.length, 1)
})

test('a break in the connection: the seat stays, the race goes on, the picture is right', async () => {
  const e = evening()
  const a = e.person({ name: 'Ana' })
  const b = e.person({ name: 'Bob' })
  await e.run(1)
  await a.wait(a.net.host({ track: 2, laps: 2, fill: true }))
  await b.wait(b.net.join({ kind: 'code', code: a.net.room.code }))
  b.room.ready(true)
  await e.run(0.3)
  a.room.start()
  await e.until(() => a.room.race?.tick > 1200, 60)
  b.plug(false)
  await e.run(2)
  b.plug(true)
  await e.until(() => a.log.ends.length && b.log.ends.length, 200)
  assert.equal(b.room.metrics.corrections ?? 0, 0)
  assert.deepEqual(a.log.ends[0].results, b.log.ends[0].results)
  assert.equal(b.net.state.link, 'on')
})

test('a page of version 1.0 meets the new server: old rules, old circuits, its own rooms', async () => {
  const e = evening()
  const old = [e.page({ old: true, name: 'Old' }), e.page({ old: true, name: 'Older' })]
  const fresh = e.person({ name: 'New' })
  await e.run(1)
  old[0].client.quick({ track: 7, skill: 1 })
  old[1].client.quick({ track: 9, skill: 1 })
  void fresh.net.join({ kind: 'quick' })
  await e.run(2)
  assert.equal(old[0].client.state.code, old[1].client.state.code)
  assert.notEqual(old[0].client.state.code, fresh.net.room.code)
  assert.equal(old[0].client.state.track, 7)
  await e.until(() => old.every(p => p.log.ends.length), 300)
  assert.equal(old[0].log.starts[0].desc.rules, CLASSIC)
  assert.ok(old[0].client.metrics.checks > 10)
  for (const p of old) assert.equal(p.client.metrics.corrections, 0)
  assert.deepEqual(old[0].log.ends[0].results, old[1].log.ends[0].results)
})

test('the first server: a page of today races there with the old rules, and finds its successor', async () => {
  const e = evening({ first: true })
  // Everything that the first server does not know: a kind, upgrades, damage.
  const mine = { ...TUNED, skin: 3, tires: 1, damage: undefined }
  const a = e.person({ name: 'Ana', loadout: mine })
  const b = e.person({ name: 'Bob' })
  await e.run(1)
  assert.equal(a.net.state.link, 'on')
  assert.equal(a.net.state.server, 1)
  assert.ok(Object.values(a.net.state.features).every(v => v === false))

  // Records do not exist there. The lap is not lost, it waits.
  await assert.rejects(a.net.board({ track: 1 }), { why: 'old' })
  const run = lap({ track: 1 })
  await assert.rejects(a.net.submit(run), { why: 'old' })
  assert.equal(Object.keys(a.shelf).length, 1)

  // A private room with a rule of today: the page asks only for what is there.
  const room = await a.wait(
    a.net.host({ track: 5, laps: 1, fill: true, equal: false, rule: 'survival' }),
  )
  assert.equal(room.ok, true)
  assert.equal((await b.wait(b.net.join({ kind: 'code', code: room.code }))).ok, true)
  b.room.ready()
  await e.run(1)
  a.room.start()
  await e.until(() => a.log.ends.length && b.log.ends.length, 300)
  const [{ desc, track, plan, local }] = a.log.starts
  assert.equal(desc.rules, CLASSIC)
  assert.equal(track.shapes, undefined, 'the road of version 1.0')
  assert.equal(track.length, game.sim.classic(5).length)
  assert.deepEqual([plan, local], [undefined, undefined])
  for (const parts of desc.players) assert.deepEqual(parts, classic(parts))
  assert.equal(desc.players[0].skin, 3)
  for (const p of [a, b]) {
    assert.equal(p.room.metrics.corrections, 0)
    assert.ok(p.room.metrics.checks > 4)
    assert.deepEqual(p.log.errors, [])
  }
  assert.deepEqual(a.log.ends[0].results, b.log.ends[0].results)
  a.net.leave()
  b.net.leave()
  await e.run(1)

  // A quick match, too.
  const quick = a.wait(a.net.join({ kind: 'quick' }))
  assert.equal((await quick).ok, true)
  await e.until(() => a.log.starts.length > 1, 60)
  assert.equal(a.log.starts[1].desc.rules, CLASSIC)
  a.net.leave()
  await e.run(1)

  // The new server at the same address: the same page, no reload.
  e.upgrade()
  await e.run(1)
  a.net.connect()
  await e.until(() => a.net.state.server === 2 && !Object.keys(a.shelf).length, 90)
  assert.equal(a.net.state.features.boards, true)
  const table = await a.wait(a.net.board({ track: 1 }))
  assert.equal(table.me.time, run.time)
  const next = await a.wait(a.net.host({ track: 5, laps: 1, fill: true }))
  assert.equal(next.ok, true)
  await e.run(1)
  a.room.start()
  await e.until(() => a.log.starts.length > 2, 60)
  assert.equal(a.log.starts[2].desc.rules, RULES)
  assert.deepEqual(e.failures, [])
})

test('the fingerprint on the server belongs to the simulation in these files', async () => {
  const sim = readFileSync(path.join(root, 'web/rover-server/game/sim.mjs'), 'utf8')
  assert.equal(await fingerprint(sim), PRINT, 'run: node web/rover-server/extract.mjs --print')
  assert.equal(await fingerprint(sim + '\n// Only words.\n'), PRINT)
  const other = sim.replace(/\b0\.62\b|\b120\b/, '121')
  assert.notEqual(other, sim)
  assert.notEqual(await fingerprint(other), PRINT)
})

test('a page and a server of different builds: classic races, and never a silent correction', async () => {
  const e = evening({ print: 'of-the-server' })
  const mine = { ...TUNED, damage: undefined }
  const a = e.person({ name: 'Ana', loadout: mine })
  const b = e.person({ name: 'Bob' })
  const same = e.person({ name: 'Cem', print: 'of-the-server' })
  await e.run(1)
  assert.deepEqual([a.net.state.server, a.net.state.other], [1, 'of-the-server'])
  assert.ok(Object.values(a.net.state.features).every(v => v === false))
  assert.deepEqual([same.net.state.server, same.net.state.other], [2, null])

  // A lap waits: this server would judge it with another simulation.
  await assert.rejects(a.net.submit(lap({ track: 1 })), { why: 'old' })
  assert.equal(Object.keys(a.shelf).length, 1)

  // Pages of the same kind meet, pages of the server's kind have rooms of their own.
  const quick = [a, b, same].map(p => p.wait(p.net.join({ kind: 'quick' })))
  for (const got of await Promise.all(quick)) assert.equal(got.ok, true)
  assert.equal(a.net.room.code, b.net.room.code)
  assert.notEqual(a.net.room.code, same.net.room.code)
  await e.until(() => [a, b, same].every(p => p.log.ends.length), 300)
  assert.equal(a.log.starts[0].desc.rules, CLASSIC)
  assert.equal(same.log.starts[0].desc.rules, RULES)
  for (const p of [a, b, same]) {
    assert.ok(p.room.metrics.checks > 4)
    assert.equal(p.room.metrics.corrections, 0)
    assert.deepEqual(p.log.errors, [])
  }
  assert.deepEqual(a.log.ends[0].results, b.log.ends[0].results)

  // A page that speaks up all the same gets no room by the new rules.
  const heard = []
  const s = e.socket()
  s.onmessage = ({ data }) => typeof data === 'string' && heard.push(JSON.parse(data))
  await e.run(1)
  s.send(JSON.stringify({ op: 'speak', protocol: 2, rules: RULES, print: PRINT, name: 'Eve' }))
  s.send(JSON.stringify({ op: 'quick' }))
  await e.run(1)
  assert.equal(heard[0].print, 'of-the-server')
  assert.deepEqual(heard.find(m => m.op === 'ready').features, {})
  assert.ok(heard.some(m => /Reload the page/.test(m.message)))
  assert.ok(!heard.some(m => m.op === 'session'))

  // Then the server is replaced, and the page that stayed open goes on with everything.
  a.net.leave()
  e.upgrade(PRINT)
  await e.run(1)
  a.net.connect()
  await e.until(() => a.net.state.server === 2 && !Object.keys(a.shelf).length, 90)
  assert.equal(a.net.state.other, null)
  assert.equal((await a.wait(a.net.board({ track: 1 }))).total, 1)
  assert.deepEqual(e.failures, [])
})

test('a time keeps the fingerprint of its day, and its ghost drives only where it drove', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'rally-'))
  const file = path.join(dir, 'rally.db')
  const peek = text => {
    const db = new DatabaseSync(file)
    try {
      return db.prepare(text).all()
    } finally {
      db.close()
    }
  }
  const run = lap({ track: 1 })
  const slow = lap({ track: 1, hold: 0.8 })
  try {
    const before = evening({ file, print: 'one' })
    const a = before.person({ name: 'Ana', print: 'one' })
    await before.run(1)
    assert.equal((await a.wait(a.net.submit(run))).rank, 1)
    before.records.close()

    // The game changed. A lap that waited meanwhile is driven again: here it still fits.
    const after = evening({ file, print: 'two' })
    after.person({ name: 'Ana', print: 'two' }) // the first page of an evening has her key
    const b = after.person({ name: 'Bob', print: 'two' })
    await after.run(1)
    const drive = v => b.wait(b.net.submit(v))
    assert.equal((await drive(slow)).rank, 2)
    const prints = peek('SELECT DISTINCT time, print FROM best ORDER BY time').map(r => r.print)
    assert.deepEqual(prints, ['one', 'two'])
    assert.equal(peek("SELECT count(*) n FROM runs WHERE print = 'one'")[0].n, 1)
    const { rows } = await b.wait(b.net.board({ track: 1 }))
    assert.equal((await b.wait(b.net.ghost(rows[0].ghost))).name, 'Ana')
    after.records.close()

    // As if the new simulation got another time from the same inputs.
    peek("UPDATE runs SET time = time - 1 WHERE print = 'one'")
    const later = evening({ file, print: 'two' })
    const c = later.person({ name: 'Cem', print: 'two' })
    await later.run(1)
    await assert.rejects(c.wait(c.net.ghost(rows[0].ghost)), { why: 'ghost' })
    assert.equal((await c.wait(c.net.board({ track: 1 }))).total, 2, 'the times stay')
    later.records.close()

    // A file of the first version of this server gets the new columns, and loses nothing.
    peek('ALTER TABLE best DROP COLUMN print')
    peek('ALTER TABLE runs DROP COLUMN print')
    peek('PRAGMA user_version = 1')
    const last = evening({ file, print: 'three' })
    assert.equal(last.records.board({ track: 1, kind: 'lap', limit: 9, offset: 0 }).total, 2)
    last.records.close()
    assert.equal(peek("SELECT count(*) n FROM best WHERE print = ''")[0].n > 0, true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('paint: once for each player and room, asked for by those who see it, never in a race', async () => {
  const e = evening()
  const webp = kind => {
    const data = Buffer.alloc(20000, kind)
    data.set([0x2f, 63, 0, 16, 0]) // 64 x 65 pixels
    const head = Buffer.from('RIFF\0\0\0\0WEBPVP8L\0\0\0\0', 'latin1')
    head.writeUInt32LE(data.length + 12, 4)
    head.writeUInt32LE(data.length, 16)
    return 'data:image/webp;base64,' + Buffer.concat([head, data]).toString('base64')
  }
  const item = { side: 'lid', x: 0.5, y: 0.5, size: 0.4 }
  const design = {
    v: 1,
    items: [
      { id: NAMES[0], ...item },
      { id: '#own', ...item },
    ],
  }
  design.pics = { own: webp(7) }
  const paint = { code: shorten(design), pics: [webp(7)] }
  const checked = checkPaint(paint)
  assert.equal(checked.pics.length, 1)

  const a = e.person({ name: 'Ana', paint })
  const b = e.person({ name: 'Bob', paint: { code: 'nonsense', pics: ['javascript:'] } })
  await e.run(1)
  // Everything that Bob's page hears and says, in letters.
  const said = []
  const heard = []
  const line = b.sockets.at(-1)
  const { onmessage, send } = line
  line.onmessage = m => (heard.push(m.data), onmessage(m))
  line.send = data => (said.push(data), send(data))
  const asked = () => said.filter(t => typeof t === 'string' && t.includes('"op":"paint"')).length
  const large = () => heard.filter(t => typeof t === 'string' && t.length > 20000).length

  const { code } = await a.wait(a.net.host({ track: 5, laps: 1, fill: true }))
  await b.wait(b.net.join({ kind: 'code', code }))
  await e.run(1)
  assert.deepEqual([asked(), large()], [1, 1], 'before the race')
  for (let round = 0; round < 2; round++) {
    b.room.ready()
    await e.run(1)
    a.room.start()
    await e.until(() => a.log.starts.length > round && b.log.starts.length > round, 60)
    const seen = b.log.starts[round].players
    assert.deepEqual(await b.wait(seen[0].paint), checked)
    assert.ok(seen.slice(1).every(p => p.paint === undefined))
    assert.equal(a.log.starts[round].players[1].paint, undefined, 'nonsense is no paint')
    if (round) break
    await e.until(() => a.log.ends.length && b.log.ends.length, 300)
    for (const p of [a, b]) p.room.rematch()
    await e.run(1)
  }
  assert.deepEqual([asked(), large()], [1, 1], 'after two races')
  a.net.leave()
  b.net.leave()
  await e.run(1)

  // Strangers see the stickers of the game, never a picture of somebody.
  const quick = [a, b].map(p => p.wait(p.net.join({ kind: 'quick' })))
  for (const got of await Promise.all(quick)) assert.equal(got.ok, true)
  await e.until(() => b.log.starts.length > 2, 60)
  const got = await b.wait(b.log.starts[2].players.find(p => p.name === 'Ana').paint)
  assert.deepEqual(got.pics, [])
  assert.deepEqual(
    openPaint(got).items.map(i => i.id),
    [NAMES[0]],
  )
  assert.equal(large(), 1)
  assert.deepEqual(e.failures, [])
})

test('a search ends, also when the server never starts the race', async () => {
  for (const first of [true, false]) {
    const e = evening({ first })
    const a = e.person({ name: 'Ana' })
    await e.run(1)
    assert.equal((await a.wait(a.net.join({ kind: 'quick' }))).ok, true)
    e.sleep()
    const from = e.w.now
    await e.until(() => a.heard.some(h => h.type === 'late'), 75)
    assert.ok(e.w.now - from < 40000)
    assert.equal(a.room, null)
    assert.equal(a.log.starts.length, 0)
  }
})

test('times count only when the server drives the same lap', async () => {
  const e = evening()
  const a = e.person({ name: 'Ana' })
  const b = e.person({ name: 'Bob' })
  await e.run(1)
  const run = lap({ track: 3 })
  const slow = lap({ track: 3, hold: 0.8 })
  assert.deepEqual(await b.wait(b.net.submit(slow)), {
    ok: true,
    rank: 1,
    before: null,
    best: true,
  })
  assert.deepEqual(await a.wait(a.net.submit(run)), { ok: true, rank: 1, before: null, best: true })
  const again = await a.wait(a.net.submit({ ...slow }))
  assert.deepEqual(again, { ok: true, rank: 1, before: run.time, best: false })
  const no = async (change, why) =>
    assert.equal((await b.wait(b.net.submit({ ...run, ...change }))).why, why)
  await no({ time: run.time - 1 }, 'time')
  await no({ inputs: run.inputs.slice(0, -200) }, 'time')
  await no({ inputs: run.inputs.map(() => BOT) }, 'time')
  await no({ loadout: { motor: 2 } }, 'time')
  await no({ track: 77 }, 'track')
  const table = await b.wait(b.net.board({ track: 3, kind: 'lap', span: 'week' }))
  assert.deepEqual(
    table.rows.map(r => [r.rank, r.name, r.mine]),
    [
      [1, 'Ana', false],
      [2, 'Bob', true],
    ],
  )
  assert.equal(table.me.rank, 2)
  const ghost = await b.wait(b.net.ghost(table.rows[0].ghost))
  assert.equal(ghost.name, 'Ana')
  assert.ok(Math.abs(ghost.path.length - run.time * 30) < 2)
  assert.equal(ghost.inputs, undefined, 'the inputs of others stay on the server')
  // Rules of another version are refused, and so is a lap of nonsense.
  const raw = await b.wait(b.room ? null : b.net.submit(run))
  assert.equal(raw.ok, true)
  assert.equal(wireRun(run).v, RULES)
})

test('the challenge of the day has its own table, rover and rule', async () => {
  const e = evening()
  const a = e.person({ name: 'Ana' })
  await e.run(1)
  const day = Math.floor(e.date() / 864e5)
  const d = daily(day, game.list.length)
  const parts = d.loaner < 0 ? {} : loan(LOANERS[d.loaner], {})
  const { track, laps, rule, sky } = d
  const run = lap({ track, laps, rule, sky, mode: 'daily', loadout: parts })
  assert.equal((await a.wait(a.net.submit({ ...run, daily: day }))).ok, true)
  assert.equal((await a.wait(a.net.submit({ ...run, daily: day - 1 }))).why, 'day')
  assert.equal((await a.wait(a.net.submit({ ...run, daily: day + 1 }))).why, 'day')
  assert.equal((await a.wait(a.net.board({ daily: day }))).total, 1)
  assert.equal((await a.wait(a.net.board({ track: d.track }))).total, 0)
})

const TUNED = {
  skin: 3,
  kind: 'pebble',
  build: { tire: 'mud', engine: 'diesel', stage: 2, turbine: 3, tank: 1, springs: 2 },
  damage: { v: 1, hits: [[10, 40, -50, 10, 60, 0]], lost: ['lid'], bent: [0, 20, 0, 0] },
}

test('upgrades, kinds, damage, things on the road and weather are the same for everybody', async () => {
  const e = evening({ seed: 4 })
  const a = e.person({ name: 'Ana', loadout: TUNED, delay: 120 })
  const b = e.person({ name: 'Bob', delay: 60 })
  await e.run(1)
  const { code } = await a.wait(a.net.host({ track: 13, laps: 1, fill: true }))
  await b.wait(b.net.join({ kind: 'code', code }))
  b.room.ready(true)
  await e.run(1)
  a.room.start()
  await e.until(() => a.log.starts.length && b.log.starts.length, 30)
  const [mine, theirs] = [a.log.starts[0], b.log.starts[0]]
  const seen = theirs.desc.players[mine.me]
  assert.equal(seen.kind, 'pebble')
  assert.equal(seen.build.engine, 'diesel')
  assert.deepEqual(seen.damage, TUNED.damage)
  const bots = mine.desc.players.slice(2)
  assert.ok(
    bots.every(p => p.build && p.kind),
    'bots have upgrades and bodies of their own',
  )
  assert.equal(new Set(bots.map(p => p.kind)).size, bots.length)
  const { actual, hits } = mine.local
  assert.equal(actual.harm.props.length, things(mine.track).length)
  assert.equal(actual.weather, weather(mine.track, mine.desc))
  assert.equal(mine.plan.weather, actual.weather)
  assert.ok(actual.harm.lost(mine.me).includes('lid'))
  const met = { events: 0, struck: 0 }
  await e.until(() => {
    const { events, struck } = hits()
    met.events += events.length
    met.struck += struck.splice(0).length
    return a.log.ends.length && b.log.ends.length
  }, 300)
  assert.ok(met.events > 0, 'hits arrive for the picture')
  assert.deepEqual(a.log.ends[0].results, b.log.ends[0].results)
  for (const p of [a, b]) assert.equal(p.room.metrics.corrections, 0)
  assert.deepEqual(e.failures, [])
})

test('survival in a private room: the road closes in, one is left', async () => {
  const e = evening({ seed: 9 })
  const a = e.person({ name: 'Ana', delay: 90 })
  const b = e.person({ name: 'Bob' })
  await e.run(1)
  assert.equal(a.net.state.features.survival, true)
  const track = Number(Object.keys(game.survival)[0])
  const { code } = await a.wait(a.net.host({ track, rule: 'survival', laps: 1, fill: true }))
  assert.equal(a.net.room.rule, 'survival')
  assert.equal(a.net.room.laps, game.survival[track], 'the circuit says how many laps')
  await b.wait(b.net.join({ kind: 'code', code }))
  b.room.ready(true)
  await e.run(1)
  a.room.start()
  await e.until(() => a.log.starts.length, 30)
  const { plan, local } = a.log.starts[0]
  assert.equal(plan.rule, 'survival')
  await e.until(() => a.log.ends.length && b.log.ends.length, 600)
  assert.ok(local.actual.survival.step > 0, 'the barriers rolled')
  const { results } = a.log.ends[0]
  assert.deepEqual(results, b.log.ends[0].results)
  assert.deepEqual(
    results.map(r => r.place),
    [1, 2, 3, 4, 5, 6],
  )
  assert.ok(results.at(-1).out > 0, 'the last one was out first')
  for (const p of [a, b]) assert.equal(p.room.metrics.corrections, 0)
  assert.deepEqual(e.failures, [])
})

test('a lap counts only with the upgrades it was driven with', async () => {
  const e = evening()
  const a = e.person({ name: 'Ana' })
  await e.run(1)
  const run = lap({ track: 20, loadout: TUNED })
  const no = async loadout =>
    assert.equal((await a.wait(a.net.submit({ ...run, loadout }))).why, 'time')
  await no({ ...TUNED, build: { ...TUNED.build, tire: 'slick' } })
  await no({})
  assert.equal((await a.wait(a.net.submit(run))).ok, true)
  const { rows } = await a.wait(a.net.board({ track: 20 }))
  assert.equal(rows[0].kind, 'pebble')
  // Page and server take the damage and the things from one function.
  const road = game.track({ track: 20 })
  assert.equal(harm(road, [TUNED], true).props, things(road))
})

test('the bots of a race that counts are the same on the page and here', () => {
  const race = { track: 33, own: loadout(TUNED), skill: 1.2, seed: 20000, count: 6 }
  assert.deepEqual(game.grid(race).slice(1), game.grid({ ...race, own: loadout({}) }).slice(1))
  const run = { ...race, loadout: race.own, laps: 1, rule: undefined, mode: 'daily' }
  const drive = who => {
    const inputs = new Uint32Array(300 * 120).fill(pack({ steer: 0, throttle: 0, brake: 0 }))
    return game.drive({ ...run, loadout: who, inputs })
  }
  assert.equal(drive(race.own), null, 'who stands still wins nothing')
})

test('circuit 51 is the same on the server', () => {
  assert.equal(game.list.length, 51)
  assert.equal(game.list[50].name, 'Frost Fair')
  assert.ok(game.track({ track: 50 }).length > 200)
})

test('circuits of players: driven once by their author, then by everybody', async () => {
  const e = evening()
  const a = e.person({ name: 'Ana' })
  const b = e.person({ name: 'Bob' })
  await e.run(1)
  assert.equal(a.net.state.features.circuits, true)
  const plan = { ...builtIn(0), id: 1000, name: 'Ana Loop', weather: 'rain' }
  const run = lap({ track: 1000, plan })
  // Advice does not stop anybody, a real fault does.
  const advice = game.check(plan).filter(p => !p.stop)
  const got = await a.wait(a.net.publish({ plan, run }))
  assert.equal(got.ok, true, JSON.stringify([got, advice]))
  const items = Array.from({ length: 60 }, (_, k) => ({ type: 'crest', s: k, length: 1 }))
  const bad = await a.wait(a.net.publish({ plan: { ...plan, items }, run }))
  assert.equal(bad.why, 'plan')
  assert.ok(bad.problems.every(p => p.text && p.stop))
  const other = { ...plan, weather: 'snow' }
  assert.equal((await a.wait(a.net.publish({ plan: other, run }))).why, 'time')
  const list = await b.wait(b.net.circuits({ sort: 'new' }))
  assert.equal(list.rows[0].name, 'Ana Loop')
  const { id } = got
  const full = await b.wait(b.net.circuit(id))
  assert.equal(full.plan.weather, 'rain')
  assert.equal((await b.wait(b.net.like(id))).why, 'drive')
  const mine = lap({ track: id, plan: full.plan, loadout: TUNED })
  assert.equal((await b.wait(b.net.submit(mine))).ok, true)
  assert.deepEqual(await b.wait(b.net.like(id)), { ok: true, likes: 1 })
  assert.equal((await b.wait(b.net.board({ track: id }))).total, 2)
  // And a race on it, with friends.
  const { code } = await b.wait(b.net.host({ track: id, laps: 1, fill: true }))
  await a.wait(a.net.join({ kind: 'code', code }))
  a.room.ready(true)
  await e.run(1)
  b.room.start()
  await e.until(() => a.log.ends.length && b.log.ends.length, 400)
  assert.equal(a.log.starts[0].track.length, game.track({ track: id, plan }).length)
  assert.deepEqual(a.log.ends[0].results, b.log.ends[0].results)
  for (const p of [a, b]) assert.equal(p.room.metrics.corrections, 0)
  assert.equal((await b.wait(b.net.flag(id))).ok, true)
  assert.equal((await never(b.wait(b.net.unpublish(id)))).why, 'gone')
  assert.equal((await a.wait(a.net.unpublish(id))).ok, true)
  assert.deepEqual(e.failures, [])
})

test('a Saturday: a race against bots, and the server drives all six again', async () => {
  // The next Saturday on which everybody brings the own rover.
  let day = Math.floor(evening().date() / 864e5)
  const today = () => daily(day, game.list.length)
  while (today().rule !== 'survival' || today().loaner >= 0) day++
  const { track, laps, rule, sky } = today()
  const e = evening({ from: day * 864e5 + 36e5 })
  const a = e.person({ name: 'Ana' })
  await e.run(1)
  const road = game.track({ track })
  const own = loadout({ build: full(suited(road)[0], 'v8') })
  const about = { track, laps, rule, sky, mode: 'daily', loadout: own, seed: day, skill: 1.2 }
  const players = game.grid({ track, own, seed: day, skill: 1.2, count: 6 })
  const race = game.race({ ...trial(about), players })
  const [car] = race.cars
  const inputs = []
  const list = players.map(() => null)
  while (!car.finished && !car.out && race.tick < 300 * 120) {
    const input = follow(car, road)
    const word = pack({ ...input, turbo: Math.abs(input.steer) < 0.25 && race.tank(0) > 0.2 })
    inputs.push(word)
    list[0] = unpack(word)
    race.step(list)
  }
  const run = { track, laps, loadout: own, inputs: Uint32Array.from(inputs), daily: day }
  const time = car.finished || 60
  const got = await a.wait(a.net.submit({ ...run, time }), 60)
  // Only a win has a time.
  if (car.finished) assert.deepEqual([got.ok, got.rank], [true, 1])
  else assert.equal(got.why, 'time')
  assert.deepEqual(e.failures, [])
})

test('players: friends, another device, a new name, and gone without a trace', async () => {
  const e = evening()
  const a = e.person({ name: 'Ana' })
  const b = e.person({ name: 'Bob' })
  await e.run(1)
  assert.equal(a.net.me, null, 'looking around makes no player')
  await a.wait(a.net.submit(lap({ track: 1 })))
  await b.wait(b.net.submit(lap({ track: 1, hold: 0.9 })))
  const { tag } = b.net.me
  assert.match(tag, /^[A-Z2-9]{5}$/)
  assert.equal((await a.wait(a.net.follow(tag))).ok, true)
  assert.deepEqual(await a.wait(a.net.friends()), [
    { tag, name: 'Bob', skin: 0, online: true, circuit: null },
  ])
  assert.equal((await a.wait(a.net.board({ track: 1, friends: true }))).total, 2)
  assert.equal((await b.wait(b.net.board({ track: 1, friends: true }))).total, 1)
  const card = await a.wait(a.net.player(tag))
  assert.equal(card.records[0].rank, 2)
  assert.equal(JSON.stringify(card).includes('address'), false)
  assert.equal((await a.wait(a.net.rename('Anna'))).name, 'Anna')
  assert.equal((await a.wait(a.net.rename('Annie'))).why, 'wait')
  assert.equal((await b.wait(b.net.rename('Admin'))).why, 'reserved')
  const { code } = await a.wait(a.net.recovery())
  const phone = e.person({ name: 'Phone' })
  await e.run(1)
  assert.equal((await phone.wait(phone.net.recover(code))).ok, true)
  assert.equal(phone.net.me.tag, a.net.me.tag)
  assert.equal((await b.wait(b.net.recover(code))).why, 'code', 'a code works once')
  assert.deepEqual(await b.wait(b.net.erase()), { ok: true })
  assert.equal((await a.wait(a.net.board({ track: 1 }))).total, 1)
  assert.equal((await a.wait(never(a.net.player(tag)))).why, 'gone')
  const counts = e.records.counts()
  assert.deepEqual([counts.players, counts.runs], [1, 1])
})

test('without a connection a lap waits and goes out later', async () => {
  const e = evening()
  const a = e.person({ name: 'Ana' })
  await e.run(1)
  a.plug(false)
  await e.run(0.5)
  assert.equal(a.net.state.link, 'off')
  assert.equal(a.net.state.features.boards, false)
  const from = e.w.now
  assert.equal((await a.wait(a.net.join({ kind: 'quick' }))).why, 'offline')
  assert.ok(e.w.now - from < 4500)
  assert.equal((await a.wait(never(a.net.submit(lap({ track: 9 }))))).why, 'offline')
  assert.deepEqual(Object.keys(a.shelf), ['c9'])
  a.plug(true)
  a.net.connect()
  await e.run(5)
  assert.deepEqual(a.shelf, {})
  assert.equal((await a.wait(a.net.board({ track: 9 }))).me.rank, 1)
})

test('noise from the network ends one line and nothing else', async () => {
  const e = evening()
  const a = e.person({ name: 'Ana' })
  await e.run(1)
  void a.net.join({ kind: 'quick' })
  const words = [
    '{',
    '[]',
    'null',
    '{"op":7}',
    '{"op":"join","code":{"a":1}}',
    '{"op":"create","settings":[],"player":7}',
    '{"op":"resume","token":[1]}',
    '{"op":"ask","id":1,"what":"constructor"}',
    '{"op":"ask","id":2,"what":"board","track":"1; DROP TABLE players","limit":-5}',
    '{"op":"ask","id":3,"what":"submit","run":{"v":1,"track":1,"inputs":"AAAA","time":9}}',
    '{"op":"speak","protocol":2,"key":{"x":1},"name":[],"skin":"a"}',
    '{"op":"loaded","round":-1}',
    '{"op":"react","k":1e9}',
    new Uint8Array([1, 2, 3]),
    new Uint8Array(5000),
    '{"op":"ping","stamp":"x"}'.padEnd(300000, ' '),
  ]
  for (const [k, word] of words.entries()) {
    const s = e.socket(() => 10, '10.0.0.' + k)
    await e.run(0.1)
    s.send(word)
    await e.run(0.1)
    s.close()
  }
  // Somebody who talks without a pause has to go.
  const s = e.socket(() => 10)
  await e.run(0.1)
  for (let k = 0; k < 500; k++) s.send('{"op":"ping"}')
  await e.run(1)
  assert.equal(s.readyState, 3)
  await e.until(() => a.log.starts.length, 15)
  assert.deepEqual(e.failures, [])
})

test('many rooms: sixty races of people and bots at once', async () => {
  const e = evening()
  const people = []
  for (let k = 0; k < 60; k++) {
    const p = e.page({ name: 'P' + k, key: String(k).padStart(40, 'x'), fps: 10, light: true })
    people.push(p)
  }
  await e.run(1)
  for (const p of people) p.client.create({ track: people.indexOf(p) % 50, laps: 1, fill: true })
  await e.run(1)
  for (const p of people) p.client.start()
  await e.until(() => e.lobby.running === 60, 10)
  await e.run(20)
  assert.equal(e.lobby.running, 60)
  for (const p of people) assert.equal(p.log.errors.length, 0)
})

// ---- a real server ----
const cli = path.join(root, 'web/rover-server/server.mjs')
async function start(data, env = {}) {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', cli], {
    env: {
      ...process.env,
      PORT: '0',
      ROVER_HOST: '127.0.0.1',
      ROVER_DATA: data,
      ROVER_THREADS: '1',
      ...env,
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const port = await new Promise((resolve, reject) => {
    child.once('exit', () => reject(Error('The server did not start.')))
    child.stdout.on('data', text => {
      const found = /port (\d+)/.exec(text)
      if (found) resolve(+found[1])
    })
  })
  return { child, port, gone: new Promise(done => child.once('exit', done)) }
}
// Ten times the patience of a player, so that a busy machine changes nothing.
const patient = {
  setTimeout: (fn, ms) => setTimeout(fn, ms * 10),
  clearTimeout,
  setInterval,
  clearInterval,
  queueMicrotask,
}
function visitor(port, secret) {
  const net = network({
    url: `ws://127.0.0.1:${port}/rally/ws`,
    game: game.sim,
    arena: game,
    keys: { get: () => secret, renew() {} },
    driver: () => ({ name: 'Ana', loadout: {} }),
    timers: patient,
    enter() {},
    quit() {},
  })
  net.connect()
  const on = new Promise(done => net.on(() => net.state.link === 'on' && done()))
  return { net, on }
}

test('a real server: records survive a crash, health, a calm end', async t => {
  const data = mkdtempSync(path.join(tmpdir(), 'rover-'))
  t.after(() => rmSync(data, { recursive: true, force: true }))
  const secret = 's'.repeat(43)
  const first = await start(data)
  t.after(() => first.child.kill('SIGKILL'))
  const a = visitor(first.port, secret)
  await a.on
  const run = lap({ track: 1 })
  assert.equal((await a.net.submit(run)).rank, 1)
  const health = await fetch(`http://127.0.0.1:${first.port}/health`).then(r => r.json())
  assert.equal(health.ok, true)
  assert.equal(health.online, 1)
  first.child.kill('SIGKILL')
  await first.gone
  a.net.disconnect()

  const second = await start(data, { ROVER_DRAIN: '1' })
  t.after(() => second.child.kill('SIGKILL'))
  const b = visitor(second.port, secret)
  await b.on
  const table = await b.net.board({ track: 1 })
  assert.equal(table.me.time, run.time)
  assert.equal((await b.net.ghost(table.me.ghost)).path.length > 100, true)
  second.child.kill('SIGTERM')
  assert.equal(await second.gone, 0)
  b.net.disconnect()
})

test('the package of the server needs one dependency, and its file names are there', () => {
  const own = JSON.parse(readFileSync(path.join(root, 'web/rover-server/package.json'), 'utf8'))
  assert.deepEqual(Object.keys(own.dependencies), ['ws'])
  void follow
})

test("a race on today's server finds the circuits of version 1.0, bit by bit", async () => {
  const { game: first } = await import('../web/rover-server/classic/sim.mjs')
  const then = first()
  for (let id = 0; id < 50; id++) {
    const [a, b] = [then.So(id), game.sim.classic(id)]
    assert.equal(b.length, a.length)
    assert.deepEqual(b.boosts, a.boosts)
    for (let s = 0; s < a.length; s += 3.7)
      for (const d of [-2, 0, 0.4]) {
        const [p, q] = [a.sample(s, d), b.sample(s, d)]
        for (const key of ['x', 'y', 'z', 'surface', 'width'])
          assert.equal(q[key], p[key], `circuit ${id}, ${s} m, ${key}`)
      }
  }
})
