// The ordinary suite exercises the real request handlers without opening
// ports. Run node tests/origins.test.mjs --loopback to include Node's HTTP
// parser, ephemeral ports and the optional relay on 127.0.0.1.
import test from 'node:test'
import assert from 'node:assert/strict'
import { Server, request } from 'node:http'
import { once } from 'node:events'
import { Writable } from 'node:stream'
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import '../tools/lib/studio-source.mjs'
import { create } from '../src/create.mjs'

const live = process.argv.includes('--loopback')
const address = '127.0.0.1'

async function loadServer(t, module, args) {
  let server
  const cwd = process.cwd()
  const argv = process.argv
  const capture = t.mock.method(Server.prototype, 'listen', function (port, host) {
    assert.equal(port, 0)
    assert.equal(host, address)
    server = this
    return this
  })
  try {
    process.argv = [process.execPath, module.href, ...args]
    await import(module.href)
  } finally {
    process.argv = argv
    process.chdir(cwd)
    capture.mock.restore()
  }
  assert.ok(server)
  if (live) {
    server.listen(0, address)
    await once(server, 'listening')
    t.after(async () => {
      const done = once(server, 'close')
      server.close()
      server.closeAllConnections()
      await done
    })
  } else server.address = () => ({ address, port: 4174 })
  return server
}

function visit(server, path, host, origin, method = 'GET') {
  const headers = origin === undefined ? { host } : { host, origin }
  if (live) {
    // The test headers never set the destination of the connection.
    const options = {
      host: address,
      port: server.port ?? server.address().port,
      path,
      headers,
      method,
      agent: false,
    }
    return new Promise((resolve, reject) => {
      const req = request(options, response => {
        const parts = []
        response.on('data', data => parts.push(data))
        response.on('error', reject)
        response.on('end', () =>
          resolve({
            status: response.statusCode,
            headers: response.headers,
            body: Buffer.concat(parts),
          }),
        )
      })
      req.setTimeout(5000, () => req.destroy(Error('Timed out waiting for the local server.')))
      req.on('error', reject)
      req.end()
    })
  }
  return simulate(server, path, host, origin, method)
}

function simulate(server, path, host, origin, method = 'GET', duplicates = {}) {
  const headers = origin === undefined ? { host } : { host, origin }
  const headersDistinct = {
    host: [host],
    ...(origin !== undefined ? { origin: [origin] } : {}),
    ...duplicates,
  }
  const out = {}
  const parts = []
  const response = new Writable({
    write(data, _encoding, done) {
      parts.push(data)
      done()
    },
  })
  out.headers = {}
  response.setHeader = (key, value) => (out.headers[key.toLowerCase()] = value)
  response.writeHead = (status, fields = {}) => {
    out.status = status
    for (const [k, v] of Object.entries(fields)) response.setHeader(k, v)
    return response
  }
  const finished = once(response, 'finish')
  server.emit('request', { url: path, headers, headersDistinct, method }, response)
  return finished.then(() => ({ ...out, body: Buffer.concat(parts) }))
}

async function check(server, resource) {
  const suffix = ':' + server.address().port
  const numeric = address + suffix
  const named = 'localhost' + suffix
  for (const host of [numeric, named]) {
    const page = await visit(server, '/', host)
    assert.equal(page.status, 200)
    assert.match(page.headers['content-type'], /^text\/html/)
    assert.equal(page.headers['cross-origin-resource-policy'], 'same-origin')
    assert.equal(page.headers['cache-control'], 'no-store')
    assert.equal(page.headers['permissions-policy'], 'camera=(), microphone=(), display-capture=()')
    const head = await visit(server, resource, host, 'http://' + host, 'HEAD')
    assert.equal(head.status, 200)
    assert.equal(head.body.length, 0)
    assert.equal((await visit(server, '/', host, undefined, 'POST')).status, 405)
    assert.equal((await visit(server, '/private', host)).status, 404)
    for (const origin of [
      'null',
      '',
      'https://' + host,
      'http://example.invalid',
      'http://' + (host === named ? numeric : named),
    ]) {
      assert.equal((await visit(server, resource, host, origin)).status, 403)
    }
  }
  for (const host of ['example.invalid' + suffix, address + ':1', 'localhost']) {
    assert.equal((await visit(server, resource, host)).status, 403)
  }
  if (!live) {
    server.address = () => ({ address, port: 80 })
    for (const host of ['localhost', 'localhost:80', address, address + ':80'])
      assert.equal((await visit(server, '/', host, 'http://' + host.split(':')[0])).status, 200)
  }
}

