import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { createRequire } from 'node:module'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { serve } from '../web/rover-server/server.mjs'
import { PRINT } from '../web/rover-server/game/print.mjs'
import { SERVER } from '../web/rover-pack/address.mjs'
import { STEAM_IDENTITY, STEAM_ORIGIN } from '../web/rover-server/steam.mjs'
import { platform } from '../tools/rover-steam/adapter.cjs'
import { social, launchId } from '../tools/rover-steam/friends.cjs'
import { firstParty } from '../tools/rover-steam/bridge.cjs'
import { ORIGIN, IDENTITY, URL_RALLY, authenticate } from '../tools/rover-steam/verify.cjs'
const Ws = createRequire(new URL('../web/rover-server/server.mjs', import.meta.url))('ws')
const member = 103582791429521412n
function services() {
  let joined,
    hidden = 0,
    released = 0,
    overlay = 0,
    invites = 0,
    signal,
    grants = [],
    writes = []
  const metadata = {}
  const lobby = {
    id: member,
    leave() {
      released++
    },
    setJoinable(on) {
      if (!on) hidden++
      return true
    },
    openInviteDialog() {
      invites++
    },
    getData: key => metadata[key],
    setData(k, v) {
      metadata[k] = v
      return true
    },
    deleteData(k) {
      delete metadata[k]
      return true
    },
  }
  const game = {
    localplayer: { setRichPresence: (...parts) => writes.push(parts) },
    overlay: {
      activateDialog: k => {
        assert.equal(k, 0)
        overlay++
      },
    },
    matchmaking: {
      createLobby: async (type, size) => {
        assert.equal(type, 0)
        assert.equal(size, 30)
        return lobby
      },
      joinLobby: async id => {
        joined = id
        return lobby
      },
    },
    callback: {
      register: (event, cb) => {
        signal = cb
        return {
          disconnect() {
            signal = null
          },
        }
      },
    },
    apps: { currentGameLanguage: () => 'german' },
    achievement: {
      isActivated: () => false,
      activate: id => {
        grants.push(id)
        return true
      },
    },
    stats: { store: () => true },
  }
  return {
    game,
    lobby,
    metadata,
    writes,
    grants,
    status: () => ({ joined, hidden, released, overlay, invites, signal }),
  }
}
test('Steam prompts need the packaged main frame and a real, allowlisted application URL', () => {
  const frame = { url: 'rover://app/index.html' },
    contents = { isDestroyed: () => false, mainFrame: frame }
  assert.equal(firstParty(contents, frame), true)
  assert.equal(firstParty(contents, { ...frame }), false)
  for (const url of [
    'file:///index.html',
    'https://app/index.html',
    'rover://app/unknown',
    'rover://app:50/index.html',
  ]) {
    frame.url = url
    assert.equal(firstParty(contents, frame), false)
  }
  assert.equal(IDENTITY, STEAM_IDENTITY)
  assert.equal(ORIGIN, STEAM_ORIGIN)
  assert.equal(URL_RALLY, SERVER)
})
test('Only explicit invite opens a private native friend picker, clearing the code when leaving', async () => {
  const { game, status, metadata, writes } = services()
  const party = social(game, { GameLobbyJoinRequested: 8 }, () => {})
  assert.equal(await party.invite('AT9EC'), false)
  assert.equal(party.presence('room'), true)
  assert.equal(status().invites, 0)
  assert.equal(party.friends(), true)
  assert.equal(status().overlay, 1)
  assert.equal(await party.invite('AT9EC'), true)
  assert.equal(metadata.room, 'AT9EC')
  assert.equal(status().invites, 1)
  assert.equal(JSON.stringify(writes).includes('AT9EC'), false)
  party.presence('racing')
  assert.equal(metadata.room, undefined)
  assert.equal(status().released, 1)
  assert.equal(status().hidden, 1)
  party.close()
  assert.equal(status().signal, null)
})
test('Steam invite callback and cold launch request the same confirmation and ignore foreign metadata', async () => {
  const { game, status, metadata } = services()
  const incoming = []
  const party = social(game, { GameLobbyJoinRequested: 8 }, code => incoming.push(code))
  assert.equal(launchId(['+connect_lobby', 'invalid']), null)
  assert.equal(await party.receive(member), false)
  Object.assign(metadata, { room: 'BY2CD', game: 'rover/1' })
  assert.equal(await party.route(['game', '+connect_lobby', String(member)]), true)
  status().signal({ lobby_steam_id: member })
  await new Promise(setImmediate)
  assert.deepEqual(incoming, ['BY2CD', 'BY2CD'])
  assert.equal(status().released, 3)
  let send
  game.matchmaking.createLobby = () =>
    new Promise(ok => {
      send = ok
    })
  party.presence('room')
  const prompt = party.invite('BY2CD')
  party.presence('menu')
  send({ leave() {} })
  assert.equal(await prompt, false)
  assert.equal(status().invites, 0)
  party.close()
})
test('Desktop ticket exchange uses a loopback Rover server and cancels each synthetic ticket, including on failure', async t => {
  let grants = 0,
    cancels = 0
  const data = await mkdtemp(join(tmpdir(), 'rr-desktop-'))
  const s = await serve({
    data,
    port: 0,
    host: '127.0.0.1',
    threads: 1,
    log: () => {},
    origins: ['https://example.invalid'],
    steam: {
      async authenticate(ticket) {
        assert.equal(ticket.length, 140)
        grants++
        return {
          id: '76561198000000001',
          stamp: String(grants).padStart(64, 'a'),
          expires: Date.now() + 300000,
        }
      },
    },
  })
  t.after(async () => {
    await s.close(0)
    await rm(data, { recursive: true, force: true })
  })
  class Local extends Ws {
    constructor(_, opts) {
      super('ws://127.0.0.1:' + s.port + '/rally/ws', opts)
    }
  }
  const { game, grants: awards } = services()
  game.auth = {
    getAuthTicketForWebApi: async identity => {
      assert.equal(identity, IDENTITY)
      return { getBytes: () => Buffer.alloc(70, 2), cancel: () => cancels++ }
    },
  }
  const app = platform(game, { GameLobbyJoinRequested: 8 }, Local, [], () => {})
  assert.equal(app.achieve('FIRST_WIN'), false)
  const a = await app.login(PRINT, 2)
  assert.equal(a.ok, true)
  assert.equal(a.language, 'de')
  assert.equal(a.platform, 'steam')
  assert.equal(a.newDriver, true)
  assert.equal(cancels, 1)
  assert.equal(app.achieve('FIRST_WIN'), true)
  assert.equal(app.achieve('FIRST_WIN'), true)
  assert.equal(app.achieve('Unknown'), false)
  assert.deepEqual(awards, ['FIRST_WIN'])
  const b = await app.login(PRINT, 2)
  assert.equal(b.id, a.id)
  assert.notEqual(b.key, a.key)
  const x = await authenticate(
    game,
    class extends EventEmitter {
      constructor() {
        super()
        queueMicrotask(() => this.emit('error', Error('offline')))
      }
      close() {}
    },
    PRINT,
    2,
  )
  assert.equal(x.ok, false)
  assert.equal(grants, 2)
  assert.equal(cancels, 3)
  app.close()
})
