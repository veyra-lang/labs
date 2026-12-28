// The independent JSX renderer shares a host policy and initial tree between
// the server and hydration. index.mjs keeps React's own hooks and scheduler.
import { createElement, Fragment } from './jsx-runtime.mjs'
import { planner, rowPlanner } from './layout.mjs'
import {
  attributeName,
  attributeValue,
  checkTag,
  eventProp,
  hostText,
  html,
  prefix,
  setAttribute,
  svg,
} from './renderer/policy.mjs'
import { checkControl, checkText, describe, markup, selectValues } from './renderer/initial.mjs'
import { hydrate } from './renderer/hydrate.mjs'
import { eventName, portal, portalRange, watchHost } from './renderer/portal.mjs'
export { serializeData } from './renderer/policy.mjs'
export { createPortal } from './renderer/portal.mjs'
export { createElement, Fragment }
// Small siblings use a shared, single-page workspace. The planner copies
// the result before returning and never runs user code. A larger workspace
// belongs to its root and can be collected when the root is released.
const smallPlan = planner()
const noKeys = new Int32Array(0)
const TEXT = Symbol('text')
let rendering
function depsEqual(prev, now) {
  return (
    !!prev &&
    !!now &&
    prev.length === now.length &&
    prev.every((value, i) => Object.is(value, now[i]))
  )
}
function hook(kind, init) {
  if (!rendering) throw Error('Hooks can only run inside a Veyra DOM component.')
  const component = rendering
  const i = component.cursor++
  if (!component.hooks[i]) {
    if (component.props !== null) throw Error('Hook order changed')
    component.hooks[i] = { kind, ...init(component) }
  }
  if (component.hooks[i].kind !== kind) throw Error('Hook order changed')
  return component.hooks[i]
}
// A stale setter holds this small slot, not the initial value or reducer
// closure. Both mutable payloads are cleared when the owner leaves the tree.
function stateSlot(component, value, reduce) {
  const slot = { value, reduce }
  return {
    slot,
    set(action) {
      if (component.disposed) return
      if (component.root.server) throw Error('Cannot update state during a server render')
      const next = slot.reduce
        ? slot.reduce(slot.value, action)
        : typeof action === 'function'
          ? action(slot.value)
          : action
      if (!component.disposed && !Object.is(next, slot.value)) {
        slot.value = next
        component.root.schedule(component)
      }
    },
  }
}
export function useState(initial) {
  const h = hook('state', component =>
    stateSlot(component, typeof initial === 'function' ? initial() : initial),
  )
  return [h.slot.value, h.set]
}
export function useReducer(reduce, initial, init) {
  if (typeof reduce !== 'function') throw TypeError('Expected a reducer')
  const h = hook('reducer', component =>
    stateSlot(component, init ? init(initial) : initial, reduce),
  )
  h.slot.reduce = reduce
  return [h.slot.value, h.set]
}
export function useRef(initial) {
  return hook('ref', () => ({ box: { current: initial } })).box
}
export function useId() {
  return hook('id', ({ root }) => ({ id: root.prefix + 'vy-' + root.nextId++ })).id
}
const contexts = new WeakMap()
export function createContext(fallback) {
  function Provider(props) {
    if (rendering?.type !== Provider) throw Error('Render the provider as a component')
    rendering.provided = props.value
    return props.children
  }
  contexts.set(Provider, fallback)
  Object.defineProperty(Provider, 'Provider', { value: Provider })
  return Provider
}
export function useContext(context) {
  if (!contexts.has(context)) throw TypeError('Expected a Veyra DOM context')
  hook('context', () => ({}))
  for (let parent = rendering.owner; parent; parent = parent.owner)
    if (parent.type === context) return parent.provided
  return contexts.get(context)
}
export function useMemo(create, inputs) {
  const h = hook('memo', () => ({}))
  if (!depsEqual(h.inputs, inputs)) {
    h.value = create()
    h.inputs = inputs
  }
  return h.value
}
export function useCallback(fn, inputs) {
  return useMemo(() => fn, inputs)
}
function effect(create, inputs, layout) {
  const component = rendering
  const h = hook(layout ? 'layout' : 'effect', () => ({ token: 0 }))
  if (component.root.server) return
  if (depsEqual(h.inputs, inputs)) return
  h.inputs = inputs
  const token = ++h.token
  const queue = layout ? 'layout' : 'passive'
  component[queue] ??= []
  component[queue].push(() => {
    if (token !== h.token || component.disposed) return
    const previous = h.dispose
    h.dispose = undefined
    if (typeof previous === 'function') previous()
    if (!component.disposed && token === h.token) h.dispose = create()
  })
}
export function useEffect(create, inputs) {
  effect(create, inputs, false)
}
export function useLayoutEffect(create, inputs) {
  effect(create, inputs, true)
}
function ref(target, value) {
  if (typeof target === 'function') return target(value)
  if (target != null) target.current = value
}
function detach(node) {
  node.linked = false
  const dispose = node.refCleanup
  node.refCleanup = null
  if (typeof dispose === 'function') dispose()
  else ref(node.props.ref, null)
}
function listener(el, name, fn, add) {
  const { event, capture } = eventName(name)
  if (add) el.addEventListener(event, fn, capture)
  else el.removeEventListener(event, fn, capture)
}
const empty = Object.freeze([])
const blank = Object.freeze(Object.create(null))
const scalar = value =>
  typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint'
