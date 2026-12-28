export const portal = Symbol('Veyra.Portal')
const hosts = new WeakMap()
export function watchHost(node) {
  if (!node.events) {
    hosts.set(node.el, node)
    node.events = true
  }
}
export function eventName(name) {
  let event = name.slice(2).toLowerCase()
  const capture =
    event.endsWith('capture') && event !== 'gotpointercapture' && event !== 'lostpointercapture'
  if (capture) event = event.slice(0, -7)
  return { event: event === 'doubleclick' ? 'dblclick' : event, capture }
}

// Keep native targets and cancellation. The browser only sets currentTarget
// for a physical ancestor, so give logical ancestors a per-dispatch view.
// No event is cloned or dispatched a second time.
function dispatch(event, record) {
  const phase = record.capture ? 1 : 3
  let current = null
  const view = new Proxy(event, {
    get(target, key) {
      if (key === 'currentTarget') return current
      if (key === 'eventPhase') return current ? phase : 0
      const value = Reflect.get(target, key, target)
      return typeof value === 'function' ? value.bind(target) : value
    },
    set: (target, key, value) => Reflect.set(target, key, value, target),
  })
  for (const [host, fn] of record.path) {
    if (host.disposed) continue
    current = host.el
    try {
      fn.call(current, view)
    } finally {
      current = null
    }
    if (event.cancelBubble) break
  }
}

function subscriptions(node, container, portals) {
  const next = new Map()
  let child = node.el
  const seen = new Set()
  while (child?.parentNode && child.parentNode !== container) {
    const parent = child.parentNode
    let enclosing
    for (const entry of portals)
      if (entry !== node && entry.range?.target === parent && entry.range.owns(child)) {
        enclosing = entry
        break
      }
    if (enclosing) {
      if (seen.has(enclosing)) throw Error('Circular portal targets')
      seen.add(enclosing)
      child = enclosing.el
      continue
    }
    const host = hosts.get(parent)
    if (host && !host.disposed)
      for (const name of Object.keys(host.props)) {
        if (!/^on/i.test(name) || !host.props[name]) continue
        const { event, capture } = eventName(name)
        const key = (capture ? 'c:' : 'b:') + event
        if (!next.has(key)) next.set(key, { event, capture, path: [] })
        const path = next.get(key).path
        const call = [host, host.props[name]]
        if (capture) path.unshift(call)
        else path.push(call)
      }
    child = parent
  }
  return next
}
export function createPortal(children, target, key = null) {
  if (!target?.ownerDocument || ![1, 11].includes(target.nodeType))
    throw TypeError('Expected an element or document fragment for the portal')
  return { type: portal, key, props: { children, target } }
}

// A pair of boundaries lets several roots share a host without wrappers.
// All DOM operations stay inside this portal's own range.
export function portalRange(target, container) {
  const doc = target.ownerDocument
  if (doc !== container.ownerDocument || container === target || container.contains(target))
    throw Error('A portal needs a separate target in the same document')
  const start = doc.createComment('veyra')
  const end = doc.createComment('/veyra')
  target.append(start, end)
  const listeners = new Map()
  const owns = el => {
    while (el && el.parentNode !== target) el = el.parentNode
    return (
      !!el && !!(start.compareDocumentPosition(el) & 4) && !!(end.compareDocumentPosition(el) & 2)
    )
  }
  function remove(key, record) {
    target.removeEventListener(record.event, record.fn, record.capture)
    listeners.delete(key)
  }
  const clear = () => {
    if (
      start.parentNode === target &&
      end.parentNode === target &&
      start.compareDocumentPosition(end) & 4
    ) {
      while (start.nextSibling && start.nextSibling !== end) start.nextSibling.remove()
    }
  }
  return {
    target,
    owns,
    sync(node, portals) {
      const next = subscriptions(node, container, portals)
      for (const [key, record] of listeners) if (!next.has(key)) remove(key, record)
      for (const [key, record] of next) {
        const existing = listeners.get(key)
        if (existing) existing.path = record.path
        else {
          record.fn = event => {
            if (owns(event.target)) dispatch(event, record)
          }
          target.addEventListener(record.event, record.fn, record.capture)
          listeners.set(key, record)
        }
      }
    },
    appendChild: el => target.insertBefore(el, end),
    insertBefore: (el, anchor) => target.insertBefore(el, anchor ?? end),
    moveBefore: target.moveBefore ? (el, anchor) => target.moveBefore(el, anchor ?? end) : null,
    replaceChild: (next, old) => target.replaceChild(next, old),
    replaceChildren: clear,
    getRootNode: () => target.getRootNode(),
    contains: el => target.contains(el),
    remove() {
      for (const [key, record] of listeners) remove(key, record)
      clear()
      start.remove()
      end.remove()
    },
  }
}
