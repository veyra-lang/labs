import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { setTimeout as pause } from 'node:timers/promises'
import { reader, takeSpan, REST, BOT, HZ } from '../../web/rover-pack/wire.mjs'
import { histogram, now, round } from './stats.mjs'

const { WebSocket } = createRequire(
  new URL('../../web/rover-server/package.json', import.meta.url),
)('ws')

export function clients(config, fixture, keys) {
  const { rooms: count, seats, grid, period } = config
  const { settings, desc, players, checks, words, packets, finish } = fixture
  const rooms = Array.from({ length: count }, () => ({ list: [], lines: [], checks: 0 }))
  const entries = []
  const stats = {
    ready: 0,
    started: 0,
    inputs: 0,
    frames: 0,
    checks: 0,
    finished: 0,
    disconnected: 0,
  }
  const echo = histogram(),
    lag = histogram(),
    ping = histogram(),
    late = histogram()
  let first = Infinity,
    last = 0,
    stopped = false,
    error = null
  const fail = err => {
    error ??= err
  }

  // Every socket receives the broadcast. One observer in every room
  // decodes each change and checks the authoritative state every 240 ticks.
  function observe(room, bytes, start) {
    const src = reader(bytes),
      kind = src.byte(),
      t = now()
    if (kind !== 7 && kind !== 9) throw Error('Unknown frame')
    src.byte()
    const mask = kind === 9 ? src.int() : src.byte()
    for (let i = 0; i < seats; i++)
      if (mask & (1 << i)) {
        const line = room.lines[i]
        const [span, changes] = takeSpan(src, line.end, line.word)
        const end = line.end + span
        for (const [at, word] of changes) {
          if (word === BOT || word !== words[i][at])
            throw Error('Incorrect control word or bot takeover')
          line.word = word
        }
        for (let k = Math.floor(line.end / period); k < Math.floor(end / period); k++) {
          if (line.sent[k]) echo.add(t - line.sent[k])
        }
        line.end = end
      }
    if (mask & (kind === 9 ? 1 << grid : 64)) {
      const tick = src.int(),
        hash = src.word()
      if (tick !== (room.checks + 1) * 240 || hash !== checks.get(tick))
        throw Error('Missing or divergent checkpoint')
      lag.add(t - start - (tick * 1000) / HZ)
      room.first ??= { tick, t }
      room.last = { tick, t }
      room.checks++
      stats.checks++
    }
    if (src.left) throw Error('Unexpected frame trailer')
  }

  function read(c, data, binary, print) {
    if (stopped) return
    const room = c.room
    if (binary) {
      if (data[0] !== 8) {
        stats.frames++
        if (c.index === 0) observe(room, data, c.start)
      }
      return
    }
    const m = JSON.parse(data)
    switch (m.op) {
      case 'hello':
        assert.equal(m.print, print)
        return c.send({
          op: 'speak',
          protocol: 2,
          key: keys[c.id],
          name: c.player.name,
          print,
          rules: desc.rules,
        })
      case 'ready':
        if (!m.me || !m.features?.rooms) throw Error('Protocol 2 login failed')
        stats.ready++
        break
      case 'state':
        if (m.status !== 'lobby') break
        if (!room.code && c.index === 0) {
          room.code = m.code
          for (const guest of room.list)
            if (guest.index) guest.send({ op: 'join', code: m.code, player: guest.player })
        }
        if (c.index && !c.ack) {
          c.ack = true
          c.send({ op: 'ready', value: true })
        }
        if (!c.index) room.ready = m.players.length === seats && m.players.every(p => p.ready)
        break
      case 'begin':
        if (
          m.wire !== 2 ||
          m.me < 0 ||
          m.me >= seats ||
          m.players.length !== grid ||
          m.players.filter(p => !p.bot).length !== seats
        )
          throw Error('Wrong starting grid')
        if (m.me === 0) {
          assert.deepEqual(m.desc, desc)
          assert.deepEqual(
            m.players.map(p => p.loadout),
            players,
          )
        }
        c.index = m.me
        c.round = m.round
        room.lines[m.me] = c
        c.send({ op: 'loaded', round: m.round, from: 0 })
        break
      case 'schedule':
        if (!c.start) stats.started++
        c.start = m.at
        c.ping = m.at + 100 + (c.id % 31) * 27
        first = Math.min(first, m.at)
        last = Math.max(last, m.at)
        break
      case 'end': {
        if (c.done) break
        const own = m.results.find(r => r.index === c.index)
        if (!own?.competed || own.dnf || own.helped || own.finished !== finish[c.index])
          throw Error('Unverified finish')
        c.done = true
        stats.finished++
        break
      }
      case 'pong':
        if (now() > last + 300) ping.add(now() - m.stamp)
        break
      case 'error':
        throw Error('Local server refused an event: ' + m.message)
    }
  }

  function join(port, print, room, index) {
    const id = entries.length
    const socket = new WebSocket('ws://127.0.0.1:' + port + '/rally/ws', {
      origin: 'http://127.0.0.1',
      perMessageDeflate: false,
      followRedirects: false,
    })
    const c = {
      id,
      index,
      socket,
      room,
      frame: 0,
      end: 0,
      word: REST,
      sent: new Float64Array(packets[0].length),
      player: { name: 'Race ' + (id + 1), loadout: players[index] },
      send: m => socket.send(JSON.stringify(m)),
    }
    entries.push(c)
    room.list.push(c)
    socket.on('error', fail)
    socket.on('close', code => {
      if (!stopped) {
        stats.disconnected++
        fail(Error('Connection closed ' + code))
      }
    })
    socket.on('message', (data, binary) => {
      try {
        read(c, data, binary, print)
      } catch (e) {
        fail(e)
      }
    })
  }

  function pump() {
    const t = now()
    if (t < first || error) return
    for (const c of entries) {
      if (!c.start || c.done || t < c.start) continue
      if (c.socket.readyState !== 1 || c.socket.bufferedAmount > 131072)
        throw Error('Sender back pressure')
      if (t >= c.ping) {
        c.send({ op: 'ping', stamp: t })
        c.ping += 1200
      }
      const target = Math.floor(((t - c.start) * HZ) / (1000 * period))
      const list = packets[c.index]
      while (c.frame < target && c.frame < list.length) {
        const packet = Buffer.from(list[c.frame])
        packet[1] = c.round & 255
        c.socket.send(packet)
        c.sent[c.frame++] = t
        stats.inputs++
        late.add(t - c.start - (c.frame * 1000 * period) / HZ)
      }
    }
  }

  return {
    stats,
    rooms,
    pump,
    get error() {
      return error
    },
    get first() {
      return first
    },
    get last() {
      return last
    },
    async connect({ port, print }, guard) {
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid ephemeral port')
      for (const r of rooms) {
        guard()
        for (let i = 0; i < seats; i++) join(port, print, r, i)
        await pause(Math.max(2, Math.round((40 * seats) / 30)))
      }
    },
    async stage(op, guard) {
      const gap =
        op === 'create'
          ? Math.max(4, Math.round(2.5 * seats))
          : Math.min(250, Math.ceil(3000 / count))
      for (const room of rooms) {
        guard()
        const host = room.list[0]
        host.send(op === 'create' ? { op, settings, player: host.player } : { op })
        await pause(gap)
      }
    },
    traffic() {
      let tx = 0,
        rx = 0
      for (const c of entries) {
        const socket = c.socket._socket
        if (socket) {
          tx += socket.bytesRead
          rx += socket.bytesWritten
        }
      }
      return { tx, rx, at: now(), inputs: stats.inputs }
    },
    report() {
      let ticks = 0,
        ms = 0
      for (const r of rooms) {
        if (r.checks < 2) throw Error('Incomplete verification window')
        ticks += r.last.tick - r.first.tick
        ms += r.last.t - r.first.t
      }
      return {
        ...stats,
        observedHz: round((1000 * ticks) / ms),
        checkpointMs: lag.result(),
        echoMs: echo.result(),
        rttMs: ping.result(),
        senderJitterMs: late.result(),
      }
    },
    close() {
      stopped = true
      for (const c of entries) c.socket.terminate()
    },
  }
}
