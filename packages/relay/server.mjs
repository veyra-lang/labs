import { createServer } from 'node:http'
import { once } from 'node:events'
import { gunzipSync } from 'node:zlib'
import { readFileSync as read } from 'node:fs'
import { WebSocketServer } from 'ws'
import { bound } from './lib/endpoint.mjs'
import { createRoom, isTicket } from './lib/room.mjs'
import { serve } from './lib/service.mjs'
import { jsonLimit } from './lib/wire.mjs'

export { loopback } from './lib/bench.mjs'

const loopback = '127.0.0.1'
function originURL(input) {
  if (typeof input !== 'string') throw TypeError('Expected an HTTPS origin')
  const url = new URL(input)
  if (url.protocol !== 'https:' || url.origin !== input || url.username || url.password)
    throw Error('Use an exact HTTPS origin without a path or trailing slash')
  return url.origin
}
function page(file) {
  return gunzipSync(read(new URL('./gen/' + file + '.html.gz', import.meta.url))).toString('utf8')
}
function signalHub(limit) {
  const rooms = new Map()
  function send(socket, event) {
    if (socket.readyState !== 1) return
    const text = JSON.stringify(event)
    if (socket.bufferedAmount + Buffer.byteLength(text) > 262144) {
      socket.terminate()
      return
    }
    socket.send(text)
    if (event.type === 'end' || event.type === 'offline') socket.close(1000)
  }
  function accept(socket) {
    let room,
      messages = 0,
      bytes = 0,
      start = performance.now()
    const handshake = setTimeout(() => socket.terminate(), 10000)
    socket.on('close', () => {
      clearTimeout(handshake)
      room?.disconnect(socket)
    })
    socket.on('message', (data, binary) => {
      const now = performance.now()
      if (now - start >= 1000) {
        messages = 0
        bytes = 0
        start = now
      }
      bytes += data.length
      if (binary || ++messages > 80 || bytes > 1048576) {
        socket.close(1008)
        return
      }
      let message
      try {
        message = JSON.parse(data.toString('utf8'))
      } catch {
        socket.close(1007)
        return
      }
      if (room) {
        room.receive(socket, message)
        return
      }
      clearTimeout(handshake)
      const id = message?.room
      if (!isTicket(id)) {
        send(socket, { type: 'end', reason: 'invalid' })
        return
      }
      const existing = rooms.get(id)
      if (message.type === 'start') {
        if (existing || rooms.size >= limit) {
          send(socket, { type: 'end', reason: existing ? 'taken' : 'full' })
          return
        }
        room = createRoom({ send })
        if (room.host(socket, message.name)) rooms.set(id, room)
        return
      }
      room = existing
      if (!room) {
        send(socket, { type: 'end', reason: 'missing' })
        return
      }
      if (message.type === 'join') room.join(socket, message.name)
      else if (message.type === 'resume') room.resume(socket, message.ticket)
      else send(socket, { type: 'end', reason: 'invalid' })
    })
  }
  return {
    accept,
    tick() {
      for (const [id, room] of rooms) {
        room.tick()
        if (room.ended) rooms.delete(id)
      }
    },
    close() {
      for (const room of rooms.values()) room.close()
      rooms.clear()
    },
    get size() {
      return rooms.size
    },
  }
}