// A keyed Fragment is a scope for its descendants, even with no wrapper
// element. Tokens are local to the parent and retained for one revision.
const groups = Symbol('key scopes')
function validateDescendants(v) {
  if (typeof v.type !== 'string') return
  const children = v.props.children
  if (children && typeof children === 'object') flatten(children, undefined, true)
}
function flatten(value, previous, validate) {
  const list = []
  function level(input, before, grouped) {
    const scope = { scopes: new Map(), keys: new Map(), positions: [] }
    const seen = new Set()
    let position = 0
    function add(item) {
      if (item == null || typeof item === 'boolean') return
      if (Array.isArray(item)) {
        for (const child of item) add(child)
        return
      }
      if (scalar(item)) item = { type: TEXT, key: null, props: String(item) }
      else if (!item.type || !item.props) throw TypeError('Expected text or an element')
      const key = item.key
      if (key != null) {
        if (seen.has(key)) throw Error('Duplicate key')
        seen.add(key)
      }
      if (item.type === Fragment) {
        if (key == null) add(item.props.children)
        else {
          scope.scopes.set(key, level(item.props.children, before?.scopes.get(key), true))
          position++
        }
        return
      }
      if (validate) validateDescendants(item)
      if (grouped) {
        let token
        if (key == null) {
          token = before?.positions[position] ?? Symbol()
          scope.positions[position] = token
        } else {
          token = before?.keys.get(key) ?? Symbol()
          scope.keys.set(key, token)
        }
        list.push({ type: item.type, key: token, props: item.props })
      } else list.push(item)
      position++
    }
    add(input)
    return scope
  }
  const scope = level(value, previous, false)
  if (scope.scopes.size) list[groups] = scope
  return list
}
function elements(value, old, validate = false) {
  if (value == null || typeof value === 'boolean') return empty
  if (Array.isArray(value)) {
    // The usual output of rows.map(...). Never store or mutate the caller's array.
    for (let i = 0; i < value.length; i++) {
      const v = value[i]
      if (!v?.type || v.type === Fragment || !v.props || Array.isArray(v))
        return flatten(value, old[groups], validate)
      if (validate) validateDescendants(v)
    }
    return value
  }
  if (value?.type && value.type !== Fragment && value.props) {
    if (validate) validateDescendants(value)
    return [value]
  }
  return flatten(value, old[groups], validate)
}
function raise(failures) {
  if (failures.length > 1) throw new AggregateError(failures, failures[0].message)
  if (failures.length) throw failures[0]
}
// User cleanups can fail. Release every child and sever owners even then.
function cleanup(node, failures) {
  if (node.disposed) return
  const own = !failures
  failures ??= []
  node.disposed = true
  if (node.hooks) {
    for (const hook of node.hooks) {
      if (typeof hook.dispose === 'function') {
        try {
          hook.dispose()
        } catch (error) {
          failures.push(error)
        }
        hook.dispose = undefined
      }
      if (hook.slot) hook.slot.reduce = hook.slot.value = undefined
    }
    node.layout = node.passive = null
  } else if (node.type !== TEXT) {
    if (node.linked) {
      try {
        detach(node)
      } catch (error) {
        failures.push(error)
      }
    }
    if (node.events && node.el)
      for (const name in node.props) {
        if (Object.hasOwn(node.props, name) && /^on/i.test(name) && node.props[name])
          listener(node.el, name, node.props[name], false)
      }
  }
  for (const child of node.children) cleanup(child, failures)
  if (node.type === portal) {
    node.portals?.delete(node)
    node.portals = null
    try {
      node.range?.remove()
    } catch (error) {
      failures.push(error)
    }
    node.range = null
  }
  if (node.hooks) {
    node.hooks = empty
    node.root = node.owner = node.parent = null
    node.type = null
    node.provided = undefined
  }
  node.el = node.props = null
  node.children = empty
  if (own) raise(failures)
}
function prop(el, name, value, old) {
  if (name === 'children' || name === 'key' || name === 'ref') return
  // The hot data-column path goes through the same scalar check as HTML.
  if (/^(?:aria|data)-[\w-]+$/.test(name)) {
    if (value == null) el.removeAttribute(name)
    else el.setAttribute(name, hostText(value))
    return
  }
  if (/^on/i.test(name)) {
    eventProp(name, value)
    if (old) listener(el, name, old, false)
    if (value) listener(el, name, value, true)
    return
  }
  const inSVG = el.namespaceURI === svg
  const tag = el.localName
  if (!inSVG) {
    if (tag === 'select' && (name === 'value' || name === 'defaultValue')) return
    if ((tag === 'input' || tag === 'textarea') && (name === 'value' || name === 'defaultValue')) {
      const text = value == null ? '' : hostText(value)
      if (el[name] !== text) el[name] = text
      return
    }
    if (['checked', 'defaultChecked', 'selected', 'muted'].includes(name)) {
      if (el[name] !== !!value) el[name] = !!value
      return
    }
  }
  const attr = attributeName(name, inSVG)
  setAttribute(el, attr, attributeValue(tag, attr, value, inSVG))
}

