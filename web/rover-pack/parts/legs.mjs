// The legs between body and wheel, for the line of springs. One leg is one
// geometry, drawn at every axle, left ones turned by half a turn. Its origin
// lies in the body, x points to the wheel, and the game presses it together
// from top to bottom when the wheel rises.
import { ALLOY, BLACK, BRAID, CHROME, DARK, GOLD, IRON, YELLOW } from './metal.mjs'
import { Forge, stuff } from './forge.mjs'

const ORANGE = stuff('#f2611c', 0.34, 0.2)
const HOLD = 0.238
const HUB = -0.133

/** A coil around a line from a to b, with the damper in it. */
function coilover(f, a, b, { r, wire, turns, s, body = DARK, rod = CHROME, collar = null }) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const l = Math.hypot(...d)
  const n = d.map(v => v / l)
  // Turn y onto the line.
  const rx = Math.atan2(n[2], n[1])
  const rz = -Math.asin(Math.max(-1, Math.min(1, n[0])))
  f.at(a[0], a[1], a[2], rx, 0, rz, () => {
    f.drum(l * 0.3, r * 0.5, l * 0.6, body, 12, 0.001)
    f.drum(l * 0.74, r * 0.24, l * 0.46, rod, 10)
    f.drum(l * 0.1, r * 1.12, 0.0045, collar ?? ALLOY, 14, 0.001)
    f.drum(l * 0.93, r * 1.12, 0.0045, collar ?? ALLOY, 14, 0.001)
    if (collar && f.detail > 1) f.drum(l * 0.165, r * 0.92, 0.005, collar, 12)
    if (f.detail) f.coil(l * 0.12, l * 0.91, r, wire, turns, s)
    else f.drum(l * 0.5, r, l * 0.76, s, 8)
    for (const y of [0, l])
      f.at(0, y, 0, 0, 0, Math.PI / 2, () => f.drum(0, 0.0068, 0.014, IRON, 9))
  })
}
/** Two tubes that meet at the wheel. */
function arm(f, { y0, y1, x0 = 0.092, x1 = 0.19, spread, r, s, z1 = 0 }) {
  f.both(k => f.rod([x0, y0, k * spread], [x1, y1, z1 + k * 0.005], r, s, 8))
  if (f.detail > 1)
    f.both(k =>
      f.at(x0, y0, k * spread, Math.PI / 2, 0, 0, () => f.drum(0, r * 1.7, r * 3, IRON, 9)),
    )
  const t = 0.45
  f.rod(
    [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, -spread * (1 - t)],
    [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, spread * (1 - t)],
    r * 0.75,
    s,
    7,
  )
}

