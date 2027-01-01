// Touch input, before assist and before the ordinary replay/network encoder.
// A finger owns one bank for its lifetime. Only the horizontal coordinate
// matters on the wheel, so a thumb can describe an arc without losing grip.
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))

/** Position across the steering pad in [0,1]. Each arrow is at full lock. */
export function turnAt(position, buttons) {
  const x = position * 2 - 1
  if (buttons) return x < 0 ? -1 : 1
  const t = clamp((Math.abs(x) - 0.075) / 0.425, 0, 1)
  return Math.sign(x) * t * (0.65 + 0.35 * t)
}

/** The dividing lines travel with the controls, including when mirrored.
 * A little hysteresis keeps a thumb near an edge from pumping the brake. */
export function pedalAt({ split, boost, mirror }, x, y, last) {
  if (boost !== undefined && y < boost + (last === 'turbo' ? 6 : -4)) return 'turbo'
  return (x - split) * (mirror ? -1 : 1) < (last === 'brake' ? 5 : -5) ? 'brake' : 'gas'
}

// On the combined control the first contact is straight ahead. A short
// downward stroke lifts off the gas before it touches the brake. Give the
// two thresholds separate return paths so a thumb can balance in between.
export function stickPedal(down, turbo, last) {
  if (down >= (last === 'brake' ? 0.63 : 0.82)) return 'brake'
  if (down >= (last === 'coast' || last === 'brake' ? 0.31 : 0.47)) return 'coast'
  if (turbo && down <= (last === 'turbo' ? -0.61 : -0.8)) return 'turbo'
  return 'gas'
}

export function thumbs(options) {
  const fingers = new Map()
  const state = { turn: null, brake: false, gas: false, turbo: false, locked: false }
  let angle = 0
  let nip = false
  let power = null
  let pulse = null

  function update() {
    state.turn = null
    state.brake = state.turbo = false
    state.gas = state.locked
    for (const finger of fingers.values()) {
      if (finger.turn !== undefined) state.turn = finger.turn
      if (finger.key !== 'wheel' && finger.key !== 'coast') state[finger.key] = true
    }
    state.gas = !state.brake && (state.gas || state.turbo)
    if (state.brake) state.turbo = false
  }

  function down(id, key, box, x, y) {
    if (key === 'stick') {
      // Only the original contact drives. A resting second finger cannot
      // take over when the first is released.
      if (fingers.size) return false
      fingers.set(id, { key: 'gas', box, x, y, turn: 0, stick: true })
      update()
      return true
    }
    const wheel = key === 'left' || key === 'right'
    const finger = {
      key: wheel ? 'wheel' : key,
      box,
      tap: key === 'gas' && options.latch && ![...fingers.values()].some(f => f.key === 'gas'),
    }
    if (wheel) finger.turn = turnAt((x - box.left) / box.width, options.buttons)
    finger.braked = key === 'brake'
    fingers.set(id, finger)
    update()
    return true
  }

  function move(id, x, y) {
    const f = fingers.get(id)
    if (!f) return false
    const turn = f.stick
      ? turnAt(0.5 + (x - f.x) / (4 * f.box.travel), false)
      : f.key === 'wheel'
        ? turnAt((x - f.box.left) / f.box.width, options.buttons)
        : undefined
    const next = f.stick
      ? stickPedal((y - f.y) / f.box.stroke, f.box.turbo, f.key)
      : f.key === 'wheel'
        ? 'wheel'
        : pedalAt(f.box, x, y, f.key)
    if (f.turn === turn && next === f.key) return false
    f.turn = turn
    if (next !== f.key) {
      f.key = next
      f.tap = false
      f.sampled = false
      if (next === 'brake') f.braked = true
    }
    update()
    return true
  }

  function up(id, cancelled = false) {
    const f = fingers.get(id)
    if (!f) return false
    fingers.delete(id)
    if (cancelled) {
      if (f.key !== 'wheel') state.locked = false
    } else {
      if (f.tap) state.locked = !state.locked
      // Remember a quick tap between frames exactly once. A cancelled gesture
      // never gets here, and tapping to unlock must allow immediate coasting.
      if (f.braked) nip = true
      if (f.turn !== undefined && !f.sampled) pulse = f.turn
      if (!f.sampled && f.key === 'turbo') power = 'turbo'
      if (!f.sampled && f.key === 'gas' && (f.stick || !options.latch)) power ??= 'gas'
    }
    update()
    return true
  }

  function clear() {
    fingers.clear()
    angle = 0
    pulse = power = null
    state.locked = nip = false
    update()
  }

  function read(input, dt) {
    const turn = state.turn ?? pulse
    pulse = null
    if (turn !== null || angle) {
      const target = turn ?? 0
      const amount = clamp(dt, 0, 0.1) * (target * angle < 0 ? 15 : target ? 8.5 : 13)
      angle =
        Math.abs(target - angle) <= amount ? target : angle + Math.sign(target - angle) * amount
      if (turn !== null || Math.abs(angle) > Math.abs(input.steer)) input.steer = angle
    }
    for (const f of fingers.values()) {
      if (f.braked) nip = true
      f.braked = false
      f.sampled = true
    }
    if (state.brake || nip) input.brake = 1
    nip = false
    if (input.brake > 0.28) input.throttle = 0
    else if (state.gas || power) input.throttle = 1
    if ((state.turbo || power === 'turbo') && input.brake < 0.03) input.turbo = true
    power = null
    return input
  }

  return { state, down, move, up, clear, read }
}
