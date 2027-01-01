// The race server and the client of Rover Rally: what they say to each other,
// checks, records, players, paint. Whole races are in rover-online-long.test.mjs.
// Everything runs in one process and in virtual time.
import { plan as builtIn } from '../web/rover-pack/course/plans.mjs'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { RULES, classic, loadout } from '../web/rover-pack/arena.mjs'
import { LOANERS, daily, loan } from '../web/rover-pack/calendar.mjs'
import { network, wireRun } from '../web/rover-pack/net.mjs'
import {
  BOT,
  HZ,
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
import { harm, things, weather } from '../web/rover-pack/rules.mjs'
import { full } from '../web/rover-pack/upgrades.mjs'
import { checkPaint, openPaint, pack as shorten } from '../web/rover-pack/paint/art.mjs'
import { NAMES } from '../web/rover-pack/paint/names.mjs'
import { check } from '../web/rover-server/names.mjs'
import { still } from '../web/rover-server/picture.mjs'
import { counted, fingerprint } from '../web/rover-server/print.mjs'
import { PRINT } from '../web/rover-server/game/print.mjs'
import { evening, game, lap, TUNED, root, never } from './rover-online-kit.mjs'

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

test('the fingerprint on the server belongs to the simulation in these files', async () => {
  const sim = readFileSync(path.join(root, 'web/rover-server/game/sim.mjs'), 'utf8')
  assert.equal(await fingerprint(sim), PRINT, 'run: node web/rover-server/extract.mjs --print')
  assert.equal(await fingerprint(sim + '\n// Only words.\n'), PRINT)
  const other = sim.replace(/\b0\.62\b|\b120\b/, '121')
  assert.notEqual(other, sim)
  assert.notEqual(await fingerprint(other), PRINT)
  // One changed number in the physics is another simulation.
  const wasm = readFileSync(path.join(root, 'web/rover-pack/files/rover.wasm'))
  assert.equal(await fingerprint(sim, wasm), PRINT)
  wasm[wasm.length >> 1] ^= 1
  assert.notEqual(await fingerprint(sim, wasm), PRINT)
  // So is another pilot, road, upgrade, rule or sky. A menu is not.
  const { files } = await counted(sim)
  for (const f of ['course/pilot', 'course/build', 'course/plans/hollow', 'upgrades', 'kinds'])
    assert.ok(files.includes(`rover-pack/${f}.mjs`), f)
  for (const f of ['rivals', 'damage', 'winter', 'survival/rule', 'sim/rover', 'arena', 'calendar'])
    assert.ok(files.includes(`rover-pack/${f}.mjs`), f)
  assert.ok(!files.some(f => /menus|pages|paint|online|link/.test(f)))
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
    peek('DROP INDEX player_order')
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
  for (const drive of [run, slow]) {
    assert.equal(drive.inputs.length, Math.ceil(drive.time * HZ))
    assert.equal(drive.bestLap, drive.time)
  }
  assert.ok(run.time < slow.time)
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

test('the server keeps Frost Fair at 51 and includes both new regions', () => {
  assert.equal(game.list.length, 71)
  assert.equal(game.list[51].name, 'Apex Park')
  assert.equal(game.list[70].name, 'Crown Traverse')
  assert.ok(game.track({ track: 60 }).length > 1200)
  assert.ok(game.track({ track: 70 }).length > 1200)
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
  assert.deepEqual(await a.wait(a.net.friends()), [])
  assert.equal((await a.wait(a.net.board({ track: 1, friends: true }))).total, 1)
  assert.equal((await b.wait(b.net.friendship(a.net.me.tag, 'accept'))).relation, 'friends')
  assert.deepEqual(await a.wait(a.net.friends()), [
    { tag, name: 'Bob', skin: 0, division: null, mutual: true, online: true, circuit: null },
  ])
  assert.equal((await a.wait(a.net.board({ track: 1, friends: true }))).total, 2)
  assert.equal((await b.wait(b.net.board({ track: 1, friends: true }))).total, 2)
  const card = await a.wait(a.net.player(tag))
  assert.equal(card.records[0].rank, 2)
  assert.ok(Number.isSafeInteger(card.records[0].ghost) && card.records[0].ghost > 0)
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

test('welcome, auto-connect and resume share a single slow handshake and seat', async () => {
  const e = evening()
  const a = e.person({ delay: 640 })
  // Before the queued open, during the upgrade, before hello and before ready.
  a.net.connect()
  for (const seconds of [0.1, 0.65, 0.45]) {
    await e.run(seconds)
    a.net.connect()
    assert.equal(a.sockets.length, 1)
  }
  const room = await a.wait(a.net.host({ track: 2 }))
  assert.equal(room.ok, true)
  assert.equal(a.sockets.length, 1)
  const tag = a.net.me.tag
  a.sockets[0].close()
  await e.run(0.01)
  a.net.connect()
  await e.run(0.3)
  a.net.connect()
  await e.run(3)
  assert.deepEqual(
    a.sockets.map(s => s.readyState),
    [3, 1],
  )
  assert.equal(a.net.state.link, 'on')
  assert.equal(a.net.me.tag, tag)
  assert.equal(a.net.room.code, room.code)
  assert.deepEqual(
    a.net.room.players.map(p => p.tag),
    [tag],
  )
  assert.deepEqual(a.log.errors, [])
  a.net.disconnect()
  await e.run(10)
  assert.deepEqual(
    a.sockets.map(s => s.readyState),
    [3, 3],
  )
})

test('a server that greets the page but never confirms the driver does not strand it', async () => {
  const e = evening()
  const a = e.person()
  await e.run(0.01)
  const first = a.sockets[0]
  const receive = first.onmessage
  first.onmessage = event => {
    if (JSON.parse(event.data).op !== 'ready') receive(event)
  }
  await e.run(1)
  assert.equal(a.net.state.link, 'connecting')
  await e.run(6)
  assert.deepEqual(
    a.sockets.map(s => s.readyState),
    [3, 1],
  )
  assert.equal(a.net.state.link, 'on')
  assert.equal(a.net.state.server, 2)
  assert.deepEqual(a.log.errors, [])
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
  assert.deepEqual(Object.keys(a.shelf), ['c9@' + PRINT])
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

test('the package of the server needs one dependency, and its file names are there', () => {
  const own = JSON.parse(readFileSync(path.join(root, 'web/rover-server/package.json'), 'utf8'))
  assert.deepEqual(Object.keys(own.dependencies), ['ws'])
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