// Slots, indices and key maps live as long as their siblings. No root-global
// key cache: two nested lists may use the same keys without sharing a lookup.
function collectIds(items, type, match) {
  const n = items.length
  if (n < 16 || n > 1048576 || typeof items[0].key !== 'number') return
  const keys = new Int32Array(n)
  let asc = true
  for (let i = 0; i < n; i++) {
    const id = items[i].key
    if (typeof id !== 'number' || id !== (id | 0) || items[i].type !== type) return
    if (i > 0 && keys[i - 1] >= id) asc = false
    keys[i] = id
  }
  if (match && !asc) match(noKeys, keys)
  return keys
}
function slot(v, position) {
  return { type: v.type, key: v.key, props: null, el: null, position, children: empty, flat: -1 }
}
let lastTag, lastSVG
function create(doc, type, inSVG) {
  if (type !== lastTag || inSVG !== lastSVG) {
    checkTag(type, inSVG)
    lastTag = type
    lastSVG = inSVG
  }
  return inSVG || type === 'svg' ? doc.createElementNS(svg, type) : doc.createElement(type)
}
function move(parent, el, anchor) {
  // An atomic move keeps focus, selection and other live element state.
  if (parent.moveBefore) parent.moveBefore(el, anchor)
  else parent.insertBefore(el, anchor)
}
function focusBeforeMove(parent, keep) {
  if (!keep || parent.moveBefore) return
  const focused = parent.getRootNode().activeElement
  if (!focused || focused === parent || !parent.contains(focused)) return
  const { selectionStart: start, selectionEnd: end, selectionDirection: direction } = focused
  return () => {
    if (!parent.contains(focused) || parent.getRootNode().activeElement === focused) return
    focused.focus({ preventScroll: true })
    if (typeof start === 'number' && typeof focused.setSelectionRange === 'function')
      focused.setSelectionRange(start, end, direction)
  }
}
// A flat text host only needs the second attributes pass if an attribute
// changed or disappeared. Controlled properties still reconcile live DOM state.
function unchanged(node, old, props) {
  let left = node.flat
  const names = Object.keys(props)
  for (let i = 0; i < names.length; i++) {
    const name = names[i]
    if (name === 'key' || name === 'ref' || name === 'children') continue
    if (!Object.hasOwn(old, name) || !Object.is(props[name], old[name])) return false
    left--
  }
  return !left
}
function attributes(node, old, props) {
  let count = 0,
    controlled = false
  const el = node.el
  if (old !== blank) {
    for (const k in old) {
      if (
        k !== 'children' &&
        k !== 'key' &&
        k !== 'ref' &&
        Object.hasOwn(old, k) &&
        !Object.hasOwn(props, k)
      )
        prop(el, k, null, old[k])
    }
  }
  for (const k in props) {
    if (k === 'children' || k === 'key' || k === 'ref' || !Object.hasOwn(props, k)) continue
    const value = props[k]
    count++
    if (k === 'value' || k === 'checked' || k === 'selected' || k === 'muted') controlled = true
    if (
      !Object.is(old[k], value) ||
      k === 'checked' ||
      k === 'selected' ||
      k === 'muted' ||
      (k === 'value' && el.value !== String(value ?? ''))
    ) {
      if (/^on/i.test(k)) watchHost(node)
      prop(el, k, value, old[k])
    }
  }
  return controlled ? -1 : count
}