export function leg(detail, { springs = 0, gears = 0 } = {}, mounts) {
  const f = new Forge(detail)
  f.region = 5
  // The carrier of the hub, inside of the wheel.
  const back = Math.PI / 2
  f.at(0.188, HUB, 0, 0, 0, -back, () => {
    f.drum(0, 0.03, 0.018, CASTED, 16, 0.002)
    f.drum(-0.012, 0.022, 0.01, DARK, 14, 0.001)
  })
  if (gears < 3)
    // The motor of the wheel. A drive shaft takes its place.
    f.at(0.15, HUB, 0, 0, 0, -back, () => {
      f.drum(0, 0.0335, 0.056, BLACK, 16, 0.002)
      if (f.detail) for (let k = -2; k <= 2; k++) f.hoop(k * 0.01, 0.0352, 0.003, 0.002, DARK, 18)
      f.drum(0.03, 0.026, 0.006, ALLOY, 14, 0.001)
    })
  else
    f.at(0.112, HUB, 0, 0, 0, -back, () => {
      f.drum(0, 0.027, 0.026, CASTED, 14, 0.003)
      if (f.detail > 1) f.bolts(0.014, 0.021, 6, 0.0026, DARK)
    })

  if (!springs) {
    // What every rover comes with: a closed black arm with rubber in its joint.
    const from = [0.096, -0.074, 0]
    const to = [0.178, HUB, 0]
    const tilt = Math.atan2(to[1] - from[1], to[0] - from[0])
    f.at((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, 0, 0, 0, tilt, () =>
      f.box(
        0,
        0,
        0,
        Math.hypot(to[0] - from[0], to[1] - from[1]) + 0.03,
        0.034,
        0.046,
        BLACK,
        0.009,
      ),
    )
    f.at(from[0], from[1], 0, Math.PI / 2, 0, 0, () => {
      f.drum(0, 0.0245, 0.066, BLACK, 18, 0.003)
      if (f.detail) f.drum(0, 0.0125, 0.071, DARK, 14, 0.002)
    })
  } else if (springs === 1) {
    arm(f, { y0: -0.088, y1: HUB - 0.002, spread: 0.046, r: 0.0062, s: BLACK })
    coilover(f, [0.172, -0.118, 0.034], [0.14, -0.004, 0.034], {
      r: 0.0165,
      wire: 0.0026,
      turns: 7,
      s: ORANGE,
    })
  } else if (springs === 2) {
    arm(f, { y0: -0.088, y1: HUB - 0.002, spread: 0.05, r: 0.0074, s: DARK })
    coilover(f, [0.169, -0.116, 0.036], [0.128, -0.002, 0.036], {
      r: 0.0215,
      wire: 0.0052,
      turns: 5.5,
      s: YELLOW,
      collar: ALLOY,
    })
  } else {
    // Double wishbones of bright tube.
    const long = springs === 4
    const x0 = long ? 0.062 : 0.09
    const spread = long ? 0.066 : 0.055
    arm(f, { y0: -0.1, y1: HUB - 0.024, x0, spread, r: 0.0068, s: long ? CHROME : ALLOY })
    arm(f, {
      y0: -0.052,
      y1: HUB + 0.03,
      x0,
      spread: spread * 0.8,
      r: 0.0058,
      s: long ? CHROME : ALLOY,
    })
    f.rod([0.19, HUB - 0.024, 0], [0.19, HUB + 0.03, 0], 0.0085, DARK, 8)
    const one = z =>
      coilover(f, [0.166, -0.128, z], [0.112, 0.006, z * 1.25], {
        r: long ? 0.0175 : 0.0205,
        wire: long ? 0.0042 : 0.0048,
        turns: 6,
        s: long ? YELLOW : ORANGE,
        collar: GOLD,
      })
    if (long) f.both(k => one(k * 0.03))
    else one(0.03)
    // The gas bottle beside it, and its hose.
    f.at(0.152, -0.084, long ? 0.066 : -0.032, 0, 0, 0.38, () => {
      f.drum(0, 0.0105, 0.058, GOLD, 14, 0.003)
      f.drum(0.032, 0.0082, 0.006, BLACK, 12, 0.001)
    })
    if (f.detail > 1)
      f.hose(
        [
          [0.142, -0.05, long ? 0.066 : -0.032],
          [0.13, -0.036, long ? 0.056 : -0.008],
          [0.128, -0.03, 0.03],
        ],
        0.0028,
        BRAID,
        6,
        4,
      )
  }
  // Another track, another ride height: the part at the wheel keeps its shape, what
  // is above it gets longer.
  const m = mounts
  if (m) {
    const out = m.wheel.x / 0.235
    const long = m.leg.y - m.wheel.y
    const knee = HUB + 0.042
    const tall = (long + HUB - 0.0001 + -knee) / -knee
    for (let k = 0; k < f.p.length; k += 3) {
      f.p[k] *= out
      const y = f.p[k + 1]
      f.p[k + 1] = y > knee ? y * tall : y + knee * (tall - 1)
    }
  }
  return f
}
const CASTED = stuff('#7d8186', 0.5, 0.6)
