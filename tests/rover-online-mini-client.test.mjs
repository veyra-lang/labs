// Node-only browser contract. No live Telegram SDK, secrets or sockets.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomBytes } from 'node:crypto'
import { bridge, insets } from '../web/rover-pack/mini/bridge.mjs'
import { destination, invitation } from '../web/rover-pack/mini/identity.mjs'
import {
  authorize,
  reopen,
  refresh,
  unavailable,
  webviewNonce,
} from '../web/rover-pack/mini/session.mjs'
import { link } from '../web/rover-pack/link.mjs'

const tick = async () => new Promise(done => setImmediate(done))
function socket() {
  return {
    readyState: 1,
    bufferedAmount: 0,
    post: [],
    send(data) {
      this.post.push(JSON.parse(data))
    },
    close() {
      this.readyState = 3
    },
    give(data) {
      this.onmessage?.({ data: JSON.stringify(data) })
    },
  }
}
const print = 'loopback'
const hello = { op: 'hello', protocol: 1, upto: 2, print }
const ready = { op: 'ready', rules: 2, features: { telegram: true, progress: true } }
const tag = 'FACER'
const launch = () => randomBytes(24).toString('base64url')
const browser = () => randomBytes(16).toString('hex')
const key = () => 'tg2_' + randomBytes(30).toString('base64url')
const auth = () => ({
  url: 'ws://127.0.0.1:8080/rally/ws',
  print,
  rules: 2,
  bind: browser(),
  launch: launch(),
})