function slots(items, match) {
  if (!items.length) return empty
  const list = new Array(items.length)
  let byKey
  const ids = collectIds(items, items[0].type, match)
  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    const node = slot(item, i)
    list[i] = node
    if (ids || item.key == null) continue
    byKey ??= new Map()
    if (byKey.has(item.key)) throw Error('Duplicate key')
    byKey.set(item.key, node)
  }
  list.byKey = byKey
  list.ids = ids
  if (items[groups]) list[groups] = items[groups]
  return list
}

function callView(node, props, validate) {
  const previous = rendering
  node.cursor = 0
  let out
  try {
    rendering = node
    const view = node.type
    out = elements(view(props), node.children, validate)
  } finally {
    rendering = previous
  }
  if (node.cursor !== node.hooks.length) throw Error('Hook order changed')
  if (out.length > 1) throw Error('A component must return one root element or null')
  return out
}
const placeholder = { type: TEXT, props: '', key: null }

// Server rendering and hydration run the same components exactly once. Build
// the initial tree before mutating a host, including all attribute checks.
function prepare(value, root, match, register, inSVG) {
  function branch(items, owner, parent, inside, depth) {
    if (depth > 512) throw RangeError('The initial tree exceeds 512 levels')
    const list = slots(items, match)
    for (let i = 0; i < items.length; i++) {
      const { props, type } = items[i]
      const node = list[i]
      if (type === portal) throw Error('Mount a portal after hydration, inside a client effect')
      if (typeof type === 'function') {
        node.root = root
        node.owner = owner
        node.inSVG = inside
        node.hooks = []
        register(node)
        const out = callView(node, props, false)
        node.children = branch(out.length ? out : [placeholder], node, parent, inside, depth + 1)
      } else if (type === TEXT) {
        checkText(parent, hostText(props))
      } else {
        node.props = props
        const single = scalar(props.children)
        const host = (node.host = describe(node, parent, inside, single))
        if (!single && props.children != null)
          node.children = branch(elements(props.children, empty), owner, host, host.svg, depth + 1)
      }
      node.props = props
    }
    return list
  }
  return branch(elements(value, empty), null, null, inSVG, 0)
}

export function renderToString(value, { identifierPrefix } = {}) {
  const root = { server: true, prefix: prefix(identifierPrefix), nextId: 0 }
  const match = rowPlanner()
  const components = []
  try {
    return markup(prepare(value, root, match, node => components.push(node), false))
  } finally {
    match.release()
    for (const node of components) cleanup(node)
  }
}

