import test from 'node:test'
import assert from 'node:assert/strict'
import { steamVerifier, steamAchievements } from '../web/rover-server/steam.mjs'
import { store } from '../web/rover-server/store.mjs'
import { hashOf } from '../web/rover-server/hall.mjs'
import { starter } from '../web/rover-server/telegram.mjs'
const appId = 8123456,
  publisherKey = 'fixture_'.repeat(4),
  ticket = 'ad'.repeat(200)
const id = '76561198000000001'
function api(options = {}) {
  const calls = []
  const reply = p => ({ ok: true, text: async () => JSON.stringify(p) })
  const request = async (url, params) => {
    calls.push([url, params])
    assert.equal(url.origin, 'https://partner.steam-api.com')
    assert.equal(params.redirect, 'error')
    assert.equal(url.searchParams.get('appid'), String(appId))
    assert.equal(url.searchParams.has('key'), false)
    assert.equal(params.headers['x-webapi-key'], publisherKey)
    switch (url.pathname) {
      case '/ISteamUserAuth/AuthenticateUserTicket/v1/':
        assert.equal(url.searchParams.get('identity'), 'rover-rally')
        assert.equal(url.searchParams.get('ticket'), ticket)
        return reply({ response: { params: { result: 'OK', steamid: id, ...options.player } } })
      case '/ISteamUser/CheckAppOwnership/v4/':
        assert.equal(url.searchParams.get('steamid'), id)
        return reply({
          appownership: {
            permanent: false,
            ownersteamid: '76561198000000002',
            ownsapp: true,
            ...options.license,
          },
        })
    }
    throw Error('Unexpected request')
  }
  return { calls, auth: steamVerifier({ appId, publisherKey, request }) }
}
test('Steam requires an explicit app, a server verifier and active ownership, including a shared license', async () => {
  assert.equal(steamVerifier(), null)
  assert.throws(() => steamVerifier({ appId: 480, publisherKey }))
  assert.throws(() => steamVerifier({ appId }))
  const { auth, calls } = api()
  assert.equal(await auth.authenticate({ id }), null)
  assert.equal(calls.length, 0)
  const r = await auth.authenticate(ticket)
  assert.equal(r.id, id)
  assert.equal(calls.length, 2)
  assert.match(r.stamp, /^[a-f0-9]{64}$/)
  for (const options of [
    { player: { steamid: Number(id) } },
    { player: { result: 'Pending' } },
    { player: { publisherbanned: true } },
    { license: { ownsapp: false } },
  ])
    assert.equal(await api(options).auth.authenticate(ticket), null)
  for (const request of [
    async () => {
      throw Error('Unavailable')
    },
    async () => ({ ok: false }),
    async () => ({ ok: true, text: async () => '<no reply>' }),
  ])
    assert.equal(await steamVerifier({ appId, publisherKey, request }).authenticate(ticket), null)
})
test('Automatic Steam identity never silently joins a browser or Telegram career, even for the same display name', async t => {
  const s = store(':memory:', { rules: 2 })
  t.after(() => s.close())
  const login = await api().auth.authenticate(ticket)
  const local = s.create(hashOf('browser'), 'Racer', 0)
  const mini = s.mini.open(
    { id: '123412341234', stamp: 'b'.repeat(64), expires: login.expires },
    '2'.repeat(32),
  )
  assert.equal(mini.platform, 'telegram')
  const a = s.mini.open(login, 'e'.repeat(32), 'steam')
  assert.ok(a.key.startsWith('st2_'))
  assert.equal(a.platform, 'steam')
  assert.equal(s.mini.platform(a.id), 'steam')
  assert.equal(s.mini.platform(mini.id), 'telegram')
  assert.equal(new Set([local.id, a.id, mini.id]).size, 3)
  assert.equal(s.mini.open(login, 'd'.repeat(32), 'steam'), null)
  assert.equal(s.progress.begin(a.id, starter({ garage: { kind: 'picnic' } })).ok, true)
  const b = s.mini.open({ ...login, stamp: 'a'.repeat(64) }, '2'.repeat(32), 'steam')
  assert.equal(b.id, a.id)
  assert.equal(b.newDriver, false)
  assert.equal(s.progress.current(b.id).state.garage.kind, 'picnic')
  assert.equal(s.progress.head(local.id), undefined)
  assert.equal(s.progress.head(mini.id), undefined)
  assert.equal(s.progress.allowed(b.id, hashOf(mini.key)), false)
  s.erase(a.id)
  assert.equal(s.byKey(hashOf(b.key)), null)
  assert.ok(s.byKey(hashOf(mini.key)))
})
test('Steam achievements derive from saved facts rather than an unlock list on the client', () => {
  assert.deepEqual(steamAchievements({}, {}, 0), [])
  assert.deepEqual(
    steamAchievements(
      { rated: 1 },
      { feats: { finish: 1 }, stats: { wins: 1 }, tops: { 1: 2 }, xp: 1000000 },
      1,
    ),
    ['FIRST_FINISH', 'FIRST_WIN', 'FIRST_MEDAL', 'FIRST_PUBLISH', 'FIRST_RANKED', 'LEVEL_10'],
  )
  assert.deepEqual(steamAchievements({}, { dailyMedal: { 20820: 2 } }, 0), ['FIRST_MEDAL'])
})
