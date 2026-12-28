// The same tree is rendered on the server and hydrated in all browser engines.
import { createElement as h, useEffect, useState } from 'react'
import { VirtualList, PointCloud, useVeyra, createStore } from '../packages/react/index.mjs'
import { load } from '../src/index.mjs'
export function model() {
  return {
    store: createStore(load('state n=4 pub fn add(){n+=1}')),
    x: Float64Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8]),
    y: Float64Array.from([4, 3, 2, 6, 7, 8, 7, 6, 8]),
  }
}
function itemHeight(index) {
  return [24, 48, 72, 48][index % 4]
}
export function Showcase({ data, ready }) {
  const [key, refresh] = useState(0)
  const value = useVeyra(
    data.store,
    vm => vm.exports.n.value,
    () => 4,
  )
  useEffect(() => {
    ready?.()
  }, [])
  return h(
    'main',
    null,
    h('h1', null, 'Samples'),
    h('button', { id: 'increment', onClick: () => data.store.call('add') }, 'Add one'),
    h('output', { id: 'total' }, String(value)),
    h(VirtualList, {
      label: 'Jobs',
      count: 1000000,
      estimate: 64,
      height: 256,
      renderItem: i => 'Job ' + (i + 1),
      initialIndex: 2,
    }),
    h(VirtualList, {
      label: 'Sections',
      count: 100,
      estimate: 28,
      rowHeight: itemHeight,
      height: 144,
      renderItem: i => 'Section ' + (i + 1),
    }),
    h(PointCloud, {
      label: 'Samples',
      description: 'Measurements from one batch.',
      x: data.x,
      y: data.y,
      version: key,
      domain: [0, 9, 0, 10],
      width: 540,
      height: 220,
      pageSize: 3,
      tableOpen: true,
    }),
    h(
      'button',
      {
        id: 'coordinates',
        onClick: () => {
          data.y[0] = 9
          refresh(n => n + 1)
        },
      },
      'Refresh coordinates',
    ),
  )
}