export function createRoot(container, { identifierPrefix } = {}) {
  return makeRoot(container, identifierPrefix)
}
export function hydrateRoot(container, value, { identifierPrefix, onRecoverableError } = {}) {
  if (onRecoverableError != null && typeof onRecoverableError !== 'function')
    throw TypeError('Expected an onRecoverableError callback')
  // Keep the serializer and DOM adoption code out of createRoot-only bundles.
  return makeRoot(container, identifierPrefix, { value, prepare, hydrate, onRecoverableError })
}
function makeRoot(container, identifierPrefix, resume) {
  if (!container?.ownerDocument) throw TypeError('Expected a container element')
  let doc = container.ownerDocument
  const plan = planner(),
    match = rowPlanner()
  let pending,
    hydration = null,
    owner,
    fresh,
    dead = false,
    touched = false,
    building = false,
    current = empty
  const stats = { moves: 0, created: 0, removed: 0, text: 0, updates: 0 }
  const root = {
    prefix: prefix(identifierPrefix),
    nextId: 0,
    refs: [],
    layout: [],
    passive: [],
    schedule(component) {
      if (dead || component.disposed) return
      if (pending) {
        pending.add(component)
        return
      }
      const batch = (pending = new Set([component]))
      queueMicrotask(() => {
        if (pending === batch && !dead) commit(undefined, batch)
      })
    },
  }
  function remember(node) {
    ;(fresh ??= []).push(node)
  }
  function link(node, props, el) {
    if (node.linked) detach(node)
    if (props.ref)
      root.refs.push(() => {
        if (!node.disposed) {
          node.linked = true
          node.refCleanup = ref(props.ref, el)
        }
      })
  }
  function attach(node) {
    for (const name of Object.keys(node.props))
      if (/^on/i.test(name) && node.props[name]) {
        watchHost(node)
        listener(node.el, name, node.props[name], true)
      }
    if (node.props.ref) link(node, node.props, node.el)
  }
  function component(parent, node, props, inSVG) {
    node.root = root
    node.owner = owner
    node.parent = parent
    node.inSVG = inSVG
    if (!node.hooks) {
      node.hooks = []
      remember(node)
    }
    const out = callView(node, props, true)
    const child = out[0] ?? placeholder
    let item = node.children[0]
    if (item && (item.type !== child.type || item.key !== child.key)) {
      cleanup(item)
      item = null
    }
    if (!item) {
      item = slot(child, 0)
      node.children = [item]
    }
    owner = node
    try {
      patch(parent, item, child.props, inSVG)
    } finally {
      owner = node.owner
    }
    if (
      node.el &&
      item.el !== node.el &&
      (node.el.parentNode === parent || node.el.parentNode === parent.target)
    )
      parent.replaceChild(item.el, node.el)
    node.el = item.el
    node.children[groups] = out[groups]
    finish(node)
  }
  function finish(node) {
    // Commit refs first. Effects run child before parent within each phase.
    if (node.layout) {
      root.layout.push(...node.layout)
      node.layout = null
    }
    if (node.passive) {
      root.passive.push(...node.passive)
      node.passive = null
    }
  }
  function remote(node, props) {
    if (!node.el) {
      node.el = doc.createComment('veyra portal')
      node.portals = root.portals ??= new Set()
      node.portals.add(node)
      remember(node)
    }
    if (node.range && node.range.target !== props.target) {
      const failures = []
      for (const child of node.children) cleanup(child, failures)
      node.range.remove()
      node.range = null
      node.children = empty
      raise(failures)
    }
    node.range ??= portalRange(props.target, container)
    node.children = reconcile(
      node.range,
      node.children,
      elements(props.children, node.children, true),
      props.target.namespaceURI === svg,
    )
  }
  function editText(el, value) {
    const text = String(value)
    if (el.firstChild) el.firstChild.nodeValue = text
    else el.textContent = text
    stats.text++
  }
  function patch(parent, node, props, inSVG) {
    touched = true
    const type = node.type
    const old = node.props
    if (
      node.flat >= 0 &&
      old.ref === props.ref &&
      scalar(props.children) &&
      unchanged(node, old, props)
    ) {
      if (old.children !== props.children) editText(node.el, props.children)
      node.props = props
      return
    }
    if (type === TEXT) {
      if (old === null) node.el = doc.createTextNode(props)
      else if (old !== props) {
        node.el.data = props
        stats.text++
      }
    } else if (type === portal) remote(node, props)
    else if (typeof type === 'function') component(parent, node, props, inSVG)
    else {
      if (!old) {
        node.el = create(doc, type, inSVG)
        stats.created++
      }
      const el = node.el
      const value = props.children
      const single = scalar(value)
      if (type === 'input' || type === 'textarea' || type === 'select') checkControl(type, props)
      const count = attributes(node, old || blank, props)
      node.flat = single ? count : -1
      if (single) {
        // A single text child needs no synthetic VNode, array or key index.
        // On an edit preserve the Text node as well as its parent.
        if (old && scalar(old.children)) {
          if (old.children !== value) editText(el, value)
        } else {
          if (node.children.length) {
            for (const child of node.children) cleanup(child)
            stats.removed += node.children.length
            node.children = empty
          }
          el.textContent = String(value)
        }
      } else {
        if (old && scalar(old.children)) el.textContent = ''
        if (value != null || node.children.length)
          node.children = reconcile(
            el,
            node.children,
            elements(value, node.children),
            inSVG || type === 'svg',
          )
      }
      if (type === 'select') {
        if (props.value != null) selectValues(el, props.value)
        else if (!old && props.defaultValue != null) selectValues(el, props.defaultValue, true)
      }
      if (old?.ref !== props.ref) link(node, props, el)
    }
    node.props = props
  }

  function mount(parent, items, inSVG) {
    const list = slots(items, match)
    if (parent === container && !stats.updates && container.firstChild) container.replaceChildren()
    for (let i = 0; i < list.length; i++) {
      patch(parent, list[i], items[i].props, inSVG)
      parent.appendChild(list[i].el)
    }
    return list
  }

  function reconcile(parent, old, items, inSVG) {
    const n = items.length
    if (!old.length) return n ? mount(parent, items, inSVG) : empty
    if (!n) {
      for (const node of old) cleanup(node)
      stats.removed += old.length
      parent.replaceChildren()
      return empty
    }
    if (old.length === n) {
      let i = 0
      while (i < n && old[i].type === items[i].type && old[i].key === items[i].key) i++
      if (i === n) {
        for (let j = 0; j < n; j++) patch(parent, old[j], items[j].props, inSVG)
        if (old[groups] || items[groups]) old[groups] = items[groups]
        return old
      }
    }
    const result = new Array(n)
    const ids = old.ids && collectIds(items, old[0].type)
    let byKey = old.byKey,
      keep,
      order,
      live,
      added
    if (ids) {
      const diff = match(old.ids, ids)
      order = diff.order
      live = diff.live
      keep = diff.keep
      for (let i = 0; i < n; i++) result[i] = order[i] === -1 ? slot(items[i], i) : old[order[i]]
    } else {
      order = new Int32Array(n)
      live = new Uint8Array(old.length)
      if (old.ids) {
        byKey = new Map()
        for (const node of old) byKey.set(node.key, node)
      }
      let changed = false,
        previous = -1
      // Resolve every key before mutating a node. Index 2 marks a known key
      // that changed type: it counts for duplicate checks but needs a new node.
      for (let i = 0; i < n; i++) {
        const v = items[i],
          key = v.key
        const node = key == null ? (old[i]?.key == null ? old[i] : null) : byKey?.get(key)
        if (node) {
          const j = node.position
          if (live[j]) throw Error('Duplicate key')
          if (node.type === v.type) {
            order[i] = j
            live[j] = 1
            result[i] = node
            if (j < previous) changed = true
            previous = j
            continue
          }
          live[j] = 2
        }
        order[i] = -1
        result[i] = slot(v, i)
        if (key != null) {
          added ??= new Map()
          if (added.has(key)) throw Error('Duplicate key')
          added.set(key, result[i])
        }
      }
      keep = changed ? (n <= 2048 ? smallPlan : plan)(order).keep : null
    }
    for (let i = 0; i < n; i++) patch(parent, result[i], items[i].props, inSVG)
    for (let i = 0; i < n; i++) result[i].position = i
    for (let i = 0; i < old.length; i++)
      if (live[i] !== 1) {
        if (byKey && old[i].key != null) byKey.delete(old[i].key)
        const el = old[i].el
        cleanup(old[i])
        el.remove()
        stats.removed++
      }
    if (added) {
      if (!byKey?.size) byKey = added
      else for (const [key, node] of added) byKey.set(key, node)
    }
    result.byKey = byKey?.size ? byKey : undefined
    result.ids = ids
    if (items[groups]) result[groups] = items[groups]
    const restore = focusBeforeMove(parent, keep)
    let anchor = null
    for (let i = n - 1; i >= 0; i--) {
      const el = result[i].el
      if (order[i] === -1) parent.insertBefore(el, anchor)
      else if (keep && !keep[i]) {
        stats.moves++
        move(parent, el, anchor)
      }
      anchor = el
    }
    restore?.()
    return result
  }
  // Local state edits visit only the owning component's branch. An ancestor
  // in the same batch already visits its descendants, regardless of set order.
  function refresh(batch) {
    for (const node of batch) {
      if (node.disposed) continue
      let ancestor = node.owner
      while (ancestor && !batch.has(ancestor)) ancestor = ancestor.owner
      if (ancestor) continue
      owner = node.owner
      const previous = node.el
      patch(node.parent, node, node.props, node.inSVG)
      if (previous !== node.el) {
        // Several wrapper components can share the same root element.
        for (let p = node.owner; p && p.el === previous; p = p.owner) p.el = node.el
      }
    }
  }
  function commit(next, batch, adoption) {
    if (dead) throw Error('This root is unmounted')
    if (building) throw Error('A render is already in progress')
    const scheduled = pending
    pending = undefined
    stats.moves = stats.created = stats.removed = stats.text = 0
    building = true
    touched = false
    try {
      if (adoption) {
        current = adoption.prepare(next, root, match, remember, container.namespaceURI === svg)
        touched = true
        hydration = adoption.hydrate(container, current, {
          attach,
          finish,
          onRecoverableError: adoption.onRecoverableError,
        })
        stats.created = hydration.created
        stats.moves = hydration.moved
        stats.removed = hydration.removed
        stats.text = hydration.text
      } else if (batch) refresh(batch)
      else {
        const items = elements(next, current, true)
        if (!items.length && !stats.updates && container.firstChild) container.replaceChildren()
        current = reconcile(container, current, items, container.namespaceURI === svg)
      }
      if (root.portals?.size) for (const node of root.portals) node.range.sync(node, root.portals)
      if (root.refs.length) for (const fn of root.refs.splice(0)) fn()
      if (root.layout.length) for (const fn of root.layout.splice(0)) fn()
      if (root.passive.length) {
        const after = root.passive.splice(0)
        queueMicrotask(() => {
          const failures = []
          for (const fn of after) {
            try {
              fn()
            } catch (error) {
              failures.push(error)
            }
          }
          raise(failures)
        })
      }
      stats.updates++
      return { ...stats }
    } catch (error) {
      root.refs.length = root.layout.length = root.passive.length = 0
      if (!touched) {
        if (adoption && fresh) for (const node of fresh) cleanup(node)
        if (!batch) pending = scheduled
        throw error
      }
      const failures = [error]
      for (const node of current) cleanup(node, failures)
      if (fresh) for (const node of fresh) cleanup(node, failures)
      current = empty
      pending = undefined
      container.replaceChildren()
      raise(failures)
    } finally {
      fresh = owner = undefined
      building = false
    }
  }
  if (resume) {
    commit(resume.value, undefined, resume)
    resume = null
  }
  return {
    render(next) {
      return commit(next)
    },
    unmount() {
      if (dead) return
      if (building) throw Error('A render is already in progress')
      dead = true
      pending = undefined
      const failures = []
      for (const node of current) cleanup(node, failures)
      current = empty
      match.release()
      plan.release()
      try {
        container.replaceChildren()
      } finally {
        container = doc = null
      }
      raise(failures)
    },
    get stats() {
      return { ...stats }
    },
    get hydration() {
      return hydration
    },
  }
}

