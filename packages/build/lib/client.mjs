// Development-only browser runtime. All module IDs and revisions come from
// the local server. A new copy inherits only the data its old copy saved.
import { Graph } from './graph.mjs'

// The server fills in the 3 KiB planner. Registration is synchronous even
// when several entry modules start evaluating together in WebKit.
const graph = new Graph(Uint8Array.from(atob('__PLANNER_BYTES__'), c => c.charCodeAt(0)))
const records = new Map()
const stream = new EventSource('/@veyra/events')
// The page can finish loading before the update stream connects. A save
// or a restart during that interval must not leave the old page alive.
const boot = document.querySelector(
  'script[src="/@veyra/client.mjs"][data-veyra-revision]',
)?.dataset
let session = boot?.veyraInstance,
  revision = Number(boot?.veyraRevision),
  overlay,
  failed = false,
  reloading = false
let pending = Promise.resolve()

function send(name, detail) {
  window.dispatchEvent(new CustomEvent('veyra:' + name, { detail }))
}
function reload(reason) {
  if (reloading) return
  reloading = true
  stream.close()
  send('reload', { reason })
  location.reload()
}
function clear() {
  overlay?.remove()
  overlay = null
}
function show(info) {
  clear()
  const box = document.createElement('section')
  box.id = 'veyra-build-error'
  box.setAttribute('role', 'alert')
  box.style.cssText =
    'position:fixed;z-index:2147483647;inset:16px 16px auto;max-height:70vh;overflow:auto;background:#201e1a;color:#fff4ea;border:1px solid #fc7549;border-radius:10px;padding:24px;box-shadow:0 12px 60px #0004;font:14px/1.6 ui-monospace,monospace;text-align:left'
  const title = document.createElement('strong')
  title.style.color = '#ff9f78'
  title.textContent = info.file ? info.file + ':' + info.line + ':' + info.column : 'Veyra Build'
  const close = document.createElement('button')
  close.textContent = 'Dismiss'
  close.style.cssText =
    'float:right;color:inherit;background:transparent;border:1px solid #b1a99e;padding:4px 12px;border-radius:5px;cursor:pointer'
  close.onclick = clear
  const text = document.createElement('pre')
  text.style.cssText = 'font:inherit;white-space:pre-wrap;overflow-wrap:anywhere'
  text.textContent = [info.message, info.excerpt].filter(Boolean).join('\n\n')
  box.append(close, title, text)
  document.documentElement.append(box)
  overlay = box
  send('error', info)
}

function handler(fn) {
  if (typeof fn !== 'function') throw TypeError('Expected a hot update callback')
  return fn
}

export function hot(id, root, imports) {
  const links = new Map(imports)
  graph.replace(id, links.values(), root)
  const data = records.get(id)?.data ?? Object.create(null)
  const state = { data, dispose: [], prune: [], accept: [] }
  records.set(id, state)
  return Object.freeze({
    data,
    accept(input, callback) {
      if (input === undefined || typeof input === 'function') {
        graph.accept(id)
        state.accept.push({ deps: [id], fn: input ?? (() => {}), many: false })
        return
      }
      const many = Array.isArray(input)
      const names = many ? input : [input]
      if (!names.length) throw Error('Accept at least one dependency.')
      const deps = names.map(name => {
        if (!links.has(name)) throw Error('Cannot accept an undeclared import ' + name)
        const child = links.get(name)
        graph.accept(id, child)
        return child
      })
      state.accept.push({ deps, fn: handler(callback), many })
    },
    dispose(fn) {
      state.dispose.push(handler(fn))
    },
    prune(fn) {
      state.prune.push(handler(fn))
    },
    invalidate(reason = 'An update needs a fresh page') {
      reload(reason)
    },
  })
}

async function clearRecord(id, prune) {
  const state = records.get(id)
  if (!state) return
  for (const fn of state.dispose) await fn(state.data)
  if (prune) {
    for (const fn of state.prune) await fn(state.data)
    records.delete(id)
    graph.drop(id)
  }
}

async function swapSheet(id, url) {
  const sheets = document.querySelectorAll('link[data-veyra-style="' + id + '"]')
  await Promise.all(
    [...sheets].map(
      old =>
        new Promise((resolve, reject) => {
          const replacement = old.cloneNode()
          replacement.onload = () => {
            old.remove()
            resolve()
          }
          replacement.onerror = () => {
            replacement.remove()
            reject(Error('Could not reload a stylesheet.'))
          }
          replacement.href = url
          old.after(replacement)
        }),
    ),
  )
}

async function receive(event) {
  if (reloading) return
  if (event.type === 'hello') {
    if (session && (session !== event.instance || revision !== event.revision))
      return reload('Development server restarted or an update was missed')
    session = event.instance
    revision = event.revision
    if (event.diagnostic) show(event.diagnostic)
    return
  }
  if (event.type === 'error') {
    show(event.diagnostic)
    return
  }
  if (failed || event.type === 'reload' || event.revision !== revision + 1)
    return reload('The entry point changed')
  revision = event.revision
  clear()
  const plan = graph.plan(event.changed)
  if (plan.reload) return reload(plan.reason)
  const dirty = new Set(plan.affected)
  const versions = new Map(event.versions)
  const owners = new Map()
  for (const { owner, child } of plan.boundaries) {
    if (owner !== child && dirty.has(owner)) continue
    if (!owners.has(owner)) owners.set(owner, new Set())
    owners.get(owner).add(child)
  }
  const callbacks = []
  for (const [owner, children] of owners) {
    for (const record of records.get(owner)?.accept ?? []) {
      if (record.deps.some(id => children.has(id))) callbacks.push({ record, children })
    }
  }
  for (const id of event.removed) await clearRecord(id, true)
  for (const id of plan.order.slice().reverse()) await clearRecord(id, false)
  if (reloading) return
  await Promise.all(event.styles.map(([id, url]) => swapSheet(id, url)))
  const modules = new Map()
  for (const id of plan.order) {
    if (!versions.has(id)) return reload('A changed import was removed')
    const module = await import('/@veyra/modules/' + id + '.mjs?v=' + versions.get(id))
    if (reloading) return
    modules.set(id, module)
  }
  for (const { record, children } of callbacks) {
    const changed = record.deps.map(id => (children.has(id) ? modules.get(id) : undefined))
    await record.fn(record.many ? changed : changed[0])
  }
  send('update', { revision, modules: plan.order, boundaries: plan.boundaries })
}

stream.onmessage = event => {
  pending = pending
    .then(() => receive(JSON.parse(event.data)))
    .catch(error => {
      failed = true
      show({ message: String(error) })
    })
}
window.addEventListener('keydown', event => {
  if (event.key === 'Escape') clear()
})
window.addEventListener('pagehide', () => stream.close(), { once: true })
