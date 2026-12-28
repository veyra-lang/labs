import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToString } from 'react-dom/server'
import {
  createStore,
  useVeyra,
  pointLayout,
  VirtualList,
  PointCloud,
} from '../packages/react/index.mjs'
import { load } from '../src/index.mjs'

test('an explicit hydration snapshot remains distinct from the current client value', () => {
  const store = createStore(load('state n=4 pub fn add(){n+=1}'))
  const select = vm => vm.exports.n.value
  function Read({ server }) {
    return h('output', null, String(useVeyra(store, select, server)))
  }
  store.call('add')
  assert.equal(renderToString(h(Read, { server: () => 4 })), '<output>4</output>')
  assert.equal(renderToString(h(Read)), '<output>5</output>')
  assert.equal(store.version, 1)
})

test('chart text and projection read from the same immutable snapshot', () => {
  const x = new Float64Array([0.1, 0.2, 0.32]),
    y = new Float64Array([11, 12, 13])
  const layout = pointLayout(x, y)
  x.fill(77)
  y.fill(88)
  assert.deepEqual(layout.at(2), [0.32, 13])
  assert.throws(() => layout.at(3), /integer/)
  assert.throws(() => layout.at(0.5), /integer/)
  const plot = layout.map([0, 1, 11, 15], 100, 80)
  assert.deepEqual([...plot.x], [10, 20, 32])
  assert.deepEqual([...plot.y], [80, 60, 40])
  assert.equal(layout.pick(20, 59), 1)
  assert.throws(() => layout.map([-1e308, 1e308, 0, 1], 100, 80), /finite/)
})

test('a later point table page is readable, numbered and linked in the initial response', () => {
  const props = {
    label: 'Series',
    description: 'Median < sampled maximum.',
    domain: [0, 6, 0, 90],
    x: [0, 1, 2, 3, 4, 5],
    y: [10, 20, 30, 40, 50, 60],
    initialPage: 1,
    pageSize: 2,
    tableOpen: true,
    pageHref: i => '/readings/' + (i + 1),
  }
  const html = renderToString(h(PointCloud, props))
  assert.match(html, /Median &lt; sampled maximum/)
  assert.match(html, /<details open=""/)
  assert.match(html, /Series · 3–4/)
  assert.match(html, /<td>30<\/td>/)
  assert.match(html, /<td>40<\/td>/)
  assert.doesNotMatch(html, /<td>10<\/td>/)
  assert.match(html, /href="\/readings\/1" rel="prev"/)
  assert.match(html, /href="\/readings\/3" rel="next"/)
  assert.match(html, /3 \/ 6  ·  2, 30/)
  assert.throws(() => renderToString(h(PointCloud, { ...props, initialPage: -1 })), /initial page/)
  assert.throws(() => renderToString(h(PointCloud, { ...props, domain: [0, 0, 0, 1] })), /domain/)
})

test('a million virtual options have bounded server markup and correctly ordered active state', () => {
  const props = {
    label: 'Jobs',
    count: 1000000,
    estimate: 64,
    height: 256,
    overscan: 1,
    initialIndex: 999999,
    renderItem: i => 'job ' + (i + 1),
  }
  const html = renderToString(h(VirtualList, props))
  const positions = [...html.matchAll(/aria-posinset="(\d+)"/g)].map(m => +m[1])
  assert.deepEqual(positions, [1, 2, 3, 4, 5, 6, 1000000])
  assert.match(html, /aria-selected="true" aria-posinset="1000000"/)
  assert.ok(html.length < 6000)
  assert.throws(
    () => renderToString(h(VirtualList, { ...props, initialIndex: 2.5 })),
    /initial row/,
  )
})
