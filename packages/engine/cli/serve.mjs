// The development server. It rebuilds after each save and tells the open
// page. It listens on this computer only and never serves the folder.
import { createServer } from 'node:http'
import { existsSync, mkdirSync, watch, writeFileSync as write } from 'node:fs'
import { join } from 'node:path'
import { bundleGame } from './bundle.mjs'
import { describe } from './report.mjs'
import { replayText, toReplay } from './play.mjs'
import { expandCommands } from '../play/index.mjs'

const quiet = /(^|[\\/])(node_modules|dist|shots|clips|replays|\.[^\\/]*)([\\/]|$)/
export async function serveGame(folder, { port = 4173, log = () => {} } = {}) {
  const pages = new Set()
  let current = null,
    problem = null,
    busy = false,
    again = false
  const send = (page, event, data) =>
    page.write('event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n')
  async function build() {
    if (busy) {
      again = true
      return
    }
    busy = true
    try {
      do {
        again = false
        try {
          current = await bundleGame(folder, { live: true })
          problem = null
          log({ event: 'build', ok: true, ms: current.ms, bytes: current.size.html })
          for (const page of pages) send(page, 'reload', {})
        } catch (error) {
          problem = describe(error)
          log({ event: 'build', ok: false, error: problem })
          for (const page of pages) send(page, 'problem', problem)
        }
      } while (again)
    } finally {
      busy = false
    }
  }
  await build()
  const headers = {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Resource-Policy': 'same-origin',
  }
  const waiting = () =>
    '<!doctype html><meta charset="utf-8"><title>Fix the build</title><style>body{font:16px/1.5 system-ui;' +
    'background:#11181d;color:#f7f5ec;padding:8vmin}pre{white-space:pre-wrap;color:#ffc46b}</style><h1>Fix this and save</h1><pre>' +
    [problem.file, problem.line, problem.column].filter(Boolean).join(':') +
    '\n' +
    (problem.message + '\n' + (problem.excerpt ?? '')).replace(/[&<]/g, c =>
      c === '&' ? '&amp;' : '&lt;',
    ) +
    '</pre><script>new EventSource("/_veyra/events").addEventListener("reload",()=>location.reload())</script>'
  const server = createServer((req, res) => {
    const reply = (status, type, body) => {
      res.writeHead(status, { ...headers, 'Content-Type': type })
      res.end(req.method === 'HEAD' ? undefined : body)
    }
    const local = server.address().port
    const hosts = ['127.0.0.1:' + local, 'localhost:' + local]
    const { host, origin } = req.headers
    if (!hosts.includes(host) || (origin && origin !== 'http://' + host))
      return reply(403, 'text/plain', 'Use the address printed in the terminal.')
    const path = new URL(req.url, 'http://' + host).pathname
    if (req.method === 'POST' && path === '/_veyra/replay') return saveReplay(req, reply)
    if (!['GET', 'HEAD'].includes(req.method)) return reply(405, 'text/plain', 'Use GET.')
    if (path === '/_veyra/events') {
      res.writeHead(200, { ...headers, 'Content-Type': 'text/event-stream' })
      res.write('retry: 400\n\n')
      if (problem && current) send(res, 'problem', problem)
      pages.add(res)
      req.on('close', () => pages.delete(res))
      return
    }
    if (path !== '/' && path !== '/index.html') return reply(404, 'text/plain', 'Not found.')
    reply(200, 'text/html; charset=utf-8', current ? current.html : waiting())
  })
  function saveReplay(req, reply) {
    let text = ''
    req.setEncoding('utf8')
    req.on('data', part => {
      text += part
      if (text.length > 4000000) req.destroy()
    })
    req.on('end', () => {
      try {
        if (!req.headers.origin || req.headers['content-type'] !== 'application/json') throw Error()
        const run = JSON.parse(text)
        if (expandCommands(run.commands).length !== run.tick || !/^[0-9a-f]{8}$/.test(run.hash))
          throw Error()
        const dir = join(current.game.dir, 'replays')
        mkdirSync(dir, { recursive: true })
        let n = 1
        while (existsSync(join(dir, 'run-' + n + '.json'))) n++
        const file = 'replays/run-' + n + '.json'
        const { commands, tick, outcome, hash, state } = run
        const data = toReplay(current.game, { commands, tick, outcome, hash, state })
        write(join(current.game.dir, file), replayText(data), { flag: 'wx' })
        log({ event: 'replay', file, ticks: tick, outcome })
        reply(200, 'application/json', JSON.stringify({ file }))
      } catch {
        reply(400, 'application/json', '{"error":"Expected a recorded run."}')
      }
    })
  }
  let timer
  const dir = current?.game.dir ?? folder
  const watcher = watch(dir, { recursive: true }, (_, name) => {
    if (name && quiet.test(name)) return
    clearTimeout(timer)
    timer = setTimeout(build, 60)
  })
  for (let n = port; ; n++) {
    const error = await new Promise(done => {
      server.once('error', done)
      server.listen(n, '127.0.0.1', () => {
        server.off('error', done)
        done(null)
      })
    })
    if (!error) break
    if (error.code !== 'EADDRINUSE' || n >= port + 20 || !port) {
      watcher.close()
      throw error
    }
  }
  return {
    url: 'http://127.0.0.1:' + server.address().port + '/',
    build,
    close() {
      clearTimeout(timer)
      watcher.close()
      for (const page of pages) page.end()
      server.closeAllConnections()
      return new Promise(done => server.close(done))
    },
  }
}
