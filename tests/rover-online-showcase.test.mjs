import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { store } from '../web/rover-server/store.mjs'
import { asks } from '../web/rover-server/asks.mjs'
import { hashOf } from '../web/rover-server/hall.mjs'
import { RULES } from '../web/rover-pack/arena.mjs'
import {
  visibleKit,
  standardCode,
  standardStickers,
  checkedWrap,
} from '../web/rover-pack/public-rover.mjs'
import { subjects, SIDE } from '../web/rover-pack/part-pictures.mjs'
import { pack, unpack } from '../web/rover-pack/paint/art.mjs'
import { full } from '../web/rover-pack/upgrades.mjs'
import { addVehicle, collection } from '../web/rover-pack/collection.mjs'
import { career } from '../web/rover-pack/progress/model.mjs'
import { blank } from '../web/rover-pack/driver.mjs'

const kit = {
  kind: 'courier',
  skin: 4,
  flag: { ink: 'aqua', shape: 'heart' },
  build: full('mud', 'v8'),
  level: 15,
}
const art = {
  bare: true,
  items: [
    { side: 'back', id: 'star', x: 0.2, y: 0.5, turn: 47, flip: true },
    { side: 'right', id: '#secret' },
    { side: 'lid', id: 'bolt', size: 0.27, tint: '#c112ab' },
  ],
}
const bare = { tag: 'X', action: 'update', kit, slot: '5'.repeat(32), stickers: pack(art), rev: 0 }
function image(width = 512, metadata = false) {
  const le = n => {
    const b = Buffer.alloc(4)
    b.writeUInt32LE(n)
    return b
  }
  const tag = metadata
    ? Buffer.concat([Buffer.from('EXIF'), le(4), Buffer.from('TEST')])
    : Buffer.alloc(0)
  const pixel = Buffer.concat([
    Buffer.from([47]),
    le((width - 1) | ((width / 2 - 1) << 14)),
    Buffer.from([0]),
  ])
  const body = Buffer.concat([
    Buffer.from('WEBP'),
    tag,
    Buffer.from('VP8L'),
    le(pixel.length),
    pixel,
  ])
  return (
    'data:image/webp;base64,' +
    Buffer.concat([Buffer.from('RIFF'), le(body.length), body]).toString('base64')
  )
}
function example(t) {
  const db = store(':memory:', { rules: RULES })
  t.after(() => db.close())
  const api = asks({ store: db, races: { waiting: 0 }, world: { list: [] } })
  const driver = name => {
    const key = hashOf(name + '-fixture')
    const player = db.create(key, name)
    const c = { same: true, version: 2, open: true, key, player, address: name, wire: { late: 0 } }
    const call = (what, body) => api.answer(c, { what, ...body })
    return { c, player, tag: player.tag, call }
  }
  return { db, a: driver('Aster'), b: driver('Brook') }
}
test('only the body, selected build and stock sticker layout make a default public card', async t => {
  const { db, a, b } = example(t)
  const gone = await b.call('player', { tag: a.tag })
  assert.deepEqual(gone.body.loadout, { skin: 0 })
  const raw = {
    ...kit,
    wear: { secret: 'private' },
    name: 'private',
    art: 'private',
    flag: { ...kit.flag, secret: 'private' },
  }
  assert.deepEqual(visibleKit(raw), kit)
  const outcome = await a.call('showcase', { ...bare, tag: a.tag, kit: raw, image: image() })
  assert.equal(outcome.body.ok, true)
  const result = (await b.call('player', { tag: a.tag })).body
  assert.deepEqual(result.loadout, kit)
  assert.equal(result.wrap, undefined)
  assert.equal(result.stickers, standardCode(pack(art)))
  assert.deepEqual(unpack(result.stickers), unpack(standardStickers(art)))
  assert.deepEqual(
    unpack(result.stickers).items.map(i => i.id),
    ['star', 'bolt'],
  )
  assert.ok(!/private|secret|data:image/.test(JSON.stringify(result)))
  assert.equal(db.profile(a.player.id).races, 0)
})
test('published panels require an owner, consent, safe size and exact edition, and are removed on demand', async t => {
  const { db, a, b } = example(t)
  const request = { ...bare, action: 'publish', tag: a.tag, image: image(512, true), consent: true }
  const show = (extra = {}) => a.call('showcase', { ...request, ...extra })
  assert.equal((await b.call('showcase', request)).why, 'who')
  assert.equal((await show({ consent: false })).why, 'image')
  assert.equal((await show({ image: image(260) })).why, 'image')
  assert.equal((await show({ image: 'https://example.test/' })).why, 'image')
  const { wrap } = (await show()).body
  assert.equal((await b.call('publicWrap', { tag: b.tag, stamp: wrap })).why, 'gone')
  const read = () => b.call('publicWrap', { tag: a.tag, stamp: wrap })
  const profile = async () => (await b.call('player', { tag: a.tag })).body
  assert.equal((await read()).why, 'gone')
  assert.equal((await profile()).wrap, undefined)
  assert.equal((await a.call('player', { tag: a.tag })).body.wrap, wrap)
  db.follow(b.player.id, a.player.id, true)
  assert.equal((await read()).why, 'gone')
  assert.equal((await profile()).wrap, undefined)
  db.follow(a.player.id, b.player.id, true)
  assert.equal((await profile()).wrap, wrap)
  assert.equal((await read()).body.image, checkedWrap(image()))
  db.follow(a.player.id, b.player.id, false)
  assert.equal((await read()).why, 'gone')
  db.follow(a.player.id, b.player.id, true)
  db.progress.restrict(b.c.key)
  assert.equal((await read()).why, 'gone')
  db.progress.grant(b.c.key)
  assert.equal((await b.call('showcase', { action: 'clear', tag: a.tag })).why, 'who')
  assert.ok((await read()).body)
  await show({ action: 'clear' })
  assert.equal((await read()).why, 'gone')
  assert.equal(db.db.prepare('SELECT count(wrap) n FROM public_rovers').get().n, 0)
  const next = (await show()).body.wrap
  await show({ action: 'update', slot: 'a'.repeat(32) })
  assert.equal(db.publicWrap(a.player.id, next), undefined)
  db.progress.restrict(a.c.key)
  assert.equal((await show()).why, 'who')
})
test('a synced garage supplies the equipped parts, never its storage or untrusted substitutes', async t => {
  const { db, a, b } = example(t)
  const all = collection()
  const id = addVehicle(all, 'courier')
  all.fleet[id].skin = 4
  all.fleet[id].name = 'private'
  all.fleet[id].art = 'secret'
  const init = db.progress.begin(a.player.id, career({ credits: 100 }, blank(), all))
  assert.ok(init.ok)
  const state = db.progress.current(a.player.id).state
  assert.equal((await a.call('showcase', { ...bare, tag: a.tag })).why, 'stale')
  await a.call('showcase', { ...bare, rev: init.rev, tag: a.tag })
  const result = (await b.call('player', { tag: a.tag })).body
  assert.deepEqual(result.loadout.build, state.garage.fleet[id].build)
  assert.ok(!/secret|private|files|vault|credits/.test(JSON.stringify(result)))
  assert.deepEqual(db.progress.current(a.player.id).state, state)
})
test('the gallery contains every current tier exactly once', () => {
  assert.equal(SIDE, Math.ceil(Math.sqrt(subjects.length)))
  assert.equal(new Set(subjects).size, subjects.length)
  assert.deepEqual([subjects[15], subjects[16], subjects[80]], ['v8:3', 'tires:road', 'lidar:4'])
  assert.deepEqual(
    subjects.slice(81, 93),
    ['v6', 'v10', 'v12'].flatMap(id => [0, 1, 2, 3].map(n => id + ':' + n)),
  )
  const file = readFileSync(new URL('../web/rover-pack/files/parts.webp', import.meta.url))
  assert.equal(file.subarray(8, 12).toString(), 'WEBP')
})
