import { createElement as react } from 'react'
import { hydrateRoot } from '../packages/react/client.mjs'
import {
  createElement as h,
  createRoot,
  createRows,
  useState,
  useLayoutEffect,
  useEffect,
} from '../packages/react/dom.mjs'
import { Showcase, model } from './dom-showcase.mjs'

window.hydrateDemo = () => {
  const data = model()
  data.store.call('add')
  const problems = []
  const ready = () => {
    window.ready = true
  }
  const target = document.querySelector('#server')
  const first = target.firstChild
  const root = hydrateRoot(target, react(Showcase, { data, ready }), {
    onRecoverableError: error => problems.push(error.message),
  })
  window.finishDemo = () => {
    if (target.firstChild !== first) throw Error('Hydration replaced server HTML')
    root.unmount()
    if (target.firstChild) throw Error('Hydrated tree not released')
    return problems
  }
}

window.extendedDOM = async () => {
  let checks = 0
  function ok(value, why) {
    checks++
    if (!value) throw Error(why)
  }
  const host = document.createElement('section')
  document.body.appendChild(host)
  const root = createRoot(host)
  const runs = { parent: 0, left: 0, right: 0 }
  const log = [],
    set = {}
  function Panel({ name, label }) {
    runs[name]++
    const [v, write] = useState(0)
    set[name] = write
    useLayoutEffect(() => {
      log.push('layout ' + name)
      return () => log.push('leave ' + name)
    }, [v])
    useEffect(() => {
      log.push('effect ' + name)
      return () => log.push('dispose ' + name)
    }, [v])
    return h(v % 2 ? 'strong' : 'span', { 'data-side': name }, label + ' ' + v)
  }
  function Tree() {
    runs.parent++
    const [v, write] = useState('A')
    set.parent = write
    return h(
      'div',
      null,
      h(Panel, { name: 'left', label: v }),
      h(Panel, { name: 'right', label: v }),
    )
  }
  root.render(h(Tree))
  await Promise.resolve()
  const right = host.querySelector('[data-side=right]')
  const initial = log.length
  set.left(v => v + 1)
  set.left(v => v + 2)
  await Promise.resolve()
  await Promise.resolve()
  ok(host.textContent === 'A 3A 0', 'Local edit failed')
  ok(runs.parent === 1 && runs.right === 1 && runs.left === 2, 'Local edit redrew siblings')
  ok(host.querySelector('[data-side=right]') === right, 'Sibling replaced')
  ok(
    log.slice(initial).join('|') === 'leave left|layout left|dispose left|effect left',
    'Local effect sequence',
  )
  set.right(2)
  set.parent('B')
  set.left(5)
  await Promise.resolve()
  ok(
    host.textContent === 'B 5B 2' && runs.parent === 2 && runs.left === 3 && runs.right === 2,
    'Ancestor must cover pending descendants',
  )
  set.left(6)
  set.right(8)
  await Promise.resolve()
  ok(
    host.textContent === 'B 6B 8' && runs.parent === 2 && runs.left === 4 && runs.right === 3,
    'Independent branches',
  )
  set.left(9)
  root.render(h(Tree))
  await Promise.resolve()
  ok(host.textContent === 'B 9B 8' && runs.left === 5, 'Explicit commit drains pending state once')
  const Wrapper = props => h(Panel, props),
    Wrapper2 = props => h(Wrapper, props)
  const twins = ids => ids.map(name => h(Wrapper2, { name, key: name, label: name }))
  root.render(twins(['left', 'right']))
  set.left(1)
  await Promise.resolve()
  const changed = host.firstChild
  ok(changed.tagName === 'STRONG', 'Descendant changed its root tag')
  root.render(twins(['right', 'left']))
  ok(
    host.lastChild === changed && host.children.length === 2,
    'Shared wrapper tracks replaced root',
  )
  const detached = set.left
  root.render(twins(['right']))
  detached(4)
  await Promise.resolve()
  ok(host.textContent === 'right 0' && host.children.length === 1, 'Disposed branch scheduled work')
  const calls = []
  function ref() {
    calls.push('ref')
    return () => calls.push('cleanup')
  }
  root.render(
    h(
      'div',
      { onClickCapture: () => calls.push('capture') },
      h(
        'button',
        { ref, onClick: () => calls.push('click'), onDoubleClick: () => calls.push('double') },
        'Active',
      ),
    ),
  )
  const control = host.querySelector('button')
  control.click()
  control.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
  root.render(h('div', null, 'Closed'))
  control.click()
  control.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
  ok(
    calls.join('|') === 'ref|capture|click|double|cleanup',
    'Capture, double click and callback ref disposal',
  )
  root.render(h('div', { title: 'before', hidden: true, 'data-tab': 'one' }, 'A'))
  root.render(h('div', { title: 'after', 'aria-label': 'test', 'data-tab': 'two' }, 'B'))
  ok(
    !host.firstChild.hidden &&
      host.firstChild.title === 'after' &&
      host.firstChild.dataset.tab === 'two',
    'Equal count does not imply matching attributes',
  )
  root.render(h('div', { 'data-tab': 'two' }, 'C'))
  ok(
    !host.firstChild.hasAttribute('title') && !host.firstChild.hasAttribute('aria-label'),
    'Remove stale attributes',
  )
  root.render(
    h(
      'select',
      null,
      h('option', { selected: true }, 'one'),
      h('option', { selected: false }, 'two'),
    ),
  )
  host.firstChild.selectedIndex = 1
  root.render(
    h(
      'select',
      null,
      h('option', { selected: true }, 'one'),
      h('option', { selected: false }, 'two'),
    ),
  )
  ok(host.firstChild.selectedIndex === 0, 'Reconcile controlled option on unchanged values')
  root.unmount()
  const failed = createRoot(host)
  host.innerHTML = '<p>Keep this</p>'
  let duplicate = false
  try {
    failed.render([h('b', { key: 0 }), h('b', { key: 0 })])
  } catch {
    duplicate = true
  }
  ok(duplicate && host.textContent === 'Keep this', 'Rejected first render erased existing content')
  const bad = () => {
    throw Error('Bad branch')
  }
  let threw = false
  try {
    failed.render([h(Panel, { name: 'left', label: 'X' }), h(bad)])
  } catch {
    threw = true
  }
  const orphan = set.left
  failed.render(h('p', null, 'recovered'))
  orphan(10)
  await Promise.resolve()
  ok(
    threw && host.textContent === 'recovered' && failed.stats.updates === 1,
    'Failed fresh setter stayed attached',
  )
  let finalized = 0
  function Throws({ fail }) {
    useLayoutEffect(
      () => () => {
        finalized++
        if (fail) throw Error('cleanup test')
      },
      [],
    )
    return h('button', null, 'Item')
  }
  failed.render([h(Throws, { fail: true }), h(Throws, { fail: false })])
  let disposalError = false
  try {
    failed.unmount()
  } catch (error) {
    disposalError = /cleanup test/.test(error.message)
  }
  ok(finalized === 2 && disposalError && !host.firstChild, 'A failing cleanup blocked disposal')
  const rows = createRows(host, { key: r => r.id, text: r => r.value, keyAttribute: 'data-id' })
  const values = Array.from({ length: 80 }, (_, i) => ({ id: i, value: 'Item ' + i }))
  rows.render(values)
  const prior = host.innerHTML,
    els = Array.from(host.children)
  values[2].value = 'changed'
  values[4].id = 1
  let rejected = false
  try {
    rows.render(values)
  } catch {
    rejected = true
  }
  ok(rejected && host.innerHTML === prior, 'Partial write before duplicate validation')
  values[4].id = 4
  const ops = rows.render(values)
  ok(
    ops.text === 1 && host.children[2].textContent === 'changed',
    'Copy-on-write lost a label change',
  )
  values[2].value = 'updated'
  values[60].id = 92
  rows.render(values)
  ok(
    host.children[2] === els[2] &&
      host.children[2].textContent === 'updated' &&
      host.children[60] !== els[60],
    'Mixed edit and replacement',
  )
  const labels = values.map(x => x.value)
  const ids = Int32Array.from(values, x => x.id)
  rows.columns(ids, labels)
  ids[2] = 200
  labels[2] = 'column'
  rows.columns(ids, labels)
  ok(
    host.children[2] !== els[2] &&
      host.children[2].dataset.id === '200' &&
      host.children[2].textContent === 'column',
    'Stable columns retained a mutable alias',
  )
  rows.unmount()
  host.remove()
  return checks
}
