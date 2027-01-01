// Spawned by run.mjs only. Exercise the normal server and its SQLite store.
// Nothing in the deployed server needs to know about the load generator.
import { once } from 'node:events'
import { monitorEventLoopDelay } from 'node:perf_hooks'
import { collection, addVehicle } from '../../web/rover-pack/collection.mjs'
import { blank } from '../../web/rover-pack/driver.mjs'
import { career } from '../../web/rover-pack/progress/model.mjs'
import { hashOf } from '../../web/rover-server/hall.mjs'
import { serve } from '../../web/rover-server/server.mjs'
import { now } from './stats.mjs'

if (!process.send) throw Error('Start with node tools/rover-load/run.mjs')
process.once('disconnect', () => process.exit())
const [{ keys, threads, data, seed }] = await once(process, 'message')
const app = await serve({
  data,
  threads,
  host: '127.0.0.1',
  port: 0,
  origins: ['http://127.0.0.1'],
  perAddress: keys.length,
  lines: keys.length,
  log: line => {
    if (line.includes('failed')) process.send({ error: 'Server failure during benchmark' })
  },
})
const all = collection()
addVehicle(all, 'courier')
const state = career({ credits: 60 }, blank(), all)
const ids = keys.map((key, i) => {
  const { id } = app.store.create(hashOf(key), 'Race ' + (i + 1))
  if (!app.store.progress.begin(id, state).ok) throw Error('Cannot set up temporary account')
  return id
})
const loop = monitorEventLoopDelay({ resolution: 5 })
loop.enable()
let previous = now(),
  cpu = process.cpuUsage()
const timer = setInterval(() => {
  const at = now(),
    usage = process.cpuUsage(cpu),
    ms = at - previous
  previous = at
  cpu = process.cpuUsage()
  let queued = 0
  for (const room of app.hall.rooms.values())
    for (const seat of room.seats) queued = Math.max(queued, seat.line?.wire.late ?? 0)
  const { memory, online, racing, busy, refused } = app.status()
  process.send({
    sample: {
      at,
      ms,
      online,
      racing,
      busy,
      refused,
      queued,
      memory,
      cpu: (usage.user + usage.system) / (ms * 1000),
      loop: loop.max / 1e6,
    },
  })
  loop.reset()
}, 1000)
process.on('message', async command => {
  if (command === 'grid') {
    // One identical local scenario across lobbies, with the production
    // validation path intact. No seed setting is accepted over the network.
    for (const room of app.hall.rooms.values()) {
      if (room.status !== 'lobby') throw Error('Race started before the fixture was ready')
      room.seed = seed
    }
    process.send({ prepared: app.hall.rooms.size })
  }
  if (command === 'audit')
    process.send({ committed: ids.filter(id => app.store.progress.head(id)?.rev > 1).length })
  if (command === 'stop') {
    clearInterval(timer)
    loop.disable()
    await app.close()
    process.disconnect()
  }
})
process.send({ port: app.port, print: app.status().print })