test('Telegram launch selects only explicit room or map destinations', () => {
  assert.deepEqual(destination('room_Abc29'), { room: 'ABC29' })
  assert.deepEqual(destination('map_1234'), { map: '1234' })
  assert.deepEqual(destination('map_1099511627776_FACER'), {
    map: '1099511627776',
    challenge: 'FACER',
  })
  for (const v of [
    null,
    [],
    {},
    'room=ABC29',
    'room_ABC29&other=1',
    'map_0001',
    'map_1099511627777',
    'map_1234_00000',
    'driver_FAKE',
    'https://example.com',
  ])
    assert.equal(destination(v), null)
  assert.equal(invitation('room', 'ABC29'), '') // browser module keeps its ordinary links
})
test('Only a random per-WebView nonce survives a launch', () => {
  const saved = new Map()
  const storage = { getItem: k => saved.get(k), setItem: (k, v) => saved.set(k, v) }
  const a = webviewNonce(storage)
  assert.match(a, /^[a-f0-9]{32}$/)
  assert.ok(a === webviewNonce(storage))
  assert.deepEqual([...saved.keys()], ['rover-mini-browser-1'])
  saved.set('rover-mini-browser-1', 'unusable')
  assert.ok(a !== webviewNonce(storage))
  assert.throws(() => webviewNonce({}), { message: reopen })
})
test('The launch proof crosses one anonymous channel only after the feature handshake', async () => {
  const open = socket(),
    options = auth()
  const result = authorize({ ...options, open: () => open })
  open.give(hello)
  assert.deepEqual(Object.keys(open.post[0]).sort(), ['op', 'print', 'protocol', 'rules'])
  open.give(ready)
  const request = open.post[1]
  assert.ok(
    request.what === 'telegram' &&
      request.initData === options.launch &&
      request.bind === options.bind,
  )
  assert.deepEqual(Object.keys(request).sort(), ['bind', 'id', 'initData', 'op', 'what'])
  open.give({
    op: 'answer',
    id: 1,
    body: { tag, platform: 'telegram', id: 3, name: 'Racer', rev: 0, newDriver: true, key: key() },
  })
  assert.equal((await result).tag, tag)
  assert.equal(open.readyState, 3)
})
test('Malformed, stale, non-Telegram or incompatible sessions fail closed without raw errors', async () => {
  for (const [flow, why] of [
    [[{ ...hello, print: 'older' }], refresh],
    [[hello, { ...ready, me: { id: 2 } }], refresh],
    [[hello, { ...ready, features: { progress: true } }], refresh],
    [
      [
        hello,
        ready,
        {
          op: 'answer',
          id: 1,
          body: {
            tag,
            platform: 'telegram',
            id: 1,
            name: 'A',
            rev: 3,
            newDriver: true,
            key: key(),
          },
        },
      ],
      reopen,
    ],
    [
      [
        hello,
        ready,
        {
          op: 'answer',
          id: 1,
          body: {
            tag,
            platform: 'telegram',
            id: 1,
            name: 'A',
            rev: 0,
            newDriver: true,
            key: launch(),
          },
        },
      ],
      reopen,
    ],
    [[hello, ready, { op: 'answer', id: 1, why: 'login', text: launch() }], reopen],
    [[{ op: 'error', message: launch() }], reopen],
    [[], unavailable],
  ]) {
    const ws = socket(),
      result = authorize({ ...auth(), open: () => ws, timeout: 25 })
    flow.forEach(m => ws.give(m))
    await assert.rejects(result, { message: why })
    assert.ok(ws.post.filter(r => r.what === 'telegram').length < 2)
    if (why === refresh)
      assert.equal(
        ws.post.some(r => r.initData),
        false,
      )
    assert.equal(ws.readyState, 3)
  }
  let count = 0
  for (const patch of [
    { url: 'ws://example.com/' },
    { launch: '' },
    { launch: 'x'.repeat(8193) },
    { bind: 'short' },
  ])
    await assert.rejects(
      authorize({
        ...auth(),
        ...patch,
        open() {
          count++
        },
      }),
      { message: reopen },
    )
  assert.equal(count, 0)
})
test('An anonymous ready, a switched player and code 4003 cannot deliver or reconnect', async () => {
  for (const mode of ['anonymous', 'identity', 'other', 'failure', 'close', 'event', 'absent']) {
    let allowed = 0,
      closed = 0,
      connects = 0
    const ws = socket()
    const identity = { tag, id: 5, mini: true, platform: 'telegram' }
    const line = link({
      url: 'ws://local',
      hold: true,
      print,
      key: key(),
      clientAccount: {
        ...identity,
        expire() {
          closed++
        },
      },
      onHello() {
        allowed++
      },
      socket() {
        connects++
        return ws
      },
    })
    await tick()
    ws.give(hello)
    if (mode === 'close') ws.onclose({ code: 4003 })
    else if (mode === 'failure') ws.give({ op: 'error', message: reopen })
    else if (mode === 'event') {
      ws.give({ ...ready, me: identity })
      ws.give({ op: 'event', event: { type: 'me', me: { ...identity, tag: 'ABCD2' } } })
    } else
      ws.give({
        ...ready,
        me:
          mode === 'anonymous'
            ? null
            : mode === 'identity'
              ? { ...identity, id: 6 }
              : mode === 'absent'
                ? { ...identity, mini: false }
                : { ...identity, tag: 'ABC23' },
      })
    assert.equal(closed, 1)
    assert.equal(allowed, mode === 'event' ? 1 : 0)
    assert.equal(line.live, false)
    assert.equal(ws.readyState, 3)
    line.reconnect()
    await tick()
    assert.equal(connects, 1)
    line.close()
  }
})
test('Telegram desktop iframe accepts only Telegram parent UI events, mobile SDK gets one Back action', () => {
  let opened = 0
  const messages = [],
    listener = {},
    props = {}
  const parent = {
    postMessage(value, origin) {
      messages.push([JSON.parse(value), origin])
    },
  }
  const win = {
    innerHeight: 650,
    innerWidth: 390,
    parent,
    document: {
      referrer: 'https://web.telegram.org/k/',
      documentElement: {
        style: { getPropertyValue: n => props[n], setProperty: (n, v) => (props[n] = v) },
      },
    },
    addEventListener(type, fn) {
      listener[type] = fn
    },
  }
  const app = bridge(win, '8.1')
  app.back(() => opened++)
  assert.ok(messages.every(([, origin]) => origin === 'https://web.telegram.org'))
  assert.ok(
    messages.some(
      ([m]) =>
        m.eventType === 'web_app_setup_swipe_behavior' &&
        m.eventData.allow_vertical_swipe === false,
    ),
  )
  const e = {
    source: parent,
    origin: 'https://web.telegram.org',
    data: JSON.stringify({ eventType: 'back_button_pressed' }),
  }
  listener.message({ ...e, origin: 'https://web.telegram.org.example.com' })
  listener.message({ ...e, source: {} })
  assert.equal(opened, 0)
  listener.message(e)
  assert.equal(opened, 1)
  app.back(null)
  listener.message(e)
  assert.equal(opened, 1)
  assert.deepEqual(insets({ top: 21, left: 34 }, { top: 45, right: 12 }, 720, 360, 344), {
    top: 66,
    right: 12,
    bottom: 16,
    left: 34,
  })
  assert.deepEqual(insets({ top: '23px' }, { top: -1, right: 1e9 }, 390, 720), {
    top: 0,
    right: 130,
    bottom: 0,
    left: 0,
  })
  let shown = false,
    handler
  const native = bridge(win, '7.8', {
    onEvent() {},
    BackButton: {
      onClick(fn) {
        handler = fn
      },
      show() {
        shown = true
      },
      hide() {
        shown = false
      },
    },
  })
  native.back(() => opened++)
  assert.equal(shown, true)
  handler()
  native.back(null)
  handler()
  assert.equal(shown, false)
  assert.equal(opened, 2)
})