export async function startServer({
  port = 4178,
  container = false,
  origin,
  roomLimit = 32,
  clientLimit = 128,
} = {}) {
  bound(port, 0, 65535, 'port')
  bound(roomLimit, 1, 128, 'roomLimit')
  bound(clientLimit, 1, 256, 'clientLimit')
  if (typeof container !== 'boolean') throw TypeError('Expected a boolean for container')
  const host = container ? '0.0.0.0' : loopback
  let base = origin === undefined ? '' : originURL(origin)
  let authority = ''
  function validHost(req) {
    const name = req.headers.host
    return (
      req.headersDistinct.host?.length === 1 &&
      (name === authority || (base === 'http://' + loopback && name === loopback + ':80'))
    )
  }
  const pages = { meet: page('meet'), rpc: page('rpc') }
  const hub = signalHub(roomLimit)
  const io = new WebSocketServer({
    noServer: true,
    clientTracking: true,
    perMessageDeflate: false,
    maxPayload: 65536,
  })
  let closed = false
  const http = createServer({ requestTimeout: 10000, headersTimeout: 10000 }, (req, res) => {
    const empty = (code, headers = {}) => {
      res.writeHead(code, headers)
      res.end()
    }
    if (closed || !validHost(req) || req.headersDistinct.origin?.length > 1) return empty(403)
    if (req.method !== 'GET' && req.method !== 'HEAD') return empty(405, { Allow: 'GET, HEAD' })
    const path = req.url.split('?')[0]
    if (path === '/') return empty(302, { Location: '/meet/' })
    const match = /^\/(meet|rpc)\/(?:index\.html)?$/.exec(path)
    if (!match) return empty(404)
    const body = pages[match[1]]
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': body.length,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Permissions-Policy':
        match[1] === 'meet'
          ? 'camera=(self), microphone=(self), display-capture=(self)'
          : 'camera=(), microphone=(), display-capture=()',
    })
    res.end(req.method === 'HEAD' ? undefined : body)
  })
  http.maxConnections = clientLimit + 32
  const alive = new Set()
  http.on('upgrade', (req, socket, head) => {
    const path = req.url
    if (
      closed ||
      req.method !== 'GET' ||
      !validHost(req) ||
      req.headersDistinct.origin?.length !== 1 ||
      req.headers.origin !== base ||
      !['/meet/ws', '/rpc/ws/binary', '/rpc/ws/json'].includes(path) ||
      io.clients.size >= clientLimit
    ) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      return
    }
    io.handleUpgrade(req, socket, head, ws => {
      alive.add(ws)
      ws.on('error', () => ws.terminate())
      ws.on('close', () => alive.delete(ws))
      ws.on('pong', () => alive.add(ws))
      if (path === '/meet/ws') hub.accept(ws)
      else {
        const connection = serve(ws, undefined, {
          format: path.endsWith('/json') ? 'json' : 'binary',
        })
        ws.on('message', data => {
          if (data.length > jsonLimit || connection.stats.invalid > 3) ws.close(1008)
        })
      }
    })
  })
  http.listen(port, host)
  await once(http, 'listening')
  const address = http.address()
  // Browsers omit port 80 from a serialized HTTP origin, including upgrades.
  if (!base) base = new URL('http://' + loopback + ':' + address.port).origin
  authority = new URL(base).host
  const wsOrigin = base.replace(/^http/, 'ws')
  // Only the deployer's own WebSocket origin is added to the static policy.
  // Some browsers do not match an equivalent WebSocket URL with 'self'.
  for (const key of Object.keys(pages)) {
    pages[key] = Buffer.from(
      pages[key].replace(
        "connect-src 'self' blob: data:",
        "connect-src 'self' blob: data: " + wsOrigin,
      ),
    )
  }
  const clock = setInterval(() => hub.tick(), 1000)
  const health = setInterval(() => {
    for (const ws of io.clients) {
      if (!alive.has(ws)) {
        ws.terminate()
        continue
      }
      alive.delete(ws)
      if (ws.readyState === 1) ws.ping()
    }
  }, 20000)
  let stopping
  function close() {
    if (stopping) return stopping
    closed = true
    clearInterval(clock)
    clearInterval(health)
    hub.close()
    stopping = new Promise(resolve => {
      for (const client of io.clients) client.terminate()
      io.close()
      http.close(() => resolve())
      http.closeAllConnections()
    })
    return stopping
  }
  return {
    origin: base,
    port: address.port,
    host,
    close,
    get rooms() {
      return hub.size
    },
    get clients() {
      return io.clients.size
    },
  }
}
