import { peers } from '../../../packages/net/index.mjs'
import { createClient } from '../../../packages/relay/lib/client.mjs'
import { serve } from '../../../packages/relay/lib/service.mjs'
import { measure } from '../../../packages/relay/lib/measure.mjs'
import { startWorker, openSocket } from '../shared.mjs'

function ready(target, event, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => end(Error('Connection timed out')), 8000)
    const success = () => end()
    const failure = () => end(Error('Connection unavailable'))
    function end(error) {
      clearTimeout(timer)
      target.removeEventListener(event, success)
      target.removeEventListener('error', failure)
      signal.removeEventListener('abort', failure)
      if (error) reject(error)
      else resolve()
    }
    target.addEventListener(event, success)
    target.addEventListener('error', failure)
    signal.addEventListener('abort', failure, { once: true })
  })
}

export async function runFormat(config, format, signal, progress) {
  const closing = []
  let closed = false
  function own(close) {
    if (closed) close()
    else closing.push(close)
  }
  function dispose() {
    if (closed) return
    closed = true
    for (const close of closing.reverse()) close()
  }
  async function connect() {
    signal.throwIfAborted()
    let channel
    if (config.transport === 'worker') {
      const worker = startWorker()
      own(() => worker.terminate())
      const { port1, port2 } = new MessageChannel()
      channel = port1
      own(() => port1.close())
      const ok = ready(worker, 'message', signal)
      worker.postMessage({ port: port2, format }, [port2])
      await ok
    } else if (config.transport === 'rtc') {
      const pair = await peers({ ordered: true, iceServers: [], timeout: 7500 })
      own(() => pair.close())
      if (closed) throw Error('Closed')
      const server = serve(pair.rx, undefined, { format, maxBuffered: 2097152 })
      own(() => server.close())
      channel = pair.tx
    } else {
      const socket = openSocket('/rpc/ws/' + format)
      own(() => socket.close())
      if (socket.readyState !== 1) await ready(socket, 'open', signal)
      channel = socket
    }
    signal.throwIfAborted()
    const client = createClient(channel, {
      format,
      maxInFlight: config.window,
      maxBuffered: 2097152,
    })
    own(() => client.close())
    return client
  }
  const interrupted = new Promise((_, reject) => {
    signal.addEventListener(
      'abort',
      () => {
        dispose()
        reject(signal.reason)
      },
      { once: true },
    )
  })
  async function run() {
    const clients = await Promise.all([connect(), connect(), connect()])
    await measure(clients, { ...config, calls: config.warmup, signal })
    return measure(clients, { ...config, signal, progress })
  }
  try {
    return await Promise.race([run(), interrupted])
  } finally {
    dispose()
  }
}
