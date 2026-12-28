// Input transitions between frames are latched for the next tick. A tap
// can be shorter than a frame and still have a press followed by release.
import { encodeInput } from '@veyra-lang/engine/play'
const arrows = new Set(['left', 'right', 'up', 'down'])
const inverse = { left: 'down', right: 'up', up: 'left', down: 'right' }

export function portrait(project, canvas) {
  if (project.portrait !== 'rotate' || project.width <= project.height) return false
  const w = canvas.clientWidth,
    h = canvas.clientHeight
  const fit = Math.min(w / project.width, h / project.height)
  const rotated = Math.min(w / project.height, h / project.width)
  return rotated > fit * 1.1
}

export function bindControls({
  project,
  painter,
  canvas,
  controls,
  tr,
  enabled,
  changed = () => {},
  rotate = true,
}) {
  const down = new Map(),
    edges = new Set(),
    control = new Map()
  // Rotate the user's directions back into world coordinates before recording.
  // Playback is then independent of screen shape and camera rotation.
  const rotated = new Map()
  for (const entry of project.actions) {
    const towards = inverse[entry.touch]
    const destination = towards && project.actions.find(a => a.touch === towards)
    if (destination) rotated.set(entry.id, destination.id)
  }
  const abort = new AbortController()
  const listen = (target, type, listener, opts = {}) =>
    target.addEventListener(type, listener, { ...opts, signal: abort.signal })
  let pointer = null,
    press = null,
    owner = null
  function redraw() {
    const held = new Set(down.values())
    for (const [button, entry] of control) button.classList.toggle('held', held.has(entry.id))
  }
  function set(key, id) {
    if (down.get(key) === id) return
    if (id === undefined) down.delete(key)
    else {
      down.set(key, id)
      edges.add(id)
      changed()
    }
    redraw()
  }
  function clear() {
    down.clear()
    edges.clear()
    pointer = press = owner = null
    redraw()
  }
  controls.replaceChildren()
  const dir = document.createElement('div')
  dir.className = 'direction-pad'
  const extras = document.createElement('div')
  extras.className = 'action-pad'
  for (const entry of project.actions) {
    if (entry.touch === 'none') continue
    const button = document.createElement('button')
    button.type = 'button'
    const direction = arrows.has(entry.touch)
    button.className = direction ? 'pad-arrow face-' + entry.touch : 'pad-key'
    button.dataset.control = entry.id
    button.setAttribute('aria-label', tr(entry.label))
    if (direction) {
      button.append(document.createElement('i'))
      dir.append(button)
    } else {
      button.textContent = tr(entry.label)
      extras.append(button)
    }
    control.set(button, entry)
    listen(button, 'pointerdown', e => {
      if (!enabled() || e.button !== 0) return
      e.preventDefault()
      button.setPointerCapture(e.pointerId)
      set(e.pointerId, entry.id)
    })
    if (direction)
      listen(button, 'pointermove', e => {
        if (!button.hasPointerCapture(e.pointerId) || e.pointerType === 'mouse') return
        const next = document
          .elementFromPoint(e.clientX, e.clientY)
          ?.closest('button[data-control]')
        const item = control.get(next)
        set(e.pointerId, arrows.has(item?.touch) ? item.id : undefined)
      })
    for (const event of ['pointerup', 'lostpointercapture', 'pointercancel'])
      listen(button, event, e => set(e.pointerId, undefined))
    listen(button, 'contextmenu', e => e.preventDefault())
    listen(button, 'keydown', e => {
      if (enabled() && ['Enter', ' '].includes(e.key)) {
        e.preventDefault()
        set(button, entry.id)
      }
    })
    for (const event of ['keyup', 'blur']) listen(button, event, () => set(button, undefined))
  }
  if (dir.childElementCount) controls.append(dir)
  if (extras.childElementCount) controls.append(extras)
  const keys = new Map()
  for (const a of project.actions) for (const key of a.keys) keys.set(key, a.id)
  listen(window, 'keydown', e => {
    if (
      !enabled() ||
      e.defaultPrevented ||
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      !keys.has(e.code) ||
      e.target.closest?.('input,textarea,select,dialog,[contenteditable=true]') ||
      (['Space', 'Enter'].includes(e.code) && e.target.closest?.('button'))
    )
      return
    e.preventDefault()
    if (!e.repeat) set(e.code, keys.get(e.code))
  })
  listen(window, 'keyup', e => set(e.code, undefined))
  listen(canvas, 'pointerdown', e => {
    if (!enabled() || e.button !== 0 || owner !== null) return
    const p = painter.point(e.clientX, e.clientY)
    if (!p) return
    e.preventDefault()
    canvas.focus({ preventScroll: true })
    owner = e.pointerId
    canvas.setPointerCapture(owner)
    pointer = press = { x: p.u, y: p.v, down: true }
    changed()
  })
  listen(canvas, 'pointermove', e => {
    if (
      !enabled() ||
      (owner !== null && owner !== e.pointerId) ||
      (e.pointerType === 'touch' && owner === null)
    )
      return
    const p = painter.point(e.clientX, e.clientY, owner !== null)
    pointer = p ? { x: p.u, y: p.v, down: owner !== null } : null
  })
  for (const event of ['pointerup', 'lostpointercapture', 'pointercancel'])
    listen(canvas, event, e => {
      if (owner !== e.pointerId) return
      owner = null
      if (pointer) pointer = { ...pointer, down: false }
    })
  listen(canvas, 'pointerleave', () => {
    if (owner === null) pointer = null
  })
  listen(window, 'blur', clear)
  listen(document, 'visibilitychange', clear)
  function read(consume = false) {
    const actions = Array.from(new Set([...down.values(), ...edges]))
    const mapped =
      rotate && rotated.size && portrait(project, canvas)
        ? actions.map(id => rotated.get(id) ?? id)
        : actions
    const value = encodeInput(project, { actions: mapped, pointer: press ?? pointer })
    if (consume) {
      edges.clear()
      press = null
    }
    return value
  }
  return {
    read,
    clear,
    dispose() {
      abort.abort()
      clear()
      controls.replaceChildren()
    },
  }
}

export function startClock({ active, frequency, step, render, error }) {
  let at = null,
    carry = 0,
    raf
  const tick = ms => {
    const dt = at === null ? 0 : Math.min(0.1, (ms - at) / 1000)
    at = ms
    try {
      if (active()) {
        carry += dt * frequency()
        while (carry >= 1 && active()) {
          carry -= 1
          step()
        }
      } else carry = 0
      render()
    } catch (cause) {
      carry = 0
      error(cause)
    }
    raf = requestAnimationFrame(tick)
  }
  raf = requestAnimationFrame(tick)
  return {
    reset() {
      at = null
      carry = 0
    },
    dispose() {
      cancelAnimationFrame(raf)
    },
  }
}

export function updateMeters(root, values, tr) {
  if (root.childElementCount !== values.length)
    root.replaceChildren(
      ...values.map(() => {
        const pair = document.createElement('div')
        pair.append(document.createElement('span'), document.createElement('strong'))
        return pair
      }),
    )
  for (const [i, item] of values.entries()) {
    const pair = root.children[i]
    const key = tr(item.label)
    const displayed = item.value.toFixed(item.digits) + (item.unit ? ' ' + tr(item.unit) : '')
    if (pair.firstChild.textContent !== key) pair.firstChild.textContent = key
    if (pair.lastChild.textContent !== displayed) pair.lastChild.textContent = displayed
  }
}
