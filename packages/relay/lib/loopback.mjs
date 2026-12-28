// Private worker entry for the benchmark. A caller cannot select a destination.
import { parentPort, workerData } from 'node:worker_threads'
import { WebSocketServer } from 'ws'
import { serve } from './service.mjs'
import { jsonLimit } from './wire.mjs'

const host = '127.0.0.1'
const io = new WebSocketServer({
  host,
  port: 0,
  maxPayload: jsonLimit,
  perMessageDeflate: false,
  verifyClient: ({ origin, req }) =>
    !origin &&
    req.socket.remoteAddress === host &&
    [workerData.path + '/binary', workerData.path + '/json'].includes(req.url) &&
    io.clients.size < 2,
})
io.on('listening', () => parentPort.postMessage(io.address().port))
io.on('connection', (socket, req) => {
  socket.on('error', () => socket.terminate())
  serve(socket, undefined, {
    format: req.url.endsWith('/binary') ? 'binary' : 'json',
    maxInFlight: 64,
  })
})
parentPort.once('message', () => {
  for (const client of io.clients) client.terminate()
  io.close()
})
