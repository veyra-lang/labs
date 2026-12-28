// Local development only. No path supplied by a client reaches the filesystem.
import { createServer } from 'node:http'
import { readFileSync as read } from 'node:fs'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('.', import.meta.url)))
const port = Number(process.argv[2] ?? 4173)
const config = JSON.parse(read('project.json', 'utf8'))
const html = read('index.html'),
  app = read('view.mjs'),
  bytes = read('app.wasm')
const module = new WebAssembly.Module(bytes)
function run(n) {
  const vm = new WebAssembly.Instance(module, { math: Math })
  const result = vm.exports.main(n)
  if (!Number.isFinite(result)) throw Error('The model returned a non-finite value.')
  return result
}
const headers = {
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; style-src 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  'Content-Type': 'text/plain; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), display-capture=()',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
}
const server = createServer((req, res) => {
  function send(status, data, type = headers['Content-Type']) {
    res.writeHead(status, { ...headers, 'Content-Type': type })
    res.end(req.method === 'HEAD' ? undefined : data)
  }
  const json = (status, obj) =>
    send(status, JSON.stringify(obj) + '\n', 'application/json; charset=utf-8')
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
    )
      return send(403, 'Use the local address printed at startup.')
    if (!['GET', 'HEAD'].includes(req.method)) return send(405, 'Use GET or HEAD.')
    if (req.url.length > 2048) return send(414, 'Request too long.')
    const url = new URL(req.url, 'http://127.0.0.1')
    switch (url.pathname) {
      case '/':
      case '/index.html':
        return send(200, html, 'text/html; charset=utf-8')
      case '/view.mjs':
        return send(200, app, 'text/javascript; charset=utf-8')
      case '/app.wasm':
        return send(200, bytes, 'application/wasm')
      case '/project.json':
        return json(200, config)
      case '/api/run': {
        const inputs = url.searchParams.getAll('value')
        const input = Number(inputs[0])
        if (
          inputs.length !== 1 ||
          !/^-?\d+$/.test(inputs[0]) ||
          !Number.isSafeInteger(input) ||
          input < config.min ||
          input > config.max
        )
          return json(400, {
            error: 'Pass one integer in range.',
            min: config.min,
            max: config.max,
          })
        return json(200, { input, result: run(input) })
      }
      default:
        return send(404, 'Unknown route.')
    }
  } catch {
    return json(422, { error: 'Could not process this input within the program limits.' })
  }
})
server.on('error', e => {
  console.error(e.message)
  process.exitCode = 1
})
server.listen(port, '127.0.0.1', () =>
  console.log('http://127.0.0.1:' + server.address().port + '/'),
)
