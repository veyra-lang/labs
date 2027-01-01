// A full room on the real worker and WebSockets. Loopback and a disposable
// database only. Every seat sends its own steering and receives the same grid.
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { serve } from '../web/rover-server/server.mjs'
import { PRINT } from '../web/rover-server/game/print.mjs'
import { RULES, MOST } from '../web/rover-pack/arena.mjs'
import { HZ, REST, pack, reader, stream, putSpan, writer } from '../web/rover-pack/wire.mjs'

const data = await mkdtemp(path.join(os.tmpdir(), 'rover-full-'))
const all = []
let server
const errors = []
const wait = async (label, fn, seconds = 12) => {
  const end = performance.now() + seconds * 1000
  while (!fn()) {
    if (errors.length) throw Error(errors.join(', '))
    if (performance.now() > end) throw Error('Timed out waiting for ' + label)
    await delay(25)
  }
}
function connect(i) {
  const ws = new WebSocket('ws://127.0.0.1:' + server.port + '/rally/ws')
  const s = { i, ws, send: data => ws.send(JSON.stringify(data)), mask: 0, got: 0 }
  all.push(s)
  ws.on('error', e => errors.push(e.message))
  ws.on('message', (data, binary) => {
    if (binary) {
      const body = reader(data)
      const kind = body.byte()
      body.byte()
      if (kind === 9) {
        s.mask |= body.int()
        s.got++
      }
      return
    }
    const m = JSON.parse(data)
    if (m.op === 'hello')
      s.send({
        op: 'speak',
        protocol: 2,
        rules: RULES,
        print: PRINT,
        key: String(i + 1).padStart(36, 'a'),
        name: 'Driver ' + i,
      })
    if (m.op === 'error' && i !== MOST) errors.push(m.message)
    if (m.op === 'begin') s.send({ op: 'loaded', from: 0, round: m.round })
    if (m.op === 'schedule') s.go = performance.now() + m.delay
    s[m.op] = m
  })
  return s
}
try {
  server = await serve({ host: '127.0.0.1', port: 0, threads: 1, data, log: () => {} })
  assert.equal(server.status().maxRovers, 30)
  const drivers = Array.from({ length: MOST }, (_, i) => connect(i))
  const extra = connect(MOST)
  await wait('handshakes', () => all.every(s => s.ready))
  const player = i => ({
    name: 'Driver ' + i,
    loadout: { kind: i === 29 ? 'pebble' : 'courier', skin: i % 8 },
  })
  const [host] = drivers
  host.send({
    op: 'create',
    settings: {
      seats: MOST,
      grid: MOST,
      track: 0,
      laps: 1,
      fill: false,
      parts: 'own',
      listed: true,
    },
    player: player(0),
  })
  await wait('creation', () => host.state)
  const code = host.state.code
  for (const s of drivers.slice(1)) s.send({ op: 'join', code, player: player(s.i) })
  await wait('30 seats', () => drivers.every(s => s.state?.players.length === MOST))
  extra.send({ op: 'join', code, player: player(MOST) })
  await wait('31st refusal', () => extra.error)
  assert.match(extra.error.message, /full/i)
  host.send({ op: 'start' })
  await wait('countdown', () => drivers.every(s => s.schedule))
  assert.equal(new Set(drivers.map(s => s.begin.me)).size, MOST)
  for (const s of drivers) {
    assert.equal(s.begin.players.length, MOST)
    assert.equal(
      s.begin.players.some(p => p.bot),
      false,
    )
    assert.equal(s.begin.players[s.begin.me].loadout.skin, s.i % 8)
    s.input = stream(REST)
    s.input.set(0, pack({ throttle: 1, steer: (s.i - 15) * 0.01 }))
    s.tick = 0
  }
  const go = host.go
  console.log('30 drivers loaded. No bots. The 31st was refused.')
  while (performance.now() - go < 4300) {
    const t = Math.floor(((performance.now() - go) * HZ) / 1000)
    if (t > 0)
      for (const s of drivers) {
        if (s.tick >= t) continue
        const packet = writer()
          .byte(6)
          .byte(s.begin.round & 255)
        putSpan(packet, s.input, s.tick, t)
        s.ws.send(packet.done())
        s.tick = t
      }
    await delay(38)
  }
  await wait('all 30 input bits and checksum', () =>
    drivers.every(s => s.mask === 2 ** (MOST + 1) - 1),
  )
  console.log('All seats received the high input and checksum bits.', server.status())
  // Exercise the server handoff to the pilot for unresponsive clients. Every
  // socket stays connected through the actual finish and the results.
  await wait('finish', () => drivers.every(s => s.end), 100)
  assert.equal(host.end.results.length, MOST)
  assert.equal(new Set(host.end.results.map(r => r.place)).size, MOST)
  assert.ok(host.end.results.every(r => r.finished > 0))
  for (const s of drivers) assert.deepEqual(s.end.results, host.end.results)
  assert.deepEqual(errors, [])
  console.log(
    'All 30 clients received identical results. Frames per client',
    Math.min(...drivers.map(s => s.got)),
  )
} finally {
  for (const s of all) s.ws.terminate()
  await server?.close()
  await rm(data, { recursive: true, force: true })
}
