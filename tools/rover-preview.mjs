// Serve just the finished game and a separate race server. Loopback by default.
// --wifi selects a single private LAN address. No build hooks in that mode.
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { networkInterfaces, tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { SERVER } from '../web/rover-pack/address.mjs'
import { integrity, scriptPolicy } from '../web/rover-pack/app/integrity.mjs'
import { PRINT } from '../web/rover-server/game/print.mjs'
import { serve } from '../web/rover-server/server.mjs'

const builder = fileURLToPath(new URL('../web/rover-pack/build.mjs', import.meta.url))
const types = {
  '.html': 'text/html; charset=utf-8',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.js': 'application/javascript',
  '.wasm': 'application/wasm',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.png': 'image/png',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
}
export const route = '/games/rover-rally/'

// For a portable copy, serve the finished assets as they are. Only the socket
// and its two hashes change, in memory. Never write into a published build.
async function localPage(dir, socket, manifest) {
  const page = await readFile(path.join(dir, 'index.html'), 'utf8')
  const item = manifest.files.find(([name]) => name === 'index.html')
  if (
    item?.[1] !== integrity(page) ||
    !page.includes(PRINT) ||
    page.includes('globalThis.rally=') ||
    page.split(SERVER).length !== 3
  )
    throw Error('Expected a matching production build of Rover Rally.')
  const bytes = Buffer.from(scriptPolicy(page.replaceAll(SERVER, socket)))
  manifest.bytes += bytes.length - Buffer.byteLength(page)
  item[1] = integrity(bytes)
  return new Map([
    ['index.html', bytes],
    ['offline.json', Buffer.from(JSON.stringify(manifest))],
  ])
}

function address() {
  const net = Object.entries(networkInterfaces()).filter(([name]) =>
    /^(en|wl|eth|wi-fi)/i.test(name),
  )
  const ip = net
    .flatMap(([, items]) => items)
    .find(
      n =>
        n.family === 'IPv4' &&
        !n.internal &&
        /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(n.address),
    )
  if (!ip) throw Error('Join a private Wi-Fi network first.')
  return ip.address
}

export async function preview({
  site,
  built,
  wifi = false,
  lab = false,
  dailyCrowd = false,
  country = null,
  telegram = null,
  steam = null,
  port = 0,
  unavailable = () => false,
}) {
  if (!site && !built) throw Error('Pass --from=site or --built=folder.')
  if (lab && (wifi || built)) throw Error('Lab mode requires a local build on loopback.')
  const host = wifi ? address() : '127.0.0.1'
  const tmp = await mkdtemp(path.join(tmpdir(), 'rover-preview-'))
  const dir = built ?? path.join(tmp, 'rover')
  let local
  const allow = new Set()
  let game, origin
  const http = createServer(async (req, res) => {
    if (unavailable()) return req.socket.destroy()
    try {
      if (!origin || req.headers.host !== origin.slice(7) || !['HEAD', 'GET'].includes(req.method))
        throw Error()
      const url = new URL(req.url, origin)
      if (url.pathname === '/') {
        res.writeHead(302, { Location: route + url.search })
        return res.end()
      }
      if (!url.pathname.startsWith(route)) throw Error()
      const file = url.pathname.slice(route.length) || 'index.html'
      if (!allow.has(file)) throw Error()
      const bytes = local?.get(file) ?? (await readFile(path.join(dir, file)))
      res.writeHead(200, {
        'Content-Type': types[path.extname(file)] || 'application/octet-stream',
        'Content-Length': bytes.length,
        'Cache-Control': lab ? 'no-store' : 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      })
      res.end(bytes)
    } catch {
      res.writeHead(404)
      res.end()
    }
  })
  async function close() {
    http.close()
    http.closeAllConnections()
    await game?.close()
    await rm(tmp, { recursive: true, force: true })
  }
  try {
    await new Promise((ok, no) => http.once('error', no).listen(port, host, ok))
    origin = 'http://' + host + ':' + http.address().port
    game = await serve({
      host,
      port: 0,
      threads: 1,
      origins: [origin],
      ...(lab && country ? { country } : {}),
      ...(lab && telegram ? { telegram } : {}),
      ...(lab && steam ? { steam } : {}),
      // A single loopback host simulates the whole daily field in this test.
      ...(lab && dailyCrowd ? { perAddress: 105 } : {}),
      data: path.join(tmp, 'data'),
      log: () => {},
    })
    const socket = 'ws://' + host + ':' + game.port + '/rally/ws'
    if (!built)
      execFileSync(
        process.execPath,
        [
          builder,
          ...(lab ? ['--lab'] : []),
          '--from=' + site,
          '--out=' + dir,
          '--server=' + socket,
        ],
        { stdio: 'inherit' },
      )
    const manifest = JSON.parse(await readFile(path.join(dir, 'offline.json'), 'utf8'))
    if (built) local = await localPage(dir, socket, manifest)
    for (const [name] of manifest.files) {
      if (
        !/^(?:index\.html|manifest\.webmanifest|rally\.wasm|(?:pack|assets)\/[\w./-]+)$/.test(
          name,
        ) ||
        name.includes('..')
      )
        throw Error('Unexpected game asset.')
      allow.add(name)
    }
    allow.add('rover-sw.js')
    allow.add('offline.json')
    // Server-side fixtures for local tests only. Never expose the store over HTTP.
    return { origin, url: origin + route, close, ...(lab ? { records: game.store, socket } : {}) }
  } catch (error) {
    await close()
    throw error
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const arg = name =>
    process.argv.find(s => s.startsWith('--' + name + '='))?.slice(name.length + 3)
  const site = arg('from') || process.env.VEYRA_SITE
  const wifi = process.argv.includes('--wifi')
  const run = await preview({ site, built: arg('built'), wifi, port: Number(arg('port') ?? 43270) })
  console.log('Rover Rally · ' + run.url)
  process.once('SIGINT', run.close)
  process.once('SIGTERM', run.close)
}
