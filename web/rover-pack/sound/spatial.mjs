// Camera-space coordinates. Web Audio's stationary listener looks down
// -Z. The camera supplies the three axes and the velocities are world-space.
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x))
export const SPEED_OF_SOUND = 343
const BASIS = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]

/** The pitch multiplier is for contact and incidental sounds. In the
 * Veyra engine the changing path length itself bends the pitch. */
export function bearing(ear, car, x, y, z, level = 1, out = {}) {
  const m = ear.matrix ?? BASIS
  const dx = x - ear.x,
    dy = y - ear.y,
    dz = z - ear.z
  const distance = Math.max(0.04, Math.hypot(dx, dy, dz))
  out.x = dx * m[0] + dy * m[1] + dz * m[2]
  out.y = dx * m[4] + dy * m[5] + dz * m[6]
  out.z = dx * m[8] + dy * m[9] + dz * m[10]
  const speed = ((car.vx || 0) * dx + (car.vy || 0) * dy + (car.vz || 0) * dz) / distance
  const listen = ((ear.vx || 0) * dx + (ear.vy || 0) * dy + (ear.vz || 0) * dz) / distance
  out.pitch = clamp((SPEED_OF_SOUND + listen) / (SPEED_OF_SOUND + clamp(speed, -55, 55)), 0.84, 1.2)
  out.distance = distance
  // High frequencies are masked more strongly from behind the listener.
  const behind = clamp(out.z / distance)
  const high = clamp(Math.abs(out.y) / distance)
  out.hz = (16600 - 6900 * behind - 1550 * high) / (1 + 0.057 * distance)
  out.gain = (level * clamp((27 - distance) / 9)) / (1 + 0.34 * Math.max(0, distance - 1.6))
  out.pan = clamp(out.x / distance, -1, 1)
  return out
}

export function spatial(context, to, headphones) {
  const air = context.createBiquadFilter()
  air.type = 'lowpass'
  air.Q.value = -1
  const space = context.createPanner()
  space.distanceModel = 'inverse'
  space.rolloffFactor = 0
  space.refDistance = 1
  const gain = context.createGain()
  gain.gain.value = 0
  air.connect(space).connect(gain).connect(to)
  const mode = on => {
    space.panningModel = on ? 'HRTF' : 'equalpower'
  }
  mode(headphones)
  const position = {}
  let fresh = true
  function move(ear, car, x, y, z, t, volume = 1) {
    const b = bearing(ear, car, x, y, z, volume, position)
    if (space.positionX) {
      const lag = fresh ? 0.001 : 0.021
      space.positionX.setTargetAtTime(b.x, t, lag)
      space.positionY.setTargetAtTime(b.y, t, lag)
      space.positionZ.setTargetAtTime(b.z, t, lag)
    } else space.setPosition(b.x, b.y, b.z)
    fresh = false
    gain.gain.setTargetAtTime(b.gain, t, 0.031)
    air.frequency.setTargetAtTime(Math.min(context.sampleRate * 0.45, b.hz), t, 0.043)
    return b.pitch
  }
  return {
    input: air,
    output: gain,
    move,
    mode,
    position,
    dispose() {
      air.disconnect()
      space.disconnect()
      gain.disconnect()
    },
  }
}

/** A shared pair of early reflections off the tunnel walls. All motors
 * and tires feed the pair, with different distances for the two sides. */
export function walls(context, from, to) {
  if (!context.createDelay || !context.createStereoPanner) return null
  const send = context.createGain()
  send.gain.value = 0
  const air = context.createBiquadFilter()
  air.type = 'lowpass'
  air.frequency.value = 3450
  air.Q.value = -1
  from.connect(send).connect(air)
  const nodes = [send, air]
  for (const side of [-1, 1]) {
    const delay = context.createDelay(0.13)
    delay.delayTime.value = side < 0 ? 0.033 : 0.054
    const pan = context.createStereoPanner()
    pan.pan.value = side * 0.72
    const back = context.createGain()
    back.gain.value = 0.31
    air.connect(delay).connect(pan).connect(to)
    delay.connect(back).connect(delay)
    nodes.push(pan, delay, back)
  }
  let was = 0
  return {
    update(amount) {
      if (was === amount) return
      was = amount
      send.gain.setTargetAtTime(0.24 * clamp(amount), context.currentTime, 0.066)
    },
    dispose() {
      from.disconnect(send)
      for (const n of nodes) n.disconnect()
    },
  }
}

// Only rovers that can actually be heard build a graph. Hysteresis keeps
// a pack driving side-by-side from allocating new nodes on every frame.
export function audience() {
  let kept = new Uint8Array(32)
  let heard = new Uint8Array(32)
  let scores = new Float64Array(32)
  let last = -1
  let size = 0
  let next = 0
  return {
    select(cars, me, ear, budget, dt, seconds = 0) {
      next -= dt
      if (next > 0 && me === last && kept[me] && cars.length === size) return
      // The mixer has only a handful of voices. Its candidates include
      // everyone, even after the camera follows driver 201 in a replay.
      size = cars.length
      if (size > scores.length) {
        const previous = kept
        kept = new Uint8Array(size)
        kept.set(previous)
        heard = new Uint8Array(size)
        scores = new Float64Array(size)
      }
      next = 0.079
      last = me
      const n = cars.length
      heard.fill(0)
      for (let i = 0; i < n; i++) {
        const car = cars[i]
        if (n > 31 && i > 0 && car.finished > 0 && seconds >= car.finished + 4) {
          scores[i] = Infinity
          continue
        }
        const x = car.x - ear.x,
          y = car.y - ear.y,
          z = car.z - ear.z
        const d = x * x + y * y + z * z
        const approaching =
          x * ((car.vx || 0) - (ear.vx || 0)) + z * ((car.vz || 0) - (ear.vz || 0)) < 0
        scores[i] =
          d > (kept[i] ? 27 : 23) ** 2
            ? Infinity
            : d * (kept[i] ? 0.74 : 1) * (approaching ? 0.87 : 1) * (car.boost > 0 ? 0.82 : 1)
      }
      heard[me] = 1
      for (let k = 1; k < budget; k++) {
        let winner = -1,
          best = Infinity
        for (let i = 0; i < n; i++)
          if (!heard[i] && scores[i] < best) {
            winner = i
            best = scores[i]
          }
        if (winner < 0) break
        heard[winner] = 1
      }
      const old = kept
      kept = heard
      heard = old
    },
    has: i => !!kept[i],
    reset() {
      kept.fill(0)
      next = 0
      last = -1
    },
  }
}
