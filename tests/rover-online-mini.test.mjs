import { generateKeyPairSync, sign } from 'node:crypto'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BOT_ID, starter, telegramVerifier } from '../web/rover-server/telegram.mjs'
import { store } from '../web/rover-server/store.mjs'
import { hashOf } from '../web/rover-server/hall.mjs'

function fixture() {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  let time = Date.UTC(2027, 0, 1)
  const clock = () => time
  const verifier = telegramVerifier({ publicKey, clock })
  function proof({ id = 123456789123, query = 'local', app = BOT_ID, age = 0 } = {}) {
    const epoch = Math.floor(time / 1000) - age
    const user = JSON.stringify({ id, language_code: 'fa', first_name: 'Private example' })
    const text =
      app +
      ':WebAppData\nauth_date=' +
      epoch +
      '\nquery_id=' +
      query +
      '\nstart_param=room_ABCDE\nuser=' +
      user
    const signature = sign(null, Buffer.from(text), privateKey).toString('base64url')
    return new URLSearchParams({
      query_id: query,
      hash: 'ignored',
      user,
      start_param: 'room_ABCDE',
      auth_date: String(epoch),
      signature,
    }).toString()
  }
  return {
    clock,
    verify: verifier.authenticate,
    proof,
    tick: dt => {
      time += dt
    },
  }
}

test('Mini App accepts only a fresh Telegram signature with the correct ID and unambiguous fields', () => {
  const { verify, proof } = fixture()
  const value = proof()
  const accepted = verify(value)
  assert.ok(accepted)
  assert.equal(accepted.language, 'fa')
  assert.equal(accepted.start, 'room_ABCDE')
  assert.ok(!JSON.stringify(accepted).includes('Private example'))
  assert.equal(telegramVerifier().authenticate(value), null)
  for (const wrong of [
    proof({ age: 305 }),
    proof({ age: -50 }),
    proof({ app: '77' }),
    proof({ id: 0 }),
    value + '&user=second',
    value.replace('room_ABCDE', 'map_3456'),
    '',
    'x'.repeat(8193),
  ])
    assert.equal(verify(wrong), null)
})

test('Telegram launches use one isolated player across WebViews and expire without removing any progress', () => {
  const { clock, verify, proof, tick } = fixture()
  const s = store(':memory:', { rules: 2, now: clock })
  try {
    const { mini } = s
    const local = s.create(hashOf('browser'), 'Racer', 0)
    const p = verify(proof()),
      bind = 'c'.repeat(32)
    const first = mini.open(p, bind)
    assert.equal(first.newDriver, true)
    assert.notEqual(first.tag, local.tag)
    assert.ok(first.key.startsWith('tg2_'))
    assert.equal(mini.open(p, 'a'.repeat(32)), null)
    assert.equal(mini.open(p, bind).tag, first.tag)
    const me = s.byKey(hashOf(first.key))
    assert.equal(first.id, me.id)
    assert.equal(mini.platform(me.id), 'telegram')
    const seed = starter({ garage: { kind: 'loaf' }, credits: 99999, book: { xp: 3000 } })
    assert.equal(seed.credits, 60)
    assert.equal(seed.book.xp, 0)
    assert.ok(s.progress.begin(me.id, seed).ok)
    tick(12 * 3600000 + 1)
    mini.trim()
    assert.equal(s.byKey(hashOf(first.key)), null)
    assert.equal(mini.open(p, bind), null)
    const other = mini.open(verify(proof({ query: 'new-device' })), 'b'.repeat(32))
    assert.equal(other.tag, first.tag)
    assert.equal(other.id, first.id)
    assert.equal(other.rev, 1)
    assert.equal(s.progress.current(me.id).state.garage.kind, 'loaf')
    assert.equal(s.byKey(hashOf('browser')).id, local.id)
    const second = mini.open(verify(proof({ id: 25 })), 'a'.repeat(32))
    assert.notEqual(first.tag, second.tag)
    assert.equal(second.rev, 0)
    s.erase(me.id)
    assert.equal(mini.platform(me.id), undefined)
    assert.equal(s.byKey(hashOf(other.key)), null)
    assert.equal(mini.open(verify(proof({ query: 'new-device' })), 'b'.repeat(32)), null)
    assert.equal(mini.open(verify(proof({ query: 'new-device' })), 'c'.repeat(32)), null)
  } finally {
    s.db.close()
  }
})
import { hall } from '../web/rover-server/hall.mjs'
import { RULES } from '../web/rover-pack/arena.mjs'

test('Telegram follows UTC on a running server and revokes open lines on erase and device rotation', () => {
  const { clock, verify, proof, tick } = fixture()
  const s = store(':memory:', { rules: RULES, now: clock })
  try {
    const bind = 'c'.repeat(32)
    const login = n => s.mini.open(verify(proof({ query: 'webview-' + n })), bind)
    const room = hall({
      world: {},
      store: s,
      now: () => 1,
      date: clock,
      features: { telegram: true },
    })
    const line = key => {
      const sent = [],
        closed = []
      const wire = room.connect({
        send: data => sent.push(JSON.parse(data)),
        close: code => closed.push(code),
        late: 0,
      })
      const send = m => wire.message(JSON.stringify(m))
      send({ op: 'speak', key, protocol: 2, rules: RULES })
      return { closed, sent, wire, ping: () => send({ op: 'ping', stamp: 1 }) }
    }
    const initial = login(0),
      a = line(initial.key)
    assert.equal(a.sent.find(m => m.op === 'ready').me.id, initial.id)
    let latest
    for (let n = 1; n <= 16; n++) {
      tick(50)
      latest = login(n)
    }
    const b = line(latest.key)
    a.ping()
    assert.deepEqual(a.closed, [4003])
    b.ping()
    assert.equal(b.sent.at(-1).op, 'pong')
    tick(12 * 3600000 + 1)
    b.ping()
    assert.deepEqual(b.closed, [4003])
    const again = login(18),
      c = line(again.key)
    assert.equal(again.id, initial.id)
    s.erase(again.id)
    room.renew(again.id)
    assert.equal(c.sent.at(-1).event.me, null)
    assert.equal(room.need(c.wire.line), null)
    c.ping()
    assert.deepEqual(c.closed, [4003])
    assert.equal(s.db.prepare('SELECT count(*) AS n FROM players').get().n, 0)
  } finally {
    s.db.close()
  }
})
