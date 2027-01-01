#!/usr/bin/env node
// The race server of Rover Rally.
//
//   node server.mjs            settings come from the environment, see README.md
//
// One process: this thread holds the lines, the rooms and the file with the
// records, other threads drive the races and check records.
import fs from 'node:fs'
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { monitorEventLoopDelay } from 'node:perf_hooks'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { WebSocketServer } from 'ws'
import { RULES } from '../rover-pack/arena.mjs'
import { asks } from './asks.mjs'
import { compactor } from './archive.mjs'
import { steamVerifier, STEAM_ORIGIN } from './steam.mjs'
import { telegramVerifier } from './telegram.mjs'
import { localRegion } from './geo/locate.mjs'
import { connectionCountry } from './countries.mjs'
import { PRINT } from './game/print.mjs'
import { hall } from './hall.mjs'
import { pool } from './pool.mjs'
import { clock, room, warmer, world } from './racer.mjs'
import { store } from './store.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const optional = file =>
  import(file).catch(error => {
    if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error
    return null
  })

export async function serve(options = {}) {
  const o = {
    port: 8080,
    host: '0.0.0.0',
    path: '/rally/ws',
    data: path.join(here, 'data'),
    threads: undefined,
    origins: [], // empty: pages from anywhere
    country: () => '', // a trusted local resolver may supply a two-letter country
    proxies: 0, // how many proxies of ours stand in front and add X-Forwarded-For
    lines: 4000, // connections in all
    protocol: 2, // 1: only what the server of version 1.0 knew, to try pages against it
    perAddress: 40, // a school or an office shares one address
    log: line => console.log(new Date().toISOString().slice(0, 19) + 'Z ' + line),
    ...options,
  }
  fs.mkdirSync(o.data, { recursive: true })
  const records = store(path.join(o.data, 'rally.db'), { rules: RULES, print: PRINT })
  const races = await pool({ threads: o.threads, log: o.log })
  const game = world()
  game.most ??= room(game)
  const features = {
    telegram: !!o.telegram,
    ...(o.steam ? { steam: true } : {}),
    boards: true,
    countries: true,
    profiles: true,
    showcase: true,
    roster: true,
    progress: true,
    friends: true,
    requests: true,
    invites: true,
    turbo: true,
    reactions: true,
    daily: true,
    dayLive: true,
    transfers: true, // non-contact rovers on the challenge circuit
    winter: game.list.length > 50,
    circuits: !!game.build,
    community: !!game.build,
    survival: !!game.survival,
    choice: true, // a quick race on the circuit of one's choice
    rooms: true, // private rooms with all settings, and a list of open ones
    ranked: true,
    rankAccess: true,
    avatars: true,
    garage: true,
    chat: true,
    matchmaking: true,
    matchSetup: true, // wait for another driver, live counts without names or codes
    tables: true, // drivers by rating, the record of every circuit, who follows me
  }
  const questions = asks({
    store: records,
    races,
    world: game,
    print: PRINT,
    telegram: o.telegram,
    steam: o.steam,
  })
  questions.log = error => o.log('Question failed: ' + (error?.stack ?? error))
  const lobby = hall({
    races,
    world: game,
    store: records,
    asks: questions,
    now: clock,
    gridLimit: o.gridLimit,
    deferLobby: send => setTimeout(send, 16).unref(),
    paint: (await optional('../rover-pack/paint/art.mjs'))?.checkPaint,
    features,
    protocol: o.protocol,
    print: PRINT,
  })
  questions.attach(lobby)

  // A healthy simulation thread can coexist with a blocked socket thread.
  // Report the last complete window even when no one was polling /health.
  const loop = monitorEventLoopDelay({ resolution: 20 })
  let delay = {}
  loop.enable()
  const sample = () => {
    delay = {
      loopMaxMs: Math.round(loop.max / 1e6),
      loopP99Ms: Math.round(loop.percentile(99) / 1e6),
    }
    loop.reset()
  }
  const started = Date.now()
  const status = () => ({
    ok: !lobby.closing,
    rules: RULES,
    print: PRINT,
    revision: o.revision,
    seconds: Math.round((Date.now() - started) / 1000),
    online: lobby.online,
    rooms: lobby.rooms.size,
    maxRovers: lobby.most,
    racing: lobby.running,
    rovers: lobby.activeRovers,
    gridLimit: o.gridLimit || null,
    waitingForGrid: lobby.waitingForGrid,
    threads: races.threads,
    busy: Math.round(races.busy * 100) / 100, // of the busiest thread, 1 is all of it
    memory: Math.round(process.memoryUsage().rss / 1048576),
    ...delay,
    ...lobby.totals,
  })
  const http = createServer((q, r) => {
    const where = q.url.split('?')[0]
    if (q.method === 'GET' && (where === '/health' || where === '/rally/health')) {
      r.writeHead(lobby.closing ? 503 : 200, {
        'content-type': 'application/json',
        'cache-control': 'no-store',
      })
      return r.end(JSON.stringify(status()))
    }
    r.writeHead(404, { 'content-type': 'text/plain' })
    r.end('Not here.')
  })
  http.headersTimeout = 10000
  http.requestTimeout = 10000

  const sockets = new WebSocketServer({
    noServer: true,
    maxPayload: 256 * 1024,
    perMessageDeflate: false, // small messages, and it costs memory for every line
    clientTracking: true,
  })
  const counts = new Map() // address -> open lines. Only in memory.
  const addressOf = q => {
    const own = q.socket.remoteAddress ?? ''
    if (!o.proxies) return own
    const list = String(q.headers['x-forwarded-for'] ?? '').split(',')
    return list.at(-o.proxies)?.trim() || own
  }
  const deny = (socket, code, text) => {
    socket.end(`HTTP/1.1 ${code} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
  }
  http.on('upgrade', (q, socket, head) => {
    socket.on('error', () => {})
    if (q.url.split('?')[0] !== o.path) return deny(socket, 404, 'Not Found')
    if (
      o.origins.length &&
      !o.origins.includes(q.headers.origin) &&
      !(o.steam && q.headers.origin === STEAM_ORIGIN)
    )
      return deny(socket, 403, 'Forbidden')
    if (lobby.closing || sockets.clients.size >= o.lines)
      return deny(socket, 503, 'Service Unavailable')
    const address = addressOf(q)
    const n = counts.get(address) ?? 0
    if (n >= o.perAddress) return deny(socket, 429, 'Too Many Requests')
    sockets.handleUpgrade(q, socket, head, ws => {
      counts.set(address, (counts.get(address) ?? 0) + 1)
      socket.setNoDelay(true)
      ws.alive = true
      // Server clock on both ends of an opaque ping. Browser pong frames
      // are automatic and no UI-reported latency can lower a strict cap.
      let stamp,
        sent = -Infinity,
        latency = null
      ws.probe = (force = false) => {
        if (ws.readyState !== 1 || (!force && clock() - sent < 4000)) return
        stamp = randomBytes(8)
        sent = clock()
        ws.ping(stamp)
      }
      const line = lobby.connect(
        {
          send: data => ws.readyState === 1 && ws.send(data),
          get latency() {
            return latency
          },
          close: (code, text) => {
            ws.close(code, text)
            setTimeout(() => ws.terminate(), 2000).unref()
          },
          get late() {
            return ws.bufferedAmount
          },
        },
        { address, country: connectionCountry(q, req => o.country(req, address)) },
      )
      ws.on('message', (data, binary) => {
        ws.alive = true
        line.message(binary ? data : data.toString('utf8'))
        if (!binary && line.line.room?.search && line.line.room.status === 'lobby') ws.probe()
      })
      ws.on('pong', data => {
        ws.alive = true
        if (!stamp || !stamp.equals(data)) return
        const measured = Math.max(0, Math.min(2000, clock() - sent))
        latency = Math.round(latency === null ? measured : 0.65 * latency + 0.35 * measured)
        stamp = null
      })
      ws.probe()
      ws.on('error', () => {})
      ws.on('close', () => {
        const left = (counts.get(address) ?? 1) - 1
        if (left > 0) counts.set(address, left)
        else counts.delete(address)
        line.gone()
      })
    })
  })

  // The roads for the bots of a room, while nobody races yet.
  const warm = warmer(game, { races: false })
  const archive = compactor(records.db)
  const reduce = setInterval(() => {
    if (lobby.running || lobby.closing || races.waiting) return
    try {
      if (!archive.step()) clearInterval(reduce)
    } catch {
      clearInterval(reduce)
      o.log('Background compression paused. Original rows retained.')
    }
  }, 280)
  const idle = setInterval(() => lobby.running || warm() || clearInterval(idle), 120)
  const timers = [
    idle,
    reduce,
    setInterval(sample, 10000),
    setInterval(() => {
      questions.trim()
      records.mini.trim()
    }, 60000),
    setInterval(() => lobby.step(), 250),
    // Lines whose other end is gone without a word.
    setInterval(() => {
      for (const ws of sockets.clients) {
        if (!ws.alive) ws.terminate()
        else {
          ws.alive = false
          ws.probe(true)
        }
      }
    }, 20000),
    setInterval(() => records.tidy(), 6 * 36e5),
  ]
  records.tidy()
  await new Promise((resolve, reject) => {
    http.once('error', reject)
    http.listen(o.port, o.host, resolve)
  })
  const { port } = http.address()
  o.log(
    `Rover Rally server: port ${port}, path ${o.path}, ${races.threads} race threads, ` +
      `rules ${RULES}, fingerprint ${PRINT}, ${game.list.length} circuits, data in ${o.data}`,
  )

  let ending = null
  /** Let running races end, at most `wait` ms, then stop. */
  function close(wait = 0) {
    return (ending ??= (async () => {
      lobby.close()
      const until = Date.now() + wait
      while (lobby.running && Date.now() < until) await new Promise(r => setTimeout(r, 200))
      timers.forEach(clearInterval)
      loop.disable()
      lobby.cutAll()
      await new Promise(r => setTimeout(r, 100))
      for (const ws of sockets.clients) ws.terminate()
      http.closeAllConnections()
      await new Promise(r => http.close(r))
      await races.close()
      records.close()
      o.log('Stopped.')
    })())
  }
  return { port, close, status, store: records, hall: lobby }
}

async function main() {
  const { env } = process
  const number = (name, usual) => (env[name] ? Number(env[name]) : usual)
  const wait = number('ROVER_DRAIN', 240) * 1000
  const server = await serve({
    port: number('PORT', 8080),
    revision: /^[a-f0-9]{40}$/.test(env.ROVER_REVISION ?? '') ? env.ROVER_REVISION : undefined,
    host: env.ROVER_HOST ?? '0.0.0.0',
    path: env.ROVER_PATH ?? '/rally/ws',
    data: env.ROVER_DATA ?? path.join(here, 'data'),
    threads: number('ROVER_THREADS', undefined),
    origins: (env.ROVER_ORIGINS ?? '').split(',').filter(Boolean),
    proxies: number('ROVER_PROXIES', 0),
    country: localRegion(),
    telegram: telegramVerifier(),
    steam: steamVerifier({
      appId: number('ROVER_STEAM_APP_ID', 0),
      publisherKey: env.ROVER_STEAM_PUBLISHER_KEY,
    }),
    protocol: number('ROVER_PROTOCOL', 2),
    lines: number('ROVER_LINES', 4000),
    gridLimit: number('ROVER_GRID_LIMIT', 0),
    perAddress: number('ROVER_PER_ADDRESS', 40),
  })
  let asked = 0
  const stop = async () => {
    // Asked twice: at once.
    if (asked++) process.exit(1)
    await server.close(wait)
    process.exit(0)
  }
  process.on('SIGTERM', stop)
  process.on('SIGINT', stop)
}
if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href)
  await main()