// A fixed text template for integer-keyed streams from Veyra or JavaScript.
// Keeps real elements for selection, find-in-page and assistive technology.
// No virtual nodes, custom components or HTML parsing in this path.
export function createRows(container, options) {
  let { tag = 'li', key, text, keyAttribute, className } = options ?? {}
  options = null
  if (container?.namespaceURI !== html) throw TypeError('Expected an HTML container')
  let doc = container.ownerDocument
  if (
    typeof tag !== 'string' ||
    !/^(li|option|p|div|span|td|th|dt|dd|output|pre|code|button|label|strong|em|small|h[1-6])$/.test(
      tag,
    )
  )
    throw TypeError('Expected a text element')
  if (
    keyAttribute != null &&
    (typeof keyAttribute !== 'string' || !/^data-[a-z][a-z0-9-]*$/.test(keyAttribute))
  )
    throw TypeError('Expected a data attribute')
  if (className != null && typeof className !== 'string') throw TypeError('Expected a class name')
  const match = rowPlanner()
  let ids = noKeys,
    values = empty,
    nodes = empty,
    updates = 0,
    dead = false,
    busy = false
  function ready() {
    if (dead) throw Error('This list is unmounted')
    if (busy) throw Error('A list update is already in progress')
  }
  function count(n) {
    if (!Number.isSafeInteger(n) || n < 0 || n > 1048576)
      throw RangeError('Expected up to 1048576 rows')
    return n
  }
  function assign(el, value) {
    if (el.firstChild) el.firstChild.nodeValue = value
    else el.textContent = value
  }
  function make(id, value) {
    const el = doc.createElement(tag)
    if (keyAttribute) el.setAttribute(keyAttribute, String(id))
    if (className) el.className = className
    if (tag === 'button') el.type = 'button'
    el.textContent = value
    return el
  }
  function commit(rows, columns, labels) {
    ready()
    busy = true
    try {
      const n = count(rows.length)
      if (columns && labels.length !== n) throw RangeError('Expected one label per key')
      const m = ids.length
      let same = m === n,
        next = same ? ids : new Int32Array(n),
        outputs = same ? values : new Array(n),
        first = n,
        last = -1,
        sorted = true,
        created = 0,
        moves = 0,
        edits = 0
      // Read and validate all mutable input before the first DOM write.
      // Keep the owned key snapshot while its values match. Copy changed
      // labels once and skip unchanged ends when committing text updates.
      for (let i = 0; i < n; i++) {
        const row = rows[i]
        const id = columns ? row : key(row, i)
        if (typeof id !== 'number' || id !== (id | 0))
          throw TypeError('Expected signed 32-bit integer keys')
        if (same && id !== ids[i]) {
          same = false
          next = new Int32Array(n)
          if (i) next.set(ids.subarray(0, i))
          if (outputs === values) outputs = i ? values.slice() : new Array(n)
        }
        const value = columns ? labels[i] : text(row, i)
        if (!scalar(value)) throw TypeError('Expected a text or numeric label')
        const label = typeof value === 'string' ? value : String(value)
        if (!same) {
          if (!m && i > 0 && next[i - 1] >= id) sorted = false
          next[i] = id
          outputs[i] = label
        } else if (label !== values[i]) {
          if (outputs === values) {
            first = i
            outputs = values.slice()
          }
          last = i
          outputs[i] = label
        }
      }
      if (!m) {
        if (!sorted) match(noKeys, next)
        if (!updates && container.firstChild) container.replaceChildren()
        nodes = new Array(n)
        for (let i = 0; i < n; i++) container.appendChild((nodes[i] = make(next[i], outputs[i])))
        created = n
      } else if (!n) {
        nodes = empty
        container.replaceChildren()
      } else if (same) {
        for (let i = first; i <= last; i++)
          if (outputs[i] !== values[i]) {
            assign(nodes[i], outputs[i])
            edits++
          }
      } else {
        const { order, live, keep } = match(ids, next)
        const placed = new Array(n)
        for (let i = 0; i < n; i++) {
          const j = order[i]
          if (j < 0) {
            placed[i] = make(next[i], outputs[i])
            created++
          } else {
            placed[i] = nodes[j]
            if (values[j] !== outputs[i]) {
              assign(placed[i], outputs[i])
              edits++
            }
          }
        }
        for (let j = 0; j < m; j++) if (!live[j]) nodes[j].remove()
        const restore = focusBeforeMove(container, keep)
        let anchor = null
        for (let i = n - 1; i >= 0; i--) {
          const el = placed[i]
          if (order[i] === -1) container.insertBefore(el, anchor)
          else if (keep && !keep[i]) {
            move(container, el, anchor)
            moves++
          }
          anchor = el
        }
        restore?.()
        nodes = placed
      }
      ids = next
      values = outputs
      return { moves, created, removed: m + created - n, text: edits, updates: ++updates }
    } finally {
      busy = false
    }
  }
  return {
    render(rows) {
      if (dead) throw Error('This list is unmounted')
      if (typeof key !== 'function' || typeof text !== 'function')
        throw TypeError('Supply key and text functions for object rows')
      return commit(rows, false)
    },
    columns(keys, labels) {
      return commit(keys, true, labels)
    },
    write(indices, labels) {
      ready()
      busy = true
      try {
        const n = count(indices.length)
        if (n !== labels.length) throw RangeError('Expected one label per position')
        const positions = new Int32Array(n),
          output = new Array(n)
        for (let i = 0; i < n; i++) {
          const j = indices[i],
            value = labels[i]
          if (!Number.isInteger(j) || j < 0 || j >= ids.length)
            throw RangeError('Invalid row position')
          if (!scalar(value)) throw TypeError('Expected a text or numeric label')
          positions[i] = j
          output[i] = String(value)
        }
        let edits = 0
        for (let i = 0; i < n; i++) {
          const j = positions[i]
          if (values[j] === output[i]) continue
          assign(nodes[j], output[i])
          values[j] = output[i]
          edits++
        }
        return { moves: 0, created: 0, removed: 0, text: edits, updates: ++updates }
      } finally {
        busy = false
      }
    },
    unmount() {
      if (dead) return
      ready()
      dead = true
      nodes = values = empty
      ids = noKeys
      match.release()
      try {
        container.replaceChildren()
      } finally {
        container = doc = key = text = className = keyAttribute = null
      }
    },
  }
}
