import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { createCompiler } from '@veyra-lang/veyra/compiler'
import { GamepadState, Pad, watchGamepad } from '../packages/engine/gamepad/index.mjs'
import { bytes } from '../packages/engine/gamepad/bytes.mjs'

const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-6, 'Expected ' + y + ', saw ' + x)
const pad = (axes = [], held = 0, lt, rt) => ({
  mapping: 'standard',
  connected: true,
  get id() {
    throw Error('A device name must never be read')
  },
  get timestamp() {
    throw Error('The local sample clock belongs to the host')
  },
  axes,
  buttons: Array.from({ length: 16 }, (_, i) => {
    const pressed = (held & (1 << i)) !== 0
    return { pressed, value: (i === 6 ? lt : i === 7 ? rt : undefined) ?? Number(pressed) }
  }),
})

test('the checked-in gamepad module is a direct build of the Veyra rules', () => {
  const compiler = createCompiler(
    read(new URL(import.meta.resolve('@veyra-lang/veyra/veyrac.wasm'))),
  )
  const src = read(new URL('../packages/engine/gamepad/gamepad.vey', import.meta.url), 'utf8')
  const result = compiler.compile(src, { metadata: false, simd: false })
  assert.equal(Buffer.from(result.bytes).toString('base64'), bytes)
  assert.ok(result.bytes.length < 8192)
})

test('radial dead zones retain small diagonal movements and bound fast ones', () => {
  const reader = new GamepadState({ deadzone: 0.2 })
  const rest = reader.read()
  assert.equal(reader.sample(pad([0.11, -0.15, 0, 0.19])).active, false)
  assert.deepEqual(reader.read(), rest)
  const half = reader.sample(pad([0.36, -0.48, 0.6, 0]))
  near(half.leftX, 0.3)
  near(half.leftY, -0.4)
  near(half.rightX, 0.5)
  near(half.rightY, 0)
  const diagonal = reader.sample(pad([1, 1, -1, -1]))
  near(diagonal.leftX, Math.SQRT1_2)
  near(diagonal.leftY, Math.SQRT1_2)
  near(diagonal.rightX, -Math.SQRT1_2)
  near(diagonal.rightY, -Math.SQRT1_2)
  reader.deadzone = 0
  near(reader.sample(pad([-0.025])).leftX, -0.025)
  reader.deadzone = 0.3
  near(reader.sample(pad([-0.025])).leftX, 0)
  assert.deepEqual(reader.sample(pad([NaN, Infinity, -Infinity, '1'])), rest)
  for (const bad of [NaN, Infinity, -0.01, 0.91, '0.2']) {
    assert.throws(() => new GamepadState({ deadzone: bad }), RangeError)
    assert.throws(() => {
      reader.triggerZone = bad
    }, RangeError)
  }
  assert.equal(reader.triggerZone, 0.04)
})

test('D-pad fallback, menu steps and trigger pressure have independent thresholds', () => {
  const reader = new GamepadState({ deadzone: 0, triggerZone: 0.1 })
  const dpad = reader.sample(pad([0.7, 0.25], Pad.left | Pad.up))
  near(dpad.leftX, -Math.SQRT1_2)
  near(dpad.leftY, -Math.SQRT1_2)
  assert.equal(dpad.down, Pad.left | Pad.up)
  reader.sample(pad())
  for (const [x, movement] of [
    [0.59, Pad.right],
    [0.55, 0],
    [0.4, 0],
    [0.53, 0],
    [0.34, 0],
    [0.61, Pad.right],
    [-0.8, Pad.left],
  ]) {
    assert.equal(reader.sample(pad([x])).move, movement)
  }
  const brake = value => reader.sample(pad([], 0, value))
  near(brake(0.08).leftTrigger, 0)
  near(brake(0.55).leftTrigger, 0.5)
  assert.equal(brake(0.72).pressed, Pad.leftTrigger)
  assert.equal(brake(0.71).pressed, 0)
  assert.equal(brake(0.51).down, Pad.leftTrigger)
  assert.equal(brake(0.39).released, Pad.leftTrigger)
  assert.equal(reader.sample(pad([], 0, 0, 1)).pressed, Pad.rightTrigger)
  near(reader.read().rightTrigger, 1)
  assert.equal(reader.sample(pad([], Pad.rightTrigger, 0, 0.09)).down, 0)
})

test('one-tick edges survive a sample pair while held actions never repeat', () => {
  const first = new GamepadState(),
    second = new GamepadState()
  const pulse = Pad.south | Pad.west
  assert.equal(first.sample(pad([], pulse)).pressed, pulse)
  assert.equal(first.sample(pad([], pulse)).pressed, 0)
  assert.equal(first.sample(pad()).released, pulse)
  const tap = first.read()
  assert.equal(tap.pressed, pulse)
  assert.equal(tap.released, pulse)
  assert.equal(tap.down, 0)
  assert.equal(first.read().pressed, 0)
  assert.equal(first.read().released, 0)
  assert.equal(second.read().pressed, 0)
  first.sample(pad([], Pad.south))
  assert.equal(first.read().pressed, Pad.south)
  for (let i = 0; i < 5; i++) {
    assert.equal(first.read().down, Pad.south)
    assert.equal(first.read().pressed, 0)
  }
  first.reset(true)
  assert.equal(first.sample(pad([-1], Pad.south)).active, false)
  assert.equal(first.sample(pad([-1])).active, false)
  first.sample(pad())
  assert.equal(first.sample(pad([], Pad.south)).pressed, Pad.south)
  assert.equal(first.sample(null).down, 0)
  assert.deepEqual(first.read(), second.read())
  const other = pad([1], Pad.south)
  other.mapping = ''
  assert.deepEqual(first.sample(other), second.read())
  other.mapping = 'standard'
  other.connected = false
  assert.deepEqual(first.sample(other), second.read())
})