test('Studio serves only its local editor pages and checks a supplied origin', async t => {
  const cli = new URL('../packages/studio/cli.mjs', import.meta.url)
  const server = await loadServer(t, cli, ['--port', '0'])
  const port = server.address().port
  for (const page of ['/index.html', '/start.html', '/play.html'])
    assert.equal((await visit(server, page, address + ':' + port)).status, 200)
  await check(server, '/play.html')
})

test('A newly created starter checks origins before serving code or running its model', async t => {
  const root = mkdtempSync(join(tmpdir(), 'veyra-local-http-'))
  t.after(() => rmSync(root, { force: true, recursive: true }))
  const target = join(root, 'sample')
  let spec
  create([target, '--template', 'service'], data => (spec = data))
  const server = await loadServer(t, pathToFileURL(join(target, 'server.mjs')), ['0'])
  const path = '/api/run?value=' + spec.input
  const host = 'localhost:' + server.address().port
  const result = await visit(server, path, host, 'http://' + host)
  assert.deepEqual(JSON.parse(result.body), { input: spec.input, result: spec.result })
  await check(server, path)
})

test('The bundled site server grants devices only to the two pages that use them', async t => {
  // Use the same portable layout as downloaded projects. Tests do not need a site build.
  const root = mkdtempSync(join(tmpdir(), 'veyra-local-docs-'))
  t.after(() => rmSync(root, { force: true, recursive: true }))
  const script = join(root, 'tools', 'serve.mjs')
  mkdirSync(join(root, 'tools'))
  copyFileSync(new URL('../tools/serve.mjs', import.meta.url), script)
  for (const dir of ['', 'meet', 'd/voice', 'd/other']) {
    const folder = join(root, 'docs', dir)
    mkdirSync(folder, { recursive: true })
    writeFileSync(join(folder, 'index.html'), 'local fixture ' + dir)
  }
  const server = await loadServer(t, pathToFileURL(script), ['0'])
  const host = address + ':' + server.address().port
  for (const [path, policy] of [
    ['/meet/?lang=en', 'camera=(self), microphone=(self), display-capture=(self)'],
    ['/d/voice/index.html', 'camera=(self), microphone=(), display-capture=()'],
    ['/d/other/?page=meet', 'camera=(), microphone=(), display-capture=()'],
  ]) {
    const response = await visit(server, path, host)
    assert.equal(response.status, 200)
    assert.equal(response.headers['permissions-policy'], policy)
    assert.match(response.body.toString(), /^local fixture/)
  }
  await check(server, '/d/voice/')
})

// Port 80 stays virtual, even in --loopback mode. The same request handlers,
// canonical URL generation and upgrade gates are exercised in both runs.
async function defaultPort(t, open) {
  let server
  const capture = t.mock.method(Server.prototype, 'listen', function (port, host, ready) {
    assert.equal(port, 80)
    assert.equal(host, address)
    server = this
    server.address = () => ({ address, port: 80 })
    if (ready) server.once('listening', ready)
    queueMicrotask(() => server.emit('listening'))
    return server
  })
  try {
    const app = await open()
    t.after(() => app.close())
    return { server, app }
  } finally {
    capture.mock.restore()
  }
}

