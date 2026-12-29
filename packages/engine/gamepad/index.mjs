import { bytes } from './bytes.mjs'

// Positions are independent of the symbols printed on a controller.
export const Pad = Object.freeze({
  south: 1,
  east: 2,
  west: 4,
  north: 8,
  leftShoulder: 16,
  rightShoulder: 32,
  leftTrigger: 64,
  rightTrigger: 128,
  select: 256,
  start: 512,
  leftStick: 1024,
  rightStick: 2048,
  up: 4096,
  down: 8192,
  left: 16384,
  right: 32768,
})
const neutral = Object.freeze({
  leftX: 0,
  leftY: 0,
  rightX: 0,
  rightY: 0,
  leftTrigger: 0,
  rightTrigger: 0,
  down: 0,
  pressed: 0,
  released: 0,
  move: 0,
  active: false,
})
let module
function instance() {
  module ??= new WebAssembly.Module(Uint8Array.from(atob(bytes), c => c.charCodeAt(0)))
  return new WebAssembly.Instance(module, { math: Math }).exports
}
function zone(value) {
  if (!Number.isFinite(value) || value < 0 || value > 0.9)
    throw RangeError('Choose a dead zone from 0 to 0.9')
  return value
}
const axis = value => (Number.isFinite(value) ? Math.min(1, Math.max(-1, value)) : 0)
const analogue = button =>
  Number.isFinite(button?.value) ? axis(button.value) : Number(!!button?.pressed)
const supported = pad => !!pad && pad.connected !== false && pad.mapping === 'standard'

