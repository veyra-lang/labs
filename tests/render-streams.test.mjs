import test from 'node:test'
import assert from 'node:assert/strict'
import * as R from '../packages/engine/render/index.mjs'
import { Streams } from '../packages/engine/render/bindings.mjs'

test('two instance fields share a stride, clone once, and survive index expansion', () => {
  const raw = Float32Array.from({ length: 24 }, (_, i) => i)
  const source = new R.InstanceBuffer(raw, 8).setUsage(R.StreamDrawUsage)
  const a = source.field(),
    b = source.field(4, 4)
  assert.equal(a.count, 3)
  assert.equal(b.getY(2), 21)
  b.setXYZ(1, 11, 15, 21)
  a.set([11, 12, 16, 19], 3)
  assert.deepEqual([...raw.slice(3, 15)], [11, 4, 5, 6, 7, 12, 16, 19, 11, 11, 15, 21])
  const g = R.box()
  g.instanceCount = 2
  g.setAttribute('start', a).setAttribute('speed', b)
  for (const copy of [g.clone(), g.toNonIndexed()]) {
    const s = copy.attributes.start
    assert.equal(copy.instanceCount, 2)
    assert.equal(s.array, copy.attributes.speed.array)
    assert.notEqual(s.array, raw)
    assert.equal(s.count, 3)
    assert.equal(copy.attributes.speed.getZ(1), 21)
    assert.equal(copy.attributes.start.data.usage, R.StreamDrawUsage)
  }
  assert.throws(() => source.field(3, 6), RangeError)
  assert.throws(() => source.field(0), RangeError)
  assert.throws(() => b.set([9], 12), RangeError)
  assert.throws(() => new R.Attribute(new DataView(new ArrayBuffer(8)), 2), RangeError)
})

test('coalesce pending edits, update only dirty components and catch up a second canvas', () => {
  const events = []
  const noop = () => {}
  const gl = {
    ARRAY_BUFFER: 34962,
    createBuffer: () => ({}),
    createVertexArray: () => ({}),
    bindVertexArray: noop,
    deleteBuffer: noop,
    deleteVertexArray: noop,
    bindBuffer: noop,
    enableVertexAttribArray: noop,
    vertexAttribPointer(...v) {
      events.push(['pointer', ...v])
    },
    vertexAttribDivisor(...v) {
      events.push(['step', ...v])
    },
    bufferData(...v) {
      events.push(['new', v[1].byteLength])
    },
    bufferSubData(target, at, a, start, count) {
      events.push(['sub', at, start, count])
    },
  }
  const stats = { buffers: 0 },
    streams = new Streams(gl, stats),
    other = new Streams(gl, stats)
  const data = new R.InstanceBuffer(new Float32Array(400), 8)
  const geometry = new R.Geometry()
  geometry.setAttribute('a', data.field()).setAttribute('b', data.field(4, 4))
  const node = { geometry }
  const program = {
    attributes: [
      { name: 'a', location: 4 },
      { name: 'b', location: 5 },
    ],
  }
  streams.bind(node, program, 5)
  assert.equal(stats.buffers, 1)
  assert.deepEqual(events, [
    ['pointer', 4, 4, 5126, false, 32, 0],
    ['step', 4, 1],
    ['pointer', 5, 4, 5126, false, 32, 16],
    ['step', 5, 1],
    ['new', 1600],
  ])
  other.bind(node, program, 4)
  events.length = 0
  data.addUpdateRange(8, 3).addUpdateRange(17, 2).addUpdateRange(10, 7).addUpdateRange(300, 4)
  data.needsUpdate = true
  streams.bind(node, program, 5)
  streams.bind(node, program, 5)
  other.bind(node, program, 4)
  assert.deepEqual(events, [
    ['sub', 32, 8, 11],
    ['sub', 1200, 300, 4],
    ['sub', 0, undefined, undefined],
  ])
  events.length = 0
  data.addUpdateRange(0, 4)
  data.needsUpdate = true
  data.clearUpdateRanges().addUpdateRange(3, 4)
  data.needsUpdate = true
  streams.bind(node, program, 5)
  assert.deepEqual(events, [['sub', 0, undefined, undefined]])
  assert.throws(() => streams.bind(node, program, 51), RangeError)
  assert.throws(() => data.addUpdateRange(-1, 4), RangeError)
  assert.throws(() => data.addUpdateRange(374, 27), RangeError)
  geometry.dispose()
  assert.equal(stats.buffers, 0)
})
