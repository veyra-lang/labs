// Every device ends up as one signed integer per tick. A tap shorter than
// a display frame still reaches the next tick, then a release follows.
import { encodeInput } from '../play/format.mjs'
import { Pad, watchGamepad } from '../gamepad/index.mjs'

const directions = ['left', 'right', 'up', 'down']
export function bindInput({ project, canvas, pad, enabled, point, pointer = false }) {
  const down = new Map(),
    edges = new Set(),
    abort = new AbortController()
  const on = (target, type, fn, options = {}) =>
    target.addEventListener(type, fn, { ...options, signal: abort.signal })
  const facing = Object.fromEntries(
    directions.map(d => [d, project.actions.find(a => a.touch === d)?.id]),
  )
  const buttons = project.actions.filter(a => a.touch === 'button')
  let position = null,
    press = null,
    owner = null
  function set(source, ids) {
    const next = ids?.filter(Boolean) ?? []
    for (const id of next) if (!down.get(source)?.includes(id)) edges.add(id)
    if (next.length) down.set(source, next)
    else down.delete(source)
  }
  function clear() {
    down.clear()
    edges.clear()
    position = press = owner = null
  }

  const keys = new Map(project.actions.flatMap(a => a.keys.map(key => [key, a.id])))
  on(window, 'keydown', e => {
    if (!enabled() || e.metaKey || e.ctrlKey || e.altKey || !keys.has(e.code)) return
    if (e.target.closest?.('input,textarea,select,[contenteditable=true]')) return
    e.preventDefault()
    if (!e.repeat) set(e.code, [keys.get(e.code)])
  })
  on(window, 'keyup', e => set(e.code))

  // A thumb stick for the four directions, then one round key per action.
  const near = (x, y) => {
    const size = Math.hypot(x, y)
    if (size < 0.28) return []
    return [
      x / size < -0.42 && facing.left,
      x / size > 0.42 && facing.right,
      y / size < -0.42 && facing.up,
      y / size > 0.42 && facing.down,
    ]
  }
  if (directions.some(d => facing[d])) {
    const stick = document.createElement('div')
    stick.className = 'stick'
    const knob = stick.appendChild(document.createElement('i'))
    const move = e => {
      const box = stick.getBoundingClientRect()
      let x = ((e.clientX - box.left) / box.width) * 2 - 1,
        y = ((e.clientY - box.top) / box.height) * 2 - 1
      const far = Math.max(1, Math.hypot(x, y))
      x /= far
      y /= far
      knob.style.transform = `translate(${x * 30}px,${y * 30}px)`
      set(stick, near(x, y))
    }
    on(stick, 'pointerdown', e => {
      if (!enabled()) return
      e.preventDefault()
      stick.setPointerCapture(e.pointerId)
      move(e)
    })
    on(stick, 'pointermove', e => stick.hasPointerCapture(e.pointerId) && move(e))
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
      on(stick, type, () => {
        knob.style.transform = ''
        set(stick)
      })
    pad.append(stick)
  }
  if (buttons.length) {
    const group = pad.appendChild(document.createElement('div'))
    group.className = 'keys'
    for (const action of buttons) {
      const key = group.appendChild(document.createElement('button'))
      key.type = 'button'
      key.textContent = action.label
      on(key, 'pointerdown', e => {
        if (!enabled()) return
        e.preventDefault()
        key.setPointerCapture(e.pointerId)
        set(key, [action.id])
      })
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
        on(key, type, () => set(key))
    }
  }
  on(pad, 'contextmenu', e => e.preventDefault())

  if (pointer) {
    const at = (e, held) => {
      const p = point(e.clientX, e.clientY)
      return p && { x: Math.min(1, Math.max(0, p.u)), y: Math.min(1, Math.max(0, p.v)), down: held }
    }
    on(canvas, 'pointerdown', e => {
      if (!enabled() || e.button !== 0 || owner !== null) return
      e.preventDefault()
      const p = at(e, true)
      if (!p) return
      owner = e.pointerId
      canvas.setPointerCapture(owner)
      position = press = p
    })
    on(canvas, 'pointermove', e => {
      if (!enabled() || (owner === null ? e.pointerType === 'touch' : owner !== e.pointerId)) return
      position = at(e, owner !== null)
    })
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
      on(canvas, type, e => {
        if (owner !== e.pointerId) return
        owner = null
        position = e.pointerType === 'touch' || !position ? null : { ...position, down: false }
      })
  }
  on(window, 'blur', clear)

  const gamepad = watchGamepad()
  const face = [Pad.south, Pad.east, Pad.west, Pad.north, Pad.rightTrigger, Pad.leftTrigger]
  function controller() {
    const p = gamepad.read()
    if (!p.active && !p.pressed) return []
    const held = p.down | p.pressed
    return [
      ...near(p.leftX, p.leftY),
      held & Pad.left && facing.left,
      held & Pad.right && facing.right,
      held & Pad.up && facing.up,
      held & Pad.down && facing.down,
      ...buttons.map((a, i) => held & (face[i] ?? 0) && a.id),
    ].filter(Boolean)
  }
  return {
    read() {
      const actions = new Set([...[...down.values()].flat(), ...edges, ...controller()])
      const command = encodeInput(project, { actions, pointer: press ?? position })
      edges.clear()
      press = null
      return command
    },
    clear() {
      clear()
      gamepad.reset(true)
    },
    dispose() {
      abort.abort()
      gamepad.dispose()
      pad.replaceChildren()
    },
  }
}
