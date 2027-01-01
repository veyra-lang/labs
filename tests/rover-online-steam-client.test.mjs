// Fixtures only. No local Steam client, App ID, overlay, friends or tickets.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomBytes } from 'node:crypto'
import {
  desktopMode,
  desktopLogin,
  relaunch,
  refresh,
  unavailable,
  validGrant,
} from '../web/rover-pack/mini/session.mjs'
import { steamAwards, steamPresence, steamRoom, steamState } from '../web/rover-pack/mini/steam.mjs'
import { resolveLanguage } from '../web/rover-pack/i18n/languages.mjs'
import { link } from '../web/rover-pack/link.mjs'

const grant = () =>
  Object.freeze({
    ok: true,
    platform: 'steam',
    name: 'Racer',
    id: 4,
    tag: 'RIDGE',
    key: 'st2_' + randomBytes(30).toString('base64url'),
    newDriver: false,
    rev: 3,
  })
const done = () => new Promise(resolve => setImmediate(resolve))
const api = Object.freeze({
  login: grant,
  friends() {},
  invite() {},
  achieve() {},
  presence() {},
  onInvite() {},
})
test('Steam and isolated preview require the packaged origin', () => {
  const shell = { RoverSteam: api }
  const app = new URL('rover://app/index.html')
  const browser = {
    get RoverSteam() {
      throw Error('No browser access')
    },
  }
  for (const location of ['https://app/?mini=steam', 'http://localhost/', 'file:///index.html'])
    assert.equal(desktopMode(new URL(location), browser), null)
  assert.equal(desktopMode(app, shell), 'steam')
  assert.equal(desktopMode(app, {}), 'blocked')
  assert.equal(desktopMode(app, { RoverSteam: { login: grant } }), 'blocked')
  assert.equal(desktopMode(app, { RoverLocalPreview: true }), 'preview')
  assert.equal(desktopMode(app, { ...shell, RoverLocalPreview: true }), 'blocked')
  for (const host of ['app.example.org', 'app:84', 'app.', 'x@app', 'other'])
    assert.equal(desktopMode(new URL('rover://' + host + '/index.html'), shell), 'blocked')
  assert.equal(steamRoom('ABCD2'), true)
  for (const code of ['abcd2', 'ABCD1', 'ABCD2#', 'AB CD2', '', {}, null, undefined])
    assert.equal(steamRoom(code), false)
})
test('Steam exchange checks exact game identity, platform, key class, save revision and launch result', async () => {
  const original = grant()
  assert.ok(validGrant(original, 'steam'))
  assert.equal(validGrant(original, 'telegram'), false)
  for (const bad of [
    { platform: 'telegram' },
    { platform: null },
    { key: 'bad' },
    { name: null },
    { id: 0 },
    { id: '5' },
    { tag: 5 },
    { tag: 'bad' },
    { rev: -1 },
    { newDriver: true },
    { ok: false },
  ]) {
    await assert.rejects(desktopLogin({ login: () => ({ ...original, ...bad }) }, 'test', 2), {
      message: relaunch,
    })
  }
  const result = await desktopLogin(
    {
      login: async (...args) => {
        assert.deepEqual(args, ['local', 2])
        return original
      },
    },
    'local',
    2,
  )
  assert.equal(result.id, original.id)
  await assert.rejects(desktopLogin({ login: () => ({ ok: false, why: 'rules' }) }, 'test', 2), {
    message: refresh,
  })
  await assert.rejects(desktopLogin({ login: () => new Promise(() => {}) }, 'local', 2, 5), {
    message: unavailable,
  })
  await assert.rejects(
    desktopLogin({
      login: () => {
        throw Error('internal')
      },
    }),
    { message: relaunch },
  )
})
test('Steam auto language follows validated locale unless a manual choice exists', () => {
  assert.deepEqual(resolveLanguage('auto', '', ['ru'], 'zh-CN'), {
    language: 'zh-Hans',
    preferred: 'auto',
    source: 'steam',
  })
  assert.deepEqual(resolveLanguage('auto', '', ['ja'], 'xx-ZZ'), {
    language: 'ja',
    preferred: 'auto',
    source: 'browser',
  })
  assert.deepEqual(resolveLanguage('kk', '', ['en'], 'de'), {
    language: 'kk',
    preferred: 'kk',
    source: 'manual',
  })
  assert.equal(resolveLanguage('auto', 'ru', ['en']).source, 'telegram')
})
test('Only confirmed, known Steam achievements get through, once per live session', async () => {
  let approved = null
  const calls = []
  const awards = steamAwards(
    {
      achieve: async id => {
        calls.push(id)
        return true
      },
    },
    () => approved,
  )
  await awards()
  assert.deepEqual(calls, [])
  const real = [
    'FIRST_FINISH',
    'FIRST_WIN',
    'FIRST_MEDAL',
    'FIRST_PUBLISH',
    'FIRST_RANKED',
    'LEVEL_10',
  ]
  approved = ['FIRST_FINISH', 'FIRST_FINISH', 'OTHER', 'LEVEL_60', '__proto__', 42]
  await Promise.all([awards(), awards()])
  assert.deepEqual(calls, ['FIRST_FINISH'])
  approved = real
  await awards()
  await awards()
  assert.deepEqual(calls, real)
  let tries = 0
  approved = ['FIRST_MEDAL']
  const retry = steamAwards({ achieve: async () => ++tries > 1 }, () => approved)
  await retry()
  await retry()
  await retry()
  assert.equal(tries, 2)
})
test('Presence collapses duplicate states and clears delayed invite state after leaving', async () => {
  let release
  const calls = []
  const presence = steamPresence({
    async presence(...args) {
      calls.push(args)
      if (args[1]) await new Promise(resolve => (release = resolve))
      return true
    },
  })
  presence('room')
  presence('room')
  await done()
  presence('room', 'ABCDE')
  presence('room', 'ABCDE')
  presence('menu')
  assert.equal(calls.length, 2)
  release()
  await done()
  assert.deepEqual(calls, [['room'], ['room', 'ABCDE'], ['menu']])
  for (const [screen, expected] of [
    ['home', 'menu'],
    ['player', 'menu'],
    ['rover', 'garage'],
    ['garage', 'garage'],
    ['workshop', 'editor'],
    ['race', 'racing'],
    ['pause', 'racing'],
    ['award', 'results'],
    ['standings', 'results'],
    ['replay', 'results'],
  ])
    assert.equal(steamState(screen), expected)
  assert.equal(steamState('lobby', { ranked: true }), 'ranked')
  assert.equal(steamState('race', null, { plan: { ranked: true } }), 'ranked')
  assert.equal(steamState('lobby', { status: 'waiting' }), 'room')
})
test('Steam transport cannot become a guest or cross over to Telegram', async () => {
  for (const mode of ['wrong', 'missing', 'telegram', 'expired', 'switched', 'old']) {
    const a = grant()
    let closed = 0,
      connections = 0,
      ok = 0
    const ws = {
      readyState: 1,
      bufferedAmount: 0,
      send() {},
      close() {
        this.readyState = 3
      },
      give(m) {
        this.onmessage({ data: JSON.stringify(m) })
      },
    }
    const client = link({
      hold: true,
      print: 'local',
      url: 'ws://local',
      key: () => a.key,
      clientAccount: {
        ...a,
        expire() {
          closed++
        },
      },
      socket() {
        connections++
        return ws
      },
      onHello() {
        ok++
      },
    })
    await done()
    ws.give({ op: 'hello', protocol: 1, upto: mode === 'old' ? 1 : 2, print: 'local' })
    const me = { mini: true, platform: 'steam', tag: a.tag, id: a.id }
    if (mode === 'expired') ws.onclose({ code: 4003 })
    else if (mode !== 'old') {
      ws.give({
        op: 'ready',
        features: { progress: true, steam: mode !== 'missing' },
        me: {
          ...me,
          platform: mode === 'telegram' ? 'telegram' : 'steam',
          id: mode === 'wrong' ? 42 : me.id,
        },
      })
      if (mode === 'switched')
        ws.give({ op: 'event', event: { type: 'me', me: { ...me, platform: 'telegram' } } })
    }
    client.reconnect()
    await done()
    assert.equal(ok, mode === 'switched' ? 1 : 0)
    assert.equal(closed, 1)
    assert.equal(connections, 1)
    assert.equal(client.live, false)
    client.close()
  }
})
