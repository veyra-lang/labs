import { html, svg, setAttribute } from './policy.mjs'
import { selectValues } from './initial.mjs'

// Read live form state before touching any attribute. Setting checked on one
// radio, for example, can change a different radio in the same form.
function changedControls(container) {
  const values = new Map()
  for (const el of container.querySelectorAll('input,textarea,select')) {
    if (el.localName === 'select') {
      const options = [...el.options]
      const initial = options.filter(o => o.defaultSelected)
      if (!el.multiple && !initial.length && el.size <= 1) {
        const first = options.find(o => !o.disabled && !o.closest('optgroup[disabled]'))
        if (first) initial.push(first)
      }
      const selected = new Set(el.selectedOptions)
      if (initial.length !== selected.size || initial.some(x => !selected.has(x)))
        values.set(el, { selected })
    } else if (el.type === 'checkbox' || el.type === 'radio') {
      if (el.checked !== el.defaultChecked) values.set(el, { checked: el.checked })
    } else if (el.type === 'password' || el.type === 'file') {
      // Protect identity without observing a password or a file name.
      values.set(el, { opaque: true })
    } else if (el.value !== el.defaultValue) {
      values.set(el, { value: el.value })
    }
  }
  return values
}

function keepFocus(container) {
  const el = container.getRootNode().activeElement
  if (!el || !container.contains(el)) return
  const {
    selectionStart: start,
    selectionEnd: end,
    selectionDirection: direction,
    scrollTop,
    scrollLeft,
  } = el
  return () => {
    if (!container.contains(el)) return
    if (el.getRootNode().activeElement !== el) el.focus({ preventScroll: true })
    if (
      typeof start === 'number' &&
      (el.selectionStart !== start ||
        el.selectionEnd !== end ||
        el.selectionDirection !== direction)
    )
      el.setSelectionRange(start, end, direction)
    if (el.scrollTop !== scrollTop) el.scrollTop = scrollTop
    if (el.scrollLeft !== scrollLeft) el.scrollLeft = scrollLeft
  }
}
function restore(container, values) {
  let count = 0
  for (const [el, state] of values) {
    // Never transfer the user's text to a new element or another field.
    if (state.opaque || !container.contains(el)) continue
    count++
    if (state.selected) {
      for (const option of el.options) {
        const chosen = state.selected.has(option)
        if (option.selected !== chosen) option.selected = chosen
      }
    } else if (state.checked != null) {
      if (el.checked !== state.checked) el.checked = state.checked
    } else if (el.value !== state.value) el.value = state.value
  }
  values.clear()
  return count
}

function matches(el, host) {
  if (
    el?.nodeType !== 1 ||
    el.localName !== host.tag ||
    el.namespaceURI !== (host.svg ? svg : html)
  )
    return false
  const form = host.tag === 'form'
  if (form || host.tag === 'input' || host.tag === 'textarea' || host.tag === 'select') {
    const identity = form ? ['name', 'id', 'action', 'method'] : ['type', 'name', 'id', 'form']
    for (const name of identity) {
      if ((el.getAttribute(name) ?? '') !== (host.attrs.get(name) ?? '')) return false
    }
  }
  return true
}

export function hydrate(container, nodes, { attach, finish, onRecoverableError }) {
  const doc = container.ownerDocument
  const report = {
    reused: 0,
    moved: 0,
    created: 0,
    removed: 0,
    text: 0,
    attributes: 0,
    preserved: 0,
    mismatches: 0,
    issues: [],
  }
  const controls = changedControls(container)
  const protectedFields = new Set(controls.keys())
  const active = container.getRootNode().activeElement
  if (active && container.contains(active)) protectedFields.add(active)
  const focus = keepFocus(container)
  function repair(kind, path) {
    report.mismatches++
    if (report.issues.length < 20) report.issues.push(Object.freeze({ kind, path }))
  }
  function visit(parent, list, base, building = false) {
    let candidate = parent.firstChild
    let index = 0
    function remove(path) {
      const current = candidate
      candidate = candidate.nextSibling
      parent.removeChild(current)
      report.removed++
      repair('extra', path)
    }
    function move(el, path) {
      if (parent.moveBefore) parent.moveBefore(el, candidate)
      else parent.insertBefore(el, candidate)
      candidate = el
      report.moved++
      repair('order', path)
    }
    function adopt(node) {
      if (typeof node.type === 'function') {
        node.parent = parent
        const child = node.children[0]
        adopt(child)
        node.el = child.el
        finish(node)
        return
      }
      const path = base + index++
      const host = node.host
      if (!host) {
        const value = node.props
        if (!value || candidate?.nodeType !== 3) {
          node.el = doc.createTextNode(value)
          parent.insertBefore(node.el, candidate)
          if (!building && value) {
            repair('text', path)
            report.text++
          }
        } else {
          node.el = candidate
          if (candidate.data !== value) {
            if (candidate.data.startsWith(value)) candidate.splitText(value.length)
            else {
              repair('text', path)
              candidate.data = value
              report.text++
            }
          }
          candidate = candidate.nextSibling
        }
        return
      }
      // Reorder only a known, same-parent control. Do not copy its value to
      // a replacement with a different name, input type or form owner.
      if (candidate && !matches(candidate, host)) {
        if (host.tag === 'input' || host.tag === 'textarea' || host.tag === 'select')
          for (const el of protectedFields)
            if (el.parentNode === parent && matches(el, host)) {
              move(el, path)
              break
            }
        if (!matches(candidate, host) && matches(candidate.nextSibling, host)) {
          if (protectedFields.has(candidate)) move(candidate.nextSibling, path)
          else remove(path)
        }
      }
      const matched = matches(candidate, host)
      let el
      if (matched) {
        el = candidate
        protectedFields.delete(el)
        candidate = candidate.nextSibling
        report.reused++
      } else {
        el = host.svg ? doc.createElementNS(svg, host.tag) : doc.createElement(host.tag)
        if (!building) repair('element', path)
        report.created++
      }
      node.el = el
      let differs = false
      if (matched)
        for (const attr of Array.from(el.attributes)) {
          if (!host.attrs.has(attr.name)) {
            el.removeAttributeNode(attr)
            differs = true
          }
        }
      for (const [name, value] of host.attrs) {
        if (!matched || el.getAttribute(name) !== value) {
          setAttribute(el, name, value)
          differs = true
        }
      }
      if (matched && differs) {
        repair('attributes', path)
        report.attributes++
      }
      if (host.text != null) {
        const first = el.firstChild
        if (
          host.text !== el.textContent ||
          (first && (first.nodeType !== 3 || first.nextSibling))
        ) {
          if (matched) {
            report.text++
            repair('text', path)
          }
          if (first?.nodeType === 3 && !first.nextSibling) first.data = host.text
          else el.textContent = host.text
        }
      } else if (node.children.length || el.firstChild)
        visit(el, node.children, path + '.', !matched)
      if (host.tag === 'select' && node.props.value != null && !controls.has(el))
        selectValues(el, node.props.value)
      if (node.props.muted != null) el.muted = !!node.props.muted
      if (!matched) parent.insertBefore(el, candidate)
      attach(node)
      node.host = null
    }
    for (const node of list) adopt(node)
    while (candidate) remove(base + index)
  }
  visit(container, nodes, '')
  report.preserved = restore(container, controls)
  focus?.()
  Object.freeze(report.issues)
  if (onRecoverableError)
    for (const issue of report.issues) {
      const error = new Error('Hydration mismatch (' + issue.kind + ') at child ' + issue.path)
      error.name = 'HydrationError'
      onRecoverableError(error, issue)
    }
  return Object.freeze(report)
}
