import { createServer as http } from 'node:http'
import { randomUUID } from 'node:crypto'
import { watch, statSync, realpathSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { projectOptions, problem, inside } from './project.mjs'
import { projectGraph } from './project-graph.mjs'

const encode = data => 'data: ' + JSON.stringify(data) + '\n\n'
export async function createServer(options = {}) {
  const config = projectOptions(options)
  const { root } = config
  const instance = randomUUID()
  const project = projectGraph(config, instance)
  const streams = new Set()
  const watchers = new Map()
  const changes = new Set()
  let closed = false
  let timer,
    diagnostic = null
  let pending = Promise.resolve()
  const port = options.port ?? 5173
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    throw RangeError('Pass a port from 0 to 65535.')
  function notify(event) {
    const text = encode(event)
    for (const response of streams) {
      if (response.writableLength > 2 * 1024 * 1024) response.end()
      else response.write(text)
    }
    options.onUpdate?.(event)
  }
  function watchSources(missing) {
    if (options.watch === false || closed) return
    const dirs = new Set([...project.files].map(file => dirname(file)))
    if (missing && inside(root, missing)) {
      let dir = dirname(missing)
      while (dir !== root && !statSync(dir, { throwIfNoEntry: false })?.isDirectory())
        dir = dirname(dir)
      dirs.add(dir)
    }
    for (const [dir, watcher] of watchers)
      if (!dirs.has(dir)) {
        watcher.close()
        watchers.delete(dir)
      }
    for (const dir of dirs) {
      // A potential index file can name a directory that is still absent
      // or is a link. Watch only regular, canonical project directories.
      if (
        !inside(root, dir) ||
        !statSync(dir, { throwIfNoEntry: false })?.isDirectory() ||
        realpathSync(dir) !== dir
      ) {
        watchers.get(dir)?.close()
        watchers.delete(dir)
        continue
      }
      if (watchers.has(dir)) continue
      const watcher = watch(dir, (_event, name) => {
        if (closed) return
        const file = name ? resolve(dir, String(name)) : null
        if (file && !diagnostic && !project.files.has(file)) return
        if (file) changes.add(file)
        else for (const item of project.files) changes.add(item)
        clearTimeout(timer)
        timer = setTimeout(() => {
          const batch = [...changes]
          changes.clear()
          update(batch).catch(error => {
            if (!closed) options.onError?.(error)
          })
        }, options.delay ?? 8)
      })
      watcher.on('error', error => {
        watchers.delete(dir)
        watcher.close()
        if (!closed) options.onError?.(error)
      })
      watchers.set(dir, watcher)
    }
  }
  function update(paths = []) {
    if (closed) return Promise.reject(Error('The development server is closed.'))
    const list = new Set(paths.map(path => resolve(root, path)))
    const operation = pending.then(async () => {
      let event, missing
      try {
        event = await project.stage(list, Boolean(diagnostic))
        diagnostic = null
      } catch (error) {
        diagnostic = problem(error, root)
        missing = error.missing
        event = { type: 'error', diagnostic, revision: project.revision }
      }
      watchSources(missing)
      notify(event)
      return event
    })
    pending = operation.catch(() => {})
    return operation
  }

  const server = http((req, res) => {
    const address = server.address()
    if (!address) {
      res.writeHead(503).end()
      return
    }
    const host = req.headers.host
    const origin = req.headers.origin
    const allowed = ['127.0.0.1', 'localhost'].some(
      name => host === name + ':' + address.port || (address.port === 80 && host === name),
    )
    if (
      !allowed ||
      req.headersDistinct.host?.length !== 1 ||
      req.headersDistinct.origin?.length > 1 ||
      (origin !== undefined && origin !== new URL('http://' + host).origin)
    ) {
      res.writeHead(403).end()
      return
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end()
      return
    }
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('Cache-Control', 'no-store')
    try {
      const path = new URL(req.url, 'http://' + host).pathname
      if (path === '/@veyra/events' && req.method === 'GET') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          Connection: 'keep-alive',
        })
        res.write(encode({ type: 'hello', instance, revision: project.revision, diagnostic }))
        streams.add(res)
        res.on('close', () => streams.delete(res))
        return
      }
      const resource = project.serve(path)
      if (!resource) {
        res.writeHead(404).end('Not found')
        return
      }
      res.writeHead(200, { 'Content-Type': resource.type ?? 'application/octet-stream' })
      res.end(req.method === 'HEAD' ? undefined : resource.data)
    } catch {
      res.writeHead(400).end('Invalid request')
    }
  })

  async function close() {
    if (closed) return
    closed = true
    clearTimeout(timer)
    for (const watcher of watchers.values()) watcher.close()
    watchers.clear()
    for (const response of streams) response.end()
    streams.clear()
    if (server.listening)
      await new Promise(resolve => {
        server.close(resolve)
        server.closeAllConnections()
      })
    await pending
  }

  try {
    await update()
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(port, '127.0.0.1', () => {
        server.removeListener('error', reject)
        resolve()
      })
    })
  } catch (error) {
    await close()
    throw error
  }
  return {
    url: new URL('http://127.0.0.1:' + server.address().port).href,
    update,
    close,
    get graph() {
      return project.stats
    },
    get diagnostic() {
      return diagnostic
    },
    get revision() {
      return project.revision
    },
  }
}
