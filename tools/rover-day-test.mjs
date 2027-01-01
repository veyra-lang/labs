// 101 real WebSockets in the non-contact daily challenge, plus an unrelated
// room. Uses a temporary database and a loopback listener only.
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { RULES } from '../web/rover-pack/arena.mjs'
import { daily, DAILY_RIVALS, today } from '../web/rover-pack/calendar.mjs'
import { COURSE_COUNT } from '../web/rover-pack/course/catalog.mjs'
import { PRINT } from '../web/rover-server/game/print.mjs'
import { hashOf } from '../web/rover-server/hall.mjs'
import { serve } from '../web/rover-server/server.mjs'
import { store } from '../web/rover-server/store.mjs'

const data = await mkdtemp(path.join(tmpdir(), 'rover-day-'))
const size = DAILY_RIVALS + 1
const key = i => String(i + 1).padStart(40, 'd')
const challenge = daily(today(), COURSE_COUNT)
const errors = []
const all = []
let server
function connect(i) {
  const ws = new WebSocket('ws://127.0.0.1:' + server.port + '/rally/ws')
  const s = { ws, send: data => ws.send(JSON.stringify(data)), bytes: 0, frames: 0 }
  all.push(s)
  ws.on('error', e => errors.push(e.message))
  ws.on('message', (raw, binary) => {
    if (binary) return
    const msg = JSON.parse(raw)
    if (msg.op === 'hello')
      s.send({ op: 'speak', protocol: 2, rules: RULES, print: PRINT, key: key(i) })
    if (msg.op === 'ready') s.ready = msg
    if (msg.op === 'state') s.room = msg
    if (msg.op === 'error') errors.push(msg.message)
    if (msg.event?.type === 'day-live') {
      const { day, roster, frame } = msg.event
      assert.equal(day, challenge.day)
      assert.ok(frame.length <= size)
      if (roster) s.roster = roster
      assert.equal(frame.length, s.roster.length)
      if (frame.length !== size) return
      s.frames++
      s.bytes += raw.length
      assert.ok(raw.length < (roster ? 8500 : 4600))
    }
  })
  return s
}
async function wait(test) {
  const until = performance.now() + 8000
  while (!test()) {
    assert.deepEqual(errors, [])
    if (performance.now() > until) throw Error('Daily roster did not converge: ' + String(test))
    await delay(40)
  }
}
try {
  // Seed distinct test profiles. Production keeps its per-address signup
  // and connection limits even though this test runs on one loopback IP.
  const records = store(path.join(data, 'rally.db'), { rules: RULES, print: PRINT })
  for (let i = 0; i <= size; i++) records.create(hashOf(key(i)), 'Driver ' + i)
  records.close()
  server = await serve({
    host: '127.0.0.1',
    port: 0,
    threads: 1,
    perAddress: size + 3,
    data,
    log: () => {},
  })
  const drivers = Array.from({ length: size }, (_, i) => connect(i))
  const host = connect(size)
  const duplicate = connect(0)
  await wait(() => all.every(s => s.ready?.features.dayLive))
  host.send({
    op: 'create',
    settings: { track: 0, laps: 1, seats: 2 },
    player: { name: 'Host', loadout: { kind: 'courier', skin: 0 } },
  })
  await wait(() => host.room)
  const start = performance.now()
  for (let cycle = 0; cycle < 20; cycle++) {
    const cast = i => ({
      op: 'day',
      day: challenge.day,
      track: challenge.track,
      skin: i % 8,
      kind: i % 4,
      pose: [cycle * 24, cycle * 100 + Math.floor(i / 5) * 120, ((i % 5) - 2) * 55, 0, 0, 0, 0],
    })
    for (const [i, s] of drivers.entries()) s.send(cast(i))
    if (cycle) duplicate.send(cast(0))
    host.send(cast(1))
    await delay(200)
  }
  await wait(() => drivers.every(s => s.frames >= 8))
  const seconds = (performance.now() - start) / 1000
  for (const s of drivers) {
    assert.equal(s.roster.length, size)
    assert.equal(new Set(s.roster.map(r => r[0])).size, size)
    assert.ok(s.roster.some(r => r[0] === s.ready.me.tag))
  }
  assert.equal(duplicate.roster, undefined)
  assert.equal(host.roster, undefined)
  assert.equal(host.room.players.length, 1)
  assert.deepEqual(errors, [])
  console.log({
    concurrentDrivers: size,
    otherDriversSeen: drivers[0].roster.length - 1,
    minFrames: Math.min(...drivers.map(s => s.frames)),
    maxBytesPerSecond: Math.ceil(Math.max(...drivers.map(s => s.bytes)) / seconds),
    lobbySeats: host.room.players.length,
    memoryMB: server.status().memory,
  })
  for (const s of drivers.slice(1)) s.send({ op: 'day', leave: true })
  await wait(() => drivers[0].roster?.length === 1)
} finally {
  for (const s of all) s.ws.terminate()
  await server?.close()
  await rm(data, { recursive: true, force: true })
}
