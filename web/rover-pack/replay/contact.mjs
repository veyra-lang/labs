// Visual ground contact for verified public records. Authoritative inputs,
// build changes and private paint never cross this boundary. Local and
// online replays already expose the full simulation at every tick.
//
// Every 12 ticks (10 Hz): actual eight-wheel contact mask, the dominant
// surface on each side, mean rolling excess (-8..7 m/s), tyre mud/snow/wet
// and wheel-arch mud/snow. Each pair takes one byte, left in the low nibble.
// A single count byte repeats an identical sample up to 255 times. At most
// 32,409 bytes per six-minute run, with constant dry stretches usually tiny.
import { HZ, LIMIT } from '../wire.mjs'

export const CONTACT_STEP = HZ / 10
const FIELDS = ['mud', 'snow', 'wet', 'archMud', 'archSnow']
const STRIDE = 3 + FIELDS.length
const MAX = Math.floor(LIMIT / CONTACT_STEP) + 1
const clip = (n, a, b) => Math.min(b, Math.max(a, n))
const nibble = (x, side) => (x >>> (4 * side)) & 15

export function contactLog() {
  const bytes = []
  const current = new Uint8Array(STRIDE)
  let last = -1
  function sample(car, tick) {
    if (tick % CONTACT_STEP !== 0 || tick > LIMIT || !car.wheels?.length) return
    current.fill(0)
    const along = car.vx * Math.sin(car.yaw) - car.vz * Math.cos(car.yaw)
    for (let side = 0; side < 2; side++) {
      const shift = side * 4
      const sum = [0, 0, 0, 0, 0]
      let count = 0,
        grip = 0,
        peak = 0,
        material = 0,
        spin = 0
      for (let k = side; k < car.wheels.length && k < 8; k += 2) {
        const w = car.wheels[k]
        if (w.load >= 0.04) {
          current[0] |= 1 << k
          if (w.load > peak) {
            peak = w.load
            material = w.surface || 0
          }
          spin += w.omega * (w.radius || 0.103) - along
          grip++
        }
        for (let f = 0; f < FIELDS.length; f++) sum[f] += w[FIELDS[f]] || 0
        count++
      }
      current[1] |= (material & 15) << shift
      current[2] |= clip(Math.round(grip ? spin / grip : 0) + 8, 0, 15) << shift
      for (let f = 0; f < sum.length; f++)
        current[3 + f] |= clip(Math.round((sum[f] * 15) / Math.max(1, count)), 0, 15) << shift
    }
    let same = last >= 0 && bytes[last] < 255
    for (let k = 0; k < STRIDE && same; k++) same = current[k] === bytes[last + k + 1]
    if (same) bytes[last]++
    else {
      last = bytes.length
      bytes.push(1, ...current)
    }
  }
  return { sample, trace: () => Uint8Array.from(bytes) }
}

export function contactTrace(text, time) {
  if (
    !Number.isFinite(time) ||
    time <= 0 ||
    time * HZ > LIMIT ||
    !text ||
    typeof text !== 'string' ||
    text.length > (MAX * (STRIDE + 1) * 4) / 3 ||
    !/^[\w-]+$/.test(text)
  )
    return null
  let source
  try {
    source = atob(text.replace(/-/g, '+').replace(/_/g, '/'))
  } catch {
    return null
  }
  if (source.length % (STRIDE + 1)) return null
  const count = Math.floor(Math.ceil(time * HZ) / CONTACT_STEP) + 1
  const data = new Uint8Array(count * STRIDE)
  let seen = 0
  for (let k = 0; k < source.length; k += STRIDE + 1) {
    const copies = source.charCodeAt(k)
    if (!copies || seen + copies > count) return null
    const surface = source.charCodeAt(k + 2)
    if ((surface & 15) > 8 || surface >> 4 > 8) return null
    for (let n = 0; n < copies; n++) {
      for (let j = 0; j < STRIDE; j++) data[seen * STRIDE + j] = source.charCodeAt(k + 1 + j)
      seen++
    }
  }
  if (seen !== count) return null
  return (car, tick, along) => {
    const at = clip(tick / CONTACT_STEP, 0, count - 1)
    const a = Math.floor(at) * STRIDE,
      b = Math.min((count - 1) * STRIDE, a + STRIDE)
    const blend = at - Math.floor(at)
    for (let k = 0; k < car.wheels.length; k++) {
      const wheel = car.wheels[k]
      const side = k & 1
      wheel.load = data[a] & (1 << k) ? 1 : 0
      if (wheel.load) wheel.surface = nibble(data[a + 1], side)
      wheel.omega = (along + nibble(data[a + 2], side) - 8) / (wheel.radius || 0.103)
      for (let j = 0; j < FIELDS.length; j++) {
        const from = nibble(data[a + 3 + j], side),
          to = nibble(data[b + 3 + j], side)
        wheel[FIELDS[j]] = (from + (to - from) * blend) / 15
      }
    }
  }
}