// Sample at display rate and read once per fixed tick. Each edge survives
// short display frames and is consumed by exactly one simulation command.
export class GamepadState {
  #api
  #blocked = false
  #next = neutral
  #deadzone
  #triggerZone
  constructor({ deadzone = 0.18, triggerZone = 0.04 } = {}) {
    this.#deadzone = zone(deadzone)
    this.#triggerZone = zone(triggerZone)
  }
  get deadzone() {
    return this.#deadzone
  }
  set deadzone(value) {
    this.#deadzone = zone(value)
  }
  get triggerZone() {
    return this.#triggerZone
  }
  set triggerZone(value) {
    this.#triggerZone = zone(value)
  }
  reset(waitForNeutral = false) {
    this.#blocked = !!waitForNeutral
    this.#api?.reset(this.#blocked)
    this.#next = neutral
  }
  consumeButtons() {
    this.#next = this.#api?.consumeButtons()
      ? Object.freeze({ ...this.#next, down: 0, pressed: 0, released: 0, move: 0 })
      : neutral
  }
  sample(pad) {
    if (!supported(pad)) {
      this.reset()
      return neutral
    }
    if (!this.#api) {
      this.#api = instance()
      this.#api.reset(this.#blocked)
    }
    const e = this.#api
    const buttons = pad.buttons,
      sticks = pad.axes
    let bits = 0
    for (let i = 0; i < 16; i++) {
      const key = buttons?.[i]
      if (key?.pressed || (Number.isFinite(key?.value) && key.value >= 0.5)) bits |= 1 << i
    }
    const active = !!e.sample(
      bits,
      axis(sticks?.[0]),
      axis(sticks?.[1]),
      axis(sticks?.[2]),
      axis(sticks?.[3]),
      analogue(buttons?.[6]),
      analogue(buttons?.[7]),
      this.#deadzone,
      this.#triggerZone,
    )
    const sample =
      active || e.released.value
        ? Object.freeze({
            active,
            leftX: e.leftX.value,
            leftY: e.leftY.value,
            rightX: e.rightX.value,
            rightY: e.rightY.value,
            leftTrigger: e.leftTrigger.value,
            rightTrigger: e.rightTrigger.value,
            down: e.down.value,
            pressed: e.pressed.value,
            released: e.released.value,
            move: e.move.value,
          })
        : neutral
    const pressed = e.pendingPress.value,
      released = e.pendingRelease.value,
      move = e.pendingMove.value
    this.#next =
      sample.pressed === pressed && sample.released === released && sample.move === move
        ? sample
        : Object.freeze({ ...sample, pressed, released, move })
    return sample
  }
  read() {
    const next = this.#next
    if (next.pressed || next.released || next.move) {
      this.#api.consume()
      this.#next = next.active
        ? Object.freeze({ ...next, pressed: 0, released: 0, move: 0 })
        : neutral
    }
    return next
  }
}

// A neutral controller never takes over. The first active standard slot
// keeps control until another input method is used or the pad goes away.
export function watchGamepad({ onInput, onUse, onLost, ...options } = {}) {
  const defaults = new GamepadState(options)
  const slots = new Map()
  const host = globalThis.window
  const doc = host?.document
  const listeners = new AbortController()
  let slot = -1,
    using = false,
    disposed = false,
    connected = false
  let frame = 0,
    awake = false,
    focused = !!doc?.hasFocus(),
    rearm = false
  function setUse(value) {
    if (using === value) return
    using = value
    onUse?.(value)
  }
  function stop(reason) {
    if (frame) host.cancelAnimationFrame(frame)
    frame = 0
    rearm ||= using || connected
    connected = false
    slot = -1
    slots.clear()
    if (using) {
      setUse(false)
      if (reason) onLost?.(reason)
    }
  }
  function wake() {
    if (disposed || !awake || frame || !focused || doc.hidden) return
    frame = host.requestAnimationFrame(poll)
  }
  function poll() {
    frame = 0
    if (disposed || !focused || doc.hidden) return
    let pads
    try {
      pads = host.navigator.getGamepads?.()
    } catch {
      stop('unavailable')
      return
    }
    if (slot !== -1 && !supported(pads?.[slot])) stop('disconnected')
    for (const index of slots.keys()) if (!supported(pads?.[index])) slots.delete(index)
    connected = false
    for (let i = 0; i < (pads?.length ?? 0); i++) {
      if ((slot !== -1 && slot !== i) || !supported(pads[i])) continue
      connected = true
      if (!slots.has(i)) {
        const reader = new GamepadState(defaults)
        reader.reset(rearm)
        slots.set(i, reader)
      }
      const state = slots.get(i)
      const input = state.sample(pads[i])
      if (slot === -1 && !input.active) continue
      slot = i
      setUse(true)
      onInput?.(input)
      break
    }
    if (connected) rearm = false
    if (connected) wake()
  }
  function listen(target, event, fn) {
    // Capture the first local interaction. Element focus changes inside a
    // menu must never be treated as the browser losing focus.
    const capture = event === 'pointerdown' || event === 'keydown'
    target.addEventListener(event, fn, { signal: listeners.signal, capture })
  }
  function gesture() {
    if (awake && !using) return
    if (using) {
      for (const reader of slots.values()) reader.reset(true)
      slot = -1
      rearm = true
      setUse(false)
    }
    awake = true
    wake()
  }
  if (host && doc) {
    listen(host, 'gamepadconnected', () => {
      awake = true
      wake()
    })
    listen(host, 'gamepaddisconnected', event => {
      if (slot !== -1 && event.gamepad?.index === slot) stop('disconnected')
      wake()
    })
    listen(host, 'pointerdown', gesture)
    listen(host, 'keydown', gesture)
    listen(host, 'blur', () => {
      focused = false
      stop('blur')
    })
    listen(host, 'focus', () => {
      focused = true
      wake()
    })
    listen(host, 'pagehide', () => {
      focused = false
      stop('hidden')
    })
    listen(host, 'pageshow', () => {
      focused = doc.hasFocus()
      wake()
    })
    listen(doc, 'visibilitychange', () => {
      if (doc.hidden) stop('hidden')
      else {
        focused = doc.hasFocus()
        wake()
      }
    })
  }
  return {
    get connected() {
      return connected
    },
    get using() {
      return using
    },
    get deadzone() {
      return defaults.deadzone
    },
    set deadzone(value) {
      defaults.deadzone = value
      for (const reader of slots.values()) reader.deadzone = value
    },
    get triggerZone() {
      return defaults.triggerZone
    },
    set triggerZone(value) {
      defaults.triggerZone = value
      for (const reader of slots.values()) reader.triggerZone = value
    },
    read() {
      return using ? slots.get(slot).read() : neutral
    },
    consumeButtons() {
      if (using) slots.get(slot).consumeButtons()
    },
    reset(waitForNeutral = true) {
      for (const reader of slots.values()) reader.reset(waitForNeutral)
    },
    dispose() {
      if (disposed) return
      disposed = true
      listeners.abort()
      stop()
    },
  }
}

// Use an existing single-column dialog. Do not synthesize keyboard events
// or click links, download controls or file inputs outside the supplied menu.
export function navigateGamepad(menu, frame) {
  if (!frame.move && !(frame.pressed & Pad.south)) return false
  const items = [
    ...menu.querySelectorAll('button, select, summary, input[type="checkbox"]'),
  ].filter(el => !el.disabled && !el.closest('[inert]') && el.getClientRects().length > 0)
  if (!items.length) return false
  const current = menu.ownerDocument.activeElement
  const at = items.indexOf(current)
  const target = at < 0 ? items[0] : current
  const back = !!(frame.move & (Pad.up | Pad.left))
  const step = back ? -1 : 1
  if (
    target.tagName === 'SELECT' &&
    target.options.length &&
    (frame.move & (Pad.left | Pad.right) || frame.pressed & Pad.south)
  ) {
    target.selectedIndex =
      (target.selectedIndex + step + target.options.length) % target.options.length
    target.dispatchEvent(new Event('change', { bubbles: true }))
  } else if (frame.move) {
    const next = at < 0 ? (back ? items.length - 1 : 0) : (at + step + items.length) % items.length
    items[next].focus()
    items[next].scrollIntoView({ block: 'nearest' })
  } else target.click()
  return true
}

// A conventional shoulder camera at 120 Hz. Optional canvas input is
// combined before the character recorder captures the normal command.
export function characterControls(frame, base = {}) {
  const keys = frame.down | frame.pressed
  const jump = !!(keys & Pad.south)
  return {
    ...base,
    right: axis((base.right ?? 0) + frame.leftX),
    forward: axis((base.forward ?? 0) - frame.leftY),
    turn: (base.turn ?? 0) - 0.014 * frame.rightX,
    pitch: (base.pitch ?? 0) + 0.013 * frame.rightY,
    jump: jump || !!base.jump,
    glide: jump || !!base.glide,
    run: !!(keys & (Pad.rightTrigger | Pad.leftStick)) || !!base.run,
    crouch: !!(keys & (Pad.east | Pad.leftTrigger)) || !!base.crouch,
    track: !!(keys & Pad.north) || !!base.track,
  }
}
