import test from 'node:test'
import assert from 'node:assert/strict'
import { delivery } from '../web/rover-pack/delivery.mjs'
import { spark } from '../web/rover-pack/latency.mjs'
import { frameStats } from '../web/rover-pack/frame-stats.mjs'
import { evening } from './rover-online-kit.mjs'
import { stream, BOT, REST } from '../web/rover-pack/wire.mjs'

test('delivery measures distinct confirmed input packets and ages out old losses', () => {
  const q = delivery(),
    line = stream(REST)
  assert.equal(q.loss, null)
  for (let i = 1; i <= 4; i++) q.sent(2 * i, REST)
  line.set(4, BOT)
  line.set(6, REST)
  line.end = 8
  q.confirm(line)
  q.confirm(line)
  assert.equal(q.loss, 25)
  q.sent(10, REST)
  q.resumed(line)
  assert.equal(q.loss, 40)
  for (let i = 0; i < 128; i++) q.sent(11 + i, REST)
  line.end = 140
  q.confirm(line)
  assert.equal(q.loss, 0)
})

test('a hidden tab never charges its idle seconds to the next lap and GPU polling never blocks', () => {
  const stats = frameStats()
  let reads = 0,
    ready = false,
    deleted = 0
  const gl = {
    CURRENT_QUERY: 1,
    QUERY_RESULT: 2,
    QUERY_RESULT_AVAILABLE: 3,
    getExtension: () => ({ TIME_ELAPSED_EXT: 4, GPU_DISJOINT_EXT: 5 }),
    beginQuery() {},
    endQuery() {},
    deleteQuery() {
      deleted++
    },
    getQuery: () => null,
    createQuery: () => ({}),
    isContextLost: () => false,
    getQueryParameter(q, k) {
      if (k === 3) return ready
      reads++
      return 4e6
    },
    getParameter: () => false,
  }
  const frame = t => {
    stats.begin({ getContext: () => gl })
    stats.end(t, 5)
  }
  for (let i = 1; i <= 30; i++) frame(i * 20)
  assert.equal(stats.cpu, 5)
  assert.equal(stats.fps, 50)
  assert.equal(reads, 0)
  assert.equal(stats.gpu, null)
  ready = true
  for (let i = 31; i < 48; i++) frame(i * 20)
  assert.equal(stats.gpu, 4)
  stats.reset()
  assert.ok(deleted > 0)
  assert.equal(stats.gpu, null)
  assert.equal(stats.fps, null)
  stats.begin({ getContext: () => ({ getExtension: () => null }) })
  stats.end(4000, 1)
  assert.equal(stats.gpu, null)
  assert.equal(spark([10, null, 500], 40), 'M87,14.0M93,2.0')
})

test('loading counts the actual drivers, excluding 28 bots and a spectator, until the last ready', async t => {
  const e = evening()
  t.after(() => e.records.close())
  const a = e.page({ name: 'First', delay: 300 })
  let wait = false
  const b = e.page({ name: 'Second', delay: () => (wait ? 3000 : 60) })
  const spectator = e.page({ name: 'Viewer' })
  await e.run(1)
  a.client.create({ seats: 3, grid: 30, fill: true, track: 4, laps: 1 })
  await e.run(0.5)
  const code = a.client.state.code
  b.client.join(code)
  spectator.client.watch(code)
  await e.run(0.5)
  b.client.ready()
  await e.run(0.5)
  assert.ok(a.client.state.players.find(p => p.name === 'First').ping > 200)
  wait = true
  a.client.start()
  await e.run(4.5)
  assert.equal(a.client.state.status, 'loading')
  assert.equal(a.client.state.loaded, 1)
  assert.equal(a.client.state.total, 2)
  assert.equal(a.client.race.tick, 0)
  assert.equal(spectator.client.state.loaded, 1)
  wait = false
  await e.run(6)
  assert.equal(a.client.state.status, 'racing')
  assert.ok(a.client.race.tick > 0)
  assert.equal(a.log.events.filter(x => x.type === 'loading' && x.loaded === 1).length, 1)
  assert.deepEqual(e.failures, [])
})