test('confirming a menu consumes the held button without swallowing steering', () => {
  const state = new GamepadState()
  const held = pad([0.7, 0], Pad.south, 0.3, 1)
  const first = state.sample(held)
  state.consumeButtons()
  const steering = state.read()
  assert.ok(steering.leftX > 0)
  assert.equal(steering.leftX, first.leftX)
  assert.equal(steering.rightTrigger, 1)
  assert.equal(steering.pressed | steering.down, 0)
  const next = state.sample(held)
  assert.equal(next.pressed | next.down | next.released, 0)
  state.sample(pad([0.7], 0, 0, 1))
  assert.equal(state.sample(held).pressed, Pad.south)
})

function display() {
  const host = new EventTarget()
  const doc = new EventTarget()
  const queue = new Map()
  let key = 0,
    focused = true,
    calls = 0
  doc.hidden = false
  doc.hasFocus = () => focused
  host.document = doc
  host.requestAnimationFrame = fn => {
    queue.set(++key, fn)
    return key
  }
  host.cancelAnimationFrame = token => queue.delete(token)
  host.navigator = {
    getGamepads() {
      calls++
      return host.pads
    },
  }
  host.pads = []
  const send = (kind, target = host) => target.dispatchEvent(new Event(kind))
  return {
    host,
    doc,
    send,
    get calls() {
      return calls
    },
    get scheduled() {
      return queue.size
    },
    focus(on) {
      focused = on
      send(on ? 'focus' : 'blur')
    },
    hide(on) {
      doc.hidden = on
      send('visibilitychange', doc)
    },
    poll() {
      const now = [...queue.values()]
      queue.clear()
      for (const call of now) call()
    },
  }
}

test('the browser reader is lazy, single-owner and neutral across interruption', () => {
  const d = display()
  const previous = globalThis.window
  globalThis.window = d.host
  const use = [],
    lost = []
  const input = watchGamepad({ onUse: on => use.push(on), onLost: reason => lost.push(reason) })
  try {
    d.poll()
    assert.equal(d.calls, 0)
    d.send('pointerdown')
    d.poll()
    d.poll()
    assert.equal(d.calls, 1)
    assert.equal(d.scheduled, 0)
    assert.equal(input.connected, false)
    d.host.pads = [null, pad(), null, pad()]
    d.send('gamepadconnected')
    d.poll()
    assert.equal(input.connected, true)
    assert.equal(input.using, false)
    d.host.pads[3] = pad([0, -1], Pad.south)
    d.poll()
    assert.equal(input.using, true)
    assert.equal(input.read().pressed, Pad.south)
    d.host.pads[1] = pad([], Pad.west)
    d.poll()
    assert.equal(input.read().down, Pad.south)
    d.focus(false)
    assert.equal(d.scheduled, 0)
    assert.equal(input.read().down, 0)
    d.focus(true)
    d.poll()
    d.poll()
    assert.equal(input.using, false)
    d.host.pads[3] = pad()
    d.poll()
    d.poll()
    assert.equal(input.using, false)
    d.host.pads[3] = pad([-1], Pad.east)
    d.poll()
    assert.equal(input.read().down, Pad.east)
    d.hide(true)
    assert.equal(input.connected, false)
    assert.equal(input.read().leftX, 0)
    d.hide(false)
    d.poll()
    assert.equal(input.using, false)
    d.host.pads = [null, pad()]
    d.poll()
    d.host.pads[1] = pad([], Pad.south)
    d.poll()
    assert.equal(input.using, true)
    d.host.pads[1] = null
    d.poll()
    assert.equal(input.using, false)
    assert.equal(d.scheduled, 0)
    assert.deepEqual(lost, ['blur', 'hidden', 'disconnected'])
    d.host.pads = [pad()]
    d.send('gamepadconnected')
    d.poll()
    input.deadzone = 0.28
    input.triggerZone = 0.12
    d.host.pads[0] = pad([0.26], 0, 0.08)
    d.poll()
    assert.equal(input.using, false)
    d.host.pads[0] = pad([0.6], Pad.right)
    d.poll()
    assert.equal(input.using, true)
    d.send('keydown')
    assert.equal(input.using, false)
    d.poll()
    d.poll()
    assert.equal(input.using, false)
    d.host.pads[0] = pad()
    d.poll()
    d.host.pads[0] = pad([], Pad.north)
    d.poll()
    assert.equal(input.read().down, Pad.north)
    d.host.navigator.getGamepads = () => {
      throw new Error('Unavailable')
    }
    d.poll()
    assert.equal(input.read().down, 0)
    assert.equal(d.scheduled, 0)
    assert.equal(lost.at(-1), 'unavailable')
    assert.deepEqual(use, [true, false, true, false, true, false, true, false, true, false])
    input.dispose()
    d.send('pointerdown')
    d.send('gamepadconnected')
    assert.equal(d.scheduled, 0)
  } finally {
    input.dispose()
    if (previous === undefined) delete globalThis.window
    else globalThis.window = previous
  }
})