test('Builder accepts a canonical local origin on port 80 and rejects duplicate headers', async t => {
  const { createServer } = await import('../packages/build/lib/server.mjs')
  const root = mkdtempSync(join(tmpdir(), 'veyra-builder-origin-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  writeFileSync(
    join(root, 'index.html'),
    '<!doctype html><html><body><script type="module" src="./main.js"></script></body></html>',
  )
  writeFileSync(join(root, 'main.js'), 'document.body.dataset.ready="yes"')
  const { app, server } = await defaultPort(t, () => createServer({ root, port: 80, watch: false }))
  assert.equal(app.diagnostic, null)
  assert.equal(app.url, 'http://127.0.0.1/')
  for (const name of [address, 'localhost']) {
    const origin = 'http://' + name
    for (const host of [name, name + ':80']) {
      assert.equal((await simulate(server, '/', host)).status, 200)
      assert.equal((await simulate(server, '/', host, origin)).status, 200)
      for (const other of [
        '',
        'null',
        origin + ':80',
        'http://' + (name === address ? 'localhost' : address),
      ])
        assert.equal((await simulate(server, '/', host, other)).status, 403)
      for (const headers of [{ host: [host, host] }, { origin: [origin, origin] }])
        assert.equal((await simulate(server, '/', host, origin, 'GET', headers)).status, 403)
    }
  }
  assert.equal((await simulate(server, '/', address + ':81')).status, 403)
  server.address = () => ({ address, port: 5173 })
  assert.equal((await simulate(server, '/', address)).status, 403)
  assert.equal(
    (await simulate(server, '/', address + ':5173', 'http://127.0.0.1:5173')).status,
    200,
  )
})

test('Relay uses the browser origin on port 80 for HTTP and WebSocket upgrades', async t => {
  const { startServer } = await import('../packages/relay/server.mjs')
  const { WebSocketServer } = await import('ws')
  const { app, server } = await defaultPort(t, () => startServer({ port: 80 }))
  assert.equal(app.origin, 'http://127.0.0.1')
  const accept = t.mock.method(WebSocketServer.prototype, 'handleUpgrade', () => {})
  function upgrade(host, origin, duplicates = {}) {
    let response
    const count = accept.mock.callCount()
    server.emit(
      'upgrade',
      {
        url: '/meet/ws',
        method: 'GET',
        headers: { host, origin },
        headersDistinct: { host: [host], origin: [origin], ...duplicates },
      },
      {
        end(line) {
          response = line
        },
      },
      Buffer.alloc(0),
    )
    if (response) assert.match(response, /^HTTP\/1\.1 403 /)
    return accept.mock.callCount() === count + 1
  }
  for (const host of [address, address + ':80']) {
    const page = await simulate(server, '/meet/', host)
    assert.equal(page.status, 200)
    assert.ok(page.body.toString().includes('ws://127.0.0.1'))
    assert.equal(upgrade(host, app.origin), true)
    assert.equal(upgrade(host, app.origin + ':80'), false)
    assert.equal(upgrade(host, 'http://localhost'), false)
    for (const duplicates of [{ host: [host, host] }, { origin: [app.origin, app.origin] }]) {
      assert.equal(upgrade(host, app.origin, duplicates), false)
      assert.equal(
        (await simulate(server, '/meet/', host, app.origin, 'GET', duplicates)).status,
        403,
      )
    }
  }
  for (const host of ['localhost', address + ':81']) {
    assert.equal((await simulate(server, '/meet/', host)).status, 403)
    assert.equal(upgrade(host, app.origin), false)
  }
})

if (live) {
  test('The relay checks the configured HTTP host and WebSocket origin', async t => {
    const { startServer } = await import('../packages/relay/server.mjs')
    const { WebSocket } = await import('ws')
    await assert.rejects(startServer({ port: 0, origin: 'http://example.invalid' }), /HTTPS origin/)
    for (const origin of [undefined, 'https://meeting.example.invalid']) {
      const local = await startServer({ port: 0, origin })
      t.after(() => local.close())
      assert.equal(local.host, address)
      const host = new URL(local.origin).host
      const meeting = await visit(local, '/meet/', host)
      assert.equal(meeting.status, 200)
      assert.match(meeting.headers['permissions-policy'], /camera=\(self\)/)
      const signal = await visit(local, '/rpc/', host)
      assert.equal(signal.status, 200)
      assert.match(signal.headers['permissions-policy'], /camera=\(\)/)
      assert.ok(meeting.body.toString().includes(local.origin.replace(/^http/, 'ws')))
      assert.equal((await visit(local, '/meet/', 'other.invalid')).status, 403)
      function connect(path, from) {
        return new Promise((resolve, reject) => {
          // Even in reverse-proxy mode, the only destination is our own server.
          const ws = new WebSocket('ws://' + address + ':' + local.port + path, {
            headers: { Host: host },
            origin: from,
            handshakeTimeout: 5000,
          })
          ws.on('error', reject)
          ws.once('open', () => {
            resolve(101)
            ws.terminate()
          })
          ws.once('unexpected-response', (req, res) => {
            res.resume()
            resolve(res.statusCode)
            req.destroy()
          })
        })
      }
      for (const path of ['/meet/ws', '/rpc/ws/binary', '/rpc/ws/json']) {
        assert.equal(await connect(path, undefined), 403)
        assert.equal(await connect(path, 'https://other.invalid'), 403)
        assert.equal(await connect(path, local.origin), 101)
      }
      await local.close()
    }
  })
}
