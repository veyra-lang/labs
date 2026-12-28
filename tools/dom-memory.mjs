// A reachability test for the renderer's private large-list workspace and
// state held by a stale dispatcher. Node GC plus a tiny host, no layout costs.
import { setImmediate as tick } from 'node:timers/promises'
import { writeFileSync as write } from 'node:fs'
import assert from 'node:assert/strict'
import {
  createRoot,
  createElement as h,
  useState,
  useReducer,
  useLayoutEffect,
  createRows,
} from '../packages/react/dom.mjs'

if (!global.gc) throw Error('Use node --expose-gc tools/dom-memory.mjs')
const count = 65536
const instance = WebAssembly.Instance,
  allocated = []
WebAssembly.Instance = class extends instance {
  constructor(...args) {
    super(...args)
    const memory = Object.values(this.exports).find(v => v instanceof WebAssembly.Memory)
    if (memory)
      allocated.push({ buffer: new WeakRef(memory.buffer), bytes: memory.buffer.byteLength })
  }
}
const doc = { createElement: () => new Host() }
class Host {
  ownerDocument = doc
  namespaceURI = 'http://www.w3.org/1999/xhtml'
  getRootNode() {
    return this
  }
  appendChild() {}
  insertBefore() {}
  moveBefore() {}
  replaceChildren() {}
}
async function collect() {
  for (let i = 0; i < 5; i++) {
    await tick()
    global.gc()
  }
}
const retained = []
const summary = []
async function run(kind) {
  const closed = kind === 'columns' ? createRows(new Host()) : createRoot(new Host())
  retained.push(closed)
  const start = allocated.length
  if (kind === 'columns') {
    const a = Int32Array.from({ length: count }, (_, i) => i)
    closed.columns(a, a)
    closed.columns(a.reverse(), a)
  } else {
    const items = Array.from({ length: count }, (_, i) =>
      h('i', { key: kind === 'string' ? String(i) : i }, i),
    )
    closed.render(items)
    closed.render(items.reverse())
  }
  closed.unmount()
  await collect()
  const owned = allocated.slice(start)
  const bytes = owned.reduce((total, x) => total + x.bytes, 0)
  assert.ok(bytes > 0)
  const alive = owned.reduce((total, x) => total + (x.buffer.deref() ? x.bytes : 0), 0)
  summary.push({ kind, allocatedWasmBytes: bytes, retainedWasmBytes: alive })
  assert.equal(alive, 0, kind)
}
try {
  for (const kind of ['integer', 'string', 'columns']) await run(kind)
} finally {
  WebAssembly.Instance = instance
}
let stale, state
function Counter() {
  const [v, set] = useState(() => new Uint8Array(4 << 20))
  state = new WeakRef(v)
  stale = set
  return h('span', null, v.length)
}
function release() {
  const root = createRoot(new Host())
  root.render(h(Counter))
  root.unmount()
}
release()
await collect()
const remainingStateBytes = state.deref()?.byteLength ?? 0
assert.equal(remainingStateBytes, 0)
stale(1)
assert.ok(retained.every(root => typeof root.unmount === 'function'))
const weak = []
function watch(kind, value) {
  weak.push({ kind, ref: new WeakRef(value) })
  return value
}
function failed(props) {
  const [, dispatch] = useState(props.input)
  retained.push(dispatch)
  throw new Error('partial render')
}
function interactive({ input, mode }) {
  const [, dispatch] = useReducer((current, n) => current + n + input.length, 0)
  const [, setValue] = useState(input)
  retained.push(dispatch, setValue)
  useLayoutEffect(
    () => () => {
      if (mode === 'cleanup') throw Error('cleanup test')
    },
    [],
  )
  return h('b', null, 'ready')
}
function hostScenario(mode) {
  const host = watch(mode + ' container', new Host())
  const payload = watch(mode + ' payload', new Uint8Array(4 << 20))
  if (mode === 'rows') {
    const rows = createRows(host, { key: x => x, text: x => payload.length + x })
    retained.push(rows)
    rows.render([1, 2])
    rows.unmount()
    return
  }
  const root = createRoot(host)
  retained.push(root)
  if (mode === 'partial') {
    assert.throws(() => root.render(h(failed, { input: payload })), /partial/)
    root.render(h('span', null, 'recovered'))
  } else root.render(h(interactive, { input: payload, mode }))
  if (mode === 'cleanup') assert.throws(() => root.unmount(), /cleanup test/)
  else root.unmount()
}
for (const mode of ['rows', 'regular', 'partial', 'cleanup']) hostScenario(mode)
// Concurrent compilation can keep a selector's captures alive past the
// first forced collection. Always record the same three observation points,
// with a new event-loop turn after each dereference. The last must be empty.
const observations = []
for (let pass = 0; pass < 3; pass++) {
  if (pass) await new Promise(resolve => setTimeout(resolve, 25))
  await collect()
  observations.push(weak.filter(item => item.ref.deref()).map(item => item.kind))
}
const remaining = observations.at(-1)
assert.deepEqual(remaining, [])
for (const item of retained) if (typeof item === 'function') item(2)
const result = {
  when: new Date().toISOString(),
  node: process.version,
  rows: count,
  summary,
  stateBytes: 4 << 20,
  remainingStateBytes,
  additionalChecks: weak.map(item => item.kind),
  observations,
  remaining,
  scope:
    'Node with forced collection and a minimal DOM host. Holds unmounted roots, including a failed mount and a throwing cleanup, plus old state and reducer dispatchers. Checks private Wasm buffers, one state value and four host and payload pairs. For those pairs, each observation follows five collections. The three observations are separated by at least 25 ms. Excludes shared small-list caches, process and browser memory.',
}
if (process.argv.includes('--write'))
  write('results/dom-memory-0.2.0.json', JSON.stringify(result, null, 2) + '\n')
console.log(summary, remainingStateBytes, 'retained bytes in the state value')
