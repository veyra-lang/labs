import { randomBytes } from 'node:crypto'
import { Worker } from 'node:worker_threads'
import { once } from 'node:events'
import { WebSocket } from 'ws'
import { createClient } from './client.mjs'
import { measure } from './measure.mjs'
import { jsonLimit } from './wire.mjs'

const profiles = [
  { count: 1, width: 32, calls: 8192 },
  { count: 64, width: 32, calls: 4096 },
  { count: 64, width: 256, calls: 1024 },
  { count: 8, width: 4096, calls: 512 },
]
const host = '127.0.0.1'
const median = values => {
  const ordered = [...values].sort((a, b) => a - b)
  return ordered[Math.floor(ordered.length / 2)]
}

export async function loopback({ quick = false, progress } = {}) {
  const runs = quick ? 1 : 5
  const window = 8
  const workers = []
  const stop = AbortSignal.timeout(quick ? 60000 : 300000)
  const report = {
    schema: 'veyra.relay.1',
    runtime: { node: process.version, platform: process.platform, arch: process.arch },
    host,
    transport: 'WebSocket',
    compression: false,
    services: 3,
    serverThreads: 3,
    window,
    runs,
    latency: 'microseconds per batch, nearest rank',
    rows: [],
  }
  try {
    const urls = await Promise.all(
      [1, 2, 3].map(async () => {
        const path = '/' + randomBytes(16).toString('hex')
        const worker = new Worker(new URL('./loopback.mjs', import.meta.url), {
          workerData: { path },
          execArgv: [],
        })
        workers.push(worker)
        const [port] = await once(worker, 'message', { signal: stop })
        return 'ws://' + host + ':' + port + path
      }),
    )
    async function run(format, config, warmup) {
      const sockets = urls.map(
        url =>
          new WebSocket(url + '/' + format, {
            localAddress: host,
            perMessageDeflate: false,
            maxPayload: jsonLimit,
            handshakeTimeout: 5000,
          }),
      )
      const clients = []
      try {
        await Promise.all(sockets.map(socket => once(socket, 'open', { signal: stop })))
        for (const socket of sockets)
          clients.push(createClient(socket, { format, maxInFlight: window, maxBuffered: 1048576 }))
        await measure(clients, { ...config, calls: warmup, window, signal: stop })
        stop.throwIfAborted()
        return await measure(clients, { ...config, window, signal: stop })
      } finally {
        for (const client of clients) client.close()
        await Promise.all(
          sockets.map(async socket => {
            if (socket.readyState === 3) return
            const done = new Promise(resolve => socket.once('close', resolve))
            socket.on('error', () => {})
            socket.terminate()
            await done
          }),
        )
      }
    }
    for (const input of profiles) {
      const config = { ...input, calls: quick ? Math.min(input.calls, 128) : input.calls }
      const warmup = Math.min(256, config.calls >> 2)
      const trials = { binary: [], json: [] }
      for (let i = 0; i < runs; i++) {
        for (const format of i % 2 ? ['json', 'binary'] : ['binary', 'json']) {
          const trial = await run(format, config, warmup)
          trials[format].push(trial)
          progress?.({ format, ...config, run: i + 1, ...trial })
        }
      }
      for (const [format, values] of Object.entries(trials)) {
        const fields = ['callsPerSecond', 'recordsPerSecond', 'p50', 'p95', 'p99', 'ms']
        report.rows.push({
          format,
          width: config.width,
          count: config.count,
          callsPerService: config.calls,
          warmupPerService: warmup,
          verified: values.reduce((sum, t) => sum + t.verified, 0),
          median: Object.fromEntries(fields.map(f => [f, median(values.map(v => v[f]))])),
          trials: values,
        })
      }
    }
    return report
  } finally {
    await Promise.all(workers.map(worker => worker.terminate()))
  }
}
