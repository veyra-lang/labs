#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { startServer } from './server.mjs'

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      port: { type: 'string', default: '4178' },
      origin: { type: 'string' },
      container: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  })
  if (values.help || !positionals.length) {
    console.log(`veyra-relay serve [--port 4178] [--origin https://meet.example.org] [--container]
Default bind is 127.0.0.1. Use --container only behind a loopback port mapping.
Set --origin for a same-host HTTPS reverse proxy. The server speaks HTTP internally.`)
  } else {
    if (positionals.length !== 1 || positionals[0] !== 'serve')
      throw Error('Use veyra-relay serve or --help')
    if (!/^\d{1,5}$/.test(values.port)) throw Error('Use a decimal port number')
    const server = await startServer({
      port: Number(values.port),
      origin: values.origin,
      container: values.container,
    })
    console.log('Meeting ' + server.origin + '/meet/')
    console.log('RPC     ' + server.origin + '/rpc/')
    console.log('Listening on ' + server.host + ':' + server.port + ' · Ctrl+C to stop')
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => void server.close())
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
