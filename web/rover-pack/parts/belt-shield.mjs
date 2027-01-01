// Wheel centres are in chassis coordinates. The rubber track uses a
// different frame: ordinary belts scale with the tire, Goose has a fixed
// high return wheel and a sloping upper run.
import { CARBON, STEEL, DARK } from './metal.mjs'
import { chassis } from '../kinds.mjs'
import { movement } from '../kinds/rolling-belt.mjs'

// Including the rubber pad corners takes 11 mm beyond the 97 mm pitch
// radius. The hub centres themselves are the actual suspended axles.
const SCALE = 0.103
const RIDE = 0.012 // free travel before the roller lifts its shield
export const GUARD_UV = -24 // marker in unused UVs, see shade.mjs

export function guardLine(p) {
  const { wheel, axles, track } = p
  const high = track?.at(-1)
  const first = track ? high[0] : axles[0]
  const last = axles.at(-1)
  // The leading fold must also cover the larger lower drive on Goose.
  // At full squat the nose moves back 6 mm more than the trailing fold.
  const radius = track ? track[0][2] + 0.02 : (0.108 * wheel.r) / SCALE
  const forward = track ? radius : radius + 0.006
  // Goose's high return wheel belongs to the tub. Raising the tub must
  // not push its guard down through this fixed drive. A roller on the
  // bottom run, by contrast, stays in the frame of the moving belt.
  const top = wheel.y + radius + 0.039
  const y0 = track ? high[1] + high[2] + 0.052 : Math.max(p.hull.y0 + 0.01, top)
  const y1 = track ? track[0][1] + track[0][2] + 0.062 : y0
  return [
    [first - 1.1 * forward, y0 - 0.031],
    [first - 0.84 * forward, y0 - 0.009],
    [first - 0.43 * forward, y0],
    [first + 0.12 * forward, y0],
    [last, y1],
    [last + 0.56 * radius, y1 - 0.001],
    [last + 0.91 * radius, y1 - 0.018],
    [last + 1.1 * radius, y1 - 0.04],
  ]
}

// Move each side with its highest loaded roller. A single compressed
// wheel is enough to touch the plate if their average is used instead.
export function guardRise(p, wheels, side, high, lean, roll) {
  const rear = p.axles.length - 1
  let peak = 0
  for (let i = 0; i <= rear; i++) peak = Math.max(peak, movement(wheels?.[side + 2 * i]))
  const dz = lean > 0 ? 0.12 + p.axles[rear] + p.wheel.r : 0.12 + p.axles[0] - p.wheel.r
  const tilt = Math.max(0, lean * dz) + Math.max(0, (side ? -roll : roll) * (p.wheel.x + 0.11))
  return Math.max(0, peak + (p.track ? 0 : (p.up ?? 0)) - high + tilt - RIDE)
}

// Side turbines are fixed to the tub, so reserve room above a compressed
// guard during assembly. Nothing here participates in force calculation.
export function guardCeiling(p) {
  const spring = p.stance?.springs ?? 0
  const travel = chassis({ kind: p.id, build: p.stance }).travel * (1 + 0.07 * spring)
  const path = guardLine(p)
  const rise = 0.078 * travel + 0.005
  // Maximum squat and bank, 5 mm of visual road correction. The pod
  // extends 54.1 mm per unit of scale below its mount, the rolled edge
  // rises 5 mm and the heads of its fasteners a little further.
  const tilt = 0.038 * (0.12 + p.axles.at(-1) + p.wheel.r) + 0.013 * (p.wheel.x + 0.11)
  const roof = path[2][1]
  return (
    roof + Math.max(0, rise + (p.track ? -(p.up ?? 0) : 0) + tilt - RIDE) + 0.014 + 0.0041 * p.back
  )
}

export function guard(f, side, accent, wide) {
  const p = f.places,
    w = p.wheel
  const path = guardLine(p)
  // The widest Goose link is 112 mm before scaling, not a wheel width.
  const rim = p.track ? (0.056 * w.w) / 0.036 : Math.max(w.x * 0.198, w.w * 1.02)
  const end = w.x + rim + (wide ? 0.014 : 0.006)
  const previous = f.centre
  f.centre = [GUARD_UV, side]
  const x0 = p.hull.w - 0.002
  const folded = [
    [x0, 0.002],
    [end - 0.013, 0.005],
    [end - 0.003, 0.002],
    [end, -0.004],
    [end, -0.009],
    [end - 0.005, -0.01],
    [end - 0.009, -0.004],
    [x0, -0.006],
  ]
  const section = ([z, y]) => folded.map(([x, dy]) => [side * x, y + dy, z])
  const sections = path.map(section)
  for (let k = 0; k < sections.length - 1; k++) {
    const a = sections[k],
      b = sections[k + 1]
    for (let j = 0; j < folded.length; j++) {
      const next = (j + 1) % folded.length
      const face = [a[j], b[j], b[next], a[next]]
      f.face(
        side > 0 ? face : face.reverse(),
        j === 3 ? accent : j === 0 || j === 1 ? CARBON : DARK,
      )
    }
  }
  // Cap the short bent tips, and bolt the flange to the chassis.
  for (const [i, s] of [
    [0, 1],
    [sections.length - 1, -1],
  ]) {
    const a = sections[i]
    for (const indices of [
      [0, 1, 2, 6, 7],
      [2, 3, 4, 5, 6],
    ]) {
      const pts = indices.map(k => a[k])
      f.face(s * side > 0 ? pts : pts.reverse(), DARK)
    }
  }
  const a = path[3],
    b = path[4]
  for (const t of [0.11, 0.86]) {
    const z = a[0] + (b[0] - a[0]) * t,
      y = a[1] + (b[1] - a[1]) * t
    const out = side * (x0 + 0.013)
    f.at(out, y + 0.003, z, Math.atan2(a[1] - b[1], b[0] - a[0]), 0, 0, () => {
      f.box(0, -0.004, 0, 0.034, 0.009, 0.03, DARK, 0.002)
      if (f.detail > 0) f.drum(0.001, 0.0045, 0.003, STEEL, 6)
    })
  }
  f.centre = previous
}
