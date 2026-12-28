import { createServer } from 'node:http'
import { stat, realpath } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
const base = fileURLToPath(new URL('../docs/', import.meta.url))
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.vey': 'text/plain; charset=utf-8',
  '.zip': 'application/zip',
  '.tgz': 'application/gzip',
  '.bin': 'application/octet-stream',
  '.xml': 'application/xml',
  '.json': 'application/json',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
}
const port = Number(process.argv[2] || 4173)
const server = createServer(async (req, res) => {
  try {
    const local = server.address().port
    const host = req.headers.host
    const origin = req.headers.origin
    const allowed = ['127.0.0.1', 'localhost'].some(
      name => host === name + ':' + local || (local === 80 && host === name),
    )
    if (
      !allowed ||
      req.headersDistinct.host?.length !== 1 ||
      (origin !== undefined && origin !== new URL('http://' + host).origin)
    ) {
      res.writeHead(403)
      res.end()
      return
    }
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(405, { Allow: 'GET, HEAD' })
      res.end()
      return
    }
    let path = resolve(
      base,
      '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname),
    )
    if (path !== resolve(base) && !path.startsWith(resolve(base) + sep)) throw Error()
    if ((await stat(path)).isDirectory()) path = resolve(path, 'index.html')
    path = await realpath(path)
    const root = await realpath(base)
    if (!path.startsWith(root + sep)) throw Error()
    const info = await stat(path)
    if (!info.isFile()) throw Error()
    const size = info.size
    const headers = {
      'Content-Type': types[extname(path)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'X-Frame-Options': 'SAMEORIGIN',
      'Permissions-Policy':
        path === resolve(root, 'meet/index.html')
          ? 'camera=(self), microphone=(self), display-capture=(self)'
          : path === resolve(root, 'd/voice/index.html')
            ? 'camera=(self), microphone=(), display-capture=()'
            : 'camera=(), microphone=(), display-capture=()',
      'Referrer-Policy': 'no-referrer',
      'Accept-Ranges': 'bytes',
    }
    let start = 0,
      end = size - 1
    const range = req.method === 'GET' && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '')
    if (range) {
      start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]))
      if (range[1] && range[2]) end = Math.min(end, Number(range[2]))
      if (start > end || start >= size) {
        res.writeHead(416, { 'Content-Range': 'bytes */' + size })
        res.end()
        return
      }
      headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + size
    }
    res.writeHead(range ? 206 : 200, { ...headers, 'Content-Length': end - start + 1 })
    if (req.method === 'HEAD' || !size) res.end()
    else await pipeline(createReadStream(path, { start, end }), res)
  } catch {
    if (!res.headersSent) res.writeHead(404)
    res.end()
  }
}).listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + server.address().port + '/'))
