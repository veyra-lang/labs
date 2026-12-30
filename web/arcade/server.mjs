// Optional local host. The server serves one bundled document and one room
// endpoint. No account, external relay, tracker or persistent state is used.
import { WebSocketServer } from 'ws'
import { createServer } from 'node:http'
import { existsSync, createReadStream, readFileSync as read } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { compileArcade } from './compile.mjs'
import { room } from './room.mjs'
import { allArenas } from './runtime.mjs'
export async function serveArcade({
  root = process.cwd(),
  host = '127.0.0.1',
  port = 8188,
  html,
  program,
  arena,
} = {}) {
  const body = html ?? read(resolve(root, 'docs/arcade/index.html'))
  const code = program ?? (await compileArcade(root))
  const m = code instanceof WebAssembly.Module ? code : new WebAssembly.Module(code)
  const source =
    arena ??
    (await allArenas(
      (await import(pathToFileURL(resolve(root, 'web/goldsrc/import.mjs')).href)).readArena,
    ))
  const groups = new Map()
  const http = createServer((req, res) => {
    const path = req.url.split('?')[0]
    if (
      !html &&
      req.method === 'GET' &&
      ['/fizz-riot.zip', '/arcade/fizz-riot.zip'].includes(path)
    ) {
      const archive = resolve(root, 'docs/arcade/fizz-riot.zip')
      if (existsSync(archive)) {
        res.writeHead(200, {
          'Content-Type': 'application/zip',
          'Content-Disposition': 'attachment; filename="fizz-riot.zip"',
          'X-Content-Type-Options': 'nosniff',
        })
        createReadStream(archive)
          .on('error', () => res.destroy())
          .pipe(res)
        return
      }
    }
    if (
      req.method !== 'GET' ||
      !['/', '/arcade', '/arcade/', '/arcade/index.html'].includes(path)
    ) {
      res.writeHead(404)
      res.end()
      return
    }
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    })
    res.end(body)
  })
  const service = new WebSocketServer({
    noServer: true,
    maxPayload: 2048,
    perMessageDeflate: false,
  })
  http.on('upgrade', (req, socket, head) => {
    if (
      req.url !== '/arcade/rooms' ||
      service.clients.size >= 48 ||
      !req.headers.host ||
      (req.headers.origin &&
        !['http://' + req.headers.host, 'https://' + req.headers.host].includes(req.headers.origin))
    ) {
      socket.destroy()
      return
    }
    service.handleUpgrade(req, socket, head, ws => service.emit('connection', ws))
  })
  service.on('connection', ws => {
    let group = null,
      id = '',
      last = performance.now(),
      at = last,
      count = 0
    ws.alive = last
    const send = value => {
      if (ws.readyState !== 1 || ws.bufferedAmount > 254000) return
      ws.send(value instanceof Uint8Array ? value : JSON.stringify(value))
    }
    const refuse = reason => {
      send({ type: 'error', reason })
      ws.close()
    }
    ws.on('error', () => ws.terminate())
    ws.on('message', (bytes, binary) => {
      const now = performance.now()
      if (now - at >= 1000) {
        at = now
        count = 0
      }
      if (++count > 145) return refuse('fast')
      ws.alive = now
      if (binary) {
        if (group) group.receive(ws, bytes)
        return
      }
      let message
      try {
        message = JSON.parse(bytes.toString())
      } catch {
        return refuse('bad')
      }
      if (group) {
        group.receive(ws, message)
        return
      }
      if (
        message?.type !== 'enter' ||
        typeof message.code !== 'string' ||
        !/^[A-Z2-9]{6}$/.test(message.code) ||
        !message.gear ||
        !message.config
      )
        return refuse('bad')
      if (message.identity !== source.identity) return refuse('version')
      id = message.code
      if (message.create === true) {
        if (groups.has(id) || groups.size >= 8) return refuse('full')
        try {
          groups.set(id, room(m, message.config, source))
        } catch {
          return refuse('bad')
        }
      }
      group = groups.get(id)
      if (!group) return refuse('missing')
      if (!group.add(ws, message.gear, send)) return refuse('full')
    })
    ws.on('close', () => {
      if (group) {
        group.remove(ws)
        if (group.members.size === 0) groups.delete(id)
      }
    })
  })
  const timer = setInterval(() => {
    const now = performance.now()
    for (const g of groups.values()) g.pulse(now)
    for (const peer of service.clients) if (now - peer.alive > 24000) peer.terminate()
  }, 10)
  try {
    await new Promise((ok, fail) => {
      http.once('error', fail)
      http.listen(port, host, ok)
    })
  } catch (err) {
    clearInterval(timer)
    service.close()
    throw err
  }
  const close = () =>
    new Promise(done => {
      clearInterval(timer)
      for (const peer of service.clients) peer.terminate()
      service.close()
      http.close(done)
    })
  return { groups, close, port: http.address().port }
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const arg = (name, d) =>
    process.argv.find(v => v.startsWith('--' + name + '='))?.split('=')[1] ?? d
  const host = arg('host', '127.0.0.1')
  const instance = await serveArcade({ host, port: Number(arg('port', '8188')) })
  console.log('Fizz Riot · http://' + host + ':' + instance.port + '/arcade/')
  for (const name of ['SIGINT', 'SIGTERM'])
    process.once(name, async () => {
      await instance.close()
    })
}
